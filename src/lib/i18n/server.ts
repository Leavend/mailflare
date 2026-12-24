import { cookies, headers } from "next/headers";
import { getEnv } from "@/lib/cloudflare";
import { LOCALE_COOKIE, createTranslator, isSupportedLocale, loadMessages, resolveLocaleFromAcceptLanguage } from "./utils";
import type { Locale, Messages } from "./types";

/** The user's saved locale cookie, or automatic detection from Accept-Language (OS/browser language). */
export async function getRequestLocale(): Promise<Locale> {
	const cookieValue = (await cookies()).get(LOCALE_COOKIE)?.value;
	if (isSupportedLocale(cookieValue)) return cookieValue;
	try {
		return resolveLocaleFromAcceptLanguage((await headers()).get("accept-language"));
	} catch {
		return resolveLocaleFromAcceptLanguage(null);
	}
}

/** Server-side catalog load through the static assets binding; English when the catalog cannot be read. */
export async function loadServerMessages(locale: Locale): Promise<Partial<Messages> | undefined> {
	try {
		const assets = getEnv().ASSETS;
		return await loadMessages(locale, (path) => assets.fetch(new URL(path, "https://mailflare.local")));
	} catch (error) {
		console.warn(`Falling back to English: ${error instanceof Error ? error.message : error}`);
		return undefined;
	}
}

// For server components and route handlers; client components use `useLanguage()`.
export async function getServerTranslator() {
	const locale = await getRequestLocale();
	return createTranslator(locale, await loadServerMessages(locale));
}
