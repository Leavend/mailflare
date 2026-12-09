import type { IncomingHttpHeaders } from "node:http";

/**
 * The Worker refuses realtime upgrades whose Origin is not the app's own (worker.ts); the Node server
 * must too, since the SameSite=Lax session cookie still rides a same-site, cross-origin handshake.
 * Allowed origins include APP_URL + configured subdomain app origins when set, otherwise the Host header
 * (https when a trusted proxy says so).
 */
export function isRealtimeOriginAllowed(
	headers: IncomingHttpHeaders,
	options: { appUrl?: string; allowedOrigins?: Iterable<string>; trustProxy: boolean },
): boolean {
	const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
	const forwardedProto = options.trustProxy ? first(headers["x-forwarded-proto"])?.split(",")[0]?.trim() : undefined;
	const allowed = new Set<string>(options.allowedOrigins ?? []);
	let base: string;
	try {
		base = options.appUrl
			? new URL(options.appUrl).origin
			: `${forwardedProto === "https" ? "https" : "http"}://${first(headers.host) ?? "localhost"}`;
		new URL(base);
		allowed.add(base);
	} catch {
		return false;
	}

	const fetchSite = first(headers["sec-fetch-site"]);
	if (fetchSite === "same-origin") return true;
	if (fetchSite === "cross-site" || fetchSite === "same-site") return false;
	if (first(headers.authorization)?.startsWith("Bearer ")) return true;

	const origin = first(headers.origin);
	return typeof origin === "string" && allowed.has(origin);
}
