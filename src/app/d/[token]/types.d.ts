export type PublicDriveItem = {
	id: string;
	kind: "file" | "folder";
	name: string;
	size: number;
	contentType: string;
	updatedAt: string;
	ownerName: string | null;
	ownerHidden: boolean;
};

export type PublicDriveListing = {
	item: PublicDriveItem;
	items: PublicDriveItem[];
	path: { id: string; name: string }[];
};

export type PublicDriveLayout = "list" | "grid";
