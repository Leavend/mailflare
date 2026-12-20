import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import ts from "typescript";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = mkdtempSync(join(tmpdir(), "mailflare-jumbo-qa-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const stubAuthClient = {
	name: "stub-auth-client",
	setup(b) {
		b.onResolve({ filter: /^@\/lib\/auth\/client$/ }, () => ({ path: "stub", namespace: "stub" }));
		b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
			contents: "export const authFetch = (...args) => globalThis.__authFetch(...args); export const getAuthHeaders = (h) => new Headers(h);",
			loader: "js",
		}));
	},
};

await build({
	entryPoints: {
		tuning: join(root, "src/lib/drive/upload-tuning.ts"),
		metrics: join(root, "src/app/(drive)/drive-upload-metrics.ts"),
		upload: join(root, "src/app/(drive)/drive-upload.ts"),
		bucket: join(root, "server/runtime/file-bucket.ts"),
	},
	outdir: dir, outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", format: "esm", logLevel: "silent",
	alias: { "@": join(root, "src") }, plugins: [stubAuthClient],
});

const tuning = await import(pathToFileURL(join(dir, "tuning.mjs")).href);
const metrics = await import(pathToFileURL(join(dir, "metrics.mjs")).href);
const uploadMod = await import(pathToFileURL(join(dir, "upload.mjs")).href);
const { openFileBucket } = await import(pathToFileURL(join(dir, "bucket.mjs")).href);

const MiB = 1024 * 1024;

let xhrPlan;
let authHandler;
beforeEach(() => {
	xhrPlan = { inFlight: 0, peak: 0, sent: [], failOncePart: null, hold: false, resolvers: [] };
	authHandler = () => new Response("{}", { status: 200 });
	globalThis.__authFetch = async (url, init = {}) => authHandler(url, init);
	globalThis.XMLHttpRequest = class {
		upload = {};
		status = 200;
		responseText = "{}";
		open(method, url) { this.url = url; this.part = Number(new URL(url, "http://x").searchParams.get("part")); }
		setRequestHeader() {}
		getResponseHeader() { return null; }
		abort() { this.aborted = true; this.onabort?.(); }
		send(chunk) {
			xhrPlan.inFlight += 1;
			xhrPlan.peak = Math.max(xhrPlan.peak, xhrPlan.inFlight);
			xhrPlan.sent.push({ part: this.part, size: chunk?.size ?? 0 });
			const finish = () => {
				xhrPlan.inFlight -= 1;
				if (this.aborted) return;
				this.upload.onprogress?.({ lengthComputable: true, loaded: chunk?.size ?? 0, total: chunk?.size ?? 0 });
				if (xhrPlan.failOncePart === this.part) {
					xhrPlan.failOncePart = null;
					this.status = 503;
					this.responseText = JSON.stringify({ error: "busy" });
				}
				this.onload?.();
			};
			if (xhrPlan.hold) xhrPlan.resolvers.push(finish);
			else setTimeout(finish, 12);
		}
	};
});

test("adaptive part sizing and concurrency select optimal parameters", () => {
	assert.equal(tuning.selectDrivePartBytes(5 * MiB, false), 64 * MiB);
	assert.equal(tuning.selectDrivePartBytes(200 * MiB, false), 8 * MiB);
	assert.equal(tuning.selectDrivePartBytes(2 * 1024 * MiB, false), 16 * MiB);
	assert.equal(tuning.selectDrivePartBytes(20 * 1024 * MiB, false), 64 * MiB);
	assert.equal(tuning.selectDrivePartBytes(200 * MiB, true), 16 * MiB);
	assert.equal(tuning.selectUploadConcurrency(200 * MiB, 25, true, "4g"), 4);
	assert.equal(tuning.selectUploadConcurrency(200 * MiB, 25, true, "2g"), 2);
	assert.equal(tuning.selectUploadConcurrency(200 * MiB, 25, false, "4g"), 1);
	assert.equal(tuning.selectUploadConcurrency(10 * MiB, 2, true, "4g"), 2);
	assert.equal(tuning.selectUploadConcurrency(200 * MiB, 1, true, "4g"), 1);
});

