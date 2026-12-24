import type { DriveRow } from "./types";

export type PublicOwnerRow = {
	id: string;
	name: string;
	disabled: boolean;
	deletedAt: Date | null;
};

export type ResolvedPublicOwner = {
	ownerName: string | null;
	ownerHidden: boolean;
};

/** Resolves a public-safe owner label without ever exposing email addresses or raw user IDs. */
export function resolvePublicOwner(owner: PublicOwnerRow | undefined): ResolvedPublicOwner {
	if (!owner || owner.disabled || owner.deletedAt) return { ownerName: null, ownerHidden: true };
	const trimmed = owner.name.trim();
	return trimmed ? { ownerName: trimmed, ownerHidden: false } : { ownerName: null, ownerHidden: true };
}

export function toPublicDriveItem(row: DriveRow, owners: Map<string, PublicOwnerRow>) {
	return {
		id: row.id,
		kind: row.kind,
		name: row.name,
		size: row.size,
		contentType: row.contentType,
		updatedAt: row.updatedAt.toISOString(),
		...resolvePublicOwner(owners.get(row.ownerId)),
	};
}

function isDescendantHidden(folderId: string | null, rootId: string, byId: Map<string, DriveRow>): boolean {
	let current = folderId;
	for (let depth = 0; current && current !== rootId && depth < 64; depth += 1) {
		const folder = byId.get(current);
		if (!folder || folder.trashedAt) return true;
		current = folder.parentId;
	}
	return current !== rootId;
}

function relativeZipPath(row: DriveRow, rootId: string, byId: Map<string, DriveRow>): string {
	const parts: string[] = [row.name];
	let current = row.parentId;
	for (let depth = 0; current && current !== rootId && depth < 64; depth += 1) {
		const folder = byId.get(current);
		if (!folder) break;
		parts.unshift(folder.name);
		current = folder.parentId;
	}
	return parts.join("/");
}

/** Filters descendants down to non-trashed completed files with relative archive paths. */
export function buildPublicZipPaths(rootId: string, rows: DriveRow[]): { row: DriveRow; path: string }[] {
	const byId = new Map(rows.map((row) => [row.id, row]));
	return rows
		.filter((row) => row.kind === "file" && !row.trashedAt && !row.uploadId)
		.filter((row) => row.parentId === rootId || !isDescendantHidden(row.parentId, rootId, byId))
		.map((row) => ({ row, path: relativeZipPath(row, rootId, byId) }));
}

export function publicZipUrl(token: string, itemId?: string | null): string {
	const itemQuery = itemId ? `&item=${encodeURIComponent(itemId)}` : "";
	return `/api/drive/public/${encodeURIComponent(token)}?zip=1${itemQuery}`;
}

export function formatPublicDate(iso: string, locale: string, now = new Date()): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "—";
	const sameYear = date.getFullYear() === now.getFullYear();
	const options: Intl.DateTimeFormatOptions = sameYear
		? { day: "numeric", month: "short" }
		: { day: "numeric", month: "short", year: "numeric" };
	try {
		return new Intl.DateTimeFormat(locale, options).format(date);
	} catch {
		return new Intl.DateTimeFormat(undefined, options).format(date);
	}
}
