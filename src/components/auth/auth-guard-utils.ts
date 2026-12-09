"use client";

import { navigateAppHref } from "@/components/app-hosts-provider";
import type { SessionInfo } from "@/hooks/use-current-user";
import { fetchSessionInfo, peekSessionInfo } from "@/hooks/use-current-user";
import { clearSsoBounce, recordSsoBounce } from "@/lib/auth/sso-circuit-breaker";
import { buildLoginRedirectUrl, isCrossOriginUrl, type SubdomainConfig } from "@/lib/subdomains";
import { saveUserTimeZonePreference } from "@/lib/time/client";
import type { AuthGuardMode, AuthGuardProps } from "./auth-guard-types";

export type GuardRouter = { push: (href: string) => void; replace: (href: string) => void };

export type GuardContext = {
	mode: AuthGuardMode;
	pathname: string;
	requireMailbox?: boolean;
	requireRole?: AuthGuardProps["requireRole"];
	requirePrimary?: boolean;
	requireFeature?: AuthGuardProps["requireFeature"];
	allowAuthenticated?: boolean;
	authenticatedRedirect?: string;
	hostsConfig: SubdomainConfig;
	currentOrigin: string | null;
	router: GuardRouter;
};

export async function fetchGuardSession(mode: AuthGuardMode): Promise<SessionInfo | null> {
	const cached = mode === "protected" ? peekSessionInfo() : null;
	if (cached && cached.isSetup !== false && cached.hasMailboxes !== false) return cached;
	return fetchSessionInfo({ fresh: true });
}

export function redirectUnauthorized(ctx: Pick<GuardContext, "hostsConfig" | "currentOrigin" | "router">): void {
	if (typeof window === "undefined") {
		navigateAppHref(ctx.router, "/login", ctx.hostsConfig, ctx.currentOrigin, "replace");
		return;
	}
	const bounce = recordSsoBounce(window.location.href);
	const loginUrl = buildLoginRedirectUrl(ctx.hostsConfig, window.location.href, { ssoReset: !bounce.allowAutoRedirect });
	if (/^https?:\/\//i.test(loginUrl)) {
		window.location.assign(loginUrl);
		return;
	}
	navigateAppHref(ctx.router, loginUrl, ctx.hostsConfig, ctx.currentOrigin, "replace");
}

export function redirectAuthenticatedPublic(ctx: Pick<GuardContext, "hostsConfig" | "currentOrigin" | "router" | "authenticatedRedirect">): void {
	const target = ctx.authenticatedRedirect || "/inbox";
	if (typeof window !== "undefined") {
		if (ctx.hostsConfig.cookieDomain && isCrossOriginUrl(target, ctx.hostsConfig.mailOrigin ?? ctx.currentOrigin)) {
			window.location.assign(`/api/auth/sso-sync?next=${encodeURIComponent(target)}`);
			return;
		}
		if (/^https?:\/\//i.test(target)) {
			window.location.assign(target);
			return;
		}
	}
	navigateAppHref(ctx.router, target, ctx.hostsConfig, ctx.currentOrigin, "replace");
}

export function resolveProtectedRedirect(pathname: string, data: SessionInfo, ctx: GuardContext): string | null {
	if (ctx.requireMailbox && data.hasMailboxes === false && data.user?.role === "admin" && data.isSetup === false && pathname !== "/setup") {
		return "/setup";
	}
	if (pathname === "/setup" && data.isSetup === true) return "/inbox";
	if (ctx.requireRole && data.user?.role !== ctx.requireRole) return "/inbox";
	if (ctx.requirePrimary && !data.user?.isPrimaryAdmin) return "/admin";
	if (ctx.requireFeature === "calendar" && data.user?.calendarEnabled === false) return "/inbox";
	if (ctx.requireFeature === "drive" && data.user?.driveEnabled === false) return "/inbox";
	return null;
}

export function applyAuthGuardSession(response: SessionInfo | null, ctx: GuardContext): boolean {
	if (!response) return true;
	if (response.status !== 200) {
		if (ctx.mode === "protected" && response.status === 401) redirectUnauthorized(ctx);
		return !(ctx.mode === "protected" && response.status === 401);
	}
	if (response.user?.id) saveUserTimeZonePreference(response.user.id, response.user.timeZone ?? null);
	clearSsoBounce();
	if (ctx.mode === "public") {
		if (!ctx.allowAuthenticated) redirectAuthenticatedPublic(ctx);
		return false;
	}
	const redirectPath = resolveProtectedRedirect(ctx.pathname, response, ctx);
	if (!redirectPath) return true;
	navigateAppHref(ctx.router, redirectPath, ctx.hostsConfig, ctx.currentOrigin, "replace");
	return false;
}
