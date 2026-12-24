import { getDb } from "@/db";
import { createZipStream } from "@/lib/zip";
import type { ZipEntrySource } from "@/lib/zip";
import { collectDriveDescendants } from "./access";
import { buildPublicZipPaths } from "./public-utils";
import type { DriveRow } from "./types";
import { driveContentDisposition, driveObjectKey } from "./utils";

type Db = ReturnType<typeof getDb>;

export const PUBLIC_ZIP_MAX_FILES = 500;

export async function collectPublicFolderFiles(db: Db, folder: DriveRow): Promise<{ row: DriveRow; path: string }[]> {
	const descendants = await collectDriveDescendants(db, [folder.id]);
	return buildPublicZipPaths(folder.id, descendants).slice(0, PUBLIC_ZIP_MAX_FILES);
}

function toZipEntry(env: CloudflareEnv, entry: { row: DriveRow; path: string }): ZipEntrySource {
	return {
		name: entry.path,
		modified: entry.row.updatedAt,
		open: async () => {
			const key = entry.row.r2Key ?? driveObjectKey(entry.row.ownerId, entry.row.id);
			const object = await env.BUCKET.get(key);
			return object?.body ?? null;
		},
	};
}

/** Streams a public shared folder and its non-trashed descendants as an uncompressed ZIP archive. */
export async function streamPublicFolderZip(env: CloudflareEnv, db: Db, folder: DriveRow): Promise<Response> {
	const files = await collectPublicFolderFiles(db, folder);
	const stream = createZipStream(files.map((entry) => toZipEntry(env, entry)));
	const headers = new Headers();
	headers.set("Content-Type", "application/zip");
	headers.set("Content-Disposition", driveContentDisposition(`${folder.name}.zip`, false));
	headers.set("X-Content-Type-Options", "nosniff");
	headers.set("Referrer-Policy", "no-referrer");
	headers.set("Cache-Control", "private, no-store");
	return new Response(stream, { headers });
}
