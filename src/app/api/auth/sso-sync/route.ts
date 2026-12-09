import { NextResponse } from "next/server";
import { ACCOUNTS_COOKIE, rememberLogin, setScopedCookie } from "@/lib/auth/accounts";
import { expectedRequestOrigin } from "@/lib/auth/origin";
import { getUserFromSession, SESSION_COOKIE } from "@/lib/auth/session";
import { getEnv } from "@/lib/cloudflare";
import { getAllowedAppOrigins, getSubdomainConfigFromEnv, sanitizeNextRedirect } from "@/lib/subdomains";

export const dynamic = "force-dynamic";

function readCookieValues(request: Request, name: string): string[] {
	const raw = request.headers.get("cookie");
	if (!raw) return [];
	const values: string[] = [];
	for (const part of raw.split(";")) {
		const eqIdx = part.indexOf("=");
		if (eqIdx <= 0 || part.slice(0, eqIdx).trim() !== name) continue;
		const val = part.slice(eqIdx + 1).trim();
		try { values.push(decodeURIComponent(val)); } catch { values.push(val); }
	}
	return values;
}

async function findActiveSession(env: CloudflareEnv, tokens: string[]) {
	for (const token of tokens) {
		const user = await getUserFromSession(env, token);
		if (user && !user.disabled && !user.deletedAt) return token;
	}
	return null;
}

function redirectToSsoReset(env: CloudflareEnv, mailBase: string, targetUrl: string): NextResponse {
	const resetUrl = new URL("/login", mailBase);
	resetUrl.searchParams.set("sso_reset", "1");
	resetUrl.searchParams.set("next", targetUrl);
	const response = NextResponse.redirect(resetUrl.toString(), { status: 302, headers: { "Cache-Control": "no-store" } });
	setScopedCookie(response, SESSION_COOKIE, "", 0, env);
	return response;
}

export async function GET(request: Request): Promise<NextResponse> {
	const env = getEnv();
	const config = getSubdomainConfigFromEnv(env);
	const mailBase = config.mailOrigin ?? expectedRequestOrigin(request);
	const safeNext = sanitizeNextRedirect(new URL(request.url).searchParams.get("next"), getAllowedAppOrigins(env));
	const targetUrl = safeNext.startsWith("/") ? new URL(safeNext, mailBase).toString() : safeNext;
	const activeToken = await findActiveSession(env, readCookieValues(request, SESSION_COOKIE));
	if (!activeToken) return redirectToSsoReset(env, mailBase, targetUrl);
	const response = NextResponse.redirect(targetUrl, { status: 302, headers: { "Cache-Control": "no-store" } });
	setScopedCookie(response, SESSION_COOKIE, activeToken, undefined, env);
	await rememberLogin(env, response, readCookieValues(request, ACCOUNTS_COOKIE)[0], activeToken);
	return response;
}
