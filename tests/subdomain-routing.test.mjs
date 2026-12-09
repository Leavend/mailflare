import assert from "node:assert/strict";
import test from "node:test";
import nextServer from "next/server.js";
const { NextResponse } = nextServer;
import { loadApp } from "./helpers/real-db.mjs";

const { app } = await loadApp(
	"subdomain-routing",
	`
	export * from "./src/lib/subdomains.ts";
	export { cookieOptions, resolveCookieDomain, setScopedCookie, ACCOUNTS_COOKIE } from "./src/lib/auth/accounts.ts";
	export { expectedRequestOrigins, isSameOriginRequest } from "./src/lib/auth/origin.ts";
	export { getCurrentUser } from "./src/lib/auth/cookies.ts";
	export { isRealtimeOriginAllowed } from "./server/runtime/realtime-origin.ts";
`,
	{
		mocks: {
			"next/headers": `export async function cookies(){ return { get: (name) => name === "ep_session" ? { value: globalThis.__testCookieSession } : undefined }; }`,
			"@/lib/auth/session": `
				export const SESSION_COOKIE = "ep_session";
				export async function getUserFromSession(_env, token) {
					if (token === "cookie-bob") return { id: "bob", email: "bob@bontangtechnohub.com", disabled: false, deletedAt: null };
					if (token === "bearer-alice") return { id: "alice", email: "alice@bontangtechnohub.com", disabled: false, deletedAt: null };
					return null;
				}
				export async function hashSessionToken(t) { return "h:" + t; }
			`,
		},
	},
);

const ENV = {
	MAILFLARE_RUNTIME: "node",
	APP_URL: "https://mail.bontangtechnohub.com",
	DRIVE_URL: "https://drive.bontangtechnohub.com",
	CALENDAR_URL: "https://calendar.bontangtechnohub.com",
	CONTACTS_URL: "https://contact.bontangtechnohub.com",
	COOKIE_DOMAIN: "bontangtechnohub.com",
	TRUST_PROXY: "1",
};

const CONFIG = app.getSubdomainConfigFromEnv(ENV);

function withNodeEnv(env, run) {
	globalThis.__mailflareNodeEnv = env;
	try {
		return run();
	} finally {
		delete globalThis.__mailflareNodeEnv;
	}
}

