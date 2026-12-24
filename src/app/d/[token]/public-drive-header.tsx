"use client";

import { AppLink } from "@/components/app-hosts-provider";
import { useBranding } from "@/components/branding-provider";
import { LanguageSelector } from "@/components/language-selector";
import { useLanguage } from "@/components/language-provider";

const PORTAL_URL = "https://bontangtechnohub.com";

export function PublicDriveHeader() {
	const { appName, iconUrl } = useBranding();
	const { t } = useLanguage();
	return (
		<header className="sticky top-0 z-20 border-b border-neutral-200/70 bg-white/85 backdrop-blur-md [@media(prefers-reduced-transparency:reduce)]:bg-white [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none dark:border-neutral-800/80 dark:bg-neutral-950/85 dark:[@media(prefers-reduced-transparency:reduce)]:bg-neutral-950">
			<div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 py-2 md:px-8 pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:pr-[max(2rem,env(safe-area-inset-right))] md:pl-[max(2rem,env(safe-area-inset-left))]">
				<a href={PORTAL_URL} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-2.5 rounded-full py-1 pr-2 transition-opacity duration-150 ease-out hover:opacity-80">
					<img src={iconUrl} alt="" className="h-8 w-8 shrink-0 rounded-lg object-contain" />
					<span className="truncate text-[1.0625rem] font-medium tracking-[-0.015em] text-neutral-900 dark:text-neutral-100">{t("drive.title")}</span>
					<span className="hidden truncate text-xs font-medium text-neutral-500 sm:inline dark:text-neutral-400">{appName}</span>
				</a>
				<div className="flex shrink-0 items-center gap-2 sm:gap-3">
					<LanguageSelector variant="text" />
					<AppLink href="/login" className="inline-flex h-9 items-center justify-center rounded-full bg-[#0096D6] px-5 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-out hover:bg-[#0082ba] active:scale-[0.97]">{t("home.logIn")}</AppLink>
				</div>
			</div>
		</header>
	);
}
