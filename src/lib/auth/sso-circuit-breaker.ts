/**
 * Client-side SSO redirect-loop circuit breaker backed by sessionStorage.
 * Stops infinite ping-pong bounces across subdomains by escalating to /login?sso_reset=1.
 */

export const SSO_BOUNCE_KEY = "bth_sso_bounce_v1";
export const SSO_WINDOW_MS = 30_000;
export const SSO_MAX_HOPS = 2;

export type SsoBounceState = {
	count: number;
	firstAt: number;
	target?: string;
};

export function getBrowserSessionStorage(): Storage | null {
	try {
		return typeof window !== "undefined" ? window.sessionStorage : null;
	} catch {
		return null;
	}
}

export function readBounceState(storage: Pick<Storage, "getItem"> | null | undefined, now = Date.now()): SsoBounceState | null {
	if (!storage) return null;
	try {
		const raw = storage.getItem(SSO_BOUNCE_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as Partial<SsoBounceState>;
		if (typeof parsed.count !== "number" || typeof parsed.firstAt !== "number") return null;
		if (now - parsed.firstAt > SSO_WINDOW_MS) return null;
		return { count: parsed.count, firstAt: parsed.firstAt, target: parsed.target };
	} catch {
		return null;
	}
}

export function recordSsoBounce(
	target: string,
	storage: Pick<Storage, "getItem" | "setItem"> | null | undefined = getBrowserSessionStorage(),
	now = Date.now(),
): { allowAutoRedirect: boolean; count: number } {
	const prev = readBounceState(storage, now);
	const next: SsoBounceState = prev ? { count: prev.count + 1, firstAt: prev.firstAt, target } : { count: 1, firstAt: now, target };
	try {
		storage?.setItem(SSO_BOUNCE_KEY, JSON.stringify(next));
	} catch {
		// Ignore storage quota or private-browsing blocks.
	}
	return { allowAutoRedirect: next.count <= SSO_MAX_HOPS, count: next.count };
}

export function clearSsoBounce(storage: Pick<Storage, "removeItem"> | null | undefined = getBrowserSessionStorage()): void {
	try {
		storage?.removeItem(SSO_BOUNCE_KEY);
	} catch {
		// Ignore private-browsing storage errors.
	}
}
