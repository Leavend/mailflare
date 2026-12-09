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

export type LoginRedirectOptions = boolean | { addAccount?: boolean; ssoReset?: boolean };

export type SubdomainRedirectOptions = {
	host: string | null | undefined;
	pathname: string | null | undefined;
	search?: string | null | undefined;
	method?: string | null | undefined;
	isRsc?: boolean | undefined;
	config: SubdomainConfig;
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
	"/inbox", "/compose", "/sent", "/drafts", "/starred", "/snoozed", "/scheduled",
	"/archived", "/spam", "/trash", "/promotions", "/folders", "/subscriptions", "/rules",
	"/import-export", "/agent", "/settings", "/admin", "/accounts", "/mailboxes", "/domains",
	"/deliverability", "/branding", "/backups", "/audit-logs", "/general", "/licenses", "/routing",
	"/spam-filter", "/webhooks", "/activity", "/ai-usage", "/api-keys", "/login", "/register",
	"/setup", "/forgot-password", "/reset-password", "/onboarding", "/backup-recovery",
] as const;

const DRIVE_PATH_PREFIXES = ["/drive"] as const;
const CALENDAR_PATH_PREFIXES = ["/calendar", "/booking"] as const;
const CONTACTS_PATH_PREFIXES = ["/contacts"] as const;

const BYPASS_EXACT_PATHS = new Set(["/sw.js", "/manifest.webmanifest", "/manifest.json", "/favicon.ico", "/robots.txt"]);
const BYPASS_PREFIXES = [
	"/api", "/_next", "/dav", "/.well-known", "/jmap", "/mcp",
	"/manifest", "/favicon", "/icon-", "/apple-touch-icon", "/locales",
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
		if (prefix.endsWith("-") && pathname.startsWith(prefix)) return true;
		if (!prefix.endsWith("-") && (pathname === prefix || pathname.startsWith(`${prefix}/`) || pathname.startsWith(`${prefix}.`))) {
			return true;
		}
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

/**
 * Returns dotless Cookie Domain (RFC 6265bis best practice).
 */
export function normalizeCookieDomain(raw?: string | null): string | null {
	const host = raw?.trim().toLowerCase().replace(/\.+$/, "").replace(/^\.+/, "");
	if (!host || host === "localhost" || host.endsWith(".localhost")) return null;
	if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || !/^[a-z0-9.-]+$/.test(host)) return null;
	const labels = host.split(".");
	if (labels.length < 2 || labels.some((label) => !label || label.startsWith("-") || label.endsWith("-"))) {
		return null;
	}
	return host;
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

function matchSubdomainAppForHost(reqHostname: string, config: SubdomainConfig): { origin: string; defaultPath: string } | null {
	if (config.driveOrigin && reqHostname === originHostname(config.driveOrigin)) return { origin: config.driveOrigin, defaultPath: "/drive" };
	if (config.calendarOrigin && reqHostname === originHostname(config.calendarOrigin)) return { origin: config.calendarOrigin, defaultPath: "/calendar" };
	if (config.contactsOrigin && reqHostname === originHostname(config.contactsOrigin)) return { origin: config.contactsOrigin, defaultPath: "/contacts" };
	return null;
}

function resolveSubdomainLoginRedirect(
	subdomainOrigin: string,
	defaultPath: string,
	search: string,
	mailOrigin: string | null,
	reqHostname: string,
): string | null {
	if (!mailOrigin || reqHostname === originHostname(mailOrigin)) return null;
	const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : "");
	if (!params.has("next")) params.set("next", `${subdomainOrigin}${defaultPath}`);
	const qs = params.toString();
	return `${mailOrigin}/login${qs ? `?${qs}` : ""}`;
}

export function resolveSubdomainRedirect(options: SubdomainRedirectOptions): string | null {
	const { config, isRsc } = options;
	const method = (options.method ?? "GET").toUpperCase();
	if ((!config.driveOrigin && !config.calendarOrigin && !config.contactsOrigin) || (method !== "GET" && method !== "HEAD") || isRsc) {
		return null;
	}
	const pathname = options.pathname || "/";
	if (shouldBypassRedirect(pathname)) return null;
	const reqHostname = normalizeHostname(options.host);
	const subdomainMatch = reqHostname ? matchSubdomainAppForHost(reqHostname, config) : null;
	const search = options.search ? (options.search.startsWith("?") ? options.search : `?${options.search}`) : "";
	if (pathname === "/") return subdomainMatch ? `${subdomainMatch.defaultPath}${search}` : null;
	if (pathname === "/login" && subdomainMatch) {
		return resolveSubdomainLoginRedirect(subdomainMatch.origin, subdomainMatch.defaultPath, search, config.mailOrigin, reqHostname);
	}
	const target = targetOriginForPath(pathname, config);
	return target && reqHostname !== originHostname(target) ? `${target}${pathname}${search}` : null;
}

export function sanitizeNextRedirect(rawNext: string | null | undefined, allowedOrigins: Iterable<string>): string {
	const trimmed = rawNext?.trim();
	if (!trimmed || /[\x00-\x1f\\]/.test(trimmed)) return "/inbox";
	if (trimmed.startsWith("/")) return trimmed.startsWith("//") ? "/inbox" : trimmed;
	try {
		const url = new URL(trimmed);
		if (url.protocol !== "http:" && url.protocol !== "https:") return "/inbox";
		return new Set(allowedOrigins).has(url.origin) ? url.toString() : "/inbox";
	} catch {
		return "/inbox";
	}
}

export function isCrossOriginUrl(href: string, currentOrigin?: string | null): boolean {
	const normCurrent = normalizeOrigin(currentOrigin);
	try {
		const parsed = new URL(href);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
		return !normCurrent || parsed.origin !== normCurrent;
	} catch {
		return false;
	}
}

function extractHrefPathname(href: string): string {
	const queryIdx = href.indexOf("?");
	const hashIdx = href.indexOf("#");
	const splitIdx = Math.min(queryIdx >= 0 ? queryIdx : href.length, hashIdx >= 0 ? hashIdx : href.length);
	return href.slice(0, splitIdx) || "/";
}

export function resolveAppHref(href: string, config: SubdomainConfig, currentOrigin?: string | null): { href: string; external: boolean } {
	const normCurrent = normalizeOrigin(currentOrigin);
	if (!href.startsWith("/")) {
		return { href, external: isCrossOriginUrl(href, normCurrent) };
	}
	const target = targetOriginForPath(extractHrefPathname(href), config);
	if (!target || (normCurrent && target === normCurrent)) return { href, external: false };
	return { href: `${target}${href}`, external: true };
}

function normalizeLoginOptions(options: LoginRedirectOptions = false): { addAccount: boolean; ssoReset: boolean } {
	if (typeof options === "boolean") return { addAccount: options, ssoReset: false };
	return { addAccount: Boolean(options.addAccount), ssoReset: Boolean(options.ssoReset) };
}

export function buildLoginRedirectUrl(config: SubdomainConfig, currentHref: string, options: LoginRedirectOptions = false): string {
	const { addAccount, ssoReset } = normalizeLoginOptions(options);
	const params = new URLSearchParams();
	if (addAccount) params.set("add", "1");
	if (ssoReset) params.set("sso_reset", "1");
	const currentOrigin = normalizeOrigin(currentHref);
	if (!config.mailOrigin || currentOrigin === config.mailOrigin) {
		const qs = params.toString();
		return `/login${qs ? `?${qs}` : ""}`;
	}
	if (currentOrigin) params.set("next", currentHref);
	const qs = params.toString();
	return `${config.mailOrigin}/login${qs ? `?${qs}` : ""}`;
}
