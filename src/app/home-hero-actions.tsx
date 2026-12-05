"use client";

import Link from "next/link";
import { ArrowRight } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { useHomeAuth } from "./home-auth";

export function HomeHeroActions({ registrationOpen = true }: { registrationOpen?: boolean }) {
	const { t } = useLanguage();
	const hasUser = !!useHomeAuth();

	if (hasUser) {
		return (
			<div className="mt-8 flex flex-col gap-3 sm:flex-row">
				<Button size="lg" asChild className="rounded-full px-6">
					<Link href="/inbox">
						{t("home.openDashboard")}
						<ArrowRight className="h-4 w-4" />
					</Link>
				</Button>
				<Button size="lg" variant="outline" asChild className="rounded-full border-neutral-200 bg-white px-6">
					<Link href="/inbox">
						{t("home.viewInbox")}
					</Link>
				</Button>
			</div>
		);
	}

	if (!registrationOpen) {
		return (
			<div className="mt-8 flex flex-col gap-3 sm:flex-row">
				<Button size="lg" asChild className="rounded-full px-6">
					<Link href="/login">
						{t("home.logIn")}
						<ArrowRight className="h-4 w-4" />
					</Link>
				</Button>
				<Button size="lg" variant="outline" asChild className="rounded-full border-neutral-200 bg-white px-6">
					<a href="https://bontangtechnohub.com" target="_blank" rel="noreferrer">
						{t("home.portal")}
					</a>
				</Button>
			</div>
		);
	}

	return (
		<div className="mt-8 flex flex-col gap-3 sm:flex-row">
			<Button size="lg" asChild className="rounded-full px-6">
				<Link href="/setup">
					{t("home.createAccount")}
					<ArrowRight className="h-4 w-4" />
				</Link>
			</Button>
			<Button size="lg" variant="outline" asChild className="rounded-full border-neutral-200 bg-white px-6">
				<Link href="/login">
					{t("home.logIn")}
				</Link>
			</Button>
		</div>
	);
}
