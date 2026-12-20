"use client";

import { useState } from "react";
import clsx from "clsx";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, Loader2, RotateCcw, X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { formatDriveSize } from "@/lib/drive/utils";
import { formatUploadEta, formatUploadSpeed } from "./drive-upload-metrics";
import type { DriveUploadEntry } from "./drive-upload-types";

type TranslateFn = (key: string, values?: Record<string, string | number>) => string;
type PanelProps = { uploads: DriveUploadEntry[]; onClose: () => void; onCancel?: (id: string) => void; onRetry?: (id: string) => void };
type RowProps = { entry: DriveUploadEntry; t: TranslateFn; onCancel?: (id: string) => void; onRetry?: (id: string) => void };

function isEntryActive(entry: DriveUploadEntry): boolean {
	return entry.status === "queued" || entry.status === "uploading" || entry.status === "finalizing";
}

function aggregateSummary(uploads: DriveUploadEntry[]) {
	const activeItems = uploads.filter(isEntryActive);
	const done = uploads.filter((entry) => entry.status === "done").length;
	const failed = uploads.filter((entry) => entry.status === "failed").length;
	const speedBps = activeItems.reduce((sum, entry) => sum + (entry.status === "uploading" ? entry.speedBps : 0), 0);
	const remainingBytes = activeItems.reduce((sum, entry) => sum + Math.max(0, entry.size - entry.loadedBytes), 0);
	const etaSeconds = speedBps > 1 && activeItems.some((e) => e.etaSeconds !== null) ? Math.ceil(remainingBytes / speedBps) : null;
	return { active: activeItems.length, done, failed, speedBps, etaSeconds };
}

function buildMetaLine(entry: DriveUploadEntry, t: TranslateFn): string {
	if (entry.status === "queued") return t("drive.uploadQueued");
	if (entry.status === "finalizing") return t("drive.uploadFinalizing");
	if (entry.status === "done") return formatDriveSize(entry.size);
	if (entry.status === "cancelled") return t("drive.uploadCancelled");
	if (entry.status === "failed") return entry.error ?? t("drive.uploadFailed", { name: entry.name });
	const progress = `${formatDriveSize(entry.loadedBytes)} / ${formatDriveSize(entry.size)}`;
	const speed = formatUploadSpeed(entry.speedBps);
	const eta = formatUploadEta(entry.etaSeconds);
	const etaText = eta ? t("drive.uploadEtaLeft", { eta }) : t("drive.uploadCalculatingEta");
	return [progress, speed, etaText].filter(Boolean).join(" · ");
}