test("resolveSubdomainRedirect routes mail paths, subdomains, root entries, and /login?next= accurately", () => {
	// mail -> dedicated subdomains
	assert.equal(
		app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/drive", search: "?view=shared", method: "GET", config: CONFIG }),
		"https://drive.bontangtechnohub.com/drive?view=shared",
	);
	assert.equal(
		app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/calendar", search: "", method: "HEAD", config: CONFIG }),
		"https://calendar.bontangtechnohub.com/calendar",
	);
	assert.equal(
		app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/booking/abc", search: "", method: "GET", config: CONFIG }),
		"https://calendar.bontangtechnohub.com/booking/abc",
	);
	assert.equal(
		app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/contacts", search: "?q=budi", method: "GET", config: CONFIG }),
		"https://contact.bontangtechnohub.com/contacts?q=budi",
	);

	// Subdomain root -> app root path
	assert.equal(
		app.resolveSubdomainRedirect({ host: "drive.bontangtechnohub.com", pathname: "/", search: "", method: "GET", config: CONFIG }),
		"/drive",
	);
	assert.equal(
		app.resolveSubdomainRedirect({ host: "calendar.bontangtechnohub.com", pathname: "/", search: "?view=week", method: "GET", config: CONFIG }),
		"/calendar?view=week",
	);
	assert.equal(
		app.resolveSubdomainRedirect({ host: "contact.bontangtechnohub.com", pathname: "/", search: "", method: "GET", config: CONFIG }),
		"/contacts",
	);
	assert.equal(
		app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/", search: "", method: "GET", config: CONFIG }),
		null,
	);

	// Subdomains -> canonical mail/auth/settings paths + login return URL
	assert.equal(
		app.resolveSubdomainRedirect({ host: "drive.bontangtechnohub.com", pathname: "/inbox", search: "", method: "GET", config: CONFIG }),
		"https://mail.bontangtechnohub.com/inbox",
	);
	assert.equal(
		app.resolveSubdomainRedirect({ host: "calendar.bontangtechnohub.com", pathname: "/settings/account", search: "", method: "GET", config: CONFIG }),
		"https://mail.bontangtechnohub.com/settings/account",
	);
	assert.equal(
		app.resolveSubdomainRedirect({ host: "drive.bontangtechnohub.com", pathname: "/login", search: "", method: "GET", config: CONFIG }),
		"https://mail.bontangtechnohub.com/login?next=https%3A%2F%2Fdrive.bontangtechnohub.com%2Fdrive",
	);
	assert.equal(
		app.resolveSubdomainRedirect({ host: "contact.bontangtechnohub.com", pathname: "/login", search: "?add=1", method: "GET", config: CONFIG }),
		"https://mail.bontangtechnohub.com/login?add=1&next=https%3A%2F%2Fcontact.bontangtechnohub.com%2Fcontacts",
	);

	// Canonical routes never redirect
	assert.equal(app.resolveSubdomainRedirect({ host: "drive.bontangtechnohub.com", pathname: "/drive", method: "GET", config: CONFIG }), null);
	assert.equal(app.resolveSubdomainRedirect({ host: "calendar.bontangtechnohub.com", pathname: "/calendar", method: "GET", config: CONFIG }), null);
	assert.equal(app.resolveSubdomainRedirect({ host: "contact.bontangtechnohub.com", pathname: "/contacts", method: "GET", config: CONFIG }), null);
	assert.equal(app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/inbox", method: "GET", config: CONFIG }), null);

	// Shared public links, APIs, DAV, RSC, and mutations never redirect
	for (const bypassPath of ["/api/drive/items", "/_next/static/chunk.js", "/dav/principals", "/.well-known/caldav", "/jmap", "/mcp", "/d/tok1", "/c/user", "/book/u1/e1"]) {
		assert.equal(app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: bypassPath, method: "GET", config: CONFIG }), null);
	}
	assert.equal(app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/drive", method: "POST", config: CONFIG }), null);
	assert.equal(app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/drive", method: "GET", isRsc: true, config: CONFIG }), null);
	assert.equal(app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/drive", method: "GET", config: app.getSubdomainConfigFromEnv({ APP_URL: ENV.APP_URL }) }), null);
});

test("sanitizeNextRedirect, resolveAppHref, and normalizeCookieDomain validate cross-subdomain targets safely", () => {
	const allowed = app.getAllowedAppOrigins(ENV);
	assert.equal(app.normalizeCookieDomain(" bontangtechnohub.com "), ".bontangtechnohub.com");
	assert.equal(app.normalizeCookieDomain(".bontangtechnohub.com."), ".bontangtechnohub.com");
	assert.equal(app.normalizeCookieDomain("localhost"), null);
	assert.equal(app.normalizeCookieDomain("149.41.196.183"), null);
	assert.equal(app.normalizeCookieDomain(".com"), null);

	assert.equal(app.sanitizeNextRedirect("/inbox", allowed), "/inbox");
	assert.equal(app.sanitizeNextRedirect("https://drive.bontangtechnohub.com/drive?view=shared", allowed), "https://drive.bontangtechnohub.com/drive?view=shared");
	assert.equal(app.sanitizeNextRedirect("https://evil.example.com/phish", allowed), "/inbox");
	assert.equal(app.sanitizeNextRedirect("//evil.example.com", allowed), "/inbox");
	assert.equal(app.sanitizeNextRedirect("javascript:alert(1)", allowed), "/inbox");
	assert.equal(app.sanitizeNextRedirect("/\\evil.com", allowed), "/inbox");

	assert.deepEqual(app.resolveAppHref("/drive", CONFIG, "https://mail.bontangtechnohub.com"), {
		href: "https://drive.bontangtechnohub.com/drive",
		external: true,
	});
	assert.deepEqual(app.resolveAppHref("/drive?view=shared", CONFIG, "https://drive.bontangtechnohub.com"), {
		href: "/drive?view=shared",
		external: false,
	});
	assert.deepEqual(app.resolveAppHref("/inbox", CONFIG, "https://contact.bontangtechnohub.com"), {
		href: "https://mail.bontangtechnohub.com/inbox",
		external: true,
	});
	assert.equal(
		app.buildLoginRedirectUrl(CONFIG, "https://drive.bontangtechnohub.com/drive?view=shared", true),
		"https://mail.bontangtechnohub.com/login?add=1&next=https%3A%2F%2Fdrive.bontangtechnohub.com%2Fdrive%3Fview%3Dshared",
	);
});

test("setScopedCookie emits parent Domain cookie alongside legacy host-only expiry header (RFC 6265)", () => {
	const response = NextResponse.json({ ok: true });
	withNodeEnv(ENV, () => {
		app.setScopedCookie(response, "ep_session", "tok-123", 3600, ENV);
	});
	const setCookies = response.headers.getSetCookie();
	assert.ok(setCookies.some((c) => c.includes("ep_session=tok-123") && /Domain=\.?bontangtechnohub\.com/i.test(c) && /HttpOnly/i.test(c)));
	assert.ok(setCookies.some((c) => c.startsWith("ep_session=;") && c.includes("Max-Age=0") && !/Domain=/i.test(c)));

	// Without COOKIE_DOMAIN, only host-only cookie is written
	const hostOnly = NextResponse.json({ ok: true });
	withNodeEnv({ MAILFLARE_RUNTIME: "node" }, () => {
		app.setScopedCookie(hostOnly, "ep_session", "tok-local", 3600, {});
	});
	const hostCookies = hostOnly.headers.getSetCookie();
	assert.equal(hostCookies.length, 1);
	assert.equal(/Domain=/i.test(hostCookies[0]), false);
});

test("multi-origin CSRF and WebSocket checks trust configured subdomains while blocking untrusted siblings and cross-site", async () => {
	withNodeEnv(ENV, () => {
		for (const origin of [
			"https://mail.bontangtechnohub.com",
			"https://drive.bontangtechnohub.com",
			"https://calendar.bontangtechnohub.com",
			"https://contact.bontangtechnohub.com",
		]) {
			assert.equal(
				app.isSameOriginRequest(new Request("http://0.0.0.0:3000/api/drive/items", { method: "POST", headers: { Origin: origin } })),
				true,
				`Expected configured origin ${origin} to be accepted`,
			);
			assert.equal(
				app.isRealtimeOriginAllowed(
					{ host: "0.0.0.0:3000", origin },
					{ appUrl: ENV.APP_URL, allowedOrigins: app.getAllowedAppOrigins(ENV), trustProxy: true },
				),
				true,
				`Expected realtime handshake from ${origin} to be accepted`,
			);
		}

		// Untrusted sibling subdomain on the same parent domain MUST be refused
		assert.equal(
			app.isSameOriginRequest(new Request("http://0.0.0.0:3000/api/drive/items", { method: "POST", headers: { Origin: "https://evil.bontangtechnohub.com" } })),
			false,
		);
		assert.equal(
			app.isSameOriginRequest(new Request("http://0.0.0.0:3000/api/drive/items", { method: "POST", headers: { "Sec-Fetch-Site": "same-site", Origin: "https://drive.bontangtechnohub.com" } })),
			false,
		);
		assert.equal(
			app.isRealtimeOriginAllowed(
				{ host: "0.0.0.0:3000", origin: "https://evil.bontangtechnohub.com" },
				{ appUrl: ENV.APP_URL, allowedOrigins: app.getAllowedAppOrigins(ENV), trustProxy: true },
			),
			false,
		);
	});

	// Same-origin browser requests prefer shared HttpOnly cookie over stale per-subdomain Bearer token
	globalThis.__testCookieSession = "cookie-bob";
	try {
		const browserUser = await app.getCurrentUser(
			{},
			new Request("https://drive.bontangtechnohub.com/api/auth/me", {
				method: "GET",
				headers: {
					"Sec-Fetch-Site": "same-origin",
					Authorization: "Bearer bearer-alice",
				},
			}),
		);
		assert.equal(browserUser?.id, "bob");

		// Pure Bearer API/mobile requests (without Sec-Fetch-Site: same-origin) continue using Bearer
		const apiUser = await app.getCurrentUser(
			{},
			new Request("https://mail.bontangtechnohub.com/api/v1/messages", {
				method: "POST",
				headers: { Authorization: "Bearer bearer-alice" },
			}),
		);
		assert.equal(apiUser?.id, "alice");
	} finally {
		delete globalThis.__testCookieSession;
	}
});
