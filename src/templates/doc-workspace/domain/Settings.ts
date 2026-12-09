import { Query } from "effect/ui"
import { Schema } from "effect"
import type { CatalogConnector } from "../../../Connect.core.ts"
import type { MemberRole } from "../../../Members.core.ts"
import { WorkspaceAdmin } from "../../../domain/WorkspaceAdmin.ts"
import type { ApiKey } from "../../../domain/Saas.ts"
import { formatTime } from "../../../domain/Time.ts"
import { AgentRun, CustomAgent } from "./Agents.ts"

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

/** What Brain AI may use a connected app for. */
export const appUses: ReadonlyArray<{ readonly value: string; readonly label: string }> = [
	{ value: "ask", label: "Search it from Ask" },
	{ value: "previews", label: "Show its links as previews" },
	{ value: "actions", label: "Act in it, after asking you" },
]

/** An outside app Brain AI may use: its files, tickets or messages, read through the person's account. */
export const ConnectedApp = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** what it brings, in a sentence */
	description: Schema.String,
	category: Schema.String,
	/** the account it's connected as; absent while it isn't */
	account: Schema.optional(Schema.String),
	/** who connected it, by member id */
	by: Schema.optional(Schema.String),
	/** everyone in the workspace may use it, not only who connected it */
	shared: Schema.Boolean,
	/** what Brain AI may use it for: `appUses`' values */
	uses: Schema.Array(Schema.String),
	/** why it stopped working: "Sign-in expired Dec 2" */
	broken: Schema.optional(Schema.String),
})
export type ConnectedApp = typeof ConnectedApp.Type

/** A change to the connected apps. */
export const AppChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Connect", { id: Schema.String }),
	Schema.TaggedStruct("Disconnect", { id: Schema.String }),
	Schema.TaggedStruct("Uses", { id: Schema.String, uses: Schema.Array(Schema.String) }),
	Schema.TaggedStruct("Share", { id: Schema.String, shared: Schema.Boolean }),
])
export type AppChange = typeof AppChange.Type

/**
 * The apps after `change` by `me`, or why it's refused. Connecting signs in as the person, with
 * Ask and previews on; only who connected an app, or an admin, changes or removes it.
 */
export const applyAppChange = (apps: ReadonlyArray<ConnectedApp>, change: AppChange, who: { readonly me: string; readonly email: string; readonly admin: boolean }): ReadonlyArray<ConnectedApp> | string => {
	const app = apps.find((a) => a.id === change.id)
	if (app === undefined) return "That app isn’t in the list."
	const mine = app.by === who.me || who.admin
	const put = (next: ConnectedApp) => apps.map((a) => (a.id === next.id ? next : a))
	switch (change._tag) {
		case "Connect": {
			if (app.account !== undefined && app.broken === undefined) return apps
			if (app.account !== undefined && !mine) return "Only who connected it, or an admin, can sign in again."
			const { broken: _broken, ...rest } = app
			return put({ ...rest, account: app.account ?? who.email, by: app.by ?? who.me, uses: app.uses.length === 0 ? ["ask", "previews"] : app.uses })
		}
		case "Disconnect": {
			if (!mine) return "Only who connected it, or an admin, can disconnect it."
			const { account: _account, by: _by, broken: _broken, ...rest } = app
			return put({ ...rest, shared: false, uses: [] })
		}
		case "Uses":
			return mine ? put({ ...app, uses: appUses.map((u) => u.value).filter((u) => change.uses.includes(u)) }) : "Only who connected it, or an admin, can change what it’s used for."
		case "Share":
			return mine ? put({ ...app, shared: change.shared }) : "Only who connected it, or an admin, can share it."
	}
}

/** The apps Ask may search for `me`: connected, working, with Ask on, and shared or their own. */
export const askApps = (apps: ReadonlyArray<ConnectedApp>, me: string): ReadonlyArray<{ readonly id: string; readonly name: string }> =>
	apps.filter((a) => a.account !== undefined && a.broken === undefined && a.uses.includes("ask") && (a.shared || a.by === me)).map((a) => ({ id: a.id, name: a.name }))

/** The apps `me` sees: those not connected yet, their own, and those shared with the workspace. */
export const visibleApps = (apps: ReadonlyArray<ConnectedApp>, me: string): ReadonlyArray<ConnectedApp> =>
	apps.filter((a) => a.account === undefined || a.by === me || a.shared)

