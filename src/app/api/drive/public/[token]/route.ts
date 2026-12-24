import { and, eq, inArray, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { driveItems, users } from "@/db/schema";
import { getEnv } from "@/lib/cloudflare";
import { getDriveChain, getPublicDriveItem } from "@/lib/drive/access";
import { streamDriveFile } from "@/lib/drive/content";
import { toPublicDriveItem } from "@/lib/drive/public-utils";
import type { PublicOwnerRow } from "@/lib/drive/public-utils";
import { streamPublicFolderZip } from "@/lib/drive/public-zip";
import type { DriveRow } from "@/lib/drive/types";
import type { DriveTokenParams } from "./types";

async function fetchPublicOwners(db: ReturnType<typeof getDb>, rows: DriveRow[]): Promise<Map<string, PublicOwnerRow>> {
	const ownerIds = [...new Set(rows.map((row) => row.ownerId))];
	if (!ownerIds.length) return new Map();
	const found = await db
		.select({ id: users.id, name: users.name, disabled: users.disabled, deletedAt: users.deletedAt })
		.from(users)
		.where(inArray(users.id, ownerIds));
	return new Map(found.map((owner) => [owner.id, owner]));
}

/** Public, unauthenticated access to an item (and its subtree) shared by link. */
export async function GET(request: Request, { params }: DriveTokenParams) {
	const { token } = await params;
	const env = getEnv();
	const db = getDb(env);
	const url = new URL(request.url);
	const resolved = await getPublicDriveItem(db, token, url.searchParams.get("item"));
	if (!resolved) return NextResponse.json({ error: "Link not found" }, { status: 404 });
	const { root, item } = resolved;
	if (url.searchParams.get("content") === "1" || url.searchParams.get("download") === "1") {
		return streamDriveFile(env, request, item, url.searchParams.get("download") === "1");
	}
	if (url.searchParams.get("zip") === "1") {
		return item.kind === "folder" ? streamPublicFolderZip(env, db, item) : new Response("Not a folder", { status: 400 });
	}
	const children = item.kind === "folder" ? await db.select().from(driveItems).where(and(eq(driveItems.parentId, item.id), isNull(driveItems.trashedAt), isNull(driveItems.uploadId))) : [];
	const owners = await fetchPublicOwners(db, [item, ...children]);
	const chain = await getDriveChain(db, item);
	const path = chain.slice(chain.findIndex((entry) => entry.id === root.id)).map((entry) => ({ id: entry.id, name: entry.name }));
	return NextResponse.json({ item: toPublicDriveItem(item, owners), items: children.map((row) => toPublicDriveItem(row, owners)), path });
}
