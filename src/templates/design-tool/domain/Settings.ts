import { Query } from "effect/ui"
import { Schema } from "effect"
import { CatalogConnector, isConnected } from "../../../Connect.core.ts"
import { AuditEntry } from "../../../domain/Audit.ts"
import { ClientGrant, GrantRequest, grantStands } from "../../../domain/ClientGrant.ts"
import { EventTrigger, type HookApp, type PollSource, TriggerAction, TriggerEvent, TriggerRequest } from "../../../domain/EventTrigger.ts"
import { AdminChange, applyAdminChange, isAdmin, WorkspaceAdmin } from "../../../domain/WorkspaceAdmin.ts"
import type { MemberRole } from "../../../Members.core.ts"
import { formatNumber } from "../../../domain/Format.ts"

export { AdminChange, isAdmin } from "../../../domain/WorkspaceAdmin.ts"

// The team's settings: who's here, how it looks, the outside apps its agents use, the AI clients
// that act for people, what those clients did, and what the design agent may spend this month. The
// people and the look follow the kit's rules (domain/WorkspaceAdmin.ts); the rest are this file's.

export const SettingsTag = Query.Tag("design-tool/settings")

/** A change the settings refused, with why. */
export class SettingsRefused extends Schema.TaggedError<SettingsRefused>()("SettingsRefused", { reason: Schema.String }) {}

/** One run of the design agent against the month's limit: a change, variations, a critique. */
export const SpendRun = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what it was: "Variations of the onboarding screen" */
	what: Schema.String,
	/** who asked */
	by: Schema.String,
	at: Schema.String,
	/** running holds tokens back; settled spent them; refused started nothing */
	status: Schema.Literals(["running", "settled", "refused"]),
	/** tokens held back while it runs, or spent once settled */
	tokens: Schema.Number,
	reason: Schema.optional(Schema.String),
})
export type SpendRun = typeof SpendRun.Type

export const Spend = /* @__PURE__ */ Schema.Struct({
	/** tokens spent this month */
	used: Schema.Number,
	/** null: no limit */
	limit: Schema.NullOr(Schema.Number),
	runs: Schema.Array(SpendRun),
})
export type Spend = typeof Spend.Type

export const DesignSettings = /* @__PURE__ */ Schema.Struct({
	...WorkspaceAdmin.fields,
	/** the signed-in person's id */
	me: Schema.String,
	/** outside apps the team's agents use */
	apps: Schema.Array(CatalogConnector),
	/** grants that let outside AI clients act for the reader, newest first; ended ones read as ended */
	grants: Schema.Array(ClientGrant),
	/** what starts work when an outside app has news */
	triggers: Schema.Array(EventTrigger),
	/** what the triggers heard, newest first */
	triggerEvents: Schema.Array(TriggerEvent),
	/** what AI clients did, newest first */
	activity: Schema.Array(AuditEntry),
	spend: Spend,
})
export type DesignSettings = typeof DesignSettings.Type

export const SettingsChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Admin", { change: AdminChange }),
	/** connect or disconnect an app */
	Schema.TaggedStruct("Connection", { id: Schema.String, connected: Schema.Boolean }),
	/** let an AI client act for the reader, as far as the request says; `id` names the grant */
	Schema.TaggedStruct("Grant", { id: Schema.String, request: GrantRequest }),
	/** end a grant now: its token stops working */
	Schema.TaggedStruct("RevokeGrant", { id: Schema.String }),
	/** add a hook or a poll; `id` names it */
	Schema.TaggedStruct("AddTrigger", { id: Schema.String, request: TriggerRequest }),
	/** pause, resume, check or remove a trigger */
	Schema.TaggedStruct("Trigger", { id: Schema.String, action: TriggerAction }),
	/** the month's limit in tokens; null for none */
	Schema.TaggedStruct("Limit", { limit: Schema.NullOr(Schema.Number) }),
])
export type SettingsChange = typeof SettingsChange.Type

/** Grants that still stand at `now`. */
export const standingGrants = (settings: DesignSettings, now: string) => settings.grants.filter((g) => grantStands(g, now))

/** Where clients reach the design app, and what the places a grant is limited to are. */
export const CLIENT_URL = "https://design.example.com/mcp"
export const reachHint = "Leave empty for every file you can open, or name files, separated by commas."

