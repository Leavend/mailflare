"use client";

import clsx from "clsx";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ArrowDown, ArrowUp, Check, Download, SortDesc } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { formatDriveSize } from "@/lib/drive/utils";
import { formatPublicDate, publicZipUrl } from "@/lib/drive/public-utils";
import { driveIconFor, publicContentUrl } from "@/app/(drive)/drive-utils";
import type { DriveSortKey } from "@/app/(drive)/drive-utils";
import { PublicDriveOwner } from "./public-drive-owner";
import type { PublicDriveItem } from "./types";

const LIST_GRID = "grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_13rem_9.5rem_7rem_7.5rem]";
const menuItemClass = "flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-neutral-700 outline-none data-[highlighted]:bg-neutral-100 dark:text-neutral-200 dark:data-[highlighted]:bg-neutral-800";

type SortMenuProps = {
	sortKey: DriveSortKey;
	ascending: boolean;
	onSelectSort: (key: DriveSortKey) => void;
	onSetDirection: (ascending: boolean) => void;
};

const SORT_FIELDS: { key: DriveSortKey; labelKey: "drive.name" | "drive.owner" | "drive.modified" | "drive.fileSize" }[] = [
	{ key: "name", labelKey: "drive.name" },
	{ key: "owner", labelKey: "drive.owner" },
	{ key: "updatedAt", labelKey: "drive.modified" },
	{ key: "size", labelKey: "drive.fileSize" },
];

function SortMenu({ sortKey, ascending, onSelectSort, onSetDirection }: SortMenuProps) {
	const { t } = useLanguage();
	return (
		<DropdownMenu.Root>
			<DropdownMenu.Trigger asChild>
				<button type="button" className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium text-neutral-700 transition-[background-color,transform] duration-150 ease-out hover:bg-neutral-200/70 active:scale-[0.97] dark:text-neutral-300 dark:hover:bg-neutral-800"><SortDesc size={15} /><span>{t("drive.sort")}</span></button>
			</DropdownMenu.Trigger>
			<DropdownMenu.Portal>
				<DropdownMenu.Content align="end" sideOffset={6} className="z-50 min-w-52 origin-[var(--radix-dropdown-menu-content-transform-origin)] rounded-xl border border-neutral-200 bg-white p-1.5 shadow-xl transition-[opacity,transform] duration-150 ease-out dark:border-neutral-700 dark:bg-neutral-900">
					{SORT_FIELDS.map((f) => <DropdownMenu.Item key={f.key} className={menuItemClass} onSelect={() => onSelectSort(f.key)}><span>{t(f.labelKey)}</span>{sortKey === f.key && <Check size={14} className="text-blue-600" />}</DropdownMenu.Item>)}
					<DropdownMenu.Separator className="my-1 h-px bg-neutral-200/80 dark:bg-neutral-800" />
					<DropdownMenu.Item className={menuItemClass} onSelect={() => onSetDirection(true)}><span>{t("drive.sortAscending")}</span>{ascending && <Check size={14} className="text-blue-600" />}</DropdownMenu.Item>
					<DropdownMenu.Item className={menuItemClass} onSelect={() => onSetDirection(false)}><span>{t("drive.sortDescending")}</span>{!ascending && <Check size={14} className="text-blue-600" />}</DropdownMenu.Item>
				</DropdownMenu.Content>
			</DropdownMenu.Portal>
		</DropdownMenu.Root>
	);
}

type ListProps = {
	items: PublicDriveItem[];
	token: string;
	sortKey: DriveSortKey;
	ascending: boolean;
	onSelectSort: (key: DriveSortKey) => void;
	onSetDirection: (ascending: boolean) => void;
	onOpen: (id: string) => void;
};

