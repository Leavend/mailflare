import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, driveItems, messageAttachments, messages, users } from "@/db/schema";

export const DEFAULT_USER_STORAGE_LIMIT_BYTES = 256 * 1024 * 1024;
export const DEFAULT_ADMIN_STORAGE_LIMIT_BYTES = 15 * 1024 * 1024 * 1024;

function parsePositiveIntEnv(env: CloudflareEnv, key: string): number | null {
	const raw = (env as unknown as Record<string, unknown>)[key] ?? process.env[key];
	if (typeof raw === "number" && Number.isInteger(raw) && raw > 0) return raw;
	if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
		const parsed = Number(raw.trim());
		return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
	}
	return null;
}

/** Per-account unified cap (Drive + Mail) in bytes, or null when unconfigured for global view. */
export async function getDriveStorageLimit(env: CloudflareEnv, ownerId?: string): Promise<number | null> {
	const db = getDb(env);
	if (ownerId) {
		const [owner] = await db.select({ role: users.role }).from(users).where(eq(users.id, ownerId)).limit(1);
		if (owner?.role === "admin") {
			return parsePositiveIntEnv(env, "ADMIN_STORAGE_LIMIT_BYTES") ?? DEFAULT_ADMIN_STORAGE_LIMIT_BYTES;
		}
		const [settings] = await db.select({ limit: appSettings.driveStorageLimitBytes }).from(appSettings).where(eq(appSettings.id, "default")).limit(1);
		if (settings?.limit && settings.limit > 0) return settings.limit;
		return parsePositiveIntEnv(env, "USER_STORAGE_LIMIT_BYTES") ?? DEFAULT_USER_STORAGE_LIMIT_BYTES;
	}
	const [settings] = await db.select({ limit: appSettings.driveStorageLimitBytes }).from(appSettings).where(eq(appSettings.id, "default")).limit(1);
	return settings?.limit && settings.limit > 0 ? settings.limit : null;
}

/** Unified per-account storage used (Drive items + email bodies + non-duplicated mail attachments). */
export async function getDriveStorageUsed(db: ReturnType<typeof getDb>, ownerId: string): Promise<number> {
	const [[driveUsage], [mailBodyUsage], [attachmentUsage]] = await Promise.all([
		db.select({ total: sql<number>`coalesce(sum(${driveItems.size}), 0)` })
			.from(driveItems)
			.where(eq(driveItems.ownerId, ownerId)),
		db.select({
			total: sql<number>`coalesce(sum(length(coalesce(${messages.textBody}, '')) + length(coalesce(${messages.htmlBody}, ''))), 0)`,
		})
			.from(messages)
			.where(eq(messages.userId, ownerId)),
		db.select({ total: sql<number>`coalesce(sum(${messageAttachments.size}), 0)` })
			.from(messageAttachments)
			.innerJoin(messages, eq(messages.id, messageAttachments.messageId))
			.where(and(
				eq(messages.userId, ownerId),
				sql`not exists (select 1 from ${driveItems} where ${driveItems.ownerId} = ${ownerId} and ${driveItems.r2Key} = ${messageAttachments.r2Key})`,
			)),
	]);
	return Number(driveUsage?.total ?? 0) + Number(mailBodyUsage?.total ?? 0) + Number(attachmentUsage?.total ?? 0);
}
