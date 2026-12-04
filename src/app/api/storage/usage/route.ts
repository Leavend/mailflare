import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { requireSessionUser } from "@/lib/api/auth";
import { getEnv } from "@/lib/cloudflare";
import { getDriveStorageLimit, getDriveStorageUsed } from "@/lib/drive/storage";

export async function GET(request: Request) {
	const env = getEnv();
	const auth = await requireSessionUser(env, request);
	if (auth.error) return auth.error;

	const db = getDb(env);
	const [used, limit] = await Promise.all([
		getDriveStorageUsed(db, auth.user.id),
		getDriveStorageLimit(env, auth.user.id),
	]);
	return NextResponse.json({ used, limit });
}
