#!/usr/bin/env node
/**
 * Idempotent bulk account provisioning script for Mailflare / BTH Mail.
 * Reads an XLSX spreadsheet (columns: Email, Username, Password) using built-in
 * Node.js modules only (zero external dependencies) and provisions missing accounts
 * via `/api/v1/domains` and `/api/v1/accounts`.
 *
 * Usage:
 *   node scripts/provision-accounts-from-xlsx.mjs --file ./BTHMail_Accounts.xlsx --dry-run
 *   MAILFLARE_API_KEY=mf_... node scripts/provision-accounts-from-xlsx.mjs --file ./BTHMail_Accounts.xlsx --apply
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function parseArgs(argv) {
	const args = {
		file: "./BTHMail_Accounts.xlsx",
		apiUrl: "https://mail.bontangtechnohub.com",
		role: "user",
		apply: false,
		delayMs: 250,
		help: false,
	};
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === "--help" || arg === "-h") {
			args.help = true;
		} else if (arg === "--apply") {
			args.apply = true;
		} else if (arg === "--dry-run") {
			args.apply = false;
		} else if (arg === "--file" && argv[i + 1]) {
			args.file = argv[++i];
		} else if (arg === "--api-url" && argv[i + 1]) {
			args.apiUrl = argv[++i].replace(/\/+$/, "");
		} else if (arg === "--role" && argv[i + 1]) {
			args.role = argv[++i];
		} else if (arg === "--delay-ms" && argv[i + 1]) {
			args.delayMs = Number(argv[++i]);
		} else {
			throw new Error(`Unknown or incomplete argument: ${arg}`);
		}
	}
	if (args.role !== "user" && args.role !== "admin") {
		throw new Error(`Invalid --role "${args.role}": must be "user" or "admin"`);
	}
	if (!Number.isFinite(args.delayMs) || args.delayMs < 0) {
		throw new Error(`Invalid --delay-ms value`);
	}
	return args;
}

/** Minimal ZIP reader using the Central Directory (supports stored & deflate entries). */
function readZipEntries(buffer) {
	// Find End of Central Directory (EOCD) signature 0x06054b50
	let eocdOffset = -1;
	const minOffset = Math.max(0, buffer.length - 65557);
	for (let pos = buffer.length - 22; pos >= minOffset; pos -= 1) {
		if (buffer.readUInt32LE(pos) === 0x06054b50) {
			eocdOffset = pos;
			break;
		}
	}
	if (eocdOffset === -1) throw new Error("Invalid XLSX/ZIP file: EOCD signature not found");

	const entryCount = buffer.readUInt16LE(eocdOffset + 10);
	const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
	const entries = new Map();
	let cursor = cdOffset;

	for (let i = 0; i < entryCount; i += 1) {
		if (buffer.readUInt32LE(cursor) !== 0x02014b50) {
			throw new Error("Invalid XLSX/ZIP central directory entry");
		}
		const compressionMethod = buffer.readUInt16LE(cursor + 10);
		const compressedSize = buffer.readUInt32LE(cursor + 20);
		const fileNameLength = buffer.readUInt16LE(cursor + 28);
		const extraLength = buffer.readUInt16LE(cursor + 30);
		const commentLength = buffer.readUInt16LE(cursor + 32);
		const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
		const name = buffer.toString("utf8", cursor + 46, cursor + 46 + fileNameLength);
		cursor += 46 + fileNameLength + extraLength + commentLength;

		if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
			throw new Error(`Invalid ZIP local header for ${name}`);
		}
		const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
		const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
		const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
		const rawData = buffer.subarray(dataStart, dataStart + compressedSize);

		entries.set(name, () => {
			if (compressionMethod === 0) return rawData;
			if (compressionMethod === 8) return zlib.inflateRawSync(rawData);
			throw new Error(`Unsupported ZIP compression method ${compressionMethod} for ${name}`);
		});
	}
	return entries;
}

function decodeXmlEntities(text) {
	return text
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
		.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
		.replace(/&amp;/g, "&");
}

function parseSharedStrings(xml) {
	const strings = [];
	const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
	for (const match of xml.matchAll(siRegex)) {
		const parts = [];
		for (const tMatch of match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) {
			parts.push(decodeXmlEntities(tMatch[1]));
		}
		strings.push(parts.join(""));
	}
	return strings;
}

function columnLettersToIndex(ref) {
	const letters = ref.replace(/\d+$/, "");
	let index = 0;
	for (let i = 0; i < letters.length; i += 1) {
		index = index * 26 + (letters.charCodeAt(i) - 64);
	}
	return Math.max(0, index - 1);
}

