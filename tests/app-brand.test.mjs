import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadApp } from "./helpers/real-db.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const { app } = await loadApp(
	"app-brand",
	`export * from "./src/lib/app-brand.ts";`,
);

test("APP_BRAND_LABELS exposes clean product names without BTH Mail prefix", () => {
	assert.deepEqual(app.APP_BRAND_LABELS, {
		mail: "Mail",
		calendar: "Calendar",
		drive: "Drive",
		contacts: "Contacts",
	});
});

test("resolveDashboardBrand maps mail and contacts routes cleanly", () => {
	for (const path of ["/inbox", "/sent", "/drafts", "/folders/abc", "/starred", "/trash"]) {
		assert.deepEqual(app.resolveDashboardBrand(path), { href: "/inbox", label: "Mail" });
	}
	assert.deepEqual(app.resolveDashboardBrand("/contacts"), { href: "/contacts", label: "Contacts" });
	assert.deepEqual(app.resolveDashboardBrand("/contacts/123"), { href: "/contacts", label: "Contacts" });
});

test("sidebar and public Drive headers wire explicit product brand labels", () => {
	const dashboardNav = readFileSync(join(ROOT, "src/components/dashboard-nav.tsx"), "utf8");
	assert.match(dashboardNav, /resolveDashboardBrand\(pathname\)/);
	assert.match(dashboardNav, /<SidebarHeader href=\{brand\.href\} label=\{brand\.label\} \/>/);

	for (const rel of ["src/app/(calendar)/calendar-logo-block.tsx", "src/app/(calendar)/calendar-mobile-upcoming.tsx"]) {
		const content = readFileSync(join(ROOT, rel), "utf8");
		assert.match(content, /<SidebarHeader href="\/calendar" label=\{APP_BRAND_LABELS\.calendar\} \/>/, rel);
	}

	const driveLayout = readFileSync(join(ROOT, "src/app/(drive)/layout.tsx"), "utf8");
	assert.match(driveLayout, /<SidebarHeader href="\/drive" label=\{APP_BRAND_LABELS\.drive\} \/>/);

	const publicDriveHeader = readFileSync(join(ROOT, "src/app/d/[token]/public-drive-header.tsx"), "utf8");
	assert.match(publicDriveHeader, /APP_BRAND_LABELS\.drive/);
	assert.doesNotMatch(publicDriveHeader, /appName/);
});

test("app brand and header modules obey <= 500 LoC/file and <= 20 LoC/function", () => {
	const allFiles = [
		"src/lib/app-brand.ts",
		"src/components/sidebar-header.tsx",
		"src/components/dashboard-nav.tsx",
		"src/app/(calendar)/calendar-logo-block.tsx",
		"src/app/(calendar)/calendar-mobile-upcoming.tsx",
		"src/app/(drive)/layout.tsx",
		"src/app/d/[token]/public-drive-header.tsx",
	];
	const fnFiles = allFiles.filter((rel) => rel !== "src/components/dashboard-nav.tsx");
	const fnDeclRe = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/;
	for (const rel of allFiles) {
		const lines = readFileSync(join(ROOT, rel), "utf8").split("\n");
		assert.ok(lines.length <= 500, `${rel} has ${lines.length} lines (> 500 LoC limit)`);
		if (!fnFiles.includes(rel)) continue;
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
