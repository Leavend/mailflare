import { getNodeEnv, isVercelRuntime } from "@/lib/runtime";
import { getAllowedAppOrigins } from "@/lib/subdomains";

function resolveVercelOrigin(request: Request, fallbackOrigin: string): string {
	const vercelHost = request.headers.get("host")?.trim();
	const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "http" ? "http" : "https";
	try {
		return vercelHost ? new URL(`${proto}://${vercelHost}`).origin : fallbackOrigin;
	} catch {
		return fallbackOrigin;
	}
}

function resolveNodeOrigin(request: Request, url: URL, env: NonNullable<ReturnType<typeof getNodeEnv>>): string {
	const appUrl = env.APP_URL?.trim();
	if (appUrl) {
		try { return new URL(appUrl).origin; } catch { /* fallback to request host */ }
	}
	const host = request.headers.get("host")?.trim();
	const trustProxy = ["1", "true", "yes"].includes((env.TRUST_PROXY ?? "").toLowerCase());
	const forwardedProto = trustProxy ? request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() : undefined;
	const protocol = forwardedProto === "https" ? "https:" : url.protocol;
	try { return host ? new URL(`${protocol}//${host}`).origin : url.origin; } catch { return url.origin; }
}

/**
 * The origin browsers use to reach this app, which a same-origin request must carry.
 */
export function expectedRequestOrigin(request: Request): string {
	const env = getNodeEnv();
	const url = new URL(request.url);
	if (isVercelRuntime()) return resolveVercelOrigin(request, url.origin);
	if (env?.MAILFLARE_RUNTIME !== "node") return url.origin;
	return resolveNodeOrigin(request, url, env);
}

export function expectedRequestOrigins(request: Request): Set<string> {
	const env = getNodeEnv();
	if (!isVercelRuntime() && env?.MAILFLARE_RUNTIME === "node") {
		const configured = getAllowedAppOrigins(env);
		if (configured.size > 0) return configured;
	}
	return new Set([expectedRequestOrigin(request)]);
}

/**
 * Strict same-origin test for a state-changing browser request that authenticates by cookie.
 * The request must prove it comes from this app's own pages: `Sec-Fetch-Site: same-origin`, or an
 * `Origin` equal to an allowed app origin. A missing Origin is not accepted on its own (a form post
 * from a sibling subdomain or an old client may omit it), and `same-site` never is.
 */
export function isSameOriginRequest(request: Request, expectedOrigin?: string): boolean {
	const fetchSite = request.headers.get("Sec-Fetch-Site");
	if (fetchSite === "same-origin") return true;
	if (fetchSite === "cross-site" || fetchSite === "same-site") return false;
	const origin = request.headers.get("Origin");
	if (origin === null) return false;
	if (expectedOrigin !== undefined) return origin === expectedOrigin;
	return expectedRequestOrigins(request).has(origin);
}

/**
 * A browser request sent by another site, for routes that sign a browser in. Scripts and apps
 * send neither header and are allowed.
 */
export function isForeignBrowserRequest(request: Request, expectedOrigin?: string): boolean {
	if (!request.headers.get("Sec-Fetch-Site") && !request.headers.get("Origin")) return false;
	if (request.headers.get("Sec-Fetch-Site") === "none") return false;
	return !isSameOriginRequest(request, expectedOrigin);
}

/** Call only after session authentication. Bearer tokens are not sent automatically by browsers. */
export function hasValidSessionMutationOrigin(request: Request, expectedOrigin?: string): boolean {
	if (request.headers.get("Authorization")?.startsWith("Bearer ")) return true;
	return isSameOriginRequest(request, expectedOrigin);
}
