"use client";

import { AppLink } from "./app-hosts-provider";
import { Menu } from "@/components/icons";
import { useBranding } from "./branding-provider";
import { useSidebar } from "./sidebar-state";
import type { SidebarHeaderProps } from "./sidebar-state-types";
import { Tooltip } from "./ui/tooltip";
import { useLanguage } from "./language-provider";

export function SidebarHeader({ href, label }: SidebarHeaderProps) {
	const { t } = useLanguage();
	const branding = useBranding();
	const { minimal, toggle } = useSidebar();
	const toggleButton = <button type="button" onClick={toggle} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-600 transition-[background-color,transform] duration-150 ease-out hover:bg-neutral-200 active:scale-[0.95]" aria-label={minimal ? t("navigation.expandMenu") : t("navigation.collapseMenu")}>
		{minimal ? <img src={branding.iconUrl} height={32} width={32} alt="" /> : <Menu size={20} />}
	</button>;
	return (
		<div className={`flex h-10 items-center ${minimal ? "" : "gap-2 px-1"}`}>
			{minimal ? <Tooltip label={t("navigation.expandMenu")} placement="right">{toggleButton}</Tooltip> : toggleButton}
			{!minimal && <AppLink href={href} className="flex min-w-0 items-center gap-3 rounded-lg pr-1.5 transition-opacity duration-150 ease-out hover:opacity-80 active:opacity-65"><img src={branding.iconUrl} height={32} width={32} alt="" /><span className="truncate text-[1.125rem] font-medium tracking-[-0.015em] text-neutral-900 dark:text-neutral-100">{label ?? branding.appName}</span></AppLink>}
		</div>
	);
}