test("EWMA metrics tracker warms up honestly, converges, and handles retry reset monotonically", () => {
	let clock = 0;
	const tracker = metrics.createUploadMetricsTracker(100 * MiB, 0, () => clock);
	tracker.setPartLoaded(1, 2 * MiB);
	const early = tracker.snapshot("uploading", false, 4, 8 * MiB);
	assert.equal(early.etaSeconds, null);

	clock = 1000;
	tracker.setPartLoaded(1, 10 * MiB);
	const s1 = tracker.snapshot("uploading", false, 4, 8 * MiB);
	assert.ok(s1.speedBps > 9 * MiB && s1.speedBps < 11 * MiB);
	assert.equal(s1.etaSeconds, 9);

	// Retrying part 1 must not move displayed loadedBytes backwards.
	tracker.resetPart(1);
	clock = 1500;
	const s2 = tracker.snapshot("uploading", false, 4, 8 * MiB);
	assert.equal(s2.loadedBytes, 10 * MiB);

	// Slowdown adapts smoothly via EWMA rather than snapping instantaneously.
	tracker.completePart(1, 10 * MiB);
	clock = 2500;
	tracker.setPartLoaded(2, 2 * MiB);
	const s3 = tracker.snapshot("uploading", false, 4, 8 * MiB);
	assert.ok(s3.speedBps < s1.speedBps && s3.speedBps > 2 * MiB);

	// Finalizing holds progress at 99% and clears ETA.
	const fin = tracker.snapshot("finalizing", false, 4, 8 * MiB);
	assert.equal(fin.percent, 99);
	assert.equal(fin.etaSeconds, null);
	assert.equal(metrics.formatUploadSpeed(12.4 * MiB), "12.4 MB/s");
	assert.equal(metrics.formatUploadEta(75), "1m 15s");
	assert.equal(metrics.formatUploadEta(0.4), "< 1s");
	assert.equal(metrics.formatUploadEta(null), null);
});

test("uploadDriveFile runs 4 parallel HTTP/2 streams, retries only the failed part, and emits finalizing", async () => {
	const json = (d) => new Response(JSON.stringify(d), { status: 200 });
	authHandler = (url, init) => (url === "/api/drive/upload" && init.method === "POST" ? json({ id: "drv_p", partSize: 8 * MiB, parts: 8, uploaded: [] }) : json({ item: {} }));
	xhrPlan.failOncePart = 3;
	const phases = [];
	const file = new File([new Uint8Array(100)], "jumbo.dmg", { type: "application/octet-stream", lastModified: 42 });
	Object.defineProperty(file, "size", { value: 64 * MiB });
	file.slice = (start, end) => new Blob([new Uint8Array(Math.min(1024, end - start))]);
	await uploadMod.uploadDriveFile(file, null, (_p, _r, d) => { if (d) phases.push(d); }, undefined, { sleep: async () => {} });
	assert.equal(xhrPlan.peak, 4);
	assert.equal(xhrPlan.sent.length, 9);
	assert.equal(xhrPlan.sent.filter((s) => s.part === 3).length, 2);
	assert.equal(phases.at(-1)?.phase, "finalizing");
	assert.equal(phases.at(-1)?.percent, 99);
});

test("aborting a parallel jumbo upload cancels active sibling XHRs without deleting stored parts", async () => {
	const deletes = [];
	const json = (d) => new Response(JSON.stringify(d), { status: 200 });
	authHandler = (url, init) => {
		if (init.method === "DELETE") deletes.push(url);
		return url === "/api/drive/upload" ? json({ id: "drv_a", partSize: 8 * MiB, parts: 6, uploaded: [] }) : json({ ok: true });
	};
	xhrPlan.hold = true;
	const ctrl = new AbortController();
	const file = new File([new Uint8Array(64)], "big.bin", { lastModified: 7 });
	Object.defineProperty(file, "size", { value: 48 * MiB });
	file.slice = () => new Blob([new Uint8Array(16)]);
	const task = uploadMod.uploadDriveFile(file, null, () => {}, ctrl.signal);
	await new Promise((r) => setTimeout(r, 20));
	assert.equal(xhrPlan.inFlight, 4);
	ctrl.abort();
	await assert.rejects(task, /cancelled/i);
	assert.equal(deletes.length, 0);
});

