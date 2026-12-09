import { cookies } from "next/headers";
import { SESSION_COOKIE, getUserFromSession } from "@/lib/auth/session";
import { hasValidSessionMutationOrigin } from "./origin";
import { UnauthorizedError } from "./unauthorized";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function getBearerToken(request?: Request): string | undefined {
	const authorization = request?.headers.get("Authorization");
	if (!authorization?.startsWith("Bearer ")) return undefined;
	const token = authorization.slice(7).trim();
	return token || undefined;
}

async function resolveActiveUser(env: CloudflareEnv, token: string | undefined) {
	const user = await getUserFromSession(env, token);
	return user && !user.disabled && !user.deletedAt ? user : null;
}

type CookieStoreLike = {
	get: (name: string) => { value: string } | undefined;
	getAll?: (name: string) => Array<{ value: string }>;
};

export async function resolveCookieUser(env: CloudflareEnv, jar: CookieStoreLike) {
	const entries = jar.getAll?.(SESSION_COOKIE).map((cookie) => cookie.value) ?? [jar.get(SESSION_COOKIE)?.value];
	for (const token of entries) {
		const user = await resolveActiveUser(env, token);
		if (user) return user;
	}
	return null;
}

export async function getCurrentUser(env: CloudflareEnv, request?: Request) {
	if (request && MUTATING_METHODS.has(request.method.toUpperCase()) && !hasValidSessionMutationOrigin(request)) return null;
	const bearerToken = getBearerToken(request);
	if (request?.headers.get("Sec-Fetch-Site") === "same-origin") {
		const cookieUser = await resolveCookieUser(env, await cookies());
		if (cookieUser) return cookieUser;
		return bearerToken ? resolveActiveUser(env, bearerToken) : null;
	}
	if (bearerToken) return resolveActiveUser(env, bearerToken);
	return resolveCookieUser(env, await cookies());
}

export async function requireUser(env: CloudflareEnv, request?: Request) {
	const user = await getCurrentUser(env, request);
	if (!user) throw new UnauthorizedError();
	return user;
}
