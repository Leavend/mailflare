import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadApp } from "./helpers/real-db.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const { app, newDatabase } = await loadApp(
	"drive-public",
	`
	export * from "./src/lib/drive/public-utils.ts";
	export { GET as publicDriveGET } from "./src/app/api/drive/public/[token]/route.ts";
`,
	{
		mocks: {
			"@/lib/cloudflare": `export function getEnv(){ return globalThis.__testPublicDriveEnv ?? {}; }`,
		},
	},
);

function makeMemoryBucket(objects) {
	return {
		async get(key) {
			const bytes = objects.get(key);
			if (!bytes) return null;
			return {
				body: new ReadableStream({
					start(controller) {
						controller.enqueue(bytes);
						controller.close();
					},
				}),
			};
		},
	};
}

test("resolvePublicOwner hides disabled, deleted, missing, or blank-name owners and never leaks email", () => {
	assert.deepEqual(app.resolvePublicOwner(undefined), { ownerName: null, ownerHidden: true });
	assert.deepEqual(app.resolvePublicOwner({ id: "u1", name: "   ", disabled: false, deletedAt: null }), { ownerName: null, ownerHidden: true });
	assert.deepEqual(app.resolvePublicOwner({ id: "u1", name: "Budi", disabled: true, deletedAt: null }), { ownerName: null, ownerHidden: true });
	assert.deepEqual(app.resolvePublicOwner({ id: "u1", name: "Budi", disabled: false, deletedAt: new Date() }), { ownerName: null, ownerHidden: true });
	assert.deepEqual(app.resolvePublicOwner({ id: "u1", name: "  Budi Santoso  ", disabled: false, deletedAt: null }), { ownerName: "Budi Santoso", ownerHidden: false });
});

test("buildPublicZipPaths keeps nested files and skips trashed or incomplete items", () => {
	const mk = (id, kind, name, parentId, extras = {}) => ({
		id,
		kind,
		name,
		parentId,
		trashedAt: null,
		uploadId: null,
		...extras,
	});
	const rows = [
		mk("f1", "folder", "docs", "root"),
		mk("f2", "folder", "trash-dir", "root", { trashedAt: new Date() }),
		mk("a", "file", "readme.txt", "root"),
		mk("b", "file", "spec.pdf", "f1"),
		mk("c", "file", "hidden.txt", "f2"),
		mk("d", "file", "deleted.txt", "f1", { trashedAt: new Date() }),
		mk("e", "file", "partial.bin", "f1", { uploadId: "up-1" }),
	];
	const paths = app.buildPublicZipPaths("root", rows).map((entry) => entry.path);
	assert.deepEqual(paths, ["readme.txt", "docs/spec.pdf"]);
});

test("formatPublicDate omits year for current year and includes year for older dates", () => {
	const now = new Date("2026-12-24T00:00:00Z");
	const sameYear = app.formatPublicDate("2026-06-02T12:00:00Z", "id", now);
	const prevYear = app.formatPublicDate("2025-05-28T12:00:00Z", "id", now);
	assert.match(sameYear, /2/);
	assert.doesNotMatch(sameYear, /2026/);
	assert.match(prevYear, /2025/);
});

