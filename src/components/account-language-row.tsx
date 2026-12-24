"use client";

import { Globe2 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { LanguageSelector } from "@/components/language-selector";

export function AccountLanguageRow() {
	const { t } = useLanguage();
	return (
		<div className="flex items-center justify-between gap-3 border-neutral-100 px-5 py-3 text-sm font-medium text-neutral-800 not-first:border-t">
			<span className="flex items-center gap-3 text-neutral-800">
				<Globe2 size={18} className="text-neutral-600" />
				{t("language.label")}
			</span>
			<LanguageSelector variant="text" />
		</div>
	);
}
