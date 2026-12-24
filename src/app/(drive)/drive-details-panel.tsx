"use client";

import type { MouseEvent } from "react";
import clsx from "clsx";
import { Download, Folder, Share2, X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { formatDriveSize } from "@/lib/drive/utils";
import type { DriveItemDto } from "@/lib/drive/types";
import { DriveOwnerAvatar } from "./drive-owner-avatar";
import { driveFileUrl, driveIconFor } from "./drive-utils";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

type Props = {
	selected: DriveItemDto[];
	allItems: DriveItemDto[];
	locationLabel: string;
	onClose: () => void;
	onShare: (item: DriveItemDto) => void;
	onDownload: (event: MouseEvent, item: DriveItemDto) => void;
};

function MetaRow({ label, value }: { label: string; value: React.ReactNode }) {
	return (
		<div className="space-y-0.5">
			<dt className="text-xs font-medium text-neutral-500">{label}</dt>
			<dd className="break-words text-sm text-neutral-800">{value}</dd>
		</div>
	);
}

function ItemPreviewActions({ item, onShare, onDownload }: { item: DriveItemDto; onShare: (item: DriveItemDto) => void; onDownload: (e: MouseEvent, item: DriveItemDto) => void }) {
	const { t } = useLanguage();
	const { Icon, className } = driveIconFor(item);
	const isImage = item.contentType.startsWith("image/") && item.contentType !== "image/svg+xml";
	return (
		<>
			<div className="flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-xl bg-neutral-100">{isImage ? <img src={driveFileUrl(item)} alt={item.name} className="h-full w-full object-cover" /> : <Icon size={40} className={className} fill={item.kind === "folder" ? "currentColor" : "none"} />}</div>
			<div className="flex flex-wrap gap-2">
				{item.kind === "file" && <a href={driveFileUrl(item, true)} onClick={(e) => onDownload(e, item)} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-neutral-300 px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50"><Download size={14} />{t("drive.download")}</a>}
				{item.role === "owner" && !item.trashedAt && <button type="button" onClick={() => onShare(item)} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-neutral-300 px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50"><Share2 size={14} />{t("drive.share")}</button>}
			</div>
		</>
	);
}

function SingleItemDetails({ item, locationLabel, onShare, onDownload }: { item: DriveItemDto; locationLabel: string; onShare: (item: DriveItemDto) => void; onDownload: (e: MouseEvent, item: DriveItemDto) => void }) {
	const { t } = useLanguage();
	const accessText = item.linkToken ? t("drive.linkAccess") : item.shared ? t("drive.sharedAccess") : t("drive.privateAccess");
	return (
		<div className="space-y-5">
			<ItemPreviewActions item={item} onShare={onShare} onDownload={onDownload} />
			<dl className="space-y-3 border-t border-neutral-200/80 pt-4">
				<MetaRow label={t("drive.itemType")} value={item.kind === "folder" ? t("drive.folderType") : item.contentType || "—"} />
				<MetaRow label={t("drive.fileSize")} value={item.kind === "file" ? formatDriveSize(item.size) : "—"} />
				<MetaRow label={t("drive.location")} value={locationLabel} />
				<MetaRow label={t("drive.owner")} value={<span className="inline-flex items-center gap-2"><DriveOwnerAvatar item={item} /><span>{item.role === "owner" ? t("drive.me") : item.ownerName}</span></span>} />
				<MetaRow label={t("drive.access")} value={accessText} />
				<MetaRow label={t("drive.modified")} value={dateFormat.format(new Date(item.updatedAt))} />
			</dl>
		</div>
	);
}

function SummaryDetails({ items, title, hint }: { items: DriveItemDto[]; title: string; hint?: string }) {
	const { t } = useLanguage();
	const folders = items.filter((i) => i.kind === "folder").length;
	const files = items.length - folders;
	const totalBytes = items.reduce((sum, i) => sum + (i.kind === "file" ? i.size : 0), 0);
	return (
		<div className="space-y-5">
			<div className="flex flex-col items-center gap-2 rounded-xl bg-neutral-50 p-6 text-center">
				<Folder size={36} className="text-amber-500" fill="currentColor" />
				<p className="text-sm font-medium text-neutral-900">{title}</p>
				{hint && <p className="text-xs text-neutral-500">{hint}</p>}
			</div>
			<dl className="space-y-3 border-t border-neutral-200/80 pt-4">
				<MetaRow label={t("drive.folders")} value={String(folders)} />
				<MetaRow label={t("drive.files")} value={String(files)} />
				<MetaRow label={t("drive.totalSize")} value={formatDriveSize(totalBytes)} />
			</dl>
		</div>
	);
}

export function DriveDetailsPanel({ selected, allItems, locationLabel, onClose, onShare, onDownload }: Props) {
	const { t } = useLanguage();
	const heading = selected.length === 1 ? selected[0].name : t("drive.details");
	return (
		<aside aria-label={t("drive.details")} className="flex w-80 shrink-0 flex-col border-l border-neutral-200 bg-white max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 max-lg:shadow-2xl">
			<div className="flex min-h-[4.25rem] shrink-0 items-center justify-between gap-2 border-b border-neutral-200 px-4 py-3">
				<h2 className="truncate text-base font-medium text-neutral-900">{heading}</h2>
				<button type="button" onClick={onClose} aria-label={t("navigation.close")} className={clsx("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-600 hover:bg-neutral-100")}><X size={16} /></button>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto p-4">
				{selected.length === 1
					? <SingleItemDetails item={selected[0]} locationLabel={locationLabel} onShare={onShare} onDownload={onDownload} />
					: selected.length > 1
						? <SummaryDetails items={selected} title={t("drive.selected", { count: selected.length })} />
						: <SummaryDetails items={allItems} title={locationLabel} hint={t("drive.selectToInspect")} />}
			</div>
		</aside>
	);
}