/** Apps that can post to a hook, with the events a new one takes. */
export const hookApps: ReadonlyArray<HookApp> = [
	{ id: "issues", name: "Issue tracker", events: "issue.*" },
	{ id: "chat", name: "Team chat", events: "message" },
	{ id: "repo", name: "Code repository", events: "pull_request.*" },
	{ id: "any", name: "Any service", events: "*" },
]

/** Where hooks are posted. */
export const HOOK_URL = "https://design.example.com/hooks"

// the read-only tools a poll can run on each connected app
const pollTools: Readonly<Record<string, ReadonlyArray<string>>> = {
	docs: ["recent_pages", "search_pages"],
	issues: ["recent_issues", "issues_ready_for_design"],
}

/** Connected apps a poll can read from, with their read-only tools. */
export const pollSources = (settings: DesignSettings): ReadonlyArray<PollSource> =>
	settings.apps.filter((a) => isConnected(a.status) && pollTools[a.id] !== undefined).map((a) => ({ id: a.id, name: a.name, tools: pollTools[a.id]! }))

/** Tokens held back by runs still going. */
export const heldOf = (spend: Spend) => spend.runs.reduce((n, r) => (r.status === "running" ? n + r.tokens : n), 0)

/** What `change`, asked by `me`, does to the settings: the next settings, or why not. */
export const applySettingsChange = (
	settings: DesignSettings,
	change: SettingsChange,
	context: { readonly me: string; readonly fresh: string; readonly at: string },
): { readonly _tag: "Changed"; readonly settings: DesignSettings } | { readonly _tag: "Refused"; readonly reason: string } => {
	switch (change._tag) {
		case "Admin": {
			const next = applyAdminChange(settings, change.change, context)
			return next._tag === "Refused" ? next : { _tag: "Changed", settings: { ...settings, ...next.admin } }
		}
		case "Connection": {
			const flip = (list: ReadonlyArray<CatalogConnector>) => list.map((c) => {
				if (c.id !== change.id) return c
				const { detail: _, account: __, ...rest } = c
				return change.connected ? { ...rest, status: "connected" as const, detail: "Connected just now" } : { ...rest, status: "disconnected" as const }
			})
			const known = settings.apps.find((c) => c.id === change.id)
			if (known === undefined) return { _tag: "Refused", reason: "This app is no longer here." }
			if (!change.connected && !isConnected(known.status) && known.status !== "expired" && known.status !== "failed") return { _tag: "Refused", reason: `${known.name} isn't connected.` }
			return { _tag: "Changed", settings: { ...settings, apps: flip(settings.apps) } }
		}
		case "Grant": {
			const { request } = change
			if (settings.grants.some((g) => g.id === change.id)) return { _tag: "Refused", reason: "That grant was already made." }
			const grant: ClientGrant = {
				id: change.id, client: request.client, level: request.level, reach: request.reach,
				issuedAt: context.at, expiresAt: new Date(Date.parse(context.at) + request.lifetime).toISOString(), calls: 0,
			}
			return { _tag: "Changed", settings: { ...settings, grants: [grant, ...settings.grants] } }
		}
		case "AddTrigger": {
			const { request } = change
			const trigger: EventTrigger | null = request._tag === "Hook"
				? (() => {
					const app = hookApps.find((a) => a.id === request.app)
					return app === undefined ? null : { id: change.id, label: request.label, source: "hook", app: app.name, events: request.events, stage: "listening", address: `${HOOK_URL}/${change.id}` }
				})()
				: (() => {
					const source = pollSources(settings).find((x) => x.id === request.source)
					return source === undefined || !source.tools.includes(request.tool) ? null
						: { id: change.id, label: request.label, source: "poll", app: source.name, events: "*", stage: "listening", tool: request.tool, every: request.every }
				})()
			if (trigger === null) return { _tag: "Refused", reason: "That app isn't connected anymore." }
			return { _tag: "Changed", settings: { ...settings, triggers: [trigger, ...settings.triggers] } }
		}
		case "Trigger": {
			const trigger = settings.triggers.find((x) => x.id === change.id)
			if (trigger === undefined) return { _tag: "Refused", reason: "That trigger is gone." }
			if (change.action === "remove") return { _tag: "Changed", settings: { ...settings, triggers: settings.triggers.filter((x) => x.id !== change.id), triggerEvents: settings.triggerEvents.filter((e) => e.trigger !== change.id) } }
			if (change.action === "check" && (trigger.source !== "poll" || trigger.stage !== "listening")) return { _tag: "Refused", reason: "Only a listening poll checks now." }
			const next: EventTrigger = change.action === "pause" ? { ...trigger, stage: "paused" }
				: change.action === "resume" ? (({ reason: _, ...rest }) => ({ ...rest, stage: "listening" as const }))(trigger)
				: { ...trigger, checkedAt: context.at }
			return { _tag: "Changed", settings: { ...settings, triggers: settings.triggers.map((x) => (x.id === change.id ? next : x)) } }
		}
		case "RevokeGrant": {
			const grant = settings.grants.find((g) => g.id === change.id)
			if (grant === undefined || !grantStands(grant, context.at)) return { _tag: "Refused", reason: "That grant has already ended." }
			return { _tag: "Changed", settings: { ...settings, grants: settings.grants.map((g) => (g.id === change.id ? { ...g, expiresAt: context.at } : g)) } }
		}
		case "Limit": {
			if (!isAdmin(settings, context.me)) return { _tag: "Refused", reason: "Only owners and admins set the limit." }
			if (change.limit !== null && (!Number.isSafeInteger(change.limit) || change.limit < 0)) return { _tag: "Refused", reason: "Enter a whole number of tokens." }
			return { _tag: "Changed", settings: { ...settings, spend: { ...settings.spend, limit: change.limit } } }
		}
	}
}

