import en from "./en.json";
import { DEFAULT_LOCALE, locales } from "./locales";
import type { Locale, Messages, PluralKey, TranslationKey } from "./types";

export { DEFAULT_LOCALE } from "./locales";
export const LOCALE_COOKIE = "mailflare-locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function isSupportedLocale(value: unknown): value is Locale {
	return typeof value === "string" && Object.hasOwn(locales, value);
}

export function resolveLocale(value: unknown): Locale {
	return isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}

function matchLocaleTag(tag: string): Locale | null {
	const lower = tag.trim().toLowerCase();
	if (!lower || lower === "*") return null;
	if (lower.startsWith("zh-hans") || lower === "zh-cn" || lower === "zh-sg") return "zh-CN";
	const exact = (Object.keys(locales) as Locale[]).find((code) => code.toLowerCase() === lower);
	if (exact) return exact;
	const base = lower.split("-")[0];
	if (base === "pt") return lower.includes("br") ? "pt-BR" : "pt-PT";
	return (Object.keys(locales) as Locale[]).find((code) => code.toLowerCase() === base) ?? null;
}

/** Resolves the best supported locale from an HTTP Accept-Language header, falling back to DEFAULT_LOCALE. */
export function resolveLocaleFromAcceptLanguage(header: string | null | undefined): Locale {
	if (!header) return DEFAULT_LOCALE;
	const ranked = header.split(",").map((part) => {
		const [tag, ...params] = part.trim().split(";");
		const q = params.find((p) => p.trim().startsWith("q="));
		return { tag: tag ?? "", q: q ? Number(q.trim().slice(2)) : 1 };
	}).filter((entry) => Number.isFinite(entry.q) && entry.q > 0).sort((a, b) => b.q - a.q);
	for (const entry of ranked) {
		const matched = matchLocaleTag(entry.tag);
		if (matched) return matched;
	}
	return DEFAULT_LOCALE;
}

export function getDirection(locale: Locale): "ltr" | "rtl" {
	return (locales[locale] as { dir?: "rtl" }).dir ?? "ltr";
}

/** Reads a static asset by path. The browser uses `fetch`; server code passes the `ASSETS` binding. */
export type AssetReader = (path: string) => Promise<Response>;

/** Fetches the catalog for a locale; English is already bundled, others load on demand from `public/locales`. */
export async function loadMessages(locale: Locale, read: AssetReader = (path) => fetch(path)): Promise<Partial<Messages>> {
	if (locale === DEFAULT_LOCALE) return en;
	const response = await read(`/locales/${locale}.json`);
	if (!response.ok) throw new Error(`Catalog for ${locale} is unavailable (${response.status})`);
	return response.json();
}

export type TranslationVars = Record<string, string | number | null | undefined>;
export type Translator = (key: TranslationKey | PluralKey, vars?: TranslationVars) => string;

function interpolate(template: string, vars?: TranslationVars): string {
	if (!vars) return template;
	return template.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(vars, name) ? String(vars[name] ?? "") : match));
}

export function translate(messages: Partial<Messages>, key: TranslationKey, vars?: TranslationVars): string {
	return interpolate(messages[key] ?? en[key] ?? key, vars);
}

// Server-safe translator. A numeric `count` var selects a plural variant: with
// `inbox.unread.one` / `inbox.unread.other` catalog entries, `t("inbox.unread", { count })`
// uses the locale's CLDR category and falls back to the bare key when no variant exists.
export function createTranslator(locale: Locale, messages: Partial<Messages> = en): Translator {
	const rules = new Intl.PluralRules(locale);
	const known = (key: string) => key in messages || key in en;
	return (key, vars) => {
		const count = vars?.count;
		if (typeof count === "number") {
			for (const category of [rules.select(count), "other"]) {
				const variant = `${key}.${category}`;
				if (known(variant)) return translate(messages, variant as TranslationKey, vars);
			}
		}
		return translate(messages, key as TranslationKey, vars);
	};
}

export function serializeLocaleCookie(locale: Locale, secure: boolean, domain?: string | null): string {
	const domainAttr = domain ? `; Domain=${domain}` : "";
	return `${LOCALE_COOKIE}=${resolveLocale(locale)}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}${domainAttr}`;
}

/** Default for pure helpers that take an optional translator, so callers without one (and tests) get English. */
export const defaultTranslator: Translator = createTranslator(DEFAULT_LOCALE, en);