function UploadPanelHeader({ summary, collapsed, onToggle, onClose, t }: { summary: ReturnType<typeof aggregateSummary>; collapsed: boolean; onToggle: () => void; onClose: () => void; t: TranslateFn }) {
	const eta = formatUploadEta(summary.etaSeconds);
	const title = summary.active ? t("drive.uploadingCount", { count: summary.active }) : t("drive.uploaded", { count: summary.done });
	const sub = summary.active && eta ? t("drive.uploadEtaLeft", { eta }) : summary.active ? formatUploadSpeed(summary.speedBps) : "";
	const btnCls = "flex h-7 w-7 items-center justify-center rounded-full text-neutral-600 transition-transform duration-150 hover:bg-neutral-200 active:scale-[0.97]";
	return (
		<header className="flex items-center justify-between gap-2 border-b border-neutral-100 bg-neutral-50 px-4 py-2.5 text-sm text-neutral-800">
			<div className="min-w-0 flex-1" aria-live="polite">
				<span className="font-medium">{title}</span>
				{sub && <span className="ml-2 text-xs tabular-nums text-neutral-500">{sub}</span>}
			</div>
			<div className="flex shrink-0 items-center gap-0.5">
				<button type="button" onClick={onToggle} aria-label={t(collapsed ? "drive.uploadExpand" : "drive.uploadMinimize")} className={btnCls}>{collapsed ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button>
				<button type="button" onClick={onClose} disabled={summary.active > 0} aria-label={t("navigation.close")} className={clsx(btnCls, "disabled:invisible")}><X size={15} /></button>
			</div>
		</header>
	);
}

function UploadProgressBar({ entry, valueText }: { entry: DriveUploadEntry; valueText: string }) {
	const isWorking = entry.status === "uploading" || entry.status === "finalizing";
	const scale = Math.max(0, Math.min(1, entry.percent / 100));
	return (
		<div className="mt-1.5 flex items-center gap-2.5">
			<div role="progressbar" aria-label={entry.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={entry.percent} aria-valuetext={valueText} className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-neutral-200">
				<div
					className={clsx("h-full w-full origin-left rounded-full transition-transform duration-150 ease-out will-change-transform", entry.status === "done" ? "bg-green-600" : "bg-blue-600", isWorking && "drive-upload-shimmer")}
					style={{ transform: `scaleX(${scale})` }}
				/>
			</div>
			<span className="w-9 shrink-0 text-right text-xs tabular-nums text-neutral-600">{entry.status === "queued" ? "—" : `${entry.percent}%`}</span>
		</div>
	);
}

function UploadRowActions({ entry, t, onCancel, onRetry }: RowProps) {
	if (entry.status === "done") return <CheckCircle2 size={16} className="shrink-0 text-green-600" aria-label={t("drive.uploadDone")} />;
	if (entry.status === "finalizing") return <Loader2 size={15} className="shrink-0 animate-spin text-blue-600" aria-hidden="true" />;
	if ((entry.status === "queued" || entry.status === "uploading") && onCancel) {
		return <button type="button" onClick={() => onCancel(entry.id)} aria-label={t("drive.uploadCancel")} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-neutral-500 transition-transform duration-150 hover:bg-neutral-100 hover:text-neutral-800 active:scale-[0.97]"><X size={14} /></button>;
	}
	if ((entry.status === "failed" || entry.status === "cancelled") && onRetry) {
		return (
			<div className="flex shrink-0 items-center gap-1">
				{entry.status === "failed" && <AlertCircle size={15} className="text-red-600" aria-hidden="true" />}
				<button type="button" onClick={() => onRetry(entry.id)} aria-label={t(entry.status === "cancelled" ? "drive.uploadResume" : "drive.uploadRetry")} className="flex h-6 w-6 items-center justify-center rounded-full text-blue-600 transition-transform duration-150 hover:bg-blue-50 active:scale-[0.97]"><RotateCcw size={14} /></button>
			</div>
		);
	}
	return entry.status === "failed" ? <AlertCircle size={16} className="shrink-0 text-red-600" aria-hidden="true" /> : null;
}

function UploadRow({ entry, t, onCancel, onRetry }: RowProps) {
	const meta = buildMetaLine(entry, t);
	const showBar = entry.status !== "failed" && entry.status !== "cancelled";
	const showTurbo = entry.turbo && entry.activeStreams > 1 && entry.status === "uploading";
	return (
		<li className="px-4 py-2.5 text-sm">
			<div className="flex items-center gap-2">
				<span className="min-w-0 flex-1 truncate font-medium text-neutral-900" title={entry.name}>{entry.name}</span>
				{showTurbo && <span className="shrink-0 rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">{t("drive.uploadTurbo", { streams: entry.activeStreams })}</span>}
				<UploadRowActions entry={entry} t={t} onCancel={onCancel} onRetry={onRetry} />
			</div>
			{showBar && <UploadProgressBar entry={entry} valueText={`${entry.percent}% · ${meta}`} />}
			<p className={clsx("mt-1 truncate text-xs tabular-nums", entry.status === "failed" ? "text-red-600" : "text-neutral-500")} title={meta}>{meta}</p>
			{entry.resumed && entry.status === "uploading" && <p className="mt-0.5 text-[11px] text-blue-600">{t("drive.resuming", { name: entry.name })}</p>}
		</li>
	);
}

export function DriveUploadPanel({ uploads, onClose, onCancel, onRetry }: PanelProps) {
	const { t } = useLanguage();
	const [collapsed, setCollapsed] = useState(false);
	if (!uploads.length) return null;
	const summary = aggregateSummary(uploads);
	return (
		<section aria-label={t("drive.uploads")} className="drive-upload-panel-enter fixed bottom-4 right-4 z-[90] w-[min(390px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xl">
			<UploadPanelHeader summary={summary} collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} onClose={onClose} t={t} />
			{!collapsed && (
				<ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto">
					{uploads.map((entry) => <UploadRow key={entry.id} entry={entry} t={t} onCancel={onCancel} onRetry={onRetry} />)}
				</ul>
			)}
		</section>
	);
}
