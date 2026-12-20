import { authFetch, getAuthHeaders } from "@/lib/auth/client";
import { selectUploadConcurrency } from "@/lib/drive/upload-tuning";
import { parseRetryAfter, sleepFor } from "@/lib/import/takeout-calendar-utils";
import { needsDirectUpload, prepareUpload } from "@/lib/uploads/client";
import { createUploadMetricsTracker } from "./drive-upload-metrics";
import type { DriveUploadProgress } from "./drive-upload-types";

/** Tries for one request (starting, one part, completing). */
const TRIES = 5;
const BACKOFF_MS = 1000;
const PROGRESS_THROTTLE_MS = 120;

/** A refused upload; `status` lets callers tell "storage is full" (413) from other failures. */
export class DriveUploadError extends Error {
	status: number;
	/** The server's Retry-After, in milliseconds. */
	retryAfterMs?: number;
	constructor(message: string, status: number, retryAfterMs?: number) {
		super(message);
		this.status = status;
		this.retryAfterMs = retryAfterMs;
	}
}

async function readError(response: Response): Promise<Error> {
	const data = await response.json().catch(() => null) as { error?: string } | null;
	return new DriveUploadError(data?.error ?? `Upload failed (${response.status})`, response.status);
}

/** An answer worth asking again for: the server is busy or failing. Anything else (a 4xx) would come back the same. */
const transient = (status: number) => status >= 500 || status === 429;
const cancelledError = () => new Error("Upload cancelled");

export type DriveUploadOptions = {
	sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
	concurrency?: number;
	now?: () => number;
};

type UploadProgressFn = (percent: number, resumed: boolean, detail?: DriveUploadProgress) => void;
type UploadSession = { id: string; partSize: number; parts: number; uploaded?: number[]; resumed?: boolean; complete?: boolean };

/** Sends a request again after a 5xx, a 429 or a network error, up to 5 tries. */
async function sendWithRetry(send: () => Promise<Response>, sleep: NonNullable<DriveUploadOptions["sleep"]>, signal?: AbortSignal): Promise<Response> {
	for (let attempt = 1; ; attempt += 1) {
		let wait = BACKOFF_MS * 2 ** (attempt - 1);
		try {
			const response = await send();
			if (!transient(response.status) || attempt >= TRIES) return response;
			wait = parseRetryAfter(response.headers.get("Retry-After")) ?? wait;
		} catch (error) {
			if (attempt >= TRIES || signal?.aborted) throw error;
		}
		await sleep(wait, signal);
		if (signal?.aborted) throw cancelledError();
	}
}

async function putPart(url: string, chunk: Blob, onBytes: (loaded: number) => void, signal?: AbortSignal): Promise<void> {
	if (!needsDirectUpload(chunk)) return sendPart(url, chunk, {}, onBytes, signal);
	const upload = await prepareUpload(chunk, { onProgress: onBytes, signal });
	return sendPart(url, upload.body, upload.headers, () => {}, signal);
}

function parseXhrError(request: XMLHttpRequest): DriveUploadError {
	let msg: string | undefined;
	try { msg = (JSON.parse(request.responseText) as { error?: string }).error; } catch { /* not JSON */ }
	return new DriveUploadError(msg ?? `Upload failed (${request.status})`, request.status, parseRetryAfter(request.getResponseHeader("Retry-After")));
}

function sendPart(url: string, chunk: Blob | undefined, extraHeaders: Record<string, string>, onBytes: (loaded: number) => void, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		const request = new XMLHttpRequest();
		const abort = () => request.abort();
		const cleanup = () => signal?.removeEventListener("abort", abort);
		signal?.addEventListener("abort", abort, { once: true });
		request.open("PUT", url);
		getAuthHeaders(chunk ? { "Content-Type": "application/octet-stream" } : extraHeaders).forEach((v, k) => request.setRequestHeader(k, v));
		request.upload.onprogress = (event) => { if (event.lengthComputable) onBytes(event.loaded); };
		request.onload = () => { cleanup(); if (request.status >= 200 && request.status < 300) resolve(); else reject(parseXhrError(request)); };
		request.onerror = () => { cleanup(); reject(new Error("Upload failed: network error")); };
		request.onabort = () => { cleanup(); reject(cancelledError()); };
		request.send(chunk ?? null);
	});
}