function parseWorksheetRows(xml, sharedStrings) {
	const rows = [];
	const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
	for (const rowMatch of xml.matchAll(rowRegex)) {
		const cells = [];
		const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
		for (const cellMatch of rowMatch[1].matchAll(cellRegex)) {
			const attrs = cellMatch[1];
			const body = cellMatch[2];
			const refMatch = attrs.match(/\br="([A-Z]+\d+)"/);
			const typeMatch = attrs.match(/\bt="([^"]+)"/);
			const colIndex = refMatch ? columnLettersToIndex(refMatch[1]) : cells.length;
			const cellType = typeMatch ? typeMatch[1] : "";

			let value = "";
			if (cellType === "inlineStr") {
				const tMatch = body.match(/<t\b[^>]*>([\s\S]*?)<\/t>/);
				value = tMatch ? decodeXmlEntities(tMatch[1]) : "";
			} else {
				const vMatch = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
				if (vMatch) {
					const raw = decodeXmlEntities(vMatch[1]);
					if (cellType === "s") {
						const idx = Number(raw);
						value = Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : "";
					} else {
						value = raw;
					}
				}
			}
			while (cells.length <= colIndex) cells.push("");
			cells[colIndex] = value.trim();
		}
		if (cells.some((c) => c !== "")) {
			rows.push(cells);
		}
	}
	return rows;
}

function parseAccountsFromXlsx(filePath) {
	const buffer = fs.readFileSync(filePath);
	const entries = readZipEntries(buffer);
	const sharedStringsEntry = entries.get("xl/sharedStrings.xml");
	const sharedStrings = sharedStringsEntry ? parseSharedStrings(sharedStringsEntry().toString("utf8")) : [];
	const sheetEntry = entries.get("xl/worksheets/sheet1.xml");
	if (!sheetEntry) throw new Error("xl/worksheets/sheet1.xml not found in XLSX");

	const rows = parseWorksheetRows(sheetEntry().toString("utf8"), sharedStrings);
	if (rows.length < 2) throw new Error("No account rows found in XLSX");

	const header = rows[0].map((h) => h.toLowerCase());
	const emailIdx = header.indexOf("email");
	const usernameIdx = header.indexOf("username");
	const passwordIdx = header.indexOf("password");
	if (emailIdx === -1 || passwordIdx === -1) {
		throw new Error(`Expected "Email" and "Password" columns in header, got: ${JSON.stringify(rows[0])}`);
	}

	const accounts = [];
	const seenEmails = new Set();
	const errors = [];
	let predictablePasswordCount = 0;

	for (let i = 1; i < rows.length; i += 1) {
		const row = rows[i];
		const rawEmail = (row[emailIdx] ?? "").toLowerCase().trim();
		const rawUsername = usernameIdx !== -1 ? (row[usernameIdx] ?? "").toLowerCase().trim() : "";
		const password = row[passwordIdx] ?? "";
		const rowNum = i + 1;

		const parts = rawEmail.split("@");
		if (parts.length !== 2 || !parts[0] || !parts[1] || !parts[1].includes(".")) {
			errors.push(`Row ${rowNum}: invalid email "${rawEmail}"`);
			continue;
		}
		const [localPart, domain] = parts;
		if (rawUsername && rawUsername !== localPart) {
			errors.push(`Row ${rowNum}: username "${rawUsername}" does not match email local-part "${localPart}"`);
			continue;
		}
		if (seenEmails.has(rawEmail)) {
			errors.push(`Row ${rowNum}: duplicate email "${rawEmail}"`);
			continue;
		}
		seenEmails.add(rawEmail);

		if (password.length < 8) {
			errors.push(`Row ${rowNum} (${rawEmail}): password length < 8`);
			continue;
		}
		if (/^BTHMail@\d+$/i.test(password)) {
			predictablePasswordCount += 1;
		}

		accounts.push({ rowNum, email: rawEmail, username: localPart, domain, password });
	}

	return { accounts, errors, predictablePasswordCount };
}

