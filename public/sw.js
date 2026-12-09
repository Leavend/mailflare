// Bump OFFLINE_CACHE whenever public/offline.html or navigation bypass rules change.
const OFFLINE_CACHE_PREFIX = "mailflare-offline-";
const OFFLINE_CACHE = `${OFFLINE_CACHE_PREFIX}v3`;
const OFFLINE_URL = "/offline.html";
const NAV_BYPASS_PATHS = ["/", "/login", "/setup", "/register", "/forgot-password", "/reset-password", "/drive", "/calendar", "/booking", "/contacts", "/api"];

function plain(response) {
	if (!response?.redirected) return response;
	return new Response(response.body, { status: 200, statusText: "OK", headers: response.headers });
}

function shouldBypassNavigation(urlString) {
	try {
		const { pathname } = new URL(urlString, self.location.origin);
		return NAV_BYPASS_PATHS.some((prefix) => (prefix === "/" ? pathname === "/" : pathname === prefix || pathname.startsWith(`${prefix}/`)));
	} catch {
		return false;
	}
}

async function handleNavigationFetch(event) {
	try {
		return (await event.preloadResponse) || (await fetch(event.request));
	} catch {
		return plain(await caches.match(OFFLINE_URL)) || Response.error();
	}
}

async function cleanupOldCaches() {
	const names = await caches.keys();
	await Promise.all(names.filter((name) => name.startsWith(OFFLINE_CACHE_PREFIX) && name !== OFFLINE_CACHE).map((name) => caches.delete(name)));
}

function healOfflineCache() {
	caches.open(OFFLINE_CACHE).then(async (cache) => {
		if (!(await cache.match(OFFLINE_URL))) await cache.add(OFFLINE_URL);
	}).catch(() => {});
}

async function onActivate() {
	await cleanupOldCaches();
	await self.registration.navigationPreload?.enable();
	await self.clients.claim();
	healOfflineCache();
}

self.addEventListener("install", (event) => {
	console.log("[sw] installed, activating immediately");
	event.waitUntil(caches.open(OFFLINE_CACHE).then((cache) => cache.addAll([OFFLINE_URL])).catch(() => {}));
	self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
	if (event.request.mode !== "navigate" || shouldBypassNavigation(event.request.url)) return;
	event.respondWith(handleNavigationFetch(event));
});

self.addEventListener("activate", (event) => {
	console.log("[sw] activated, claiming clients");
	event.waitUntil(onActivate());
});

self.addEventListener("message", (event) => {
	if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

const DEFAULT_NOTIFICATION = {
	title: "New email",
	body: "You have a new message",
	icon: "/icon-192.png",
	badge: "/icon-96.png",
	url: "/inbox",
};

async function syncAppBadge() {
	if (!("setAppBadge" in self.navigator)) return;
	try {
		const response = await fetch("/api/messages/counts", { credentials: "include" });
		if (!response.ok) return;
		const unread = (await response.json())?.counts?.folders?.inbox?.unread;
		if (typeof unread !== "number") return;
		await (unread > 0 ? self.navigator.setAppBadge(unread) : self.navigator.clearAppBadge());
	} catch {
		// Leave badge unchanged when offline or unauthenticated.
	}
}

function readPushPayload(event) {
	try {
		return { ...DEFAULT_NOTIFICATION, ...(event.data?.json() ?? {}) };
	} catch {
		return DEFAULT_NOTIFICATION;
	}
}

async function handlePushEvent(event) {
	const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
	if (windows.some((client) => client.visibilityState === "visible")) return;
	const payload = readPushPayload(event);
	await Promise.all([
		self.registration.showNotification(payload.title, {
			body: payload.body,
			icon: payload.icon,
			badge: payload.badge,
			tag: payload.tag,
			data: { url: payload.url },
		}),
		syncAppBadge(),
	]);
}

async function handleNotificationClick(target) {
	const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
	for (const client of windows) {
		if (client.url.startsWith(self.location.origin)) {
			await client.focus();
			await client.navigate(target);
			return;
		}
	}
	await self.clients.openWindow(target);
}

self.addEventListener("push", (event) => {
	event.waitUntil(handlePushEvent(event));
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const target = new URL(event.notification.data?.url || "/inbox", self.location.origin).href;
	event.waitUntil(handleNotificationClick(target));
});