export const roles: ReadonlyArray<MemberRole> = [
	{ value: "owner", label: "Owner", description: "Everything, including the spend limit and deleting the team." },
	{ value: "admin", label: "Admin", description: "Manage people, connected apps and the spend limit." },
	{ value: "member", label: "Member", description: "Make files, edit the ones shared with them, and ask the agent." },
	{ value: "guest", label: "Guest", description: "Only the files they're invited to." },
]

/** Roles a new person can be invited with; the first is the default. */
export const inviteRoles = ["member", "admin", "guest"]

/** The settings' tabs, in order; the first is `/settings`. */
export const settingsTabs = [
	{ value: "members", label: "Members", hint: "Who's on the team, and who's invited" },
	{ value: "appearance", label: "Appearance", hint: "Theme and density" },
	{ value: "apps", label: "Connected apps", hint: "Outside apps the agent uses" },
	{ value: "clients", label: "AI clients", hint: "Let an assistant act for you, as far and as long as you say" },
	{ value: "triggers", label: "Triggers", hint: "What starts work when an outside app has news" },
	{ value: "activity", label: "Activity", hint: "What AI clients did for you" },
	{ value: "spend", label: "Spend", hint: "What the agent may use this month" },
] as const
export type SettingsTab = (typeof settingsTabs)[number]["value"]

export const isSettingsTab = (tab: string): tab is SettingsTab => settingsTabs.some((t) => t.value === tab)

/** A run's status in a word, with its tone. */
export const runWords: Record<SpendRun["status"], { readonly label: string; readonly tone: "accent" | "neutral" | "danger" }> = {
	running: { label: "Running", tone: "accent" },
	settled: { label: "Done", tone: "neutral" },
	refused: { label: "Refused", tone: "danger" },
}

/** What a run used, or holds back while it runs: "41,750 tokens", "60,000 held". */
export const runTokens = (run: SpendRun) =>
	run.status === "refused" ? "Nothing used" : `${formatNumber(run.tokens, "en-US")} ${run.status === "running" ? "held" : "tokens"}`

/** What happens at the limit, said where the limit is set. */
export const atLimit = "At the limit, new agent runs wait for the 1st. Runs already going finish."

/** The activity log's filters: what kind of call, and how it ended. */
export const activityFilters = [
	{ id: "kind", label: "Kind", field: "kind", options: [{ value: "read", label: "Read" }, { value: "edit", label: "Edit" }, { value: "export", label: "Export" }] },
	{ id: "status", label: "Outcome", field: "status", options: [{ value: "succeeded", label: "Done" }, { value: "refused", label: "Refused" }, { value: "failed", label: "Failed" }] },
] as const