function readNetworkType(): string | undefined {
	const nav = typeof navigator !== "undefined" ? (navigator as unknown as { connection?: { effectiveType?: string } }) : undefined;
	return nav?.connection?.effectiveType;
}

function linkAbortController(parent?: AbortSignal): { controller: AbortController; detach: () => void } {
	const controller = new AbortController();
	const onAbort = () => controller.abort();
	if (parent?.aborted) controller.abort();
	else parent?.addEventListener("abort", onAbort, { once: true });
	return { controller, detach: () => parent?.removeEventListener("abort", onAbort) };
}

async function uploadOnePartWithRetry(
	url: string,
	chunk: Blob,
	sleep: NonNullable<DriveUploadOptions["sleep"]>,
	onBytes: (loaded: number) => void,
	onReset: () => void,
	signal: AbortSignal,
): Promise<void> {
	for (let attempt = 1; ; attempt += 1) {
		try {
			await putPart(url, chunk, onBytes, signal);
			return;
		} catch (error) {
			const status = (error as Partial<DriveUploadError>).status;
			if (attempt >= TRIES || signal.aborted || (status !== undefined && !transient(status))) throw error;
			onReset();
			await sleep((error as Partial<DriveUploadError>).retryAfterMs ?? BACKOFF_MS * 2 ** (attempt - 1), signal);
		}
	}
}

type Tracker = ReturnType<typeof createUploadMetricsTracker>;
type EmitFn = (phase: "uploading" | "finalizing", force?: boolean) => void;
type PoolCtx = { source: DriveUploadSource; session: UploadSession; sleep: NonNullable<DriveUploadOptions["sleep"]>; tracker: Tracker; emit: EmitFn; signal: AbortSignal };

function createThrottledEmitter(tracker: Tracker, resumed: boolean, streams: number, partSize: number, now: () => number, onProgress: UploadProgressFn): EmitFn {
	let lastEmit = 0;
	return (phase, force = false) => {
		const ts = now();
		if (!force && ts - lastEmit < PROGRESS_THROTTLE_MS) return;
		lastEmit = ts;
		const snap = tracker.snapshot(phase, resumed, streams, partSize);
		onProgress(snap.percent, resumed, snap);
	};
}

function sumStoredBytes(stored: Set<number>, partSize: number, totalSize: number): number {
	return [...stored].reduce((sum, part) => sum + Math.max(0, Math.min(partSize, totalSize - (part - 1) * partSize)), 0);
}

async function runPartPool(source: DriveUploadSource, session: UploadSession, stored: Set<number>, onProgress: UploadProgressFn, signal: AbortSignal | undefined, options: DriveUploadOptions) {
	const sleep = options.sleep ?? sleepFor;
	const now = options.now ?? (() => Date.now());
	const tracker = createUploadMetricsTracker(source.size, sumStoredBytes(stored, session.partSize, source.size), now);
	const pending = Array.from({ length: session.parts }, (_, i) => i).filter((i) => !stored.has(i + 1));
	const streams = options.concurrency ?? selectUploadConcurrency(source.size, pending.length, !!source.parallel, readNetworkType());
	const emit = createThrottledEmitter(tracker, !!session.resumed, streams, session.partSize, now, onProgress);
	emit("uploading", true);
	await executeWorkers(pending, streams, { source, session, sleep, tracker, emit }, signal);
	emit("finalizing", true);
}

