import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthGuard } from "@/components/auth/auth-guard";
import { hasAdminAccount } from "@/lib/auth/setup";
import { getUserFromSession, SESSION_COOKIE } from "@/lib/auth/session";
import { getEnv } from "@/lib/cloudflare";
import { getAllowedAppOrigins, getSubdomainConfigFromEnv, isCrossOriginUrl, sanitizeNextRedirect, type SubdomainConfig } from "@/lib/subdomains";
import { authPageMetadata } from "../auth-metadata";
import { LoginClient } from "./login-client";

export const dynamic = "force-dynamic";

export const generateMetadata = () => authPageMetadata("auth.signIn");

type LoginPageProps = {
	searchParams: Promise<{ add?: string; next?: string; sso_reset?: string }>;
};

function resolveAuthenticatedRedirect(safeNext: string, config: SubdomainConfig): string {
	if (config.cookieDomain && isCrossOriginUrl(safeNext, config.mailOrigin)) {
		return `/api/auth/sso-sync?next=${encodeURIComponent(safeNext)}`;
	}
	return safeNext;
}

async function findSignedInUser(env: CloudflareEnv, values: string[]) {
	for (const token of values) {
		const user = await getUserFromSession(env, token);
		if (user && !user.disabled && !user.deletedAt) return user;
	}
	return null;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
	const params = await searchParams;
	const adding = params.add === "1";
	const ssoReset = params.sso_reset === "1";
	const env = getEnv();
	if (!(await hasAdminAccount(env))) redirect("/setup");
	const safeNext = sanitizeNextRedirect(params.next, getAllowedAppOrigins(env));
	const cookieStore = await cookies();
	const user = await findSignedInUser(env, cookieStore.getAll(SESSION_COOKIE).map((cookie) => cookie.value));
	if (user && !adding && !ssoReset) {
		redirect(resolveAuthenticatedRedirect(safeNext, getSubdomainConfigFromEnv(env)));
	}
	return (
		<AuthGuard mode="public" allowAuthenticated={adding || ssoReset} authenticatedRedirect={safeNext}>
			<LoginClient adding={adding} nextUrl={params.next ? safeNext : undefined} />
		</AuthGuard>
	);
}
