import { DRIVE_PART_BYTES, DRIVE_VERCEL_PART_BYTES } from "./utils";

/** Files above this switch to smaller parallel multipart chunks for speed and resilience. */
export const JUMBO_FILE_THRESHOLD_BYTES = 16 * 1024 * 1024;
/** Above 1 GiB, step part size up to 16 MiB to keep part counts low. */
export const ULTRA_JUMBO_THRESHOLD_BYTES = 1024 * 1024 * 1024;
/** Above 16 GiB, step part size up to 64 MiB to stay well under the 10,000-part cap. */
export const EXTREME_JUMBO_THRESHOLD_BYTES = 16 * 1024 * 1024 * 1024;
/** 8 MiB stays above the 5 MiB S3/R2 minimum while allowing smooth 4x HTTP/2 parallelism. */
export const DRIVE_JUMBO_PART_BYTES = 8 * 1024 * 1024;
export const DRIVE_ULTRA_JUMBO_PART_BYTES = 16 * 1024 * 1024;
export const DRIVE_MAX_CONCURRENCY = 4;
export const DRIVE_SLOW_CONCURRENCY = 2;

export function selectDrivePartBytes(size: number, isVercel: boolean): number {
	if (isVercel) return DRIVE_VERCEL_PART_BYTES;
	if (size <= JUMBO_FILE_THRESHOLD_BYTES) return DRIVE_PART_BYTES;
	if (size <= ULTRA_JUMBO_THRESHOLD_BYTES) return DRIVE_JUMBO_PART_BYTES;
	if (size <= EXTREME_JUMBO_THRESHOLD_BYTES) return DRIVE_ULTRA_JUMBO_PART_BYTES;
	return DRIVE_PART_BYTES;
}

export function selectUploadConcurrency(
	size: number,
	pendingParts: number,
	parallel: boolean,
	effectiveType?: string,
): number {
	if (!parallel || pendingParts <= 1) return 1;
	if (effectiveType === "2g" || effectiveType === "slow-2g") {
		return Math.min(DRIVE_SLOW_CONCURRENCY, pendingParts);
	}
	const cap = size >= JUMBO_FILE_THRESHOLD_BYTES ? DRIVE_MAX_CONCURRENCY : DRIVE_SLOW_CONCURRENCY;
	return Math.min(cap, pendingParts);
}
