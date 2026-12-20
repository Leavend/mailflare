export type DriveUploadStatus = "queued" | "uploading" | "finalizing" | "done" | "failed" | "cancelled";

export type DriveUploadProgress = {
	percent: number;
	loadedBytes: number;
	totalBytes: number;
	speedBps: number;
	etaSeconds: number | null;
	phase: "uploading" | "finalizing";
	resumed: boolean;
	activeStreams: number;
	partSize: number;
};

export type DriveUploadEntry = {
	id: string;
	name: string;
	size: number;
	loadedBytes: number;
	percent: number;
	speedBps: number;
	etaSeconds: number | null;
	resumed: boolean;
	turbo: boolean;
	activeStreams: number;
	status: DriveUploadStatus;
	error?: string;
};
