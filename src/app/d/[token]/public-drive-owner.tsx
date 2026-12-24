"use client";

import { UserRound } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { getAvatarColorStyle } from "@/lib/avatar-colors";
import type { PublicDriveItem } from "./types";

type OwnerProps = {
	item: Pick<PublicDriveItem, "ownerName" | "ownerHidden">;
};

export function PublicDriveOwner({ item }: OwnerProps) {
	const { t } = useLanguage();
	if (item.ownerHidden || !item.ownerName) {
		return (
			<span className="inline-flex min-w-0 items-center gap-2 text-neutral-600 dark:text-neutral-400">
				<span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-neutral-300 text-neutral-500 dark:border-neutral-700 dark:text-neutral-400"><UserRound size={13} /></span>
				<span className="truncate">{t("drive.ownerHidden")}</span>
			</span>
		);
	}
	return (
		<span className="inline-flex min-w-0 items-center gap-2 text-neutral-700 dark:text-neutral-300">
			<span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold" style={getAvatarColorStyle(item.ownerName)}>{item.ownerName.slice(0, 1).toUpperCase()}</span>
			<span className="truncate">{item.ownerName}</span>
		</span>
	);
}
