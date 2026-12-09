import { Schema } from "effect"
import type { SettingItem } from "../../SettingList.core.ts"

// The workspace's policy: what members may do with bots. Owners and admins are never held to it, and
// only they change it. A member who may not create bots is told so on New bot, before they write
// anything; the service refuses the same create either way.

/** Who may share a bot they own with the team. */
export const BotSharing = /* @__PURE__ */ Schema.Literals(["everyone", "admins"])
export type BotSharing = typeof BotSharing.Type

export const WorkspacePolicy = /* @__PURE__ */ Schema.Struct({
	/** members make bots of their own; off, only owners and admins do */
	membersMayCreate: Schema.Boolean,
	sharing: BotSharing,
	/** a bot's team may share one account for an app */
	sharedLogins: Schema.Boolean,
	/** bots may be brought into the workspace's team chat; off, none can be, nor join more channels */
	teamChat: Schema.optional(Schema.Boolean),
})
export type WorkspacePolicy = typeof WorkspacePolicy.Type

export const defaultPolicy: WorkspacePolicy = { membersMayCreate: true, sharing: "everyone", sharedLogins: true, teamChat: true }

/** The policy as this person sees it: whether they're an owner or admin, who change it and aren't held to it. */
export const PolicyView = /* @__PURE__ */ Schema.Struct({ policy: WorkspacePolicy, admin: Schema.Boolean })
export type PolicyView = typeof PolicyView.Type

export const PolicyChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Create", { on: Schema.Boolean }),
	Schema.TaggedStruct("Sharing", { sharing: BotSharing }),
	Schema.TaggedStruct("Logins", { on: Schema.Boolean }),
	Schema.TaggedStruct("TeamChat", { on: Schema.Boolean }),
])
export type PolicyChange = typeof PolicyChange.Type

export const policyAfter = (policy: WorkspacePolicy, change: PolicyChange): WorkspacePolicy => {
	switch (change._tag) {
		case "Create": return { ...policy, membersMayCreate: change.on }
		case "Sharing": return { ...policy, sharing: change.sharing }
		case "Logins": return { ...policy, sharedLogins: change.on }
		case "TeamChat": return { ...policy, teamChat: change.on }
	}
}

/** What the activity log says a change did. */
export const policyWords = (change: PolicyChange): string => {
	switch (change._tag) {
		case "Create": return change.on ? "Let members create bots" : "Limited creating bots to owners and admins"
		case "Sharing": return change.sharing === "everyone" ? "Let everyone share bots with the team" : "Limited sharing bots to owners and admins"
		case "Logins": return change.on ? "Allowed shared logins" : "Turned off shared logins"
		case "TeamChat": return change.on ? "Let bots into team chat" : "Turned off bots in team chat"
	}
}

export const CREATE_REFUSED = "Only owners and admins can create bots here."
export const CREATE_NEXT = "Ask an owner or admin to make it for you, or to let everyone create bots in Settings, Policy."

/** Why this person can't create a bot, or null when they can. */
export const createRefusal = (view: PolicyView): string | null => (view.admin || view.policy.membersMayCreate ? null : CREATE_REFUSED)

/** Why this person can't share a bot with the team, or null. */
export const shareRefusal = (view: PolicyView): string | null =>
	view.admin || view.policy.sharing === "everyone" ? null : "Only owners and admins can share a bot with the team here."

/** Why an app's account can't be shared, or null. It holds for everyone, owners too. */
export const loginRefusal = (view: PolicyView): string | null =>
	view.policy.sharedLogins ? null : "Shared logins are off in this workspace. Each person signs in to the app on their own."

/** Whether bots may work in the workspace's team chat. */
export const teamChatOn = (policy: WorkspacePolicy): boolean => policy.teamChat !== false

/** Why no bot can be brought into team chat, or null. It holds for everyone, owners too. */
export const teamChatRefusal = (policy: WorkspacePolicy): string | null =>
	teamChatOn(policy) ? null : "Bots are off in team chat here. An owner or admin turns them on in Policy."

/** The policy's rows, for the web and a phone: switches and a choice, read-only for members. */
export const policyItems = (view: PolicyView): ReadonlyArray<SettingItem> => [
	{
		id: "create", label: "Members may create bots", on: view.policy.membersMayCreate,
		description: view.policy.membersMayCreate ? "Anyone in the workspace can make a bot." : "Only owners and admins can make a bot. A member who opens New bot is told why.",
	},
	{
		id: "sharing", label: "Who may share a bot with the team", value: view.policy.sharing,
		options: [{ value: "everyone", label: "Everyone" }, { value: "admins", label: "Owners and admins" }],
		description: "Sharing puts a bot on the team's shelf, for anyone to add.",
	},
	{
		id: "logins", label: "Shared logins", on: view.policy.sharedLogins,
		description: view.policy.sharedLogins ? "A bot's owner or manager can share one account for an app with the bot's team." : "Each person signs in to the app on their own.",
	},
	{
		id: "team-chat", label: "Bots in team chat", on: teamChatOn(view.policy),
		description: teamChatOn(view.policy) ? "A bot's owner or manager can bring it into team chat, where people mention it." : "No bot can be brought into team chat or take on more channels there. Bots can still be taken out.",
	},
]

/** The change a row asks for, or null for a row it doesn't know. */
export const policyChangeOf = (id: string, value: boolean | string): PolicyChange | null =>
	id === "create" && typeof value === "boolean" ? { _tag: "Create", on: value }
	: id === "logins" && typeof value === "boolean" ? { _tag: "Logins", on: value }
	: id === "team-chat" && typeof value === "boolean" ? { _tag: "TeamChat", on: value }
	: id === "sharing" && (value === "everyone" || value === "admins") ? { _tag: "Sharing", sharing: value }
	: null

export const POLICY_READ_ONLY = "Owners and admins change these."