test("FileBucket direct-offset pwrite supports out-of-order parallel writes, retry overwrite, and O(1) complete", async () => {
	const bucketRoot = mkdtempSync(join(tmpdir(), "mailflare-bucket-pwrite-"));
	try {
		const bucket = openFileBucket(bucketRoot);
		const partSize = 64 * 1024;
		const count = 8;
		const full = Buffer.alloc(partSize * count);
		for (let i = 0; i < full.length; i += 1) full[i] = (i * 31 + 7) & 0xff;
		const upload = await bucket.createMultipartUpload("drive/u/jumbo", {
			httpMetadata: { contentType: "application/octet-stream" },
			customMetadata: { partSize: String(partSize), totalSize: String(full.length) },
		});
		const order = [6, 2, 8, 4, 1, 7, 3, 5];
		const parts = await Promise.all(order.map(async (p) => {
			const slice = full.subarray((p - 1) * partSize, p * partSize);
			const res = await upload.uploadPart(p, new ReadableStream({ start(c) { c.enqueue(slice.subarray(0, 16384)); c.enqueue(slice.subarray(16384)); c.close(); } }));
			return res;
		}));
		// Simulate retry overwriting part 3 with identical bytes.
		await upload.uploadPart(3, full.subarray(2 * partSize, 3 * partSize));
		const completed = await upload.complete(parts);
		assert.equal(completed.size, full.length);
		const stored = Buffer.from(await (await bucket.get("drive/u/jumbo")).arrayBuffer());
		assert.equal(createHash("sha256").update(stored).digest("hex"), createHash("sha256").update(full).digest("hex"));
		assert.equal(existsSync(join(bucketRoot, ".multipart", upload.uploadId)), false);
	} finally {
		rmSync(bucketRoot, { recursive: true, force: true });
	}
});

test("FileBucket legacy multipart fallback without partSize still assembles properly", async () => {
	const bucketRoot = mkdtempSync(join(tmpdir(), "mailflare-bucket-legacy-"));
	try {
		const bucket = openFileBucket(bucketRoot);
		const upload = await bucket.createMultipartUpload("drive/u/legacy", { httpMetadata: { contentType: "text/plain" } });
		const p1 = await upload.uploadPart(1, "hello ");
		const p2 = await upload.uploadPart(2, "world");
		await upload.complete([p2, p1]);
		assert.equal(await (await bucket.get("drive/u/legacy")).text(), "hello world");
	} finally {
		rmSync(bucketRoot, { recursive: true, force: true });
	}
});

test("DriveUploadPanel and CSS follow GPU motion, a11y, and reduced-motion UX principles", () => {
	const panel = readFileSync(join(root, "src/app/(drive)/drive-upload-panel.tsx"), "utf8");
	const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
	assert.match(panel, /scaleX\(/);
	assert.doesNotMatch(panel, /transition-\[width\]/);
	assert.match(panel, /tabular-nums/);
	assert.match(panel, /role="progressbar"/);
	assert.match(panel, /aria-valuetext=/);
	assert.match(panel, /aria-live="polite"/);
	assert.match(panel, /active:scale-\[0\.97\]/);
	assert.match(css, /\.drive-upload-shimmer/);
	assert.match(css, /prefers-reduced-motion:\s*reduce[\s\S]*\.drive-upload-shimmer/);
});

test("all new and refactored Drive upload modules obey <= 500 LoC/file and <= 20 LoC/function", () => {
	const files = [
		"src/lib/drive/upload-tuning.ts",
		"src/app/(drive)/drive-upload-metrics.ts",
		"src/app/(drive)/drive-upload.ts",
		"src/app/(drive)/drive-upload-hook.ts",
		"src/app/(drive)/drive-upload-panel.tsx",
		"server/runtime/file-bucket-multipart.ts",
	];
	for (const rel of files) {
		const src = readFileSync(join(root, rel), "utf8");
		assert.ok(src.split("\n").length <= 500, `${rel} exceeds 500 LoC`);
		const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
		for (const stmt of sf.statements) {
			if (ts.isFunctionDeclaration(stmt) && stmt.body) {
				const s = sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1;
				const e = sf.getLineAndCharacterOfPosition(stmt.getEnd()).line + 1;
				assert.ok(e - s + 1 <= 20, `${rel}:${stmt.name?.text} spans ${e - s + 1} lines (> 20)`);
			}
		}
	}
});
