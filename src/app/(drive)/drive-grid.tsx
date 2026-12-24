"use client";

import type { DragEvent, MouseEvent } from "react";
import clsx from "clsx";
import { Checkbox } from "@/components/ui/checkbox";
import { useLanguage } from "@/components/language-provider";
import { formatDriveSize } from "@/lib/drive/utils";
import type { DriveItemDto } from "@/lib/drive/types";
import { Share2 } from "@/components/icons";
import { DriveItemMenu } from "./drive-item-menu";
import { driveFileUrl, driveIconFor } from "./drive-utils";
import { isDriveDraggable } from "./drive-drag";

type SharedProps = {
	selectedIds: Set<string>;
	selectableIds: Set<string>;
	movingIds: Set<string>;
	dropFolder: string | null;
	onToggle: (id: string) => void;
	onOpen: (item: DriveItemDto) => void;
	onShare: (item: DriveItemDto) => void;
	onRename: (item: DriveItemDto) => void;
	onDownload: (event: MouseEvent, item: DriveItemDto) => void;
	onMutate: (url: string, init: RequestInit, successMessage?: string) => Promise<boolean>;
	onDragStart: (event: DragEvent, item: DriveItemDto) => void;
	onDragEnd: () => void;
	getDropProps: (item: DriveItemDto) => Record<string, unknown>;
};

const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });

function FolderCard({ item, ...p }: SharedProps & { item: DriveItemDto }) {
	const { t } = useLanguage();
	const { Icon, className } = driveIconFor(item);
	const cardCls = clsx("group flex items-center gap-2 rounded-xl border px-3 py-2.5 transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.98]", p.dropFolder === item.id ? "border-blue-500 bg-blue-100 ring-2 ring-inset ring-blue-500" : p.selectedIds.has(item.id) ? "border-blue-300 bg-blue-50" : "border-neutral-200/80 bg-neutral-50/70 hover:bg-neutral-100/90", p.movingIds.has(item.id) && "opacity-50");
	return (
		<div role="listitem" draggable={isDriveDraggable(item)} onDragStart={(e) => p.onDragStart(e, item)} onDragEnd={p.onDragEnd} {...p.getDropProps(item)} className={cardCls}>
			<Checkbox checked={p.selectedIds.has(item.id)} onChange={() => p.onToggle(item.id)} disabled={!p.selectableIds.has(item.id)} aria-label={t("drive.selectItem", { name: item.name })} className={clsx(!p.selectableIds.has(item.id) && "invisible")} />
			<button type="button" onClick={() => p.onOpen(item)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left"><Icon size={18} className={clsx("shrink-0", className)} fill="currentColor" /><span className="truncate text-sm font-medium text-neutral-900">{item.name}</span>{item.shared && item.role === "owner" && <Share2 size={12} className="shrink-0 text-neutral-500" />}</button>
			<DriveItemMenu item={item} onOpen={p.onOpen} onShare={p.onShare} onRename={p.onRename} onDownload={p.onDownload} onMutate={p.onMutate} />
		</div>
	);
}

function FileCard({ item, ...p }: SharedProps & { item: DriveItemDto }) {
	const { t } = useLanguage();
	const { Icon, className } = driveIconFor(item);
	const isImage = item.contentType.startsWith("image/") && item.contentType !== "image/svg+xml";
	const cardCls = clsx("group overflow-hidden rounded-xl border transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.98]", p.selectedIds.has(item.id) ? "border-blue-300 bg-blue-50" : "border-neutral-200/80 bg-white hover:bg-neutral-50", p.movingIds.has(item.id) && "opacity-50");
	return (
		<div role="listitem" draggable={isDriveDraggable(item)} onDragStart={(e) => p.onDragStart(e, item)} onDragEnd={p.onDragEnd} className={cardCls}>
			<div className="relative flex aspect-[4/3] w-full cursor-pointer items-center justify-center overflow-hidden bg-neutral-100" onClick={() => p.onOpen(item)}>
				{isImage ? <img src={driveFileUrl(item)} alt={item.name} loading="lazy" className="h-full w-full object-cover" /> : <Icon size={36} className={className} />}
				<div onClick={(e) => e.stopPropagation()} className="absolute left-2 top-2"><Checkbox checked={p.selectedIds.has(item.id)} onChange={() => p.onToggle(item.id)} disabled={!p.selectableIds.has(item.id)} aria-label={t("drive.selectItem", { name: item.name })} className={clsx("bg-white/90", !p.selectableIds.has(item.id) && "invisible")} /></div>
			</div>
			<div className="flex items-center gap-2 px-3 py-2">
				<Icon size={15} className={clsx("shrink-0", className)} />
				<button type="button" onClick={() => p.onOpen(item)} className="min-w-0 flex-1 text-left"><p className="truncate text-sm font-medium text-neutral-900">{item.name}</p><p className="truncate text-xs text-neutral-500">{formatDriveSize(item.size)} · {dateFormat.format(new Date(item.updatedAt))}</p></button>
				<DriveItemMenu item={item} onOpen={p.onOpen} onShare={p.onShare} onRename={p.onRename} onDownload={p.onDownload} onMutate={p.onMutate} />
			</div>
		</div>
	);
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
	return (
		<section className="space-y-2.5">
			<h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">{title}</h2>
			<div role="list" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>
		</section>
	);
}

export function DriveGrid({ items, ...p }: SharedProps & { items: DriveItemDto[] }) {
	const { t } = useLanguage();
	const folders = items.filter((entry) => entry.kind === "folder");
	const files = items.filter((entry) => entry.kind === "file");
	return (
		<div className="space-y-6 p-3">
			{folders.length > 0 && <Section title={t("drive.folders")}>{folders.map((item) => <FolderCard key={item.id} item={item} {...p} />)}</Section>}
			{files.length > 0 && <Section title={t("drive.files")}>{files.map((item) => <FileCard key={item.id} item={item} {...p} />)}</Section>}
		</div>
	);
}
