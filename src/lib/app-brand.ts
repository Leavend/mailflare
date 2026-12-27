export const APP_BRAND_LABELS = {
	mail: "Mail",
	calendar: "Calendar",
	drive: "Drive",
	contacts: "Contacts",
} as const;

export function resolveDashboardBrand(pathname: string): { href: string; label: string } {
	if (pathname === "/contacts" || pathname.startsWith("/contacts/")) {
		return { href: "/contacts", label: APP_BRAND_LABELS.contacts };
	}
	return { href: "/inbox", label: APP_BRAND_LABELS.mail };
}
