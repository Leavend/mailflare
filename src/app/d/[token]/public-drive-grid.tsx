"use client";

import clsx from "clsx";
import { Download } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { formatDriveSize } from "@/lib/drive/utils";
import { formatPublicDate, publicZipUrl } from "@/lib/drive/public-utils";
import { driveIconFor, publicContentUrl } from "@/app/(drive)/drive-utils";
import type { PublicDriveItem } from "./types";

function FolderCard({ entry, token, onOpen }: { entry: PublicDriveItem; token: string; onOpen: (id: string) => void }) {
	const { t } = useLanguage();
	const { Icon, className } = driveIconFor(entry);
	return (
		<div className="group flex items-center gap-2 rounded-xl border border-neutral-200/80 bg-white px-3 py-2.5 transition-[background-color,border-color,transform] duration-150 ease-out hover:border-neutral-300 hover:bg-neutral-50 active:scale-[0.98] dark:border-neutral-800 dark:bg-neutral-900/70 dark:hover:bg-neutral-800/80">
			<button type="button" onClick={() => onOpen(entry.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
				<Icon size={20} className={clsx("shrink-0", className)} fill="currentColor" />
				<span className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">{entry.name}</span>
			</button>
			<a href={publicZipUrl(token, entry.id)} aria-label={`${t("drive.downloadFolder")}: ${entry.name}`} title={t("drive.downloadFolder")} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-500 transition-[background-color,opacity] duration-150 ease-out hover:bg-neutral-200/80 hover:text-neutral-900 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-neutral-700 dark:hover:text-white"><Download size={15} /></a>
		</div>
	);
}

function FileCard({ entry, token, onOpen }: { entry: PublicDriveItem; token: string; onOpen: (id: string) => void }) {
	const { locale, t } = useLanguage();
	const { Icon, className } = driveIconFor(entry);
	const isImage = entry.contentType.startsWith("image/") && entry.contentType !== "image/svg+xml";
	return (
		<div className="group overflow-hidden rounded-xl border border-neutral-200/80 bg-white transition-[background-color,border-color,transform] duration-150 ease-out hover:border-neutral-300 hover:bg-neutral-50 active:scale-[0.98] dark:border-neutral-800 dark:bg-neutral-900/70 dark:hover:bg-neutral-800/80">
			<button type="button" onClick={() => onOpen(entry.id)} className="flex w-full flex-col text-left">
				<div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-neutral-100 dark:bg-neutral-800/80">{isImage ? <img src={publicContentUrl(token, entry.id)} alt={entry.name} loading="lazy" className="h-full w-full object-cover" /> : <Icon size={36} className={className} />}</div>
				<div className="flex items-center gap-2 px-3 py-2.5">
					<Icon size={16} className={clsx("shrink-0", className)} />
					<div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">{entry.name}</p><p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{formatDriveSize(entry.size)} · {formatPublicDate(entry.updatedAt, locale)}</p></div>
					<a href={publicContentUrl(token, entry.id, true)} onClick={(e) => e.stopPropagation()} aria-label={`${t("drive.download")}: ${entry.name}`} title={t("drive.download")} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-500 transition-[background-color,opacity] duration-150 ease-out hover:bg-neutral-200/80 hover:text-neutral-900 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-neutral-700 dark:hover:text-white"><Download size={15} /></a>
				</div>
			</button>
		</div>
	);
}

function GridSection({ title, items, renderItem }: { title: string; items: PublicDriveItem[]; renderItem: (entry: PublicDriveItem) => React.ReactNode }) {
	if (items.length === 0) return null;
	return (
		<section>
			<h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">{title}</h2>
			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{items.map(renderItem)}</div>
		</section>
	);
}

export function PublicDriveGrid({ items, token, onOpen }: { items: PublicDriveItem[]; token: string; onOpen: (id: string) => void }) {
	const { t } = useLanguage();
	const folders = items.filter((entry) => entry.kind === "folder");
	const files = items.filter((entry) => entry.kind === "file");
	return (
		<div className="space-y-6">
			<GridSection title={t("drive.folders")} items={folders} renderItem={(entry) => <FolderCard key={entry.id} entry={entry} token={token} onOpen={onOpen} />} />
			<GridSection title={t("drive.files")} items={files} renderItem={(entry) => <FileCard key={entry.id} entry={entry} token={token} onOpen={onOpen} />} />
		</div>
	);
}
