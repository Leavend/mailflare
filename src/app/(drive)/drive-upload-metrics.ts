import type { DriveUploadProgress } from "./drive-upload-types";

const EWMA_ALPHA = 0.25;
const MIN_SAMPLE_MS = 200;
const ETA_WARMUP_MS = 1000;
const ETA_WARMUP_RATIO = 0.25;

type MetricsState = {
	totalBytes: number;
	initialBytes: number;
	completedBytes: number;
	peakBytes: number;
	startTime: number;
	lastSampleTime: number;
	lastSampleBytes: number;
	speedBps: number;
	inFlight: Map<number, number>;
};

function currentTotal(state: MetricsState): number {
	let active = 0;
	for (const loaded of state.inFlight.values()) active += loaded;
	const raw = Math.min(state.totalBytes, state.completedBytes + active);
	state.peakBytes = Math.max(state.peakBytes, raw);
	return state.peakBytes;
}

function updateEwma(state: MetricsState, loaded: number, ts: number): void {
	const elapsedMs = ts - state.lastSampleTime;
	if (elapsedMs < MIN_SAMPLE_MS) return;
	const deltaBytes = loaded - state.lastSampleBytes;
	if (deltaBytes > 0) {
		const instant = (deltaBytes * 1000) / elapsedMs;
		state.speedBps = state.speedBps > 0
			? EWMA_ALPHA * instant + (1 - EWMA_ALPHA) * state.speedBps
			: instant;
	}
	state.lastSampleTime = ts;
	state.lastSampleBytes = loaded;
}

function computeEta(state: MetricsState, loaded: number, ts: number): number | null {
	if (state.totalBytes <= 0 || loaded >= state.totalBytes) return 0;
	const elapsed = ts - state.startTime;
	const progress = state.totalBytes > 0 ? loaded / state.totalBytes : 0;
	if (elapsed < ETA_WARMUP_MS && progress < ETA_WARMUP_RATIO) return null;
	if (state.speedBps <= 1) return null;
	return Math.max(0, Math.ceil((state.totalBytes - loaded) / state.speedBps));
}

function buildSnapshot(state: MetricsState, ts: number, phase: "uploading" | "finalizing", resumed: boolean, activeStreams: number, partSize: number): DriveUploadProgress {
	const loaded = currentTotal(state);
	updateEwma(state, loaded, ts);
	const rawPercent = state.totalBytes ? Math.floor((loaded / state.totalBytes) * 100) : 99;
	const percent = phase === "finalizing" ? 99 : Math.min(99, rawPercent);
	return { percent, loadedBytes: loaded, totalBytes: state.totalBytes, speedBps: state.speedBps, etaSeconds: phase === "finalizing" ? null : computeEta(state, loaded, ts), phase, resumed, activeStreams, partSize };
}

export function createUploadMetricsTracker(totalBytes: number, initialBytes = 0, now: () => number = () => Date.now()) {
	const start = now();
	const state: MetricsState = {
		totalBytes, initialBytes, completedBytes: initialBytes, peakBytes: initialBytes,
		startTime: start, lastSampleTime: start, lastSampleBytes: initialBytes, speedBps: 0, inFlight: new Map(),
	};
	return {
		setPartLoaded: (part: number, loaded: number) => { state.inFlight.set(part, Math.max(0, loaded)); },
		completePart: (part: number, partBytes: number) => { state.inFlight.delete(part); state.completedBytes += partBytes; },
		resetPart: (part: number) => { state.inFlight.delete(part); },
		snapshot: (phase: "uploading" | "finalizing", resumed: boolean, activeStreams: number, partSize: number) =>
			buildSnapshot(state, now(), phase, resumed, activeStreams, partSize),
	};
}

export function formatUploadSpeed(bytesPerSec: number): string {
	if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "";
	if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
	if (bytesPerSec < 1024 * 1024) return `${Math.round(bytesPerSec / 1024)} KB/s`;
	const mb = bytesPerSec / (1024 * 1024);
	return `${mb >= 10 ? mb.toFixed(1) : mb.toFixed(2)} MB/s`;
}

export function formatUploadEta(seconds: number | null): string | null {
	if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
	if (seconds < 1) return "< 1s";
	if (seconds < 60) return `${Math.round(seconds)}s`;
	const mins = Math.floor(seconds / 60);
	if (mins < 60) {
		const secs = Math.round(seconds % 60);
		return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
	}
	const hrs = Math.floor(mins / 60);
	return `${hrs}h ${String(mins % 60).padStart(2, "0")}m`;
}
