"use client";

import { useLanguage } from "@/components/language-provider";
import { DrivePreviewBody } from "@/app/(drive)/drive-preview";
import { publicContentUrl } from "@/app/(drive)/drive-utils";
import { formatPublicDate } from "@/lib/drive/public-utils";
import { formatDriveSize } from "@/lib/drive/utils";
import { PublicDriveOwner } from "./public-drive-owner";
import type { PublicDriveItem } from "./types";

export function PublicDrivePreview({ token, item }: { token: string; item: PublicDriveItem }) {
	const { locale, t } = useLanguage();
	return (
		<div className="flex flex-1 flex-col gap-3">
			<div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-neutral-200/70 bg-white px-4 py-2.5 text-sm dark:border-neutral-800 dark:bg-neutral-900/70">
				<span className="inline-flex items-center gap-2"><span className="text-neutral-500">{t("drive.owner")}:</span><PublicDriveOwner item={item} /></span>
				<span className="text-neutral-600 dark:text-neutral-400"><span className="text-neutral-500">{t("drive.modified")}: </span>{formatPublicDate(item.updatedAt, locale)}</span>
				<span className="text-neutral-600 dark:text-neutral-400"><span className="text-neutral-500">{t("drive.fileSize")}: </span>{formatDriveSize(item.size)}</span>
			</div>
			<div className="min-h-[68vh] flex-1 overflow-hidden rounded-2xl bg-[#202124] p-3">
				<DrivePreviewBody src={publicContentUrl(token, item.id)} downloadHref={publicContentUrl(token, item.id, true)} contentType={item.contentType} name={item.name} />
			</div>
		</div>
	);
}
