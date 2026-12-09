import { and, eq, gt, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { sessions, users } from "@/db/schema";
import { hashSessionToken, SESSION_COOKIE } from "@/lib/auth/session";
import { getNodeEnv } from "@/lib/runtime";
import { normalizeCookieDomain } from "@/lib/subdomains";

/**
 * Browser-wide set of signed-in accounts. Holds session tokens only; the
 * cookie is httpOnly so scripts cannot read it. A token placed here by a client
 * is useless unless it is already a live session in the database, so the
 * cookie needs no signature of its own.
 */
export const ACCOUNTS_COOKIE = "ep_accounts";
export const MAX_ACCOUNTS = 5;
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

export function parseAccountTokens(value: string | undefined): string[] {
	if (!value) return [];
	return Array.from(new Set(value.split(".").filter(Boolean))).slice(0, MAX_ACCOUNTS);
}

export function serializeAccountTokens(tokens: string[]): string {
	return tokens.join(".");
}

export function resolveCookieDomain(env?: Pick<CloudflareEnv, "COOKIE_DOMAIN">): string | undefined {
	const raw = env?.COOKIE_DOMAIN ?? getNodeEnv()?.COOKIE_DOMAIN ?? process.env.COOKIE_DOMAIN;
	return normalizeCookieDomain(raw) ?? undefined;
}

export function cookieOptions(maxAge = COOKIE_MAX_AGE, env?: Pick<CloudflareEnv, "COOKIE_DOMAIN">) {
	const domain = resolveCookieDomain(env);
	return {
		httpOnly: true,
		secure: process.env.NODE_ENV === "production",
		sameSite: "lax" as const,
		path: "/",
		maxAge,
		...(domain ? { domain } : {}),
	};
}

export type CookieWritableResponse = {
	headers?: { append: (name: string, value: string) => void };
	cookies: { set: (name: string, value: string, options: ReturnType<typeof cookieOptions>) => unknown };
};

/**
 * Write an auth cookie scoped to `COOKIE_DOMAIN` when configured. When switching
 * from host-only cookies to a parent domain cookie, also expire any legacy host-only
 * cookie of the same name so browsers never shadow the updated shared session (RFC 6265).
 */
export function formatSetCookieHeader(name: string, value: string, options: ReturnType<typeof cookieOptions>): string {
	const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${options.path}`];
	if (options.domain) parts.push(`Domain=${options.domain}`);
	parts.push(`Max-Age=${options.maxAge}`);
	parts.push(`Expires=${new Date(options.maxAge > 0 ? Date.now() + options.maxAge * 1000 : 0).toUTCString()}`);
	if (options.httpOnly) parts.push("HttpOnly");
	parts.push("SameSite=Lax");
	if (options.secure) parts.push("Secure");
	return parts.join("; ");
}

export function setScopedCookie(
	response: CookieWritableResponse,
	name: string,
	value: string,
	maxAge = COOKIE_MAX_AGE,
	env?: Pick<CloudflareEnv, "COOKIE_DOMAIN">,
): void {
	const opts = cookieOptions(maxAge, env);
	if (response.headers) {
		response.headers.append("Set-Cookie", formatSetCookieHeader(name, value, opts));
		if (opts.domain) {
			const { domain: _ignored, ...hostOnlyOpts } = opts;
			response.headers.append("Set-Cookie", formatSetCookieHeader(name, "", { ...hostOnlyOpts, maxAge: 0 }));
		}
		return;
	}
	response.cookies.set(name, value, opts);
}

export type AccountSummary = {
	userId: string;
	email: string;
	name: string;
	hasAvatar: boolean;
	avatarKey: string | null;
	token: string;
};

function mapResolvedAccounts(
	tokens: string[],
	hashes: string[],
	byHash: Map<string, typeof users.$inferSelect>,
): AccountSummary[] {
	const accounts: AccountSummary[] = [];
	for (let i = 0; i < tokens.length; i++) {
		const user = byHash.get(hashes[i]);
		if (!user || user.disabled) continue;
		accounts.push({ userId: user.id, email: user.email, name: user.name, hasAvatar: !!user.avatarKey, avatarKey: user.avatarKey, token: tokens[i] });
	}
	return accounts;
}

/** Resolve tokens to live, enabled users; dead tokens are dropped. */
export async function resolveAccounts(env: CloudflareEnv, tokens: string[]): Promise<AccountSummary[]> {
	if (tokens.length === 0) return [];
	const db = getDb(env);
	const hashes = await Promise.all(tokens.map((token) => hashSessionToken(token)));
	const rows = await db
		.select({ tokenHash: sessions.tokenHash, user: users })
		.from(sessions)
		.innerJoin(users, eq(users.id, sessions.userId))
		.where(and(inArray(sessions.tokenHash, hashes), gt(sessions.expiresAt, new Date())));
	return mapResolvedAccounts(tokens, hashes, new Map(rows.map((row) => [row.tokenHash, row.user])));
}

/** Add `token` to the set, replacing older entries for the same user. */
export async function addAccountToken(
	env: CloudflareEnv,
	existing: string | undefined,
	token: string,
	previousActive?: string,
): Promise<string> {
	// The session being replaced may predate the accounts cookie; keep it.
	const current = await resolveAccounts(env, parseAccountTokens(existing).concat(previousActive ?? []));
	const [added] = await resolveAccounts(env, [token]);
	const kept = current.filter((account) => account.userId !== added?.userId).map((account) => account.token);
	return serializeAccountTokens([...kept, token].slice(-MAX_ACCOUNTS));
}

/**
 * Record a fresh login in the accounts cookie. Switching accounts is a
 * convenience, so a failure here must never block the login itself.
 */
export async function rememberLogin(
	env: CloudflareEnv,
	response: CookieWritableResponse,
	existing: string | undefined,
	token: string,
	previousActive?: string,
): Promise<void> {
	try {
		setScopedCookie(response, ACCOUNTS_COOKIE, await addAccountToken(env, existing, token, previousActive), COOKIE_MAX_AGE, env);
	} catch (error) {
		console.error("Could not record signed-in account", error);
	}
}

export { SESSION_COOKIE };
