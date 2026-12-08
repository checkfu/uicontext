import type { ShareEvents, ShareProps } from "../../Share.core.ts"
import { type Folder, type FolderChange, people, personName } from "./domain/Workflow.ts"

// A folder's sharing as the kit's Share view, for the browser's folder page and the phone's folder
// screen alike: its owner, the people it names with their access, and what everyone else gets. Only
// the owner changes it; anyone else sees it read-only, with who to ask.

const roles = [
	{ value: "viewer", label: "Can view", description: "Sees its workflows and their runs" },
	{ value: "editor", label: "Can edit", description: "Also changes, tests and publishes them" },
	{ value: "owner", label: "Owner", description: "Also shares the folder" },
]

export const folderShareProps = (folder: Folder, you: string): Omit<ShareProps, "open" | "layout"> => ({
	agentId: `folder-share:${folder.id}`,
	objectName: folder.name,
	roles,
	maxRole: "editor",
	defaultRole: "editor",
	entries: [
		{ id: folder.owner, name: personName(folder.owner), kind: "person", role: "owner", lockedReason: "Owner", ...(folder.owner === you ? { you: true } : {}) },
		...folder.shares.map((s) => ({ id: s.member, name: personName(s.member), kind: "person" as const, role: s.role, ...(s.member === you ? { you: true } : {}) })),
	],
	candidates: people.filter((p) => p.id !== folder.owner && !folder.shares.some((s) => s.member === p.id)).map((p) => ({ id: p.id, name: p.name, kind: "person" as const })),
	general: {
		value: folder.everyone,
		options: [
			{ value: "viewer", label: "Everyone can view", description: "The rest of the workspace sees its workflows, and can’t change them" },
			{ value: "editor", label: "Everyone can edit", description: "The rest of the workspace can change its workflows too" },
		],
	},
	can: folder.access === "owner" ? ["manage"] : [],
	readOnlyReason: `Only ${personName(folder.owner)} can share ${folder.name}.`,
})

const isRole = (role: string): role is "viewer" | "editor" => role === "viewer" || role === "editor"

/** The change a Share event asks for; null for one a folder doesn't take, such as making someone owner. */
export const folderChangeOf = (event: typeof ShareEvents.Type): FolderChange | null => {
	switch (event._tag) {
		case "RequestedAdd": return isRole(event.role) ? { _tag: "Add", member: event.id, role: event.role } : null
		case "RequestedRole": return isRole(event.role) ? { _tag: "Role", member: event.id, role: event.role } : null
		case "RequestedRemove": return { _tag: "Remove", member: event.id }
		case "RequestedGeneral": return isRole(event.value) ? { _tag: "Everyone", role: event.value } : null
		default: return null
	}
}
