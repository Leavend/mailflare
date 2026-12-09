/**
 * Pure multi-subdomain routing, cookie scope, and origin helpers.
 * Zero framework imports so Node server, Next.js SSR, client components,
 * and unit tests share one source of truth.
 */

export type SubdomainConfig = {
	mailOrigin: string | null;
	driveOrigin: string | null;
	calendarOrigin: string | null;
	contactsOrigin: string | null;
	cookieDomain: string | null;
};

export const EMPTY_SUBDOMAIN_CONFIG: SubdomainConfig = {
	mailOrigin: null,
	driveOrigin: null,
	calendarOrigin: null,
	contactsOrigin: null,
	cookieDomain: null,
};

let clientSubdomainConfig: SubdomainConfig = EMPTY_SUBDOMAIN_CONFIG;

export function setClientSubdomainConfig(config: SubdomainConfig | null | undefined): void {
	clientSubdomainConfig = config ?? EMPTY_SUBDOMAIN_CONFIG;
}

export function getClientSubdomainConfig(): SubdomainConfig {
	return clientSubdomainConfig;
}

type SubdomainEnvLike = {
	APP_URL?: string | undefined;
	DRIVE_URL?: string | undefined;
	CALENDAR_URL?: string | undefined;
	CONTACTS_URL?: string | undefined;
	COOKIE_DOMAIN?: string | undefined;
};

const MAIL_PATH_PREFIXES = [
	"/inbox",
	"/compose",
	"/sent",
	"/drafts",
	"/starred",
	"/snoozed",
	"/scheduled",
	"/archived",
	"/spam",
	"/trash",
	"/promotions",
	"/folders",
	"/subscriptions",
	"/rules",
	"/import-export",
	"/agent",
	"/settings",
	"/admin",
	"/accounts",
	"/mailboxes",
	"/domains",
	"/deliverability",
	"/branding",
	"/backups",
	"/audit-logs",
	"/general",
	"/licenses",
	"/routing",
	"/spam-filter",
	"/webhooks",
	"/activity",
	"/ai-usage",
	"/api-keys",
	"/login",
	"/register",
	"/setup",
	"/forgot-password",
	"/reset-password",
	"/onboarding",
	"/backup-recovery",
] as const;

const DRIVE_PATH_PREFIXES = ["/drive"] as const;
const CALENDAR_PATH_PREFIXES = ["/calendar", "/booking"] as const;
const CONTACTS_PATH_PREFIXES = ["/contacts"] as const;

const BYPASS_EXACT_PATHS = new Set(["/sw.js", "/manifest.webmanifest", "/manifest.json", "/favicon.ico", "/robots.txt"]);
const BYPASS_PREFIXES = [
	"/api",
	"/_next",
	"/dav",
	"/.well-known",
	"/jmap",
	"/mcp",
	"/manifest",
	"/favicon",
	"/icon-",
	"/apple-touch-icon",
	"/locales",
] as const;

function matchesPathPrefix(pathname: string, prefixes: readonly string[]): boolean {
	for (const prefix of prefixes) {
		if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return true;
	}
	return false;
}

function shouldBypassRedirect(pathname: string): boolean {
	if (BYPASS_EXACT_PATHS.has(pathname)) return true;
	for (const prefix of BYPASS_PREFIXES) {
		if (prefix.endsWith("-")) {
			if (pathname.startsWith(prefix)) return true;
			continue;
		}
		if (pathname === prefix || pathname.startsWith(`${prefix}/`) || pathname.startsWith(`${prefix}.`)) return true;
	}
	return false;
}

function normalizeHostname(rawHost: string | null | undefined): string {
	const value = (rawHost ?? "").trim().toLowerCase();
	if (!value) return "";
	if (value.startsWith("[")) {
		const closing = value.indexOf("]");
		return closing > 0 ? value.slice(1, closing) : value;
	}
	const colon = value.indexOf(":");
	return colon >= 0 ? value.slice(0, colon) : value;
}

function originHostname(origin: string | null): string {
	if (!origin) return "";
	try {
		return new URL(origin).hostname.toLowerCase();
	} catch {
		return "";
	}
}

export function normalizeOrigin(raw?: string | null): string | null {
	const trimmed = raw?.trim();
	if (!trimmed) return null;
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
		return parsed.origin;
	} catch {
		return null;
	}
}

export function normalizeCookieDomain(raw?: string | null): string | null {
	const trimmed = raw?.trim().toLowerCase().replace(/\.+$/, "");
	if (!trimmed) return null;
	const host = trimmed.replace(/^\.+/, "");
	if (!host || host === "localhost" || host.endsWith(".localhost")) return null;
	if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return null;
	if (!/^[a-z0-9.-]+$/.test(host)) return null;
	const labels = host.split(".");
	if (labels.length < 2 || labels.some((label) => !label || label.startsWith("-") || label.endsWith("-"))) {
		return null;
	}
	return `.${host}`;
}

export function getSubdomainConfigFromEnv(env?: SubdomainEnvLike | null): SubdomainConfig {
	return {
		mailOrigin: normalizeOrigin(env?.APP_URL),
		driveOrigin: normalizeOrigin(env?.DRIVE_URL),
		calendarOrigin: normalizeOrigin(env?.CALENDAR_URL),
		contactsOrigin: normalizeOrigin(env?.CONTACTS_URL),
		cookieDomain: normalizeCookieDomain(env?.COOKIE_DOMAIN),
	};
}

