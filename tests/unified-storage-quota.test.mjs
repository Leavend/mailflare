import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-quota-test-"));
after(() => rmSync(directory, { recursive: true, force: true }));

await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { getDb } from "./src/db/index.ts";
			export {
				DEFAULT_ADMIN_STORAGE_LIMIT_BYTES,
				DEFAULT_USER_STORAGE_LIMIT_BYTES,
				getDriveStorageLimit,
				getDriveStorageUsed,
			} from "./src/lib/drive/storage.ts";
		`,
		resolveDir: root,
		sourcefile: "unified-storage-quota-entry.ts",
	},
	outfile: join(directory, "entry.mjs"),
	bundle: true,
	platform: "node",
	format: "esm",
	packages: "external",
	alias: { "@": join(root, "src") },
	logLevel: "silent",
});

const {
	SqliteDatabase,
	applyMigrations,
	getDb,
	DEFAULT_ADMIN_STORAGE_LIMIT_BYTES,
	DEFAULT_USER_STORAGE_LIMIT_BYTES,
	getDriveStorageLimit,
	getDriveStorageUsed,
} = await import(pathToFileURL(join(directory, "entry.mjs")).href);

async function createTestEnv(t) {
	const database = new SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	const env = { DB: database };
	return { database, env, db: getDb(env) };
}

test("unified storage limits default to 256 MB for regular users and 15 GB for admins", async (t) => {
	const { database, env } = await createTestEnv(t);
	const now = Date.now();
	database.db.prepare("INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)")
		.run("usr_admin", "admin@example.test", "hash", "Admin", "admin", now);
	database.db.prepare("INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)")
		.run("usr_regular", "user@example.test", "hash", "User", "user", now);

	assert.equal(await getDriveStorageLimit(env, "usr_regular"), DEFAULT_USER_STORAGE_LIMIT_BYTES);
	assert.equal(await getDriveStorageLimit(env, "usr_regular"), 256 * 1024 * 1024);
	assert.equal(await getDriveStorageLimit(env, "usr_admin"), DEFAULT_ADMIN_STORAGE_LIMIT_BYTES);
	assert.equal(await getDriveStorageLimit(env, "usr_admin"), 15 * 1024 * 1024 * 1024);
	assert.equal(await getDriveStorageLimit(env), null);
});

test("unified storage usage sums Drive items, email bodies, and non-duplicated attachments", async (t) => {
	const { database, db } = await createTestEnv(t);
	const now = Date.now();
	database.db.prepare("INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)")
		.run("usr_1", "u1@example.test", "hash", "U1", "user", now);
	database.db.prepare("INSERT INTO domains (id, user_id, hostname, zone_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?)")
		.run("dom_1", "usr_1", "example.test", "zone_1", "active", now);
	database.db.prepare("INSERT INTO mailboxes (id, user_id, domain_id, local_part, created_at) VALUES (?, ?, ?, ?, ?)")
		.run("mbx_1", "usr_1", "dom_1", "u1", now);

	// 1. Drive file: 1000 bytes
	database.db.prepare("INSERT INTO drive_items (id, owner_id, kind, name, r2_key, size, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
		.run("drv_1", "usr_1", "file", "doc.pdf", "drive/usr_1/drv_1", 1000, now, now);

	// 2. Message body: 10 ("hello") + 12 ("<p>hello</p>") = 22 bytes
	database.db.prepare("INSERT INTO messages (id, user_id, mailbox_id, direction, from_addr, to_addr, subject, snippet, text_body, html_body, raw_r2_key, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
		.run("msg_1", "usr_1", "mbx_1", "inbound", "a@b.test", "u1@example.test", "Hi", "hello", "hello", "<p>hello</p>", "raw/1", "received", now);

	// 3. Unique attachment (500 bytes) + saved-to-Drive attachment (1000 bytes sharing r2_key with drv_1)
	database.db.prepare("INSERT INTO message_attachments (id, message_id, filename, content_type, size, r2_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
		.run("att_unique", "msg_1", "a.bin", "application/octet-stream", 500, "att/unique", now);
	database.db.prepare("INSERT INTO message_attachments (id, message_id, filename, content_type, size, r2_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
		.run("att_saved", "msg_1", "doc.pdf", "application/pdf", 1000, "drive/usr_1/drv_1", now);

	const used = await getDriveStorageUsed(db, "usr_1");
	// 1000 (drive) + 17 (5 + 12 mail body) + 500 (unique attachment; saved attachment not double-counted) = 1517
	assert.equal(used, 1517);
});
