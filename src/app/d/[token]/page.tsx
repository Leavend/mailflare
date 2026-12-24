"use client";

import { use, useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { sortDriveItems } from "@/app/(drive)/drive-utils";
import type { DriveSortKey } from "@/app/(drive)/drive-utils";
import { PublicDriveCta } from "./public-drive-cta";
import { PublicDriveGrid } from "./public-drive-grid";
import { PublicDriveHeader } from "./public-drive-header";
import { PublicDriveList } from "./public-drive-list";
import { PublicDrivePreview } from "./public-drive-preview";
import { PublicDriveToolbar } from "./public-drive-toolbar";
import type { PublicDriveLayout, PublicDriveListing } from "./types";

const LAYOUT_KEY = "bth-public-drive-layout";
const PORTAL_URL = "https://bontangtechnohub.com";

function readInitialLayout(): PublicDriveLayout {
	try { return localStorage.getItem(LAYOUT_KEY) === "grid" ? "grid" : "list"; } catch { return "list"; }
}

function PublicDriveSkeleton() {
	return (
		<div className="space-y-4" aria-busy="true">
			<div className="flex items-center justify-between"><Skeleton className="h-8 w-56" /><Skeleton className="h-9 w-44 rounded-full" /></div>
			<div className="overflow-hidden rounded-2xl border border-neutral-200/70 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-950/60">
				{Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="my-3 h-7 w-full" />)}
			</div>
		</div>
	);
}

function PublicDriveNotFound() {
	const { t } = useLanguage();
	return (
		<div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
			<p className="max-w-md text-sm text-neutral-600 dark:text-neutral-400">{t("drive.publicNotFound")}</p>
			<a href={PORTAL_URL} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-full bg-[#0096D6] px-5 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-out hover:bg-[#0082ba] active:scale-[0.97]">{t("drive.publicCtaAction")}</a>
		</div>
	);
}

function usePublicListing(token: string, itemId: string | null) {
	const [data, setData] = useState<PublicDriveListing | null>(null);
	const [missing, setMissing] = useState(false);
	useEffect(() => {
		let active = true;
		const search = itemId ? `?item=${encodeURIComponent(itemId)}` : "";
		void fetch(`/api/drive/public/${encodeURIComponent(token)}${search}`)
			.then(async (response) => { if (!response.ok) throw new Error(); return response.json() as Promise<PublicDriveListing>; })
			.then((listing) => { if (active) { setData(listing); setMissing(false); } })
			.catch(() => { if (active) setMissing(true); });
		return () => { active = false; };
	}, [token, itemId]);
	return { data, missing };
}

function usePublicDriveView() {
	const [sortKey, setSortKey] = useState<DriveSortKey>("name");
	const [ascending, setAscending] = useState(true);
	const [layout, setLayout] = useState<PublicDriveLayout>(readInitialLayout);
	const changeLayout = (next: PublicDriveLayout) => { setLayout(next); try { localStorage.setItem(LAYOUT_KEY, next); } catch { /* ignore */ } };
	const selectSort = (key: DriveSortKey) => { if (key === sortKey) setAscending((v) => !v); else { setSortKey(key); setAscending(true); } };
	return { sortKey, ascending, setAscending, layout, changeLayout, selectSort };
}

export default function PublicDrivePage({ params }: { params: Promise<{ token: string }> }) {
	const { token } = use(params);
	const { t } = useLanguage();
	const [itemId, setItemId] = useState<string | null>(null);
	const view = usePublicDriveView();
	const { data, missing } = usePublicListing(token, itemId);
	const sorted = useMemo(() => sortDriveItems(data?.items ?? [], view.sortKey, view.ascending), [data?.items, view.sortKey, view.ascending]);
	return (
		<div className="min-h-dvh bg-[#f7f9fb] dark:bg-[#141619]">
			<PublicDriveHeader />
			<main className="mx-auto flex max-w-6xl flex-col p-4 md:p-8 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(5.5rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] md:pt-[max(1.5rem,env(safe-area-inset-top))] md:pr-[max(2rem,env(safe-area-inset-right))] md:pb-[max(6rem,env(safe-area-inset-bottom))] md:pl-[max(2rem,env(safe-area-inset-left))]">
				{missing ? <PublicDriveNotFound /> : !data ? <PublicDriveSkeleton /> : <><PublicDriveToolbar token={token} item={data.item} itemCount={sorted.length} path={data.path} layout={view.layout} onOpen={setItemId} onLayoutChange={view.changeLayout} />{data.item.kind === "file" ? <PublicDrivePreview token={token} item={data.item} /> : sorted.length === 0 ? <div className="rounded-2xl border border-neutral-200/70 bg-white p-14 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-400">{t("drive.publicEmpty")}</div> : view.layout === "grid" ? <PublicDriveGrid items={sorted} token={token} onOpen={setItemId} /> : <PublicDriveList items={sorted} token={token} sortKey={view.sortKey} ascending={view.ascending} onSelectSort={view.selectSort} onSetDirection={view.setAscending} onOpen={setItemId} />}</>}
			</main>
			<PublicDriveCta />
		</div>
	);
}
