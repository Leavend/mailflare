"use client";

import type { MouseEvent } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import clsx from "clsx";
import { Download, Mail, MoreVertical, Pencil, RotateCcw, Share2, Trash2, X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { confirmDestructive } from "@/components/ui/confirm-dialog";
import { canEditDrive } from "@/lib/drive/utils";
import type { DriveItemDto } from "@/lib/drive/types";
import { driveFileUrl, emailUrl } from "./drive-utils";

const menuItemClass = "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm text-neutral-700 outline-none data-[highlighted]:bg-neutral-100";
const jsonInit = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

type Props = {
	item: DriveItemDto;
	onOpen: (item: DriveItemDto) => void;
	onShare: (item: DriveItemDto) => void;
	onRename: (item: DriveItemDto) => void;
	onDownload: (event: MouseEvent, item: DriveItemDto) => void;
	onMutate: (url: string, init: RequestInit, successMessage?: string) => Promise<boolean>;
};

function TrashActions({ item, onMutate }: Pick<Props, "item" | "onMutate">) {
	const { t } = useLanguage();
	const restore = () => void (item.source ? onMutate("/api/drive/attachments", jsonInit("POST", { action: "restore", ids: [item.id] }), t("drive.restored")) : onMutate(`/api/drive/items/${item.id}`, jsonInit("PATCH", { trashed: false }), t("drive.restored")));
	const remove = async () => {
		if (!await confirmDestructive(t("drive.confirmDelete", { name: item.name }))) return;
		void (item.source ? onMutate("/api/drive/attachments", jsonInit("POST", { action: "delete", ids: [item.id] }), t("drive.deleted")) : onMutate(`/api/drive/items/${item.id}`, { method: "DELETE" }, t("drive.deleted")));
	};
	return (
		<>
			<DropdownMenu.Item className={menuItemClass} onSelect={restore}><RotateCcw size={16} />{t("drive.restore")}</DropdownMenu.Item>
			<DropdownMenu.Item className={clsx(menuItemClass, "text-red-600")} onSelect={() => void remove()}><X size={16} />{t("drive.deleteForever")}</DropdownMenu.Item>
		</>
	);
}

export function DriveItemMenu({ item, onOpen, onShare, onRename, onDownload, onMutate }: Props) {
	const { t } = useLanguage();
	const trash = () => void (item.source ? onMutate("/api/drive/attachments", jsonInit("POST", { action: "trash", ids: [item.id] }), t("drive.trashed")) : onMutate(`/api/drive/items/${item.id}`, jsonInit("PATCH", { trashed: true }), t("drive.trashed")));
	return (
		<DropdownMenu.Root>
			<DropdownMenu.Trigger asChild><button type="button" onClick={(e) => e.stopPropagation()} aria-label={t("drive.actions")} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-600 hover:bg-neutral-200"><MoreVertical size={16} /></button></DropdownMenu.Trigger>
			<DropdownMenu.Portal>
				<DropdownMenu.Content align="end" sideOffset={4} className="z-[200] min-w-52 origin-[var(--radix-dropdown-menu-content-transform-origin)] rounded-xl border border-neutral-200 bg-white p-1.5 shadow-xl">
					{!item.trashedAt && <DropdownMenu.Item className={menuItemClass} onSelect={() => onOpen(item)}>{t("drive.open")}</DropdownMenu.Item>}
					{item.kind === "file" && !(item.source && item.trashedAt) && <DropdownMenu.Item asChild className={menuItemClass}><a href={driveFileUrl(item, true)} onClick={(e) => onDownload(e, item)}><Download size={16} />{t("drive.download")}</a></DropdownMenu.Item>}
					{item.source && !item.trashedAt && <DropdownMenu.Item asChild className={menuItemClass}><a href={emailUrl(item.source)} target="_blank" rel="noopener noreferrer"><Mail size={16} />{t("drive.openEmail")}<span className="sr-only"> ({t("common.opensInNewTab")})</span></a></DropdownMenu.Item>}
					{item.role === "owner" && !item.trashedAt && <DropdownMenu.Item className={menuItemClass} onSelect={() => onShare(item)}><Share2 size={16} />{t("drive.share")}</DropdownMenu.Item>}
					{canEditDrive(item.role) && !item.trashedAt && <DropdownMenu.Item className={menuItemClass} onSelect={() => onRename(item)}><Pencil size={16} />{t("drive.rename")}</DropdownMenu.Item>}
					{!item.trashedAt && (item.source?.canDelete || (!item.source && canEditDrive(item.role))) && <DropdownMenu.Item className={menuItemClass} onSelect={trash}><Trash2 size={16} />{t("drive.moveToTrash")}</DropdownMenu.Item>}
					{item.trashedAt && <TrashActions item={item} onMutate={onMutate} />}
				</DropdownMenu.Content>
			</DropdownMenu.Portal>
		</DropdownMenu.Root>
	);
}