test("GET /api/drive/public/[token] returns owner metadata, subfolder listing, ZIP stream, and 404 on missing", async (t) => {
	const now = Math.floor(Date.now() / 1000);
	const { env: dbEnv } = await newDatabase(
		t,
		`
		INSERT INTO users (id, email, password_hash, name, role, drive_enabled, disabled, created_at) VALUES
			('u-named', 'named@bontangtechnohub.com', 'h', 'Sera Team', 'user', 1, 0, ${now}),
			('u-blank', 'blank@bontangtechnohub.com', 'h', '', 'user', 1, 0, ${now});
		INSERT INTO drive_items (id, owner_id, parent_id, kind, name, size, content_type, r2_key, link_token, created_at, updated_at) VALUES
			('root', 'u-named', NULL, 'folder', 'Sera Apps', 0, '', NULL, 'tok-sera', ${now}, ${now}),
			('sub', 'u-named', 'root', 'folder', '01-brand', 0, '', NULL, NULL, ${now}, ${now}),
			('file1', 'u-named', 'root', 'file', 'notes.txt', 11, 'text/plain', 'drive/u-named/file1', NULL, ${now}, ${now}),
			('file2', 'u-blank', 'sub', 'file', 'guide.txt', 5, 'text/plain', 'drive/u-blank/file2', NULL, ${now}, ${now});
		`,
	);
	const objects = new Map([
		["drive/u-named/file1", new TextEncoder().encode("hello world")],
		["drive/u-blank/file2", new TextEncoder().encode("brand")],
	]);
	globalThis.__testPublicDriveEnv = { ...dbEnv, BUCKET: makeMemoryBucket(objects) };
	try {
		const listRes = await app.publicDriveGET(new Request("https://drive.bontangtechnohub.com/api/drive/public/tok-sera"), { params: Promise.resolve({ token: "tok-sera" }) });
		assert.equal(listRes.status, 200);
		const listing = await listRes.json();
		assert.equal(listing.item.ownerName, "Sera Team");
		assert.equal(listing.item.ownerHidden, false);
		assert.equal(listing.item.email, undefined);
		assert.equal(listing.items.length, 2);

		const subRes = await app.publicDriveGET(new Request("https://drive.bontangtechnohub.com/api/drive/public/tok-sera?item=sub"), { params: Promise.resolve({ token: "tok-sera" }) });
		const sub = await subRes.json();
		assert.equal(sub.path.length, 2);
		assert.equal(sub.items[0].ownerName, null);
		assert.equal(sub.items[0].ownerHidden, true);

		const zipRes = await app.publicDriveGET(new Request("https://drive.bontangtechnohub.com/api/drive/public/tok-sera?zip=1"), { params: Promise.resolve({ token: "tok-sera" }) });
		assert.equal(zipRes.status, 200);
		assert.equal(zipRes.headers.get("content-type"), "application/zip");
		assert.match(zipRes.headers.get("content-disposition") ?? "", /attachment; filename="Sera Apps\.zip"/);
		const buf = new Uint8Array(await zipRes.arrayBuffer());
		assert.equal(buf[0], 0x50);
		assert.equal(buf[1], 0x4b);
		const text = new TextDecoder().decode(buf);
		assert.match(text, /notes\.txt/);
		assert.match(text, /01-brand\/guide\.txt/);
		assert.match(text, /hello world/);

		const missRes = await app.publicDriveGET(new Request("https://drive.bontangtechnohub.com/api/drive/public/missing"), { params: Promise.resolve({ token: "missing" }) });
		assert.equal(missRes.status, 404);
	} finally {
		delete globalThis.__testPublicDriveEnv;
	}
});

test("public Drive modules obey <= 500 LoC per file and <= 20 LoC per function limits", () => {
	const files = [
		"src/lib/drive/public-utils.ts",
		"src/lib/drive/public-zip.ts",
		"src/app/api/drive/public/[token]/route.ts",
		"src/app/d/[token]/page.tsx",
		"src/app/d/[token]/public-drive-header.tsx",
		"src/app/d/[token]/public-drive-toolbar.tsx",
		"src/app/d/[token]/public-drive-owner.tsx",
		"src/app/d/[token]/public-drive-list.tsx",
		"src/app/d/[token]/public-drive-grid.tsx",
		"src/app/d/[token]/public-drive-preview.tsx",
		"src/app/d/[token]/public-drive-cta.tsx",
	];
	const fnDeclRe = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/;
	for (const rel of files) {
		const lines = readFileSync(join(ROOT, rel), "utf8").split("\n");
		assert.ok(lines.length <= 500, `${rel} has ${lines.length} lines (> 500 LoC limit)`);
		for (let i = 0; i < lines.length; i++) {
			const match = fnDeclRe.exec(lines[i].trim());
			if (!match) continue;
			let depth = 0;
			let started = false;
			let end = i;
			for (let j = i; j < lines.length; j++) {
				for (const ch of lines[j]) {
					if (ch === "{") { depth++; started = true; }
					else if (ch === "}") depth--;
				}
				if (started && depth === 0) { end = j; break; }
			}
			const span = end - i + 1;
			assert.ok(span <= 20, `${rel}:${i + 1} function ${match[1]} has ${span} lines (> 20 LoC limit)`);
		}
	}
});
