"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { navigateAppHref, useAppHosts } from "@/components/app-hosts-provider";
import { buildLoginRedirectUrl } from "@/lib/subdomains";
import { fetchSessionInfo, peekSessionInfo } from "@/hooks/use-current-user";
import type { AuthGuardProps } from "./auth-guard-types";
import { LoadingTransition } from "@/components/loading-transition";
import { saveUserTimeZonePreference } from "@/lib/time/client";

export function AuthGuard({ children, mode = "protected", requireMailbox, requireRole, requirePrimary, requireFeature, allowAuthenticated, authenticatedRedirect }: AuthGuardProps) {
	const pathname = usePathname();
	const router = useRouter();
	const { config: hostsConfig, currentOrigin } = useAppHosts();
	const [authorized, setAuthorized] = useState(mode === "public");

	useEffect(() => {
		let cancelled = false;

		async function checkSession() {
			try {
				// Login pages and onboarding change the answer, so only a finished setup is reused across navigations.
				const cached = mode === "protected" ? peekSessionInfo() : null;
				const response = cached && cached.isSetup !== false && cached.hasMailboxes !== false
					? cached
					: await fetchSessionInfo({ fresh: true });
				if (cancelled) return;
				if (!response) {
					setAuthorized(true);
					return;
				}

				if (response.status !== 200) {
					if (mode === "protected" && response.status === 401) {
						if (typeof window !== "undefined") {
							const loginUrl = buildLoginRedirectUrl(hostsConfig, window.location.href);
							if (/^https?:\/\//i.test(loginUrl)) {
								window.location.assign(loginUrl);
								return;
							}
						}
						navigateAppHref(router, "/login", hostsConfig, currentOrigin, "replace");
					}
					else setAuthorized(true);
					return;
				}

				const data = response;
				if (data.user?.id) saveUserTimeZonePreference(data.user.id, data.user.timeZone ?? null);
				if (mode === "public") {
					if (!allowAuthenticated) {
						const target = authenticatedRedirect || "/inbox";
						if (/^https?:\/\//i.test(target) && typeof window !== "undefined") {
							window.location.assign(target);
						} else {
							navigateAppHref(router, target, hostsConfig, currentOrigin, "replace");
						}
					}
					return;
				}

				if (requireMailbox && data.hasMailboxes === false && data.user?.role === "admin" && data.isSetup === false && pathname !== "/setup") {
					navigateAppHref(router, "/setup", hostsConfig, currentOrigin, "replace");
					return;
				}

				if (pathname === "/setup" && data.isSetup === true) {
					navigateAppHref(router, "/inbox", hostsConfig, currentOrigin, "replace");
					return;
				}

				if (requireRole && data.user?.role !== requireRole) {
					navigateAppHref(router, "/inbox", hostsConfig, currentOrigin, "replace");
					return;
				}

				if (requirePrimary && !data.user?.isPrimaryAdmin) {
					navigateAppHref(router, "/admin", hostsConfig, currentOrigin, "replace");
					return;
				}

				if ((requireFeature === "calendar" && data.user?.calendarEnabled === false)
					|| (requireFeature === "drive" && data.user?.driveEnabled === false)) {
					navigateAppHref(router, "/inbox", hostsConfig, currentOrigin, "replace");
					return;
				}

				setAuthorized(true);
			} catch {
				if (!cancelled) setAuthorized(true);
			}
		}

		void checkSession();

		return () => {
			cancelled = true;
		};
	}, [mode, pathname, requireMailbox, requireRole, requirePrimary, requireFeature, allowAuthenticated, authenticatedRedirect, hostsConfig, currentOrigin, router]);

	useEffect(() => {
		const refreshTimeZone = (event: StorageEvent) => {
			if (event.key === "mailflare-user-time-zone") window.location.reload();
		};
		window.addEventListener("storage", refreshTimeZone);
		return () => window.removeEventListener("storage", refreshTimeZone);
	}, []);

	if (mode === "public") return <>{children}</>;
	return <LoadingTransition ready={authorized}>{children}</LoadingTransition>;
}