async function runWorkerStep(index: number, ctx: PoolCtx): Promise<void> {
	const partNo = index + 1;
	const chunk = await ctx.source.readPart(index, ctx.session.partSize);
	await uploadOnePartWithRetry(
		`/api/drive/upload/${ctx.session.id}?part=${partNo}`,
		chunk,
		ctx.sleep,
		(loaded) => { ctx.tracker.setPartLoaded(partNo, loaded); ctx.emit("uploading"); },
		() => ctx.tracker.resetPart(partNo),
		ctx.signal,
	);
	ctx.tracker.completePart(partNo, chunk.size);
	ctx.emit("uploading", true);
}

async function executeWorkers(pending: number[], streams: number, base: Omit<PoolCtx, "signal">, parentSignal: AbortSignal | undefined): Promise<void> {
	const { controller, detach } = linkAbortController(parentSignal);
	const ctx: PoolCtx = { ...base, signal: controller.signal };
	let cursor = 0;
	const worker = async () => {
		while (cursor < pending.length) {
			if (controller.signal.aborted) throw cancelledError();
			await runWorkerStep(pending[cursor++], ctx);
		}
	};
	try {
		await Promise.all(Array.from({ length: Math.max(1, streams) }, worker));
	} catch (error) {
		controller.abort();
		throw error;
	} finally {
		detach();
	}
}

async function startUploadSession(source: DriveUploadSource, parentId: string | null, sleep: NonNullable<DriveUploadOptions["sleep"]>, signal?: AbortSignal): Promise<UploadSession> {
	const body = JSON.stringify({ name: source.name, size: source.size, contentType: source.type || "application/octet-stream", parentId, fingerprint: source.fingerprint });
	const start = await sendWithRetry(() => authFetch("/api/drive/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal }), sleep, signal);
	if (!start.ok) throw await readError(start);
	return (await start.json()) as UploadSession;
}

async function finishUploadSession(id: string, sleep: NonNullable<DriveUploadOptions["sleep"]>, signal?: AbortSignal): Promise<void> {
	const finish = await sendWithRetry(() => authFetch(`/api/drive/upload/${id}`, { method: "POST", signal }), sleep, signal);
	if (!finish.ok) throw await readError(finish);
}

/** Where an upload's bytes come from: a picked File, or an entry read out of a zip. */
export type DriveUploadSource = {
	name: string;
	size: number;
	type: string;
	fingerprint: string;
	/** True when readPart supports concurrent out-of-order slicing (File). Sequential streams leave it false. */
	parallel?: boolean;
	readPart(index: number, partSize: number): Promise<Blob>;
	verify?(): Promise<void>;
};

export async function uploadDriveSource(source: DriveUploadSource, parentId: string | null, onProgress: UploadProgressFn, signal?: AbortSignal, options: DriveUploadOptions = {}): Promise<void> {
	const sleep = options.sleep ?? sleepFor;
	if (signal?.aborted) throw cancelledError();
	const session = await startUploadSession(source, parentId, sleep, signal);
	if (session.complete) return;
	await runPartPool(source, session, new Set(session.uploaded ?? []), onProgress, signal, options);
	if (source.verify) {
		try { await source.verify(); }
		catch (error) {
			await authFetch(`/api/drive/upload/${session.id}`, { method: "DELETE" }).catch(() => undefined);
			throw error;
		}
	}
	await finishUploadSession(session.id, sleep, signal);
}

/** Uploads a picked file with parallel chunk slicing; its modified time identifies it on resume. */
export function uploadDriveFile(file: File, parentId: string | null, onProgress: UploadProgressFn, signal?: AbortSignal, options?: DriveUploadOptions): Promise<void> {
	const source: DriveUploadSource = {
		name: file.name, size: file.size, type: file.type, fingerprint: String(file.lastModified), parallel: true,
		readPart: async (index, partSize) => file.slice(index * partSize, (index + 1) * partSize),
	};
	return uploadDriveSource(source, parentId, onProgress, signal, options);
}
