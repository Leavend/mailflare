"use client";

import clsx from "clsx";
import { AppLink } from "@/components/app-hosts-provider";
import { useEffect, useState } from "react";
import { DRIVE_STORAGE_EVENT, type DriveStorageDetail } from "@/app/(drive)/drive-events";
import { useLanguage } from "@/components/language-provider";
import { AUTH_SESSION_CHANGED_EVENT, authFetch } from "@/lib/auth/client";
import { formatDriveSize } from "@/lib/drive/utils";

export function StorageQuotaMeter() {
	const { t } = useLanguage();
	const [storage, setStorage] = useState<DriveStorageDetail | null>(null);

	useEffect(() => {
		let active = true;

		async function loadUsage() {
			try {
				const res = await authFetch("/api/storage/usage", {
					redirectOnUnauthorized: false,
					cache: "no-store",
				});
				if (!res.ok) return;
				const data = (await res.json()) as DriveStorageDetail;
				if (active && typeof data.used === "number") {
					setStorage({ used: data.used, limit: data.limit ?? null });
				}
			} catch {
				// Non-fatal: keep existing or hidden state when offline.
			}
		}

		void loadUsage();

		function onDriveStorage(event: Event) {
			const detail = (event as CustomEvent<DriveStorageDetail>).detail;
			if (detail && typeof detail.used === "number") {
				setStorage({ used: detail.used, limit: detail.limit ?? null });
			}
		}

		function onSessionChanged() {
			void loadUsage();
		}

		window.addEventListener(DRIVE_STORAGE_EVENT, onDriveStorage);
		window.addEventListener(AUTH_SESSION_CHANGED_EVENT, onSessionChanged);
		return () => {
			active = false;
			window.removeEventListener(DRIVE_STORAGE_EVENT, onDriveStorage);
			window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, onSessionChanged);
		};
	}, []);

	if (!storage) return null;

	const percent = storage.limit ? Math.min(100, Math.round((storage.used / storage.limit) * 100)) : 0;

	return (
		<AppLink
			href="/drive"
			className="block rounded-lg border-t border-neutral-200/70 px-1 pt-2.5 pb-1 transition-colors hover:opacity-85"
		>
			{storage.limit ? (
				<>
					<div
						role="progressbar"
						aria-label={t("drive.storageBar")}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={percent}
						className="mb-1.5 h-1.5 overflow-hidden rounded-full bg-neutral-200"
					>
						<div
							className={clsx("h-full rounded-full transition-[width]", percent >= 90 ? "bg-red-500" : "bg-blue-600")}
							style={{ width: `${percent}%` }}
						/>
					</div>
					<p className="text-xs text-neutral-600">
						{t("drive.storageOf", { used: formatDriveSize(storage.used), total: formatDriveSize(storage.limit) })}
					</p>
				</>
			) : (
				<p className="text-xs text-neutral-600">
					{t("drive.storageUsed", { size: formatDriveSize(storage.used) })}
				</p>
			)}
		</AppLink>
	);
}