/** The app as the kit's connector card and row draw it, for `me`. */
export const appConnector = (app: ConnectedApp, who: { readonly me: string; readonly admin: boolean }, nameOf: (id: string) => string): CatalogConnector => {
	const connected = app.account !== undefined
	const yours = app.by === who.me
	// who connected it, or an admin, changes it; anyone else uses it as it's set
	const manages = yours || who.admin || !connected
	const status = app.broken !== undefined ? "expired" as const : connected ? "connected" as const : "available" as const
	const by = nameOf(app.by ?? "")
	return {
		id: app.id,
		name: app.name,
		description: app.description,
		category: app.category,
		status,
		...(app.broken === undefined ? {} : { detail: app.broken }),
		...(app.account === undefined ? {} : { account: app.account }),
		...(connected ? { owner: yours ? (app.shared ? "Yours, shared with the workspace" : "Yours, only you use it") : `${by}’s, shared with the workspace` } : {}),
		can: manages ? ["connect", "disconnect"] : [],
		...(connected && manages ? { secondary: { label: app.shared ? "Stop sharing" : "Share with the workspace" }, disconnectWarning: "Ask stops searching it, and its links show as plain links." } : {}),
		...(connected ? {
			appliesTo: { legend: "Brain AI may", options: appUses.map((u) => ({ ...u, checked: app.uses.includes(u.value), ...(manages ? {} : { lockedReason: `Set by ${by}` }) })) },
		} : {}),
	}
}

/**
 * A personal token an outside AI tool connects with: it reads, edits and comments on the pages the
 * person can, as them. The whole token shows once, when it's made.
 */
export const AiToken = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what uses it: "Assistant on my laptop" */
	label: Schema.String,
	/** the token's first characters, to tell it apart */
	prefix: Schema.String,
	createdAt: Schema.String,
	usedAt: Schema.optional(Schema.String),
})
export type AiToken = typeof AiToken.Type

/** Where an outside AI tool connects, and the header it sends. */
export const toolAddress = (origin: string) => `URL: ${origin}/mcp\nHeader: Authorization: Bearer <token>`

/** The API keys piece's words for these tokens. */
export const tokenCopy = {
	title: "Connections",
	lead: "Connect an AI assistant or code editor to the workspace. It can search, read, edit and comment on the pages you can, as you.",
	section: "Tokens",
	description: "One token for each tool, so you can revoke one without the others.",
	create: "Create token",
	noun: "token",
	empty: "No tokens yet",
	emptyHint: "Create one for each tool you connect.",
	namePlaceholder: "Assistant on my laptop",
} as const

/** A token as the kit's API keys list shows it. */
export const tokenKey = (token: AiToken, locale = "en-US"): ApiKey => {
	const day = (iso: string) => formatTime(iso, { locale, timeZone: "UTC" }, { month: "short", day: "numeric" })
	return {
		id: token.id,
		name: token.label,
		prefix: token.prefix,
		access: "write",
		created: `Created ${day(token.createdAt)}`,
		lastUsed: token.usedAt === undefined ? "Never used" : `Used ${day(token.usedAt)}`,
	}
}

export const DocSettings = /* @__PURE__ */ Schema.Struct({
	admin: WorkspaceAdmin,
	ai: AiSettings,
	apps: Schema.Array(ConnectedApp),
	/** the person's tokens for outside AI tools */
	tokens: Schema.Array(AiToken),
	/** the person's custom agents, and their runs, newest first */
	agents: Schema.Array(CustomAgent),
	runs: Schema.Array(AgentRun),
	/** the pages the person may share with an agent */
	shareable: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String })),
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

/** The settings' tabs, in order; the first is `/settings`. Native shows Notifications and Agents as screens of their own. */
export const settingsTabs = [
	{ value: "ai", label: "AI" },
	{ value: "members", label: "Members" },
	{ value: "appearance", label: "Appearance" },
	{ value: "apps", label: "Connected apps" },
	{ value: "connections", label: "Connections" },
	{ value: "agents", label: "Agents" },
	{ value: "notifications", label: "Notifications" },
] as const
export type SettingsTab = (typeof settingsTabs)[number]["value"]

export const isSettingsTab = (tab: string): tab is SettingsTab => settingsTabs.some((t) => t.value === tab)
