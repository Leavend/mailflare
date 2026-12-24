"use client";

import clsx from "clsx";
import { Check, ChevronRight, Download, LayoutGrid, List } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { publicContentUrl } from "@/app/(drive)/drive-utils";
import { publicZipUrl } from "@/lib/drive/public-utils";
import type { PublicDriveItem, PublicDriveLayout } from "./types";

type BreadcrumbProps = {
	path: { id: string; name: string }[];
	onOpen: (id: string) => void;
};

function ToolbarBreadcrumbs({ path, onOpen }: BreadcrumbProps) {
	return (
		<nav aria-label="Breadcrumb" className="flex min-w-0 flex-wrap items-center gap-0.5 text-neutral-900 dark:text-neutral-100">
			{path.map((crumb, index) => (
				<span key={crumb.id} className="flex min-w-0 items-center gap-0.5">
					{index > 0 && <ChevronRight size={18} className="shrink-0 text-neutral-400" />}
					{index === path.length - 1
						? <h1 className="truncate px-1.5 py-1 text-[1.375rem] font-normal leading-tight tracking-[-0.015em]">{crumb.name}</h1>
						: <button type="button" onClick={() => onOpen(crumb.id)} className="truncate rounded-full px-2 py-1 text-[1.125rem] font-normal text-neutral-600 transition-[background-color,transform] duration-150 ease-out hover:bg-neutral-200/60 hover:text-neutral-900 active:scale-[0.98] dark:text-neutral-300 dark:hover:bg-neutral-800">{crumb.name}</button>}
				</span>
			))}
		</nav>
	);
}

type ToggleProps = {
	layout: PublicDriveLayout;
	onLayoutChange: (layout: PublicDriveLayout) => void;
};

function LayoutToggle({ layout, onLayoutChange }: ToggleProps) {
	const { t } = useLanguage();
	const btn = (active: boolean) => clsx("inline-flex h-9 items-center gap-1.5 px-3 text-sm transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97]", active ? "bg-blue-100/90 text-blue-900 dark:bg-blue-950 dark:text-blue-200" : "bg-white text-neutral-700 hover:bg-neutral-100 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800");
	return (
		<div role="group" aria-label={t("drive.listLayout")} className="inline-flex shrink-0 overflow-hidden rounded-full border border-neutral-300 dark:border-neutral-700">
			<button type="button" aria-pressed={layout === "list"} aria-label={t("drive.listLayout")} title={t("drive.listLayout")} onClick={() => onLayoutChange("list")} className={clsx(btn(layout === "list"), "border-r border-neutral-300 dark:border-neutral-700")}>
				{layout === "list" && <Check size={14} />}<List size={16} />
			</button>
			<button type="button" aria-pressed={layout === "grid"} aria-label={t("drive.gridLayout")} title={t("drive.gridLayout")} onClick={() => onLayoutChange("grid")} className={btn(layout === "grid")}>
				{layout === "grid" && <Check size={14} />}<LayoutGrid size={16} />
			</button>
		</div>
	);
}

type ToolbarProps = {
	token: string;
	item: PublicDriveItem;
	itemCount: number;
	path: { id: string; name: string }[];
	layout: PublicDriveLayout;
	onOpen: (id: string) => void;
	onLayoutChange: (layout: PublicDriveLayout) => void;
};

export function PublicDriveToolbar({ token, item, itemCount, path, layout, onOpen, onLayoutChange }: ToolbarProps) {
	const { t } = useLanguage();
	return (
		<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
			<ToolbarBreadcrumbs path={path} onOpen={onOpen} />
			<div className="ml-auto flex shrink-0 items-center gap-2">
				{item.kind === "file"
					? <a href={publicContentUrl(token, item.id, true)} className="inline-flex h-9 items-center gap-2 rounded-full bg-[#0096D6] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-out hover:bg-[#0082ba] active:scale-[0.97]"><Download size={16} />{t("drive.download")}</a>
					: <>{itemCount > 0 && <a href={publicZipUrl(token, item.id)} className="inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-sm font-medium text-blue-600 transition-[background-color,transform] duration-150 ease-out hover:bg-blue-50 active:scale-[0.97] dark:text-blue-400 dark:hover:bg-blue-950/50"><Download size={16} />{t("drive.downloadAll")}</a>}<LayoutToggle layout={layout} onLayoutChange={onLayoutChange} /></>}
			</div>
		</div>
	);
}