async function apiRequest(baseUrl, apiKey, endpoint, options = {}) {
	const response = await fetch(`${baseUrl}${endpoint}`, {
		...options,
		headers: {
			Authorization: `Bearer ${apiKey}`,
			"Content-Type": "application/json",
			...(options.headers ?? {}),
		},
	});
	const text = await response.text();
	let data = null;
	try {
		data = text ? JSON.parse(text) : null;
	} catch {
		data = { raw: text };
	}
	return { ok: response.ok, status: response.status, data };
}

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	if (args.help) {
		console.log(`Usage: node scripts/provision-accounts-from-xlsx.mjs [options]
  --file <path>      Path to XLSX file (default: ./BTHMail_Accounts.xlsx)
  --api-url <url>    Mailflare base URL (default: https://mail.bontangtechnohub.com)
  --role <user|admin> Role for created accounts (default: user)
  --dry-run          Validate spreadsheet only without calling API (default)
  --apply            Provision missing accounts via /api/v1/accounts (requires MAILFLARE_API_KEY)
  --delay-ms <n>     Delay between POST requests in ms (default: 250)`);
		return;
	}

	const resolvedFile = path.resolve(args.file);
	const { accounts, errors, predictablePasswordCount } = parseAccountsFromXlsx(resolvedFile);

	console.log(`File: ${resolvedFile}`);
	console.log(`Mode: ${args.apply ? "APPLY" : "DRY-RUN"} | Target: ${args.apiUrl} | Role: ${args.role}`);
	console.log(`Parsed: ${accounts.length} valid accounts, ${errors.length} validation errors`);

	if (predictablePasswordCount > 0) {
		console.warn(`SECURITY WARNING: ${predictablePasswordCount} accounts use a sequential/predictable initial password pattern. Ensure users rotate passwords immediately after first sign-in.`);
	}
	if (errors.length > 0) {
		for (const err of errors) console.error(`  ERROR: ${err}`);
		process.exitCode = 1;
		return;
	}

	if (!args.apply) {
		for (const acc of accounts) {
			console.log(`  [DRY-RUN] Row ${acc.rowNum}: ${acc.email} (username=${acc.username}, domain=${acc.domain}, password=***len:${acc.password.length})`);
		}
		console.log("Dry-run passed. Re-run with MAILFLARE_API_KEY=... --apply to provision missing accounts.");
		return;
	}

	const apiKey = process.env.MAILFLARE_API_KEY?.trim();
	if (!apiKey) {
		console.error("Missing MAILFLARE_API_KEY environment variable (required for --apply).");
		process.exitCode = 1;
		return;
	}

	const domainsRes = await apiRequest(args.apiUrl, apiKey, "/api/v1/domains");
	if (!domainsRes.ok) {
		console.error(`Failed to list domains (${domainsRes.status}):`, JSON.stringify(domainsRes.data));
		process.exitCode = 1;
		return;
	}
	const domainMap = new Map(
		(domainsRes.data?.domains ?? []).map((d) => [String(d.hostname).toLowerCase(), d.id]),
	);

	const accountsRes = await apiRequest(args.apiUrl, apiKey, "/api/v1/accounts");
	if (!accountsRes.ok) {
		console.error(`Failed to list existing accounts (${accountsRes.status}):`, JSON.stringify(accountsRes.data));
		process.exitCode = 1;
		return;
	}
	const existingEmails = new Set(
		(accountsRes.data?.accounts ?? []).map((a) => String(a.email).toLowerCase()),
	);

	let created = 0;
	let skipped = 0;
	let failed = 0;

	for (const acc of accounts) {
		if (existingEmails.has(acc.email)) {
			console.log(`  [SKIPPED_EXISTS] ${acc.email}`);
			skipped += 1;
			continue;
		}
		const domainId = domainMap.get(acc.domain);
		if (!domainId) {
			console.error(`  [FAILED] ${acc.email} -> Domain "${acc.domain}" not found on target`);
			failed += 1;
			continue;
		}

		const res = await apiRequest(args.apiUrl, apiKey, "/api/v1/accounts", {
			method: "POST",
			body: JSON.stringify({
				username: acc.username,
				domainId,
				password: acc.password,
				role: args.role,
				useAllDomains: false,
				aliases: [],
			}),
		});

		if (res.ok) {
			console.log(`  [CREATED] ${acc.email}`);
			created += 1;
			existingEmails.add(acc.email);
		} else {
			console.error(`  [FAILED] ${acc.email} (${res.status}):`, JSON.stringify(res.data));
			failed += 1;
		}

		if (args.delayMs > 0) await sleep(args.delayMs);
	}

	console.log(`\nSummary: total=${accounts.length}, created=${created}, skipped=${skipped}, failed=${failed}`);
	if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
	console.error(err instanceof Error ? err.message : err);
	process.exitCode = 1;
});
