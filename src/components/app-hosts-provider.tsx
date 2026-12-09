"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ComponentProps } from "react";
import {
	EMPTY_SUBDOMAIN_CONFIG,
	getClientSubdomainConfig,
	resolveAppHref,
	setClientSubdomainConfig,
	type SubdomainConfig,
} from "@/lib/subdomains";

export { getClientSubdomainConfig };

type AppHostsContextValue = {
	config: SubdomainConfig;
	currentOrigin: string | null;
};

const AppHostsContext = createContext<AppHostsContextValue>({
	config: EMPTY_SUBDOMAIN_CONFIG,
	currentOrigin: null,
});

export function AppHostsProvider({
	children,
	initialSubdomains,
	initialOrigin = null,
}: {
	children: React.ReactNode;
	initialSubdomains?: SubdomainConfig;
	initialOrigin?: string | null;
}) {
	const config = initialSubdomains ?? EMPTY_SUBDOMAIN_CONFIG;
	setClientSubdomainConfig(config);
	const [currentOrigin, setCurrentOrigin] = useState<string | null>(initialOrigin);

	useEffect(() => {
		setClientSubdomainConfig(config);
		if (typeof window !== "undefined") {
			setCurrentOrigin(window.location.origin);
		}
	}, [config]);

	return (
		<AppHostsContext.Provider value={{ config, currentOrigin }}>
			{children}
		</AppHostsContext.Provider>
	);
}

export function useAppHosts(): AppHostsContextValue {
	return useContext(AppHostsContext);
}

export function navigateAppHref(
	router: { push: (href: string) => void; replace: (href: string) => void },
	href: string,
	config: SubdomainConfig,
	currentOrigin: string | null,
	mode: "push" | "replace" = "push",
): void {
	const resolved = resolveAppHref(href, config, currentOrigin);
	if (resolved.external && typeof window !== "undefined") {
		window.location.assign(resolved.href);
		return;
	}
	router[mode](resolved.href);
}

type AppLinkProps = Omit<ComponentProps<typeof Link>, "href"> & {
	href: string;
};

export function AppLink({
	href,
	prefetch,
	replace,
	scroll,
	shallow,
	locale,
	...props
}: AppLinkProps) {
	const { config, currentOrigin } = useAppHosts();
	const resolved = resolveAppHref(href, config, currentOrigin);
	if (resolved.external) {
		return <a href={resolved.href} {...(props as ComponentProps<"a">)} />;
	}
	return (
		<Link
			href={resolved.href}
			prefetch={prefetch}
			replace={replace}
			scroll={scroll}
			shallow={shallow}
			locale={locale}
			{...props}
		/>
	);
}
