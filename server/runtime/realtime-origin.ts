import type { IncomingHttpHeaders } from "node:http";

type RealtimeOriginOptions = { appUrl?: string; allowedOrigins?: Iterable<string>; trustProxy: boolean };

function resolveBaseOrigin(headers: IncomingHttpHeaders, options: RealtimeOriginOptions): string | null {
	const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
	const forwardedProto = options.trustProxy ? first(headers["x-forwarded-proto"])?.split(",")[0]?.trim() : undefined;
	try {
		const base = options.appUrl
			? new URL(options.appUrl).origin
			: `${forwardedProto === "https" ? "https" : "http"}://${first(headers.host) ?? "localhost"}`;
		new URL(base);
		return base;
	} catch {
		return null;
	}
}

/**
 * Allows same-origin upgrades and explicitly configured subdomain origins for realtime sockets.
 */
export function isRealtimeOriginAllowed(headers: IncomingHttpHeaders, options: RealtimeOriginOptions): boolean {
	const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
	const base = resolveBaseOrigin(headers, options);
	if (!base) return false;
	const allowed = new Set<string>(options.allowedOrigins ?? []);
	allowed.add(base);
	const fetchSite = first(headers["sec-fetch-site"]);
	if (fetchSite === "same-origin") return true;
	if (fetchSite === "cross-site" || fetchSite === "same-site") return false;
	if (first(headers.authorization)?.startsWith("Bearer ")) return true;
	const origin = first(headers.origin);
	return typeof origin === "string" && allowed.has(origin);
}
