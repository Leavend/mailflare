"use client";

import clsx from "clsx";
import { Check, Info, LayoutGrid, List } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Tooltip } from "@/components/ui/tooltip";

export type DriveLayoutMode = "list" | "grid";

type Props = {
	layout: DriveLayoutMode;
	detailsOpen: boolean;
	onLayoutChange: (mode: DriveLayoutMode) => void;
	onToggleDetails: () => void;
};

const segClass = (active: boolean) =>
	clsx(
		"inline-flex h-9 items-center gap-1 px-2.5 text-sm transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97]",
		active ? "bg-blue-100/90 text-blue-900" : "bg-white text-neutral-700 hover:bg-neutral-100",
	);

export function DriveLayoutControls({ layout, detailsOpen, onLayoutChange, onToggleDetails }: Props) {
	const { t } = useLanguage();
	const detailsLabel = detailsOpen ? t("drive.hideDetails") : t("drive.viewDetails");
	return (
		<div className="flex shrink-0 items-center gap-1.5">
			<div role="group" aria-label={t("drive.listLayout")} className="inline-flex overflow-hidden rounded-full border border-neutral-300">
				<button type="button" aria-pressed={layout === "list"} aria-label={t("drive.listLayout")} title={t("drive.listLayout")} onClick={() => onLayoutChange("list")} className={clsx(segClass(layout === "list"), "border-r border-neutral-300")}>{layout === "list" && <Check size={14} />}<List size={16} /></button>
				<button type="button" aria-pressed={layout === "grid"} aria-label={t("drive.gridLayout")} title={t("drive.gridLayout")} onClick={() => onLayoutChange("grid")} className={segClass(layout === "grid")}>{layout === "grid" && <Check size={14} />}<LayoutGrid size={16} /></button>
			</div>
			<Tooltip label={detailsLabel}>
				<button type="button" aria-pressed={detailsOpen} aria-label={detailsLabel} onClick={onToggleDetails} className={clsx("flex h-9 w-9 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97]", detailsOpen ? "bg-blue-100/90 text-blue-900" : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900")}><Info size={18} /></button>
			</Tooltip>
		</div>
	);
}