function SortHeaderButton({ active, ascending, label, onClick }: { active: boolean; ascending: boolean; label: string; onClick: () => void }) {
	const Icon = ascending ? ArrowUp : ArrowDown;
	return (
		<button type="button" onClick={onClick} className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-neutral-700 transition-colors hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white">
			<span className="truncate">{label}</span>
			{active && <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"><Icon size={12} /></span>}
		</button>
	);
}

function PublicListRow({ entry, token, onOpen }: { entry: PublicDriveItem; token: string; onOpen: (id: string) => void }) {
	const { locale, t } = useLanguage();
	const { Icon, className } = driveIconFor(entry);
	const href = entry.kind === "folder" ? publicZipUrl(token, entry.id) : publicContentUrl(token, entry.id, true);
	const label = entry.kind === "folder" ? t("drive.downloadFolder") : t("drive.download");
	return (
		<div role="listitem" className={clsx("group grid items-center gap-x-4 border-b border-neutral-200/70 px-3 text-sm transition-colors duration-100 hover:bg-neutral-100/80 dark:border-neutral-800/70 dark:hover:bg-neutral-800/60", LIST_GRID)}>
			<button type="button" onClick={() => onOpen(entry.id)} className="flex min-w-0 items-center gap-3.5 py-3 text-left outline-none focus-visible:underline">
				<Icon size={18} className={clsx("shrink-0", className)} fill={entry.kind === "folder" ? "currentColor" : "none"} />
				<span className="truncate font-medium text-neutral-900 dark:text-neutral-100">{entry.name}</span>
			</button>
			<div className="hidden min-w-0 lg:flex"><PublicDriveOwner item={entry} /></div>
			<span className="hidden truncate text-neutral-600 lg:block dark:text-neutral-400">{formatPublicDate(entry.updatedAt, locale)}</span>
			<span className="hidden truncate text-neutral-600 lg:block dark:text-neutral-400">{entry.kind === "file" ? formatDriveSize(entry.size) : "—"}</span>
			<div className="flex justify-end"><a href={href} aria-label={`${label}: ${entry.name}`} title={label} className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium text-neutral-700 transition-[opacity,background-color,transform] duration-150 ease-out hover:bg-neutral-200/80 active:scale-[0.96] [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 focus-visible:opacity-100 dark:text-neutral-200 dark:hover:bg-neutral-700"><Download size={15} /><span className="hidden sm:inline">{t("drive.download")}</span></a></div>
		</div>
	);
}

export function PublicDriveList({ items, token, sortKey, ascending, onSelectSort, onSetDirection, onOpen }: ListProps) {
	const { t } = useLanguage();
	return (
		<section className="overflow-hidden rounded-2xl border border-neutral-200/70 bg-white dark:border-neutral-800 dark:bg-neutral-950/60">
			<div className={clsx("grid items-center gap-x-4 border-b border-neutral-200 px-3 py-2.5 dark:border-neutral-800", LIST_GRID)}>
				<SortHeaderButton active={sortKey === "name"} ascending={ascending} label={t("drive.name")} onClick={() => onSelectSort("name")} />
				<span className="hidden lg:inline-flex"><SortHeaderButton active={sortKey === "owner"} ascending={ascending} label={t("drive.owner")} onClick={() => onSelectSort("owner")} /></span>
				<span className="hidden lg:inline-flex"><SortHeaderButton active={sortKey === "updatedAt"} ascending={ascending} label={t("drive.modified")} onClick={() => onSelectSort("updatedAt")} /></span>
				<span className="hidden lg:inline-flex"><SortHeaderButton active={sortKey === "size"} ascending={ascending} label={t("drive.fileSize")} onClick={() => onSelectSort("size")} /></span>
				<div className="flex justify-end"><SortMenu sortKey={sortKey} ascending={ascending} onSelectSort={onSelectSort} onSetDirection={onSetDirection} /></div>
			</div>
			<div role="list">
				{items.map((entry) => <PublicListRow key={entry.id} entry={entry} token={token} onOpen={onOpen} />)}
			</div>
		</section>
	);
}
