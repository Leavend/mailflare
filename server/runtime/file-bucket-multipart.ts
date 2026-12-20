import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readFile, rename, rm, stat, writeFile, type FileHandle } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export type MultipartHttpMeta = {
	contentType?: string;
	contentDisposition?: string;
	cacheControl?: string;
};

export type MultipartMeta = {
	httpMetadata?: MultipartHttpMeta;
	customMetadata?: Record<string, string>;
};

export type MultipartCompleted = {
	size: number;
	meta: {
		httpMetadata?: MultipartHttpMeta;
		customMetadata?: Record<string, string>;
		size: number;
		uploaded: string;
		etag: string;
	};
};

type PartValue = ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob;
const STREAM_HWM = 1024 * 1024;
const STAGED_FILE = "staged.bin";

function parsePositiveInt(raw: string | undefined): number | null {
	if (!raw || !/^\d+$/.test(raw)) return null;
	const n = Number(raw);
	return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function parseNonNegativeInt(raw: string | undefined): number | null {
	if (!raw || !/^\d+$/.test(raw)) return null;
	const n = Number(raw);
	return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

async function readMultipartMeta(directory: string): Promise<MultipartMeta> {
	const raw = JSON.parse(await readFile(join(directory, "meta.json"), "utf8")) as Record<string, unknown>;
	if ("httpMetadata" in raw || "customMetadata" in raw) return raw as MultipartMeta;
	return { httpMetadata: raw as MultipartHttpMeta };
}

async function toReadableBuffer(value: PartValue): Promise<Readable> {
	if (value instanceof ReadableStream) return Readable.fromWeb(value as never);
	if (value instanceof Blob) return Readable.from(Buffer.from(await value.arrayBuffer()));
	if (typeof value === "string") return Readable.from(Buffer.from(value));
	if (value instanceof ArrayBuffer) return Readable.from(Buffer.from(value));
	return Readable.from(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
}

async function openStagedHandle(stagedPath: string): Promise<FileHandle> {
	try {
		return await open(stagedPath, "r+");
	} catch {
		return open(stagedPath, "w+");
	}
}

async function writeChunkAtOffset(handle: FileHandle, buf: Buffer, cursor: number): Promise<number> {
	let off = 0;
	while (off < buf.byteLength) {
		const { bytesWritten } = await handle.write(buf, off, buf.byteLength - off, cursor + off);
		off += bytesWritten;
	}
	return cursor + off;
}

async function writePartDirect(stagedPath: string, value: PartValue, offset: number): Promise<number> {
	const handle = await openStagedHandle(stagedPath);
	try {
		const source = await toReadableBuffer(value);
		let cursor = offset;
		for await (const chunk of source) {
			const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
			cursor = await writeChunkAtOffset(handle, buf, cursor);
		}
		return cursor - offset;
	} finally {
		await handle.close();
	}
}

async function writePartLegacy(partFile: string, value: PartValue): Promise<number> {
	const source = await toReadableBuffer(value);
	await pipeline(source, createWriteStream(partFile, { highWaterMark: STREAM_HWM }));
	const { size } = await stat(partFile);
	return size;
}

async function concatPartsLegacy(partPath: (n: number) => string, parts: { partNumber: number }[], finalPath: string): Promise<void> {
	if (parts.length === 1) {
		await rename(partPath(parts[0].partNumber), finalPath);
		return;
	}
	const out = createWriteStream(finalPath, { highWaterMark: STREAM_HWM });
	try {
		for (const part of [...parts].sort((a, b) => a.partNumber - b.partNumber)) {
			await pipeline(createReadStream(partPath(part.partNumber), { highWaterMark: STREAM_HWM }), out, { end: false });
		}
	} finally {
		out.end();
	}
	await new Promise<void>((done, fail) => { out.once("close", done); out.once("error", fail); });
}

export async function initMultipartDirectory(directory: string, options?: MultipartMeta): Promise<void> {
	await mkdir(directory, { recursive: true });
	const stored: MultipartMeta = { httpMetadata: options?.httpMetadata ?? {}, customMetadata: options?.customMetadata };
	await writeFile(join(directory, "meta.json"), JSON.stringify(stored));
	const partSize = parsePositiveInt(options?.customMetadata?.partSize);
	if (!partSize) return;
	const handle = await open(join(directory, STAGED_FILE), "w+");
	try {
		const totalSize = parseNonNegativeInt(options?.customMetadata?.totalSize);
		if (totalSize !== null) await handle.truncate(totalSize);
	} finally {
		await handle.close();
	}
}

async function uploadMultipartPart(directory: string, partNumber: number, value: PartValue) {
	if (!Number.isInteger(partNumber) || partNumber < 1) throw new Error("Invalid part number");
	const stored = await readMultipartMeta(directory);
	const partSize = parsePositiveInt(stored.customMetadata?.partSize);
	const written = partSize
		? await writePartDirect(join(directory, STAGED_FILE), value, (partNumber - 1) * partSize)
		: await writePartLegacy(join(directory, `part-${partNumber}`), value);
	return { partNumber, etag: `${partNumber}-${written.toString(16)}` };
}

async function finalizeMultipartUpload(directory: string, finalPath: string, parts: { partNumber: number; etag: string }[]): Promise<MultipartCompleted> {
	const stored = await readMultipartMeta(directory);
	const partSize = parsePositiveInt(stored.customMetadata?.partSize);
	await mkdir(dirname(finalPath), { recursive: true });
	if (partSize) {
		await rename(join(directory, STAGED_FILE), finalPath);
	} else {
		await concatPartsLegacy((n) => join(directory, `part-${n}`), parts, finalPath);
	}
	const { size } = await stat(finalPath);
	const meta = { httpMetadata: stored.httpMetadata, customMetadata: stored.customMetadata, size, uploaded: new Date().toISOString(), etag: `${Date.now().toString(16)}-${size.toString(16)}` };
	await writeFile(`${finalPath}.meta.json`, JSON.stringify(meta));
	await rm(directory, { recursive: true, force: true });
	return { size, meta };
}

export function createMultipartHandle(directory: string, key: string, uploadId: string, resolveFinalPath: () => string) {
	return {
		key,
		uploadId,
		uploadPart: (partNumber: number, value: PartValue) => uploadMultipartPart(directory, partNumber, value),
		abort: async () => { await rm(directory, { recursive: true, force: true }); },
		complete: async (parts: { partNumber: number; etag: string }[]) => finalizeMultipartUpload(directory, resolveFinalPath(), parts),
	};
}
