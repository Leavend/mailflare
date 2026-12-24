"use client";

import { useState } from "react";
import { useBranding } from "@/components/branding-provider";
import { X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";

const DISMISS_KEY = "bth-public-drive-cta-dismissed";
const PORTAL_URL = "https://bontangtechnohub.com";

function readDismissed(): boolean {
	try { return sessionStorage.getItem(DISMISS_KEY) === "1"; } catch { return false; }
}

export function PublicDriveCta() {
	const { iconUrl } = useBranding();
	const { t } = useLanguage();
	const [dismissed, setDismissed] = useState(readDismissed);
	if (dismissed) return null;
	const dismiss = () => { try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch { /* ignore */ } setDismissed(true); };
	return (
		<aside aria-label={t("drive.publicCtaTitle")} className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-[max(1.25rem,env(safe-area-inset-right))] z-30 w-[calc(100vw-2rem)] max-w-[340px] rounded-2xl border border-neutral-200/80 bg-white/95 p-4 shadow-xl backdrop-blur-md transition-[opacity,transform] duration-200 ease-out [@media(prefers-reduced-motion:reduce)]:transition-none [@media(prefers-reduced-transparency:reduce)]:bg-white [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none dark:border-neutral-700/80 dark:bg-neutral-900/95 dark:[@media(prefers-reduced-transparency:reduce)]:bg-neutral-900">
			<button type="button" onClick={dismiss} aria-label={t("navigation.close")} className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 transition-[background-color,transform] duration-150 ease-out hover:bg-neutral-100 hover:text-neutral-800 active:scale-95 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"><X size={15} /></button>
			<div className="flex items-start gap-3 pr-6">
				<img src={iconUrl} alt="" className="mt-0.5 h-9 w-9 shrink-0 rounded-xl object-contain" />
				<div className="min-w-0">
					<p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{t("drive.publicCtaTitle")}</p>
					<p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">{t("drive.publicCtaBody")}</p>
					<a href={PORTAL_URL} target="_blank" rel="noopener noreferrer" className="mt-2.5 inline-block text-xs font-medium text-[#0096D6] transition-opacity duration-150 ease-out hover:underline active:opacity-75 dark:text-sky-400">{t("drive.publicCtaAction")}</a>
				</div>
			</div>
		</aside>
	);
}
