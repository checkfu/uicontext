import { Query } from "effect/ui"
import type { MemberRole } from "../../../Members.core.ts"

export { AdminChange, isAdmin, WorkspaceAdmin } from "../../../domain/WorkspaceAdmin.ts"

// The workspace's settings: who's here and who's invited, the teams people mention to reach a group
// at once (@design), and how the workspace looks. What the reader hears about is theirs, under You. The rules are the kit's (domain/WorkspaceAdmin.ts);
// these are the team chat's words for them.

export const SettingsTag = Query.Tag("team-chat/settings")

export const roles: ReadonlyArray<MemberRole> = [
	{ value: "owner", label: "Owner", description: "Everything, including billing and deleting the workspace." },
	{ value: "admin", label: "Admin", description: "Manage people, teams and channels." },
	{ value: "member", label: "Member", description: "Join public channels, start DMs and create channels." },
	{ value: "guest", label: "Guest", description: "Only the channels they're added to." },
]

/** Roles a new person can be invited with; the first is the default. */
export const inviteRoles = ["member", "admin", "guest"]

/** The settings' tabs, in order; the first is `/settings`. */
export const settingsTabs = [
	{ value: "members", label: "Members" },
	{ value: "teams", label: "Teams" },
	{ value: "appearance", label: "Appearance" },
] as const
export type SettingsTab = (typeof settingsTabs)[number]["value"]

export const isSettingsTab = (tab: string): tab is SettingsTab => settingsTabs.some((t) => t.value === tab)
