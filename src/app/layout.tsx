import type { Metadata, Viewport } from "next";
import { Geist_Mono, Rubik } from "next/font/google";
import { headers } from "next/headers";
import { Providers } from "@/components/providers";
import { LanguageProvider } from "@/components/language-provider";
import { getEnv } from "@/lib/cloudflare";
import { getSubdomainConfigFromEnv } from "@/lib/subdomains";
import { DEFAULT_LOCALE, getDirection } from "@/lib/i18n/utils";
import { getRequestLocale, loadServerMessages } from "@/lib/i18n/server";
import { sidebarBootstrapScript } from "@/components/sidebar-state-utils";
import { themeBootstrapScript } from "@/components/theme-utils";
import { getHomeBranding } from "./home-server-utils";
import "./globals.css";

const rubik = Rubik({
	variable: "--font-rubik",
	weight: ["300", "400", "500", "600"],
	subsets: ["latin"],
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

// Colours are the --background tokens in globals.css (light #f7f9fb, dark #141619).
// viewportFit "cover" lets the shell reach the notch and home indicator; the env(safe-area-inset-*) padding keeps content clear of them.
export const viewport: Viewport = {
	themeColor: [
		{ media: "(prefers-color-scheme: light)", color: "#f7f9fb" },
		{ media: "(prefers-color-scheme: dark)", color: "#141619" },
	],
	viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
	const { appName } = await getHomeBranding();
	return {
		title: appName,
		description: "Bontang Techno Hub Mail — Inovasi, Edukasi, dan Kolaborasi",
		icons: { icon: "/api/branding/icon", apple: "/apple-touch-icon.png" },
		appleWebApp: {
			capable: true,
			title: appName,
			statusBarStyle: "default",
		},
		robots: {
			index: false,
			follow: false,
			noarchive: true,
			nosnippet: true,
			noimageindex: true,
			googleBot: {
				index: false,
				follow: false,
				noarchive: true,
				nosnippet: true,
				noimageindex: true,
			},
		},
	};
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	const locale = await getRequestLocale();
	const messages = locale === DEFAULT_LOCALE ? undefined : await loadServerMessages(locale);
	const branding = await getHomeBranding();
	const subdomains = getSubdomainConfigFromEnv(getEnv());
	const requestHeaders = await headers();
	const host = requestHeaders.get("x-forwarded-host")?.split(",")[0]?.trim() || requestHeaders.get("host")?.trim();
	const forwardedProto = requestHeaders.get("x-forwarded-proto")?.split(",")[0]?.trim();
	const proto = forwardedProto === "http" || forwardedProto === "https"
		? forwardedProto
		: host && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
			? "http"
			: "https";
	const initialOrigin = host ? `${proto}://${host}` : null;
	return (
		<html lang={locale} dir={getDirection(locale)} data-remote-image-proxy="enabled" suppressHydrationWarning>
			<head>
				<script dangerouslySetInnerHTML={{ __html: sidebarBootstrapScript }} />
				<script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
				<link rel="icon" href="/api/branding/icon"></link>
			</head>
			<body className={`${rubik.variable} ${geistMono.variable} antialiased`}>
				<div
					aria-hidden="true"
					className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px]"
					style={{ background: "linear-gradient(90deg, #0096D6 0% 25%, #FFC72C 25% 50%, #76B900 50% 75%, #CE0E2D 75% 100%)" }}
				/>
				<LanguageProvider initialLocale={locale} initialMessages={messages}><Providers initialBranding={branding} initialSubdomains={subdomains} initialOrigin={initialOrigin}>{children}</Providers></LanguageProvider>
			</body>
		</html>
	);
}
