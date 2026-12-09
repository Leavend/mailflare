"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAppHosts } from "@/components/app-hosts-provider";
import { LoadingTransition } from "@/components/loading-transition";
import type { AuthGuardProps } from "./auth-guard-types";
import { applyAuthGuardSession, fetchGuardSession, type GuardContext } from "./auth-guard-utils";

function useTimeZoneReloadEffect(): void {
	useEffect(() => {
		const onStorage = (event: StorageEvent) => {
			if (event.key === "mailflare-user-time-zone") window.location.reload();
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, []);
}

function useSessionGuardEffect(ctx: GuardContext, setAuthorized: (ready: boolean) => void): void {
	useEffect(() => {
		let cancelled = false;
		void fetchGuardSession(ctx.mode)
			.then((res) => {
				if (!cancelled && applyAuthGuardSession(res, ctx)) setAuthorized(true);
			})
			.catch(() => {
				if (!cancelled) setAuthorized(true);
			});
		return () => { cancelled = true; };
	}, [ctx.mode, ctx.pathname, ctx.requireMailbox, ctx.requireRole, ctx.requirePrimary, ctx.requireFeature, ctx.allowAuthenticated, ctx.authenticatedRedirect, ctx.hostsConfig, ctx.currentOrigin, ctx.router, setAuthorized]);
}

export function AuthGuard({ children, mode = "protected", requireMailbox, requireRole, requirePrimary, requireFeature, allowAuthenticated, authenticatedRedirect }: AuthGuardProps) {
	const pathname = usePathname();
	const router = useRouter();
	const { config: hostsConfig, currentOrigin } = useAppHosts();
	const [authorized, setAuthorized] = useState(mode === "public");
	useSessionGuardEffect({ mode, pathname, requireMailbox, requireRole, requirePrimary, requireFeature, allowAuthenticated, authenticatedRedirect, hostsConfig, currentOrigin, router }, setAuthorized);
	useTimeZoneReloadEffect();
	if (mode === "public") return <>{children}</>;
	return <LoadingTransition ready={authorized}>{children}</LoadingTransition>;
}
