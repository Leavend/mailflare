import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadApp } from "./helpers/real-db.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const { app } = await loadApp(
	"drive-details-i18n",
	`export * from "./src/lib/i18n/utils.ts";`,
);

test("resolveLocaleFromAcceptLanguage picks best supported OS/browser locale", () => {
	assert.equal(app.resolveLocaleFromAcceptLanguage("id-ID,id;q=0.9,en-US;q=0.8"), "id");
	assert.equal(app.resolveLocaleFromAcceptLanguage("en-US,en;q=0.9"), "en");
	assert.equal(app.resolveLocaleFromAcceptLanguage("pt-BR,pt;q=0.9"), "pt-BR");
	assert.equal(app.resolveLocaleFromAcceptLanguage("pt;q=0.9"), "pt-PT");
	assert.equal(app.resolveLocaleFromAcceptLanguage("zh-Hans-CN,zh;q=0.9"), "zh-CN");
	assert.equal(app.resolveLocaleFromAcceptLanguage("fr;q=0.5,de;q=0.9,en;q=0.4"), "de");
	assert.equal(app.resolveLocaleFromAcceptLanguage("xx-YY,zz;q=0.8"), "en");
	assert.equal(app.resolveLocaleFromAcceptLanguage(null), "en");
});

test("serializeLocaleCookie preserves backward compatibility and supports optional domain", () => {
	assert.equal(app.serializeLocaleCookie("id", true), "mailflare-locale=id; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
	assert.equal(app.serializeLocaleCookie("id", false), "mailflare-locale=id; Path=/; Max-Age=31536000; SameSite=Lax");
	assert.equal(app.serializeLocaleCookie("id", true, "bontangtechnohub.com"), "mailflare-locale=id; Path=/; Max-Age=31536000; SameSite=Lax; Secure; Domain=bontangtechnohub.com");
});

test("new and updated Drive and i18n modules obey <= 500 LoC/file and <= 20 LoC/function", () => {
	const files = [
		"src/lib/i18n/utils.ts",
		"src/lib/i18n/server.ts",
		"src/components/account-language-row.tsx",
		"src/app/d/[token]/public-drive-header.tsx",
		"src/app/d/[token]/public-drive-list.tsx",
		"src/app/(drive)/drive-layout-toggle.tsx",
		"src/app/(drive)/drive-item-menu.tsx",
		"src/app/(drive)/drive-grid.tsx",
		"src/app/(drive)/drive-details-panel.tsx",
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
