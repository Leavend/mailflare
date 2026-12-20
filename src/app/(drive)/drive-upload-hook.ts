"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { DRIVE_MAX_FILE_BYTES, formatDriveSize } from "@/lib/drive/utils";
import { uploadDriveFile } from "./drive-upload";
import type { DriveUploadEntry, DriveUploadProgress } from "./drive-upload-types";

type RetainedFile = { file: File; folder: string | null };
type TranslateFn = (key: string, values?: Record<string, string | number>) => string;
type UseDriveUploadsArgs = { canWrite: boolean; folder: string | null; refresh: () => Promise<void> | void; t: TranslateFn };

function isActiveEntry(entry: DriveUploadEntry): boolean {
	return entry.status === "queued" || entry.status === "uploading" || entry.status === "finalizing";
}

function createQueuedEntry(id: string, file: File): DriveUploadEntry {
	return { id, name: file.name, size: file.size, loadedBytes: 0, percent: 0, speedBps: 0, etaSeconds: null, resumed: false, turbo: false, activeStreams: 1, status: "queued" };
}

function patchFromProgress(percent: number, resumed: boolean, detail?: DriveUploadProgress): Partial<DriveUploadEntry> {
	if (!detail) return { percent, resumed, status: "uploading" };
	return {
		percent: detail.percent,
		loadedBytes: detail.loadedBytes,
		speedBps: detail.speedBps,
		etaSeconds: detail.etaSeconds,
		resumed: detail.resumed,
		turbo: detail.activeStreams > 1,
		activeStreams: detail.activeStreams,
		status: detail.phase === "finalizing" ? "finalizing" : "uploading",
	};
}

function isAbortFailure(controller: AbortController, error: unknown): boolean {
	return controller.signal.aborted || (error instanceof Error && /cancelled/i.test(error.message));
}

function useBeforeUnloadGuard(active: boolean): void {
	useEffect(() => {
		if (!active) return;
		const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [active]);
}

function failurePatch(controller: AbortController, error: unknown, name: string, t: TranslateFn): Partial<DriveUploadEntry> {
	if (isAbortFailure(controller, error)) return { status: "cancelled", speedBps: 0, etaSeconds: null, activeStreams: 0 };
	const message = error instanceof Error && error.message ? error.message : t("drive.uploadFailed", { name });
	return { status: "failed", speedBps: 0, etaSeconds: null, activeStreams: 0, error: message };
}

async function runSingleUpload(id: string, item: RetainedFile, controllers: Map<string, AbortController>, patch: (id: string, u: Partial<DriveUploadEntry>) => void, t: TranslateFn): Promise<boolean> {
	const controller = new AbortController();
	controllers.set(id, controller);
	patch(id, { status: "uploading", error: undefined, speedBps: 0, etaSeconds: null });
	try {
		await uploadDriveFile(item.file, item.folder, (p, r, d) => patch(id, patchFromProgress(p, r, d)), controller.signal);
		patch(id, { status: "done", percent: 100, loadedBytes: item.file.size, speedBps: 0, etaSeconds: 0, activeStreams: 0 });
		return true;
	} catch (error) {
		patch(id, failurePatch(controller, error, item.file.name, t));
		return false;
	} finally {
		controllers.delete(id);
	}
}

function acceptFiles(files: File[], folder: string | null, seq: { current: number }, store: Map<string, RetainedFile>, t: TranslateFn) {
	return files.filter((file) => {
		if (file.size <= DRIVE_MAX_FILE_BYTES) return true;
		toast.error(t("drive.tooLarge", { name: file.name, size: formatDriveSize(DRIVE_MAX_FILE_BYTES) }));
		return false;
	}).map((file) => {
		const id = `upload-${(seq.current += 1)}`;
		const item = { file, folder };
		store.set(id, item);
		return { id, item };
	});
}

function useUploadActions(args: UseDriveUploadsArgs, controllers: Map<string, AbortController>, files: Map<string, RetainedFile>, seq: { current: number }, setUploads: React.Dispatch<React.SetStateAction<DriveUploadEntry[]>>) {
	const patch = useCallback((id: string, u: Partial<DriveUploadEntry>) => setUploads((l) => l.map((e) => (e.id === id ? { ...e, ...u } : e))), [setUploads]);
	const upload = useCallback(async (list: File[]) => {
		if (!args.canWrite || !list.length) return;
		const accepted = acceptFiles(list, args.folder, seq, files, args.t);
		if (!accepted.length) return;
		setUploads((cur) => [...cur, ...accepted.map(({ id, item }) => createQueuedEntry(id, item.file))]);
		let done = 0;
		for (const { id, item } of accepted) if (await runSingleUpload(id, item, controllers, patch, args.t)) done += 1;
		if (done) await args.refresh();
	}, [args, controllers, files, seq, patch, setUploads]);
	const cancelUpload = useCallback((id: string) => { controllers.get(id)?.abort(); patch(id, { status: "cancelled", speedBps: 0, etaSeconds: null, activeStreams: 0 }); }, [controllers, patch]);
	const retryUpload = useCallback(async (id: string) => { const item = files.get(id); if (item && await runSingleUpload(id, item, controllers, patch, args.t)) await args.refresh(); }, [args, controllers, files, patch]);
	const closeUploads = useCallback(() => setUploads((list) => list.filter(isActiveEntry)), [setUploads]);
	return { upload, cancelUpload, retryUpload, closeUploads };
}

export function useDriveUploads(args: UseDriveUploadsArgs) {
	const [uploads, setUploads] = useState<DriveUploadEntry[]>([]);
	const seqRef = useRef(0);
	const controllersRef = useRef(new Map<string, AbortController>());
	const filesRef = useRef(new Map<string, RetainedFile>());
	useBeforeUnloadGuard(uploads.some((e) => e.status === "uploading" || e.status === "finalizing"));
	const actions = useUploadActions(args, controllersRef.current, filesRef.current, seqRef, setUploads);
	return { uploads, ...actions };
}
