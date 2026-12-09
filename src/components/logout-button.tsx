"use client";

import { useRouter } from "next/navigation";
import { navigateAppHref, useAppHosts } from "@/components/app-hosts-provider";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { logoutClientSession } from "@/lib/auth/logout";
import { buildLoginRedirectUrl } from "@/lib/subdomains";

export function LogoutButton() {
	const { t } = useLanguage();
	const router = useRouter();
	const { config, currentOrigin } = useAppHosts();
	return (
		<Button
			variant="outline"
			className="w-full"
			onClick={async () => {
				const switched = await logoutClientSession();
				if (!switched && typeof window !== "undefined") {
					const loginUrl = buildLoginRedirectUrl(config, window.location.href);
					if (/^https?:\/\//i.test(loginUrl)) {
						window.location.assign(loginUrl);
						return;
					}
				}
				navigateAppHref(router, switched ? "/inbox" : "/login", config, currentOrigin, "replace");
				router.refresh();
			}}
		>
			{t("auth.logout")}
		</Button>
	);
}
