import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import nextServer from "next/server.js";
const { NextResponse } = nextServer;
import { loadApp } from "./helpers/real-db.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const { app, newDatabase } = await loadApp(
	"subdomain-routing",
	`
	export * from "./src/lib/subdomains.ts";
	export * from "./src/lib/auth/sso-circuit-breaker.ts";
	export { cookieOptions, resolveCookieDomain, setScopedCookie, ACCOUNTS_COOKIE } from "./src/lib/auth/accounts.ts";
	export { createSession, SESSION_COOKIE } from "./src/lib/auth/session.ts";
	export { expectedRequestOrigins, isSameOriginRequest } from "./src/lib/auth/origin.ts";
	export { getCurrentUser } from "./src/lib/auth/cookies.ts";
	export { isRealtimeOriginAllowed } from "./server/runtime/realtime-origin.ts";
	export { GET as ssoSyncGET } from "./src/app/api/auth/sso-sync/route.ts";
`,
	{
		mocks: {
			"next/headers": `export async function cookies(){
				const raw = globalThis.__testCookieSession;
				const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
				return {
					get: (name) => name === "ep_session" && values[0] !== undefined ? { value: values[0] } : undefined,
					getAll: (name) => name === "ep_session" ? values.map((value) => ({ value })) : [],
				};
			}`,
			"@/lib/cloudflare": `export function getEnv(){ return globalThis.__mailflareNodeEnv ?? {}; }`,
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

async function withNodeEnv(env, run) {
	globalThis.__mailflareNodeEnv = env;
	try {
		return await run();
	} finally {
		delete globalThis.__mailflareNodeEnv;
	}
}

test("resolveSubdomainRedirect routes mail paths, subdomains, root entries, and /login?next= accurately", () => {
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

	assert.equal(app.resolveSubdomainRedirect({ host: "drive.bontangtechnohub.com", pathname: "/drive", method: "GET", config: CONFIG }), null);
	assert.equal(app.resolveSubdomainRedirect({ host: "calendar.bontangtechnohub.com", pathname: "/calendar", method: "GET", config: CONFIG }), null);
	assert.equal(app.resolveSubdomainRedirect({ host: "contact.bontangtechnohub.com", pathname: "/contacts", method: "GET", config: CONFIG }), null);
	assert.equal(app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/inbox", method: "GET", config: CONFIG }), null);

	for (const bypassPath of ["/api/drive/items", "/api/auth/sso-sync", "/_next/static/chunk.js", "/dav/principals", "/.well-known/caldav", "/jmap", "/mcp", "/d/tok1", "/c/user", "/book/u1/e1"]) {
		assert.equal(app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: bypassPath, method: "GET", config: CONFIG }), null);
	}
	assert.equal(app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/drive", method: "POST", config: CONFIG }), null);
	assert.equal(app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/drive", method: "GET", isRsc: true, config: CONFIG }), null);
	assert.equal(app.resolveSubdomainRedirect({ host: "mail.bontangtechnohub.com", pathname: "/drive", method: "GET", config: app.getSubdomainConfigFromEnv({ APP_URL: ENV.APP_URL }) }), null);
});

test("sanitizeNextRedirect, resolveAppHref, normalizeCookieDomain, and buildLoginRedirectUrl validate cross-subdomain flows", () => {
	const allowed = app.getAllowedAppOrigins(ENV);
	assert.equal(app.normalizeCookieDomain(" bontangtechnohub.com "), "bontangtechnohub.com");
	assert.equal(app.normalizeCookieDomain(".bontangtechnohub.com."), "bontangtechnohub.com");
	assert.equal(app.normalizeCookieDomain("localhost"), null);
	assert.equal(app.normalizeCookieDomain("149.41.196.183"), null);
	assert.equal(app.normalizeCookieDomain(".com"), null);

	assert.equal(app.sanitizeNextRedirect("/inbox", allowed), "/inbox");
	assert.equal(app.sanitizeNextRedirect("https://drive.bontangtechnohub.com/drive?view=shared", allowed), "https://drive.bontangtechnohub.com/drive?view=shared");
	assert.equal(app.sanitizeNextRedirect("https://evil.example.com/phish", allowed), "/inbox");
	assert.equal(app.sanitizeNextRedirect("//evil.example.com", allowed), "/inbox");
	assert.equal(app.sanitizeNextRedirect("javascript:alert(1)", allowed), "/inbox");
	assert.equal(app.sanitizeNextRedirect("/\\evil.com", allowed), "/inbox");

	assert.equal(app.isCrossOriginUrl("https://drive.bontangtechnohub.com/drive", "https://mail.bontangtechnohub.com"), true);
	assert.equal(app.isCrossOriginUrl("https://mail.bontangtechnohub.com/inbox", "https://mail.bontangtechnohub.com"), false);
	assert.equal(app.isCrossOriginUrl("/inbox", "https://mail.bontangtechnohub.com"), false);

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
	assert.equal(
		app.buildLoginRedirectUrl(CONFIG, "https://drive.bontangtechnohub.com/drive", { ssoReset: true }),
		"https://mail.bontangtechnohub.com/login?sso_reset=1&next=https%3A%2F%2Fdrive.bontangtechnohub.com%2Fdrive",
	);
});

test("setScopedCookie preserves multi-cookie parent Domain headers alongside host-only Max-Age=0 purges", async () => {
	const response = NextResponse.json({ ok: true });
	await withNodeEnv(ENV, () => {
		app.setScopedCookie(response, "ep_session", "tok-123", 3600, ENV);
		app.setScopedCookie(response, "ep_accounts", "tok-123.tok-456", 3600, ENV);
	});
	const setCookies = response.headers.getSetCookie();
	assert.equal(setCookies.length, 4);
	assert.ok(setCookies.some((c) => c.includes("ep_session=tok-123") && c.includes("Domain=bontangtechnohub.com") && /HttpOnly/i.test(c)));
	assert.ok(setCookies.some((c) => c.startsWith("ep_session=;") && c.includes("Max-Age=0") && !/Domain=/i.test(c)));
	assert.ok(setCookies.some((c) => c.includes("ep_accounts=tok-123.tok-456") && c.includes("Domain=bontangtechnohub.com")));
	assert.ok(setCookies.some((c) => c.startsWith("ep_accounts=;") && c.includes("Max-Age=0") && !/Domain=/i.test(c)));

	const hostOnly = NextResponse.json({ ok: true });
	await withNodeEnv({ MAILFLARE_RUNTIME: "node" }, () => {
		app.setScopedCookie(hostOnly, "ep_session", "tok-local", 3600, {});
	});
	const hostCookies = hostOnly.headers.getSetCookie();
	assert.equal(hostCookies.length, 1);
	assert.equal(/Domain=/i.test(hostCookies[0]), false);
});

test("sso-sync promotes valid legacy host-only cookies and resets invalid sessions safely", async (t) => {
	const { env: dbEnv } = await newDatabase(
		t,
		`INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES
			('bob', 'bob@bontangtechnohub.com', 'hash', 'Bob', 'user', 1),
			('alice', 'alice@bontangtechnohub.com', 'hash', 'Alice', 'user', 1);`,
	);
	const bobToken = await app.createSession(dbEnv, "bob");
	await withNodeEnv({ ...ENV, ...dbEnv }, async () => {
		const validRes = await app.ssoSyncGET(
			new Request("http://0.0.0.0:3000/api/auth/sso-sync?next=https%3A%2F%2Fdrive.bontangtechnohub.com%2Fdrive", {
				headers: { Cookie: `ep_session=${bobToken}` },
			}),
		);
		assert.equal(validRes.status, 302);
		assert.equal(validRes.headers.get("location"), "https://drive.bontangtechnohub.com/drive");
		assert.equal(validRes.headers.get("cache-control"), "no-store");
		const setCookies = validRes.headers.getSetCookie();
		assert.equal(setCookies.length, 4);
		assert.ok(setCookies.some((c) => c.includes(`ep_session=${bobToken}`) && c.includes("Domain=bontangtechnohub.com")));
		assert.ok(setCookies.some((c) => c.startsWith("ep_session=;") && c.includes("Max-Age=0") && !/Domain=/i.test(c)));
		assert.ok(setCookies.some((c) => c.includes(`ep_accounts=${bobToken}`) && c.includes("Domain=bontangtechnohub.com")));
		assert.ok(setCookies.some((c) => c.startsWith("ep_accounts=;") && c.includes("Max-Age=0") && !/Domain=/i.test(c)));

		const invalidRes = await app.ssoSyncGET(
			new Request("http://0.0.0.0:3000/api/auth/sso-sync?next=https%3A%2F%2Fdrive.bontangtechnohub.com%2Fdrive", {
				headers: { Cookie: "ep_session=expired-token" },
			}),
		);
		assert.equal(invalidRes.status, 302);
		assert.equal(
			invalidRes.headers.get("location"),
			"https://mail.bontangtechnohub.com/login?sso_reset=1&next=https%3A%2F%2Fdrive.bontangtechnohub.com%2Fdrive",
		);
		assert.ok(invalidRes.headers.getSetCookie().some((c) => c.startsWith("ep_session=;") && c.includes("Max-Age=0")));

		const phishRes = await app.ssoSyncGET(
			new Request("http://0.0.0.0:3000/api/auth/sso-sync?next=https%3A%2F%2Fevil.example.com%2Fsteal", {
				headers: { Cookie: `ep_session=${bobToken}` },
			}),
		);
		assert.equal(phishRes.status, 302);
		assert.equal(phishRes.headers.get("location"), "https://mail.bontangtechnohub.com/inbox");
	});
});

test("SSO circuit breaker stops infinite subdomain bounces after threshold and resets outside window", () => {
	const store = new Map();
	const storage = {
		getItem: (k) => store.get(k) ?? null,
		setItem: (k, v) => store.set(k, v),
		removeItem: (k) => store.delete(k),
	};
	const t0 = 1_700_000_000_000;
	assert.deepEqual(app.recordSsoBounce("https://drive.bontangtechnohub.com/drive", storage, t0), { allowAutoRedirect: true, count: 1 });
	assert.deepEqual(app.recordSsoBounce("https://drive.bontangtechnohub.com/drive", storage, t0 + 500), { allowAutoRedirect: true, count: 2 });
	assert.deepEqual(app.recordSsoBounce("https://drive.bontangtechnohub.com/drive", storage, t0 + 1000), { allowAutoRedirect: false, count: 3 });

	app.clearSsoBounce(storage);
	assert.equal(app.readBounceState(storage, t0 + 1500), null);
	assert.deepEqual(app.recordSsoBounce("https://drive.bontangtechnohub.com/drive", storage, t0 + 2000), { allowAutoRedirect: true, count: 1 });
	assert.deepEqual(app.recordSsoBounce("https://drive.bontangtechnohub.com/drive", storage, t0 + 2000 + app.SSO_WINDOW_MS + 1), { allowAutoRedirect: true, count: 1 });
});

test("multi-origin CSRF, WebSocket, and same-origin session precedence hold with real DB", async (t) => {
	const { env: dbEnv } = await newDatabase(
		t,
		`INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES
			('bob', 'bob@bontangtechnohub.com', 'hash', 'Bob', 'user', 1),
			('alice', 'alice@bontangtechnohub.com', 'hash', 'Alice', 'user', 1);`,
	);
	const bobToken = await app.createSession(dbEnv, "bob");
	const aliceToken = await app.createSession(dbEnv, "alice");

	await withNodeEnv(ENV, async () => {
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

	globalThis.__testCookieSession = bobToken;
	try {
		const browserUser = await app.getCurrentUser(
			dbEnv,
			new Request("https://drive.bontangtechnohub.com/api/auth/me", {
				method: "GET",
				headers: { "Sec-Fetch-Site": "same-origin", Authorization: `Bearer ${aliceToken}` },
			}),
		);
		assert.equal(browserUser?.id, "bob");

		// Duplicate stale host-only + live parent-domain ep_session still resolves active user
		globalThis.__testCookieSession = ["stale-host-only-token", bobToken];
		const dupCookieUser = await app.getCurrentUser(
			dbEnv,
			new Request("https://drive.bontangtechnohub.com/api/auth/me", {
				method: "GET",
				headers: { "Sec-Fetch-Site": "same-origin" },
			}),
		);
		assert.equal(dupCookieUser?.id, "bob");

		const apiUser = await app.getCurrentUser(
			dbEnv,
			new Request("https://mail.bontangtechnohub.com/api/v1/messages", {
				method: "POST",
				headers: { Authorization: `Bearer ${aliceToken}` },
			}),
		);
		assert.equal(apiUser?.id, "alice");
	} finally {
		delete globalThis.__testCookieSession;
	}
});

test("routing and SSO modules obey strict <= 500 LoC per file and <= 20 LoC per function limits", () => {
	const files = [
		"src/lib/subdomains.ts",
		"src/lib/auth/sso-circuit-breaker.ts",
		"src/components/app-hosts-provider.tsx",
		"src/lib/auth/accounts.ts",
		"src/lib/auth/cookies.ts",
		"src/lib/auth/origin.ts",
		"src/lib/auth/login-response.ts",
		"src/lib/auth/client.ts",
		"src/app/api/auth/sso-sync/route.ts",
		"src/app/(auth)/login/page.tsx",
		"src/components/auth/auth-guard-utils.ts",
		"src/components/auth/auth-guard.tsx",
		"public/sw.js",
		"server/runtime/realtime-origin.ts",
	];
	const fnDeclRe = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/;
	for (const rel of files) {
		const lines = readFileSync(join(ROOT, rel), "utf8").split("\n");
		assert.ok(lines.length <= 500, `${rel} has ${lines.length} lines (> 500 LoC limit)`);
		for (let i = 0; i < lines.length; i++) {
			const match = fnDeclRe.exec(lines[i].trim());
			if (!match) continue;
			let depth = 0;
			let started = false;
			let end = i;
			for (let j = i; j < lines.length; j++) {
				for (const ch of lines[j]) {
					if (ch === "{") { depth++; started = true; }
					else if (ch === "}") depth--;
				}
				if (started && depth === 0) { end = j; break; }
			}
			const span = end - i + 1;
			assert.ok(span <= 20, `${rel}:${i + 1} function ${match[1]} has ${span} lines (> 20 LoC limit)`);
		}
	}
});