export function getAllowedAppOrigins(env?: SubdomainEnvLike | null): Set<string> {
	const config = getSubdomainConfigFromEnv(env);
	const origins = new Set<string>();
	for (const origin of [config.mailOrigin, config.driveOrigin, config.calendarOrigin, config.contactsOrigin]) {
		if (origin) origins.add(origin);
	}
	return origins;
}

export function targetOriginForPath(pathname: string, config: SubdomainConfig): string | null {
	const normalizedPath = pathname || "/";
	if (matchesPathPrefix(normalizedPath, DRIVE_PATH_PREFIXES)) return config.driveOrigin;
	if (matchesPathPrefix(normalizedPath, CALENDAR_PATH_PREFIXES)) return config.calendarOrigin;
	if (matchesPathPrefix(normalizedPath, CONTACTS_PATH_PREFIXES)) return config.contactsOrigin;
	if (matchesPathPrefix(normalizedPath, MAIL_PATH_PREFIXES)) return config.mailOrigin;
	return null;
}

function matchSubdomainAppForHost(
	reqHostname: string,
	config: SubdomainConfig,
): { origin: string; defaultPath: string } | null {
	if (config.driveOrigin && reqHostname === originHostname(config.driveOrigin)) {
		return { origin: config.driveOrigin, defaultPath: "/drive" };
	}
	if (config.calendarOrigin && reqHostname === originHostname(config.calendarOrigin)) {
		return { origin: config.calendarOrigin, defaultPath: "/calendar" };
	}
	if (config.contactsOrigin && reqHostname === originHostname(config.contactsOrigin)) {
		return { origin: config.contactsOrigin, defaultPath: "/contacts" };
	}
	return null;
}

export function resolveSubdomainRedirect(options: {
	host: string | null | undefined;
	pathname: string | null | undefined;
	search?: string | null | undefined;
	method?: string | null | undefined;
	isRsc?: boolean | undefined;
	config: SubdomainConfig;
}): string | null {
	const { config, isRsc } = options;
	if (!config.driveOrigin && !config.calendarOrigin && !config.contactsOrigin) return null;
	const method = (options.method ?? "GET").toUpperCase();
	if (method !== "GET" && method !== "HEAD") return null;
	if (isRsc) return null;

	const pathname = options.pathname || "/";
	const search = options.search ? (options.search.startsWith("?") ? options.search : `?${options.search}`) : "";
	if (shouldBypassRedirect(pathname)) return null;

	const reqHostname = normalizeHostname(options.host);
	if (!reqHostname) return null;

	const subdomainMatch = matchSubdomainAppForHost(reqHostname, config);
	if (pathname === "/") {
		return subdomainMatch ? `${subdomainMatch.defaultPath}${search}` : null;
	}

	if (pathname === "/login" && subdomainMatch && config.mailOrigin && reqHostname !== originHostname(config.mailOrigin)) {
		const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : "");
		if (!params.has("next")) {
			params.set("next", `${subdomainMatch.origin}${subdomainMatch.defaultPath}`);
		}
		const queryString = params.toString();
		return `${config.mailOrigin}/login${queryString ? `?${queryString}` : ""}`;
	}

	const target = targetOriginForPath(pathname, config);
	if (!target) return null;
	if (reqHostname === originHostname(target)) return null;
	return `${target}${pathname}${search}`;
}

export function sanitizeNextRedirect(rawNext: string | null | undefined, allowedOrigins: Iterable<string>): string {
	const trimmed = rawNext?.trim();
	if (!trimmed || /[\x00-\x1f\\]/.test(trimmed)) return "/inbox";
	if (trimmed.startsWith("/")) {
		if (trimmed.startsWith("//")) return "/inbox";
		return trimmed;
	}
	try {
		const url = new URL(trimmed);
		if (url.protocol !== "http:" && url.protocol !== "https:") return "/inbox";
		const allowed = new Set(allowedOrigins);
		return allowed.has(url.origin) ? url.toString() : "/inbox";
	} catch {
		return "/inbox";
	}
}

export function resolveAppHref(
	href: string,
	config: SubdomainConfig,
	currentOrigin?: string | null,
): { href: string; external: boolean } {
	const normCurrent = normalizeOrigin(currentOrigin);
	if (!href.startsWith("/")) {
		try {
			const parsed = new URL(href);
			if (parsed.protocol === "http:" || parsed.protocol === "https:") {
				return { href, external: !normCurrent || parsed.origin !== normCurrent };
			}
		} catch {
			// Ignore malformed or relative non-slash hrefs.
		}
		return { href, external: false };
	}

	const queryIdx = href.indexOf("?");
	const hashIdx = href.indexOf("#");
	let splitIdx = href.length;
	if (queryIdx >= 0) splitIdx = Math.min(splitIdx, queryIdx);
	if (hashIdx >= 0) splitIdx = Math.min(splitIdx, hashIdx);
	const pathname = href.slice(0, splitIdx) || "/";

	const target = targetOriginForPath(pathname, config);
	if (!target) return { href, external: false };
	if (normCurrent && target === normCurrent) return { href, external: false };
	return { href: `${target}${href}`, external: true };
}

export function buildLoginRedirectUrl(config: SubdomainConfig, currentHref: string, addAccount = false): string {
	const fallback = addAccount ? "/login?add=1" : "/login";
	if (!config.mailOrigin) return fallback;
	const currentOrigin = normalizeOrigin(currentHref);
	if (currentOrigin === config.mailOrigin) return fallback;
	const params = new URLSearchParams();
	if (addAccount) params.set("add", "1");
	if (currentOrigin) params.set("next", currentHref);
	return `${config.mailOrigin}/login?${params.toString()}`;
}
