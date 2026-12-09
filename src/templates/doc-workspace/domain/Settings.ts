import { Query } from "effect/ui"
import { Schema } from "effect"
import type { MemberRole } from "../../../Members.core.ts"
import { WorkspaceAdmin } from "../../../domain/WorkspaceAdmin.ts"

export { AdminChange, isAdmin, WorkspaceAdmin } from "../../../domain/WorkspaceAdmin.ts"

// The workspace's settings: what its AI runs on and may do, who's here and who's invited, and how it
// looks. The people and the look follow the kit's rules (domain/WorkspaceAdmin.ts); these are the
// company brain's words for them, and its AI settings.

export const SettingsTag = Query.Tag("doc-workspace/settings")

/** How the agent edits a page: every edit a suggestion, or saved at once where the person has full access. */
export const AgentMode = /* @__PURE__ */ Schema.Literals(["suggest", "own"])
export type AgentMode = typeof AgentMode.Type

export const AiSettings = /* @__PURE__ */ Schema.Struct({
	/** the model Ask, Ask AI on a page and agents run on; "" is the workspace's default */
	model: Schema.String,
	mode: AgentMode,
	/** what the agent should know about the person */
	personal: Schema.String,
	/** what everyone's agent should know about the workspace; owners and admins write it */
	workspace: Schema.String,
})
export type AiSettings = typeof AiSettings.Type

export const DocSettings = /* @__PURE__ */ Schema.Struct({
	admin: WorkspaceAdmin,
	ai: AiSettings,
})
export type DocSettings = typeof DocSettings.Type

export class SettingsRefused extends Schema.TaggedError<SettingsRefused>()("SettingsRefused", { reason: Schema.String }) {}

/** The models a workspace can pick, after its default. */
export const models: ReadonlyArray<{ readonly id: string; readonly label: string }> = [
	{ id: "", label: "Default: Balanced" },
	{ id: "fast", label: "Fast: quick answers, short edits" },
	{ id: "deep", label: "Deep: long pages and careful reading" },
]

export const agentModes: ReadonlyArray<{ readonly id: AgentMode; readonly label: string; readonly hint: string }> = [
	{ id: "suggest", label: "Suggest every edit", hint: "Edits arrive as suggestions on the page. You accept or reject each one." },
	{ id: "own", label: "Edit pages I have full access to", hint: "Edits to pages you fully control are saved at once. Anywhere else, it still suggests." },
]

export const roles: ReadonlyArray<MemberRole> = [
	{ value: "owner", label: "Owner", description: "Everything, including billing and deleting the workspace." },
	{ value: "admin", label: "Admin", description: "Manage people, teamspaces and the workspace's look." },
	{ value: "member", label: "Member", description: "Create pages and join open teamspaces." },
	{ value: "guest", label: "Guest", description: "Only the pages shared with them." },
]

/** Roles a new person can be invited with; the first is the default. */
export const inviteRoles = ["member", "admin", "guest"]

/** The settings' tabs, in order; the first is `/settings`. Native shows Notifications as a screen of its own. */
export const settingsTabs = [
	{ value: "ai", label: "AI" },
	{ value: "members", label: "Members" },
	{ value: "appearance", label: "Appearance" },
	{ value: "notifications", label: "Notifications" },
] as const
export type SettingsTab = (typeof settingsTabs)[number]["value"]

export const isSettingsTab = (tab: string): tab is SettingsTab => settingsTabs.some((t) => t.value === tab)
