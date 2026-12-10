import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button, buttonStyle } from "../../../../Button.ts"
import { ConnectorCard } from "../../../../Connect.ts"
import { EnvEditor } from "../../../../EnvEditor.ts"
import { FormField, Input, Select, Textarea } from "../../../../FormControls.ts"
import { RadioGroup } from "../../../../RadioGroup.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { only } from "../../../../Emit.ts"
import { EmptyState } from "../../../../States.ts"
import { PageBar } from "../../../../AppFrame.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, corner, font, leading, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { localeSource } from "../../../../Locale.ts"
import { ShownOnce } from "../../../../Secret.ts"
import { NotificationPermission, notificationPermission, notificationsSentence, notificationsWanted, ShowNotice, TurnNotifications } from "../../../../Notifications.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { actionOf, actionProblem, actionsProblem, draftOfAction } from "../../domain/Run.ts"
import { type AccessGrant, connectionReposOf, connectorOf, dollarsOf, editsActions, EnvVar, grantProblem, PERMISSIONS, promptNameProblem, RepoSettings, RULE_KINDS, ruleProblem, ruleWords, SavedPrompt, type StudioSettings } from "../../domain/Settings.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { Workspaces, WorkspacesLive } from "../../services/Workspaces.ts"
import { type Workspace, WorkspaceNotFound, WorkspaceRefused } from "../../domain/Workspace.ts"
import { GetCapabilities } from "../../queries/GetCapabilities.ts"
import { ListWorkspaces } from "../../queries/ListWorkspaces.ts"
import { homeHref, sharedHref, SIDEBAR } from "../../routes.ts"
import { PublicLink } from "../../../../PublicLink.ts"
import { RepoPeople } from "../../components/RepoPeople.ts"
import { DefaultAgents } from "../../components/DefaultAgents.ts"

// `/settings`: how each repository's worktrees start (setup, the command that runs the app, its
// environment) and what its agents may spend; the prompts saved as slash commands; and the apps
// agents can use. A repository's settings and the prompts each save together, with a bar that says
// what's unsaved; an app connects or disconnects on its own.

/** The fields of a repository's form, as typed: the spend limits are text until saved. */
const ActionDraftSchema = Schema.Struct({ name: Schema.String, command: Schema.String, port: Schema.String })
const RepoDraft = Schema.Struct({
	repo: Schema.String, setup: Schema.String, run: Schema.String, env: Schema.Array(EnvVar), envValid: Schema.Boolean, budget: Schema.String, turnCap: Schema.String,
	actions: Schema.Array(ActionDraftSchema), defaultAction: Schema.String,
	permission: Schema.Literals(["read_only", "ask", "accept_edits", "bypass"]),
	rules: Schema.Array(Schema.Struct({ kind: Schema.Literals(["command", "tool", "host"]), pattern: Schema.String, effect: Schema.Literals(["allow", "deny"]) })),
	/** the rule being written, before Add */
	rule: Schema.Struct({ kind: Schema.Literals(["command", "tool", "host"]), pattern: Schema.String, effect: Schema.Literals(["allow", "deny"]) }),
	ruleError: Schema.NullOr(Schema.String),
})
type RepoDraft = typeof RepoDraft.Type

const draftOf = (r: RepoSettings): RepoDraft => ({
	repo: r.repo, setup: r.setup.join("\n"), run: r.run, env: r.env, envValid: true,
	budget: r.budget === null ? "" : String(r.budget), turnCap: r.turnCap === null ? "" : String(r.turnCap),
	actions: (r.actions ?? []).map(draftOfAction), defaultAction: r.defaultAction ?? "",
	permission: r.permission ?? "accept_edits", rules: r.rules ?? [], rule: { kind: "command", pattern: "", effect: "allow" }, ruleError: null,
})

export const SettingsPageMessage = UiSchema.TaggedEnum({
	PickedRepo: { repo: Schema.String },
	EditedSetup: { text: Schema.String },
	EditedRun: { text: Schema.String },
	EditedEnv: { env: Schema.Array(EnvVar), valid: Schema.Boolean },
	EditedBudget: { text: Schema.String },
	EditedTurnCap: { text: Schema.String },
	EditedAction: { index: Schema.Number, field: Schema.Literals(["name", "command", "port"]), text: Schema.String },
	ClickedAddAction: {},
	ClickedRemoveAction: { index: Schema.Number },
	PickedDefaultAction: { name: Schema.String },
	PickedPermission: { permission: Schema.Literals(["read_only", "ask", "accept_edits", "bypass"]) },
	EditedRule: { field: Schema.Literals(["kind", "pattern", "effect"]), value: Schema.String },
	ClickedAddRule: {},
	ClickedRemoveRule: { index: Schema.Number },
	ClickedSaveRepo: {},
	ClickedDiscardRepo: {},
	EditedPrompt: { index: Schema.Number, field: Schema.Literals(["name", "description", "body"]), text: Schema.String },
	ClickedAddPrompt: {},
	ClickedRemovePrompt: { index: Schema.Number },
	ClickedSavePrompts: {},
	ClickedDiscardPrompts: {},
	RequestedConnection: { id: Schema.String, connected: Schema.Boolean },
	/** the repositories whose agents may use the app, after one was ticked or cleared */
	RequestedConnectionRepos: { id: Schema.String, values: Schema.Array(Schema.String) },
	ClickedAlerts: { action: Schema.Literals(["on", "off", "test"]) },
	AnsweredAlerts: { permission: NotificationPermission, on: Schema.Boolean },
	ClickedRetry: {},
	RequestedStopShare: { id: Schema.String },
	EditedGrant: { field: Schema.Literals(["name", "scope", "repo", "days"]), value: Schema.String },
	ClickedIssueGrant: {},
	Issued: { token: Schema.Redacted(Schema.String) },
	ClosedToken: {},
	ClickedRevokeGrant: { id: Schema.NullOr(Schema.String) },
	ConfirmedRevokeGrant: { id: Schema.String },
	Saved: { what: Schema.Literals(["repo", "prompts", "connection", "share", "access"]) },
	Refused: { what: Schema.Literals(["repo", "prompts", "connection", "share", "access"]), reason: Schema.String },
})
type SettingsPageMessage = typeof SettingsPageMessage.Type

const SettingsPageModel = Schema.Struct({
	/** the repository whose form shows; the first when null */
	repo: Schema.NullOr(Schema.String),
	/** its form as edited, before Save */
	draft: Schema.NullOr(RepoDraft),
	/** the prompts as edited, before Save */
	prompts: Schema.NullOr(Schema.Array(SavedPrompt)),
	/** the save on its way, and the connection being changed */
	saving: Schema.NullOr(Schema.Literals(["repo", "prompts", "access"])),
	connecting: Schema.NullOr(Schema.String),
	/** the new grant's form */
	grant: Schema.Struct({ name: Schema.String, scope: Schema.Literals(["read", "drive"]), repo: Schema.String, days: Schema.String }),
	/** a new grant's token, shown until Done; never kept anywhere else */
	token: Schema.NullOr(Schema.Redacted(Schema.String)),
	/** this browser's notifications: what it allows, and whether the person wants them here */
	alerts: Schema.Struct({ permission: NotificationPermission, on: Schema.Boolean }),
	/** the grant whose Revoke asks to confirm */
	revoking: Schema.NullOr(Schema.String),
	notice: Schema.NullOr(Schema.Struct({ what: Schema.Literals(["repo", "prompts", "connection", "share", "access"]), tone: Schema.Literals(["saved", "error"]), text: Schema.String })),
})
type SettingsPageModel = typeof SettingsPageModel.Type

const what = Schema.Literals(["repo", "prompts", "connection", "share", "access"])
type What = typeof what.Type

/** Writes a setting, then reads the settings again; answers Saved or Refused for `what`. */
class SaveSetting extends Command.Service<SaveSetting>()("agent-studio/SaveSetting", {
	args: {
		what,
		repo: Schema.optional(RepoSettings),
		prompts: Schema.optional(Schema.Array(SavedPrompt)),
		connection: Schema.optional(Schema.Struct({ id: Schema.String, connected: Schema.optional(Schema.Boolean), repos: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))) })),
		/** the workspace whose shared link stops */
		stopShare: Schema.optional(Schema.String),
		/** a new grant for an outside AI tool, or the grant to revoke */
		issue: Schema.optional(Schema.Struct({ name: Schema.String, scope: Schema.Literals(["read", "drive"]), repo: Schema.String, days: Schema.Number })),
		revoke: Schema.optional(Schema.String),
	},
	success: SettingsPageMessage,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => (input) => {
		const missing = Effect.fail(new WorkspaceRefused({ reason: "This runner can’t save that." }))
		if (input.issue !== undefined) {
			return (ws.issueGrant?.(input.issue) ?? missing).pipe(
				Effect.tap(() => GetSettings.invalidate()),
				Effect.match({ onSuccess: ({ token }) => SettingsPageMessage.Issued({ token }), onFailure: (e) => SettingsPageMessage.Refused({ what: "access", reason: e.reason }) }),
			)
		}
		const write: Effect.Effect<unknown, WorkspaceRefused | WorkspaceNotFound> = input.repo !== undefined ? (ws.saveRepoSettings?.(input.repo) ?? missing)
			: input.prompts !== undefined ? (ws.savePrompts?.(input.prompts) ?? missing)
				: input.connection !== undefined ? (ws.setConnection?.(input.connection) ?? missing)
					: input.stopShare !== undefined ? (ws.shareWorkspace?.({ id: input.stopShare, on: false }) ?? missing)
						: input.revoke !== undefined ? (ws.revokeGrant?.(input.revoke) ?? missing)
						: missing
		return write.pipe(
			Effect.tap(() => GetSettings.invalidate()),
			Effect.match({
				onSuccess: () => SettingsPageMessage.Saved({ what: input.what }),
				onFailure: (e) => SettingsPageMessage.Refused({ what: input.what, reason: e._tag === "WorkspaceNotFound" ? "That workspace no longer exists." : e.reason }),
			}),
		)
	}))
}

const ReloadSettings = Command.make("agent-studio/ReloadSettings", { args: {} }, () => Effect.as(GetSettings.invalidate(), Component.noop))

const styles = stylex.create({
	page: { position: "relative", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.xxl, inlineSize: "100%", maxInlineSize: 760, marginInline: "auto", padding: { default: space.xxl, "@container (max-width: 639px)": space.lg } },
	// the page's header row stays over its scrolling body
	bar: { position: "sticky", insetBlockStart: 0, zIndex: 1, flexShrink: 0, backgroundColor: color.panel },
	section: { display: "flex", flexDirection: "column", gap: space.lg },
	sectionHead: { display: "flex", flexDirection: "column", gap: space.xs },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	note: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	card: { display: "flex", flexDirection: "column", gap: space.lg, padding: space.xl, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	pair: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 639px)": "minmax(0, 1fr)" }, gap: space.lg },
	mono: { fontFamily: "ui-monospace, monospace" },
	prompt: { display: "flex", flexDirection: "column", gap: space.md, paddingBlockEnd: space.lg, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	promptHead: { display: "flex", alignItems: "flex-end", gap: space.md },
	grow: { flexGrow: 1, minWidth: 0 },
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: space.sm },
	status: { marginInlineEnd: "auto", fontSize: font.sm, color: color.muted },
	error: { color: color.danger },
	connections: { display: "grid", gap: space.md },
	start: { justifyContent: "flex-start" },
	trio: { display: "grid", gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", "@container (max-width: 639px)": "minmax(0, 1fr)" }, gap: space.lg },
	grants: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	grant: { display: "flex", alignItems: "center", gap: space.md, paddingBlock: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	grantName: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflowWrap: "anywhere" },
	grantOff: { color: color.muted },
	actions: { display: "flex", flexDirection: "column", gap: space.md, margin: 0, padding: 0, borderWidth: 0, minWidth: 0 },
	legend: { padding: 0, marginBlockEnd: space.xs, fontSize: font.sm, fontWeight: weight.medium },
	actionHead: { display: "flex", alignItems: "flex-start", gap: space.md },
	port: { inlineSize: 112, flexShrink: 0 },
	actionRemove: { alignSelf: "flex-end" },
	command: { fontFamily: "ui-monospace, monospace", minBlockSize: 0, fieldSizing: "content", maxBlockSize: 160 },
	// a member's view of the actions: what each runs, to read, not change
	ruleRow: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	ruleError: { margin: 0, fontSize: font.sm, color: color.danger },
	readList: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	readRow: { display: "flex", alignItems: "baseline", gap: space.md, minWidth: 0, paddingBlock: space.sm, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	readName: { flexShrink: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	readCommand: { flexGrow: 1, minWidth: 0, fontFamily: "ui-monospace, monospace", fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	readTag: { flexShrink: 0, fontSize: font.xs, color: color.faint },
})

const SettingsAgent = Agent.contract({
	component: "StudioSettings",
	message: SettingsPageMessage,
	id: () => "agent-studio-settings",
	label: () => "Studio settings",
	snapshot: {
		schema: Schema.Struct({ repo: Schema.NullOr(Schema.String), unsavedRepo: Schema.Boolean, unsavedPrompts: Schema.Boolean }),
		from: (model: SettingsPageModel) => ({ repo: model.repo, unsavedRepo: model.draft !== null, unsavedPrompts: model.prompts !== null }),
	},
	actions: {
		PickedRepo: { description: "Show a repository's settings: fieldwork/web or fieldwork/api" },
		EditedSetup: { description: "Rewrite the repository's setup commands, one per line" },
		EditedRun: { description: "Set the command that starts the app in a worktree" },
		EditedBudget: { description: "Set the repository's monthly spend in dollars; blank for none" },
		EditedTurnCap: { description: "Set what one turn may spend in dollars; blank for no cap" },
		ClickedAddAction: { description: "Add an action: a named command the workspace's terminal tabs run" },
		EditedAction: { description: "Edit an action's name (dev, test), command (lines run in order) or port (for a server; blank for none)" },
		ClickedRemoveAction: { description: "Remove an action" },
		PickedDefaultAction: { description: "Make an action the one Run runs when none is picked" },
		PickedPermission: { description: "Set how much the repository's agents do without asking: read_only, ask, accept_edits or bypass" },
		EditedRule: { description: "Fill in a new rule: kind (command, tool or host), pattern (\"git push\", \"fetch\", a host), effect (allow or deny)" },
		ClickedAddRule: { description: "Add the rule being written; a deny always wins" },
		ClickedRemoveRule: { description: "Remove a rule" },
		ClickedSaveRepo: { description: "Save the repository's settings", consequential: true, reversible: true },
		ClickedAddPrompt: { description: "Add a saved prompt" },
		EditedPrompt: { description: "Edit a saved prompt's name, description or body; $ARGUMENTS stands for what follows the slash command" },
		ClickedSavePrompts: { description: "Save the prompts", consequential: true, reversible: true },
		RequestedConnection: { description: "Connect or disconnect an app agents can use, or reconnect one that stopped or whose sign-in expired", consequential: true, reversible: true },
		RequestedConnectionRepos: { description: "Set which repositories' agents may use an app: values are repository ids; every one means all", consequential: true, reversible: true },
		RequestedStopShare: { description: "Turn off a workspace's shared link; a new link gets a new address", consequential: true, reversible: false },
		EditedGrant: { description: "Fill in a new grant: name (what the tool is), scope (read or drive), repo (an id or *), days (7, 30, 90 or 365)" },
		ClickedIssueGrant: { description: "Create a token for an outside AI tool; a person copies it", consequential: true, reversible: true },
		ClickedRevokeGrant: { description: "Ask to revoke a grant, or cancel the ask with null" },
		ConfirmedRevokeGrant: { description: "Revoke a grant: its token stops working for good", consequential: true, reversible: false },
	},
})

const savedOf = (model: SettingsPageModel, settings: StudioSettings) => {
	const repo = settings.repos.find((r) => r.repo === model.repo) ?? settings.repos[0]
	return { repo, draft: model.draft ?? (repo === undefined ? null : draftOf(repo)), prompts: model.prompts ?? settings.prompts }
}

/** A draft's problem, in words, or the repository's settings ready to save. */
const parsedRepo = (draft: RepoDraft): RepoSettings | string => {
	const budget = dollarsOf(draft.budget)
	const turnCap = dollarsOf(draft.turnCap)
	if (budget === undefined) return "The monthly limit is dollars above zero, or blank for none."
	if (turnCap === undefined) return "The per-turn cap is dollars above zero, or blank for none."
	if (!draft.envValid) return "Fix the marked variables first."
	const actionsWrong = actionsProblem(draft.actions)
	if (actionsWrong !== null) return actionsWrong
	const actions = draft.actions.map(actionOf)
	const fallback = actions.some((a) => a.name === draft.defaultAction.trim()) ? draft.defaultAction.trim() : actions[0]?.name
	return {
		repo: draft.repo, setup: draft.setup.split("\n").map((l) => l.trim()).filter((l) => l !== ""), run: draft.run.trim(), env: draft.env, budget, turnCap,
		actions, ...(fallback === undefined ? {} : { defaultAction: fallback }), permission: draft.permission, rules: draft.rules,
	}
}

const alertsNow = () => ({ permission: notificationPermission(), on: notificationsWanted() })

/** Turns this browser's notifications on (asking the browser first) or off, or sends a test. */
const Alerts = {
	set: (on: boolean) => TurnNotifications.make({ on }).pipe(Command.map(({ permission, on: wanted }) => SettingsPageMessage.AnsweredAlerts({ permission, on: wanted }))),
	test: () => ShowNotice.make({ notice: { id: "settings-test", kind: "done", title: "Notifications are on", body: "You’ll hear when an agent finishes or needs you." } }),
}

const freshGrant = { name: "", scope: "read" as const, repo: "*", days: "30" }

const grantLine = (g: AccessGrant, repoName: (id: string) => string) => [
	g.scope === "drive" ? "Read and drive" : "Read",
	g.repo === "*" ? "every repository" : repoName(g.repo),
	g.status === "revoked" ? "revoked" : g.status === "expired" ? `expired ${formatTime(g.expiresAt, {}, { month: "short", day: "numeric" })}` : `until ${formatTime(g.expiresAt, {}, { month: "short", day: "numeric" })}`,
	g.lastUsedAt === undefined ? "never used" : `last used ${formatTime(g.lastUsedAt, {}, { month: "short", day: "numeric" })}`,
].join(" · ")

const promptProblems = (prompts: ReadonlyArray<SavedPrompt>) => prompts.map((p, i) => promptNameProblem(p.name, prompts.slice(0, i).map((x) => x.name)) ?? (p.body.trim() === "" ? "Write the prompt." : null))

export const SettingsPageNoDeps = Html.component({
	name: "SettingsPage",
	model: SettingsPageModel,
	message: SettingsPageMessage,
	reads: { locale: localeSource },
	queries: {
		settings: { query: GetSettings, args: () => ({}) },
		repos: { query: ListRepos, args: () => ({}) },
		capabilities: { query: GetCapabilities, args: () => ({}) },
		workspaces: { query: ListWorkspaces, args: () => ({}) },
	},
	restore: (model) => ({ ...model, saving: null, connecting: null, notice: null, token: null, revoking: null, alerts: alertsNow() }),
}).make({
	init: () => ({ repo: null, draft: null, prompts: null, saving: null, connecting: null, notice: null, grant: freshGrant, token: null, revoking: null, alerts: alertsNow() }),
	subscriptions: ($) => [SettingsAgent($)],
	update: (($, message) => {
		const settings = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value : null
		const edit = (f: (d: RepoDraft) => RepoDraft) => {
			const d = settings === null ? null : savedOf($.model, settings).draft
			return d === null ? $.model : $.evolve({ draft: f(d), notice: null })
		}
		const editPrompts = (f: (all: ReadonlyArray<SavedPrompt>) => ReadonlyArray<SavedPrompt>) =>
			settings === null ? $.model : $.evolve({ prompts: f($.model.prompts ?? settings.prompts), notice: null })
		const fail = (w: What, text: string) => $.evolve({ notice: { what: w, tone: "error" as const, text } })
		return SettingsPageMessage.match(message, {
			// another repository: its saved settings; an unsaved form is dropped, as Discard would
			PickedRepo: ({ repo }) => $.evolve({ repo, draft: null, notice: null }),
			EditedSetup: ({ text }) => edit((d) => ({ ...d, setup: text })),
			EditedRun: ({ text }) => edit((d) => ({ ...d, run: text })),
			EditedEnv: ({ env, valid }) => edit((d) => ({ ...d, env, envValid: valid })),
			EditedBudget: ({ text }) => edit((d) => ({ ...d, budget: text })),
			EditedTurnCap: ({ text }) => edit((d) => ({ ...d, turnCap: text })),
			// renaming the default keeps it the default
			EditedAction: ({ index, field, text }) => edit((d) => ({
				...d,
				actions: d.actions.map((a, i) => (i === index ? { ...a, [field]: text } : a)),
				defaultAction: field === "name" && d.actions[index]?.name === d.defaultAction ? text : d.defaultAction,
			})),
			ClickedAddAction: () => edit((d) => ({ ...d, actions: [...d.actions, { name: "", command: "", port: "" }], defaultAction: d.actions.length === 0 ? "" : d.defaultAction })),
			ClickedRemoveAction: ({ index }) => edit((d) => {
				const actions = d.actions.filter((_, i) => i !== index)
				return { ...d, actions, defaultAction: d.actions[index]?.name === d.defaultAction ? actions[0]?.name ?? "" : d.defaultAction }
			}),
			PickedDefaultAction: ({ name }) => edit((d) => ({ ...d, defaultAction: name })),
			PickedPermission: ({ permission }) => edit((d) => ({ ...d, permission })),
			EditedRule: ({ field, value }) => edit((d) => ({
				...d,
				rule: field === "pattern" ? { ...d.rule, pattern: value }
					: field === "kind" ? { ...d.rule, kind: RULE_KINDS.find((k) => k.value === value)?.value ?? d.rule.kind }
						: { ...d.rule, effect: value === "deny" ? "deny" as const : "allow" as const },
				ruleError: null,
			})),
			ClickedAddRule: () => edit((d) => {
				const rule = { ...d.rule, pattern: d.rule.pattern.trim() }
				const wrong = ruleProblem(d.rules, rule)
				return wrong !== null ? { ...d, ruleError: wrong } : { ...d, rules: [...d.rules, rule], rule: { ...d.rule, pattern: "" }, ruleError: null }
			}),
			ClickedRemoveRule: ({ index }) => edit((d) => ({ ...d, rules: d.rules.filter((_, i) => i !== index) })),
			ClickedDiscardRepo: () => $.evolve({ draft: null, notice: null }),
			ClickedSaveRepo: () => {
				if ($.model.draft === null || $.model.saving !== null) return $.model
				const parsed = parsedRepo($.model.draft)
				return typeof parsed === "string" ? fail("repo", parsed)
					: $.evolve({ saving: "repo", notice: null }).run(SaveSetting.make({ what: "repo", repo: parsed }))
			},
			EditedPrompt: ({ index, field, text }) => editPrompts((all) => all.map((p, i) => (i !== index ? p : field === "description" ? (text === "" ? { name: p.name, body: p.body } : { ...p, description: text }) : { ...p, [field]: text }))),
			ClickedAddPrompt: () => editPrompts((all) => [...all, { name: "", body: "" }]),
			ClickedRemovePrompt: ({ index }) => editPrompts((all) => all.filter((_, i) => i !== index)),
			ClickedDiscardPrompts: () => $.evolve({ prompts: null, notice: null }),
			ClickedSavePrompts: () => {
				const prompts = $.model.prompts
				if (prompts === null || $.model.saving !== null) return $.model
				const problem = promptProblems(prompts).findIndex((p) => p !== null)
				return problem >= 0 ? fail("prompts", `/${prompts[problem]?.name || "(unnamed)"}: ${promptProblems(prompts)[problem]}`)
					: $.evolve({ saving: "prompts", notice: null }).run(SaveSetting.make({ what: "prompts", prompts }))
			},
			RequestedConnection: ({ id, connected }) => ($.model.connecting !== null ? $.model
				: $.evolve({ connecting: id, notice: null }).run(SaveSetting.make({ what: "connection", connection: { id, connected } }))),
			RequestedConnectionRepos: ({ id, values }) => {
				const settings = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value : null
				const app = settings?.connections.find((c) => c.id === id)
				return app === undefined || settings === null || $.model.connecting !== null ? $.model
					: $.evolve({ connecting: id, notice: null }).run(SaveSetting.make({ what: "connection", connection: { id, repos: connectionReposOf(values, settings.repos.map((r) => r.repo)) } }))
			},
			RequestedStopShare: ({ id }) => ($.model.connecting !== null ? $.model
				: $.evolve({ connecting: id, notice: null }).run(SaveSetting.make({ what: "share", stopShare: id }))),
			EditedGrant: ({ field, value }) => $.evolve({ grant: (g) => ({ ...g, [field]: field === "scope" ? (value === "drive" ? "drive" : "read") : value }), notice: null }),
			ClickedIssueGrant: () => {
				if ($.model.saving !== null) return $.model
				const g = $.model.grant
				const input = { name: g.name.trim(), scope: g.scope, repo: g.repo, days: Number(g.days) }
				const problem = grantProblem(input)
				return problem !== null ? fail("access", problem) : $.evolve({ saving: "access", notice: null }).run(SaveSetting.make({ what: "access", issue: input }))
			},
			Issued: ({ token }) => $.evolve({ saving: null, token, grant: freshGrant }),
			ClosedToken: () => $.evolve({ token: null }),
			ClickedRevokeGrant: ({ id }) => $.evolve({ revoking: id }),
			ConfirmedRevokeGrant: ({ id }) => ($.model.connecting !== null ? $.model
				: $.evolve({ connecting: id, revoking: null, notice: null }).run(SaveSetting.make({ what: "access", revoke: id }))),
			ClickedAlerts: ({ action }) => $.run(action === "test" ? Alerts.test() : Alerts.set(action === "on")),
			AnsweredAlerts: ({ permission, on }) => $.evolve({ alerts: { permission, on } }),
			ClickedRetry: () => $.run(ReloadSettings.make({})),
			Saved: ({ what: w }) => w === "connection" || w === "share" || w === "access" ? $.evolve({ connecting: null })
				: $.evolve({ saving: null, ...(w === "repo" ? { draft: null } : { prompts: null }), notice: { what: w, tone: "saved" as const, text: w === "repo" ? "Saved. New worktrees start with these." : "Saved. Type / in any message to use them." } }),
			Refused: ({ what: w, reason }) => $.evolve({ saving: null, connecting: null, notice: { what: w, tone: "error" as const, text: reason } }),
		})
	}),
	view: (h, model) => {
		const repoNames = AsyncResult.getOrElse(h.queries.repos, () => [])
		const noticeFor = (w: What) => model.notice?.what === w ? model.notice : null
		const footer = (w: "repo" | "prompts", unsaved: boolean, save: SettingsPageMessage, discard: SettingsPageMessage) => {
			const notice = noticeFor(w)
			return h.div.attrs(sx(styles.footer)).children(
				h.span.attrs({ role: notice?.tone === "error" ? "alert" : "status", ...sx(liveRegion.quiet, styles.status, notice?.tone === "error" && styles.error) })
					.children(notice?.text ?? (unsaved ? "Unsaved changes" : null)),
				Button(h, { size: "sm" }).attrs({ disabled: !unsaved || model.saving !== null ? "" : undefined }).on("click", discard).children("Discard"),
				Button(h, { tone: "primary", size: "sm" }).attrs({ "aria-disabled": !unsaved || model.saving !== null ? "true" : undefined }).on("click", save)
					.children(model.saving === w ? "Saving…" : "Save"),
			)
		}
		const sharing = AsyncResult.isSuccess(h.queries.capabilities) && h.queries.capabilities.value.share
		const access = AsyncResult.isSuccess(h.queries.capabilities) && h.queries.capabilities.value.access
		const shared: ReadonlyArray<Workspace> = AsyncResult.getOrElse(h.queries.workspaces, () => []).filter((w) => w.share != null)
		/** The repository's actions: each a name, a command and, for a server, its port; one is the default Run runs. */
		/** How much the agents do alone, and the rules that lift an ask or forbid a call; owners and admins change them. */
		const permissionsField = (draft: RepoDraft, editable: boolean) => {
			const mode = PERMISSIONS.find((p) => p.value === draft.permission) ?? PERMISSIONS[2]!
			const kind = RULE_KINDS.find((k) => k.value === draft.rule.kind) ?? RULE_KINDS[0]!
			return h.section.attrs({ "aria-labelledby": `permissions-${draft.repo}`, ...sx(styles.actions) }).children(
				h.h3.attrs({ id: `permissions-${draft.repo}`, ...sx(styles.legend) }).children("Permissions"),
				editable
					? FormField(h, { id: "settings-permission", label: "Agents may", description: mode.hint }, (attrs) =>
						Select(h).attrs(attrs).on("change", ({ value }) => SettingsPageMessage.PickedPermission({ permission: PERMISSIONS.find((p) => p.value === value)?.value ?? "accept_edits" })).children(
							PERMISSIONS.map((p) => h.option.key(p.value).attrs({ value: p.value, selected: p.value === draft.permission ? "" : undefined }).children(p.label))))
					: h.p.attrs(sx(styles.note)).children(`${mode.label}. ${mode.hint} Owners and admins change this; you can tighten a single chat from its message box.`),
				draft.rules.length === 0
					? h.p.attrs(sx(styles.note)).children("No rules. The mode decides every call.")
					: h.ul.attrs({ "aria-label": "Rules", ...sx(styles.readList) }).children(draft.rules.map((r, i) => h.li.key(`${r.kind}:${r.pattern}`).attrs(sx(styles.readRow)).children(
						h.span.attrs(sx(styles.readTag)).children(r.effect === "allow" ? "Always" : "Never"),
						h.code.attrs({ title: r.pattern, ...sx(styles.readCommand) }).children(r.pattern),
						h.span.attrs(sx(styles.readTag)).children(RULE_KINDS.find((k) => k.value === r.kind)?.label ?? r.kind),
						editable && h.button.attrs({ type: "button", "aria-label": `Remove the rule ${ruleWords(r)}`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
							.on("click", SettingsPageMessage.ClickedRemoveRule({ index: i })).children("Remove"),
					))),
				editable && h.div.attrs(sx(styles.ruleRow)).children(
					Select(h).attrs({ "aria-label": "Rule effect" }).on("change", ({ value }) => SettingsPageMessage.EditedRule({ field: "effect", value })).children(
						h.option.attrs({ value: "allow", selected: draft.rule.effect === "allow" ? "" : undefined }).children("Always allow"),
						h.option.attrs({ value: "deny", selected: draft.rule.effect === "deny" ? "" : undefined }).children("Never allow")),
					Select(h).attrs({ "aria-label": "Rule kind" }).on("change", ({ value }) => SettingsPageMessage.EditedRule({ field: "kind", value })).children(
						RULE_KINDS.map((k) => h.option.key(k.value).attrs({ value: k.value, selected: k.value === draft.rule.kind ? "" : undefined }).children(k.label))),
					Input(h, { style: styles.mono }).attrs({ "aria-label": "Rule pattern", placeholder: kind.placeholder, spellcheck: "false", "aria-invalid": draft.ruleError === null ? undefined : "true" })
						.value(draft.rule.pattern).on("input", ({ value }) => SettingsPageMessage.EditedRule({ field: "pattern", value })),
					h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) }).on("click", SettingsPageMessage.ClickedAddRule()).children("Add rule"),
				),
				draft.ruleError !== null && h.p.attrs({ role: "alert", ...sx(styles.ruleError) }).children(draft.ruleError),
				editable && h.p.attrs(sx(styles.note)).children("A rule lifts an ask to a yes, never past the mode. A never always wins."),
			)
		}
		const actionsField = (draft: RepoDraft, editable: boolean) => !editable
			? h.section.attrs({ "aria-labelledby": `actions-${draft.repo}`, ...sx(styles.actions) }).children(
				h.h3.attrs({ id: `actions-${draft.repo}`, ...sx(styles.legend) }).children("Actions"),
				h.p.attrs(sx(styles.note)).children("Owners and admins change these. You run them from the terminal tabs."),
				draft.actions.length === 0
					? h.p.attrs(sx(styles.note)).children("No actions yet.")
					: h.ul.attrs(sx(styles.readList)).children(draft.actions.map((a) => h.li.key(a.name).attrs(sx(styles.readRow)).children(
						h.span.attrs(sx(styles.readName)).children(a.name),
						h.code.attrs({ title: a.command, ...sx(styles.readCommand) }).children(a.command.split("\n")[0] ?? ""),
						a.port !== "" && h.span.attrs(sx(styles.readTag)).children(`port ${a.port}`),
						a.name === (draft.defaultAction || draft.actions[0]?.name) && h.span.attrs(sx(styles.readTag)).children("Default"),
					))),
			)
			: h.fieldset.attrs(sx(styles.actions)).children(
			h.legend.attrs(sx(styles.legend)).children("Actions"),
			h.p.attrs(sx(styles.note)).children("Commands the terminal tabs run from the repository's root: dev, test, lint. Several lines run in order. Give a server its port."),
			draft.actions.map((a, i) => {
				const problem = actionProblem(a, draft.actions.slice(0, i).map((x) => x.name.trim()))
				const named = a.name.trim() === "" ? "this action" : a.name.trim()
				return h.div.key(`action-${i}`).attrs({ role: "group", "aria-label": a.name === "" ? "New action" : a.name, ...sx(styles.prompt) }).children(
					h.div.attrs(sx(styles.actionHead)).children(
						h.div.attrs(sx(styles.grow)).children(FormField(h, { id: `action-${i}-name`, label: "Name", ...(a.name !== "" && problem !== null && !problem.startsWith("Write") && !problem.startsWith("A port") ? { error: problem } : {}) }, (attrs) =>
							Input(h, { style: styles.mono }).attrs({ ...attrs, spellcheck: "false", autocomplete: "off", maxlength: "40", placeholder: "dev" }).value(a.name).on("input", ({ value }) => SettingsPageMessage.EditedAction({ index: i, field: "name", text: value })))),
						h.div.attrs(sx(styles.port)).children(FormField(h, { id: `action-${i}-port`, label: "Port", optional: true, ...(problem?.startsWith("A port") === true ? { error: "1 to 65535" } : {}) }, (attrs) =>
							Input(h, { style: styles.mono }).attrs({ ...attrs, inputmode: "numeric", placeholder: "None" }).value(a.port).on("input", ({ value }) => SettingsPageMessage.EditedAction({ index: i, field: "port", text: value })))),
						h.div.attrs(sx(styles.actionRemove)).children(Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Remove ${named}` }).on("click", SettingsPageMessage.ClickedRemoveAction({ index: i })).children("Remove")),
					),
					FormField(h, { id: `action-${i}-command`, label: "Command" }, (attrs) =>
						Textarea(h, { style: styles.command }).attrs({ ...attrs, rows: "1", spellcheck: "false", placeholder: "bun run dev" }).value(a.command).on("input", ({ value }) => SettingsPageMessage.EditedAction({ index: i, field: "command", text: value }))),
				)
			}),
			h.div.children(Button(h, { size: "sm", emphasis: "outline" }).on("click", SettingsPageMessage.ClickedAddAction()).children("Add action")),
			draft.actions.filter((a) => a.name.trim() !== "").length > 1 && RadioGroup(h, {
				id: `default-${draft.repo}`, label: "Run runs", orientation: "horizontal",
				value: draft.actions.some((a) => a.name === draft.defaultAction) ? draft.defaultAction : draft.actions[0]?.name ?? null,
				options: draft.actions.filter((a) => a.name.trim() !== "").map((a) => ({ value: a.name, label: a.name.trim() })),
				onChange: (name) => SettingsPageMessage.PickedDefaultAction({ name }),
			}),
		)
		const ready = (settings: StudioSettings) => {
			const { repo, draft, prompts } = savedOf(model, settings)
			const problems = promptProblems(prompts)
			const repoName = (id: string) => repoNames.find((n) => n.id === id)?.name ?? id
			const grants = settings.grants ?? []
			return h.div.attrs(sx(styles.body)).children(
				h.section.attrs({ "aria-labelledby": "settings-repos", ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.sectionHead)).children(
						h.h2.attrs({ id: "settings-repos", ...sx(styles.heading) }).children("Repositories"),
						h.p.attrs(sx(styles.note)).children("How a new worktree starts, what it runs with, and what its agents may spend."),
					),
					repo === undefined || draft === null
						? EmptyState(h, { headingLevel: 3, title: "No repositories yet", hint: "Connect a repository, and its settings show here." })
						: h.div.attrs(sx(styles.card)).children(
							settings.repos.length > 1 && FormField(h, { id: "settings-repo", label: "Repository" }, (attrs) =>
								Select(h).attrs(attrs).on("change", ({ value }) => SettingsPageMessage.PickedRepo({ repo: value })).children(
									settings.repos.map((r) => h.option.key(r.repo).attrs({ value: r.repo, selected: r.repo === repo.repo ? "" : undefined }).children(repoNames.find((n) => n.id === r.repo)?.name ?? r.repo)))),
							FormField(h, { id: "settings-setup", label: "Setup", description: "Runs in each new worktree before the agent starts, one command per line." }, (attrs) =>
								Textarea(h, { style: styles.mono }).attrs({ ...attrs, rows: "4", spellcheck: "false" }).value(draft.setup).on("input", ({ value }) => SettingsPageMessage.EditedSetup({ text: value }))),
							FormField(h, { id: "settings-run", label: "Run", description: "Starts the app in the worktree, for the preview." }, (attrs) =>
								Input(h, { style: styles.mono }).attrs({ ...attrs, spellcheck: "false", placeholder: "bun run dev" }).value(draft.run).on("input", ({ value }) => SettingsPageMessage.EditedRun({ text: value }))),
							actionsField(draft, editsActions(repo)),
							permissionsField(draft, editsActions(repo)),
							EnvEditor(h, {
								key: `env-${draft.repo}`,
								props: { label: "Environment", id: "settings-env", value: draft.env },
								onEmit: { RequestedChange: ({ value, valid }) => SettingsPageMessage.EditedEnv({ env: value, valid }) },
							}),
							h.div.attrs(sx(styles.pair)).children(
								FormField(h, { id: "settings-budget", label: "Monthly limit", description: "Dollars; blank for none.", ...(dollarsOf(draft.budget) === undefined ? { error: "Dollars above zero." } : {}) }, (attrs) =>
									Input(h).attrs({ ...attrs, inputmode: "decimal", placeholder: "No limit" }).value(draft.budget).on("input", ({ value }) => SettingsPageMessage.EditedBudget({ text: value }))),
								FormField(h, { id: "settings-cap", label: "Per-turn cap", description: "A turn that reaches it stops and asks.", ...(dollarsOf(draft.turnCap) === undefined ? { error: "Dollars above zero." } : {}) }, (attrs) =>
									Input(h).attrs({ ...attrs, inputmode: "decimal", placeholder: "No cap" }).value(draft.turnCap).on("input", ({ value }) => SettingsPageMessage.EditedTurnCap({ text: value }))),
							),
							footer("repo", model.draft !== null, SettingsPageMessage.ClickedSaveRepo(), SettingsPageMessage.ClickedDiscardRepo()),
						),
				),
				DefaultAgents(h, { key: "defaults", props: {} }),
				RepoPeople(h, { key: "people", props: {} }),
				h.section.attrs({ "aria-labelledby": "settings-prompts", ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.sectionHead)).children(
						h.h2.attrs({ id: "settings-prompts", ...sx(styles.heading) }).children("Saved prompts"),
						h.p.attrs(sx(styles.note)).children("Each is a slash command in every message box: /review sends its prompt, with what you type after it in place of $ARGUMENTS."),
					),
					h.div.attrs(sx(styles.card)).children(
						prompts.length === 0 && EmptyState(h, { title: "No saved prompts", hint: "Add one to use it as a slash command.", density: "compact" }),
						prompts.map((p, i) => h.div.key(`prompt-${i}`).attrs({ role: "group", "aria-label": p.name === "" ? "New prompt" : `/${p.name}`, ...sx(styles.prompt) }).children(
							h.div.attrs(sx(styles.promptHead)).children(
								h.div.attrs(sx(styles.grow)).children(FormField(h, { id: `prompt-${i}-name`, label: "Command", ...(p.name !== "" && problems[i] != null && problems[i] !== "Write the prompt." ? { error: problems[i]! } : {}) }, (attrs) =>
									Input(h, { style: styles.mono }).attrs({ ...attrs, spellcheck: "false", placeholder: "review" }).value(p.name).on("input", ({ value }) => SettingsPageMessage.EditedPrompt({ index: i, field: "name", text: value })))),
								Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Remove ${p.name === "" ? "this prompt" : `/${p.name}`}` }).on("click", SettingsPageMessage.ClickedRemovePrompt({ index: i })).children("Remove"),
							),
							FormField(h, { id: `prompt-${i}-description`, label: "Description", optional: true }, (attrs) =>
								Input(h).attrs(attrs).value(p.description ?? "").on("input", ({ value }) => SettingsPageMessage.EditedPrompt({ index: i, field: "description", text: value }))),
							FormField(h, { id: `prompt-${i}-body`, label: "Prompt" }, (attrs) =>
								Textarea(h).attrs({ ...attrs, rows: "3" }).value(p.body).on("input", ({ value }) => SettingsPageMessage.EditedPrompt({ index: i, field: "body", text: value }))),
						)),
						h.div.children(Button(h, { size: "sm", emphasis: "outline" }).on("click", SettingsPageMessage.ClickedAddPrompt()).children("Add prompt")),
						footer("prompts", model.prompts !== null, SettingsPageMessage.ClickedSavePrompts(), SettingsPageMessage.ClickedDiscardPrompts()),
					),
				),
				h.section.attrs({ "aria-labelledby": "settings-apps", ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.sectionHead)).children(
						h.h2.attrs({ id: "settings-apps", ...sx(styles.heading) }).children("Connected apps"),
						h.p.attrs(sx(styles.note)).children("Apps and tool servers every agent can use while it works."),
					),
					h.div.attrs(sx(styles.connections)).children(settings.connections.map((c) => ConnectorCard(h, {
						key: c.id,
						props: connectorOf(c, settings.repos.map((r) => ({ id: r.repo, name: repoNames.find((n) => n.id === r.repo)?.name ?? r.repo })), { busy: model.connecting === c.id }),
						onEmit: only({
							RequestedConnect: () => SettingsPageMessage.RequestedConnection({ id: c.id, connected: true }),
							RequestedReconnect: () => SettingsPageMessage.RequestedConnection({ id: c.id, connected: true }),
							RequestedDisconnect: () => SettingsPageMessage.RequestedConnection({ id: c.id, connected: false }),
							RequestedApplies: ({ values }) => SettingsPageMessage.RequestedConnectionRepos({ id: c.id, values }),
						}),
					}))),
					h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.status, styles.error) }).children(noticeFor("connection")?.tone === "error" ? noticeFor("connection")!.text : null),
				),
				h.section.attrs({ "aria-labelledby": "settings-alerts", ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.sectionHead)).children(
						h.h2.attrs({ id: "settings-alerts", ...sx(styles.heading) }).children("Notifications"),
						h.p.attrs({ role: "status", ...sx(styles.note, model.alerts.permission === "denied" && styles.error) }).children(notificationsSentence(model.alerts.permission, model.alerts.on)),
					),
					(model.alerts.permission === "default" || model.alerts.permission === "granted") && h.div.attrs(sx(styles.footer, styles.start)).children(
						model.alerts.permission === "granted" && model.alerts.on
							? [
								Button(h, { emphasis: "outline" }).attrs({ type: "button" }).on("click", SettingsPageMessage.ClickedAlerts({ action: "test" })).children("Send a test"),
								Button(h, { emphasis: "ghost" }).attrs({ type: "button" }).on("click", SettingsPageMessage.ClickedAlerts({ action: "off" })).children("Turn off"),
							]
							: Button(h, { tone: "primary" }).attrs({ type: "button" }).on("click", SettingsPageMessage.ClickedAlerts({ action: "on" })).children("Turn on notifications"),
					),
				),
				access && h.section.attrs({ "aria-labelledby": "settings-access", ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.sectionHead)).children(
						h.h2.attrs({ id: "settings-access", ...sx(styles.heading) }).children("Agent access"),
						h.p.attrs(sx(styles.note)).children("Let an outside AI tool use the studio with a token. Read lists and reads workspaces; drive also starts them, sends messages and opens pull requests. Merging, approvals and settings stay with people."),
					),
					model.token !== null && ShownOnce(h, {
						key: "grant-token",
						props: { label: "Token", value: model.token, description: "Paste it into the tool’s settings as its bearer token.", doneLabel: "Done", agentId: "agent-studio-grant-token" },
						onEmit: only({ RequestedDone: () => SettingsPageMessage.ClosedToken() }),
					}),
					h.form.attrs({ "aria-label": "New grant", ...sx(styles.card) }).on("submit", SettingsPageMessage.ClickedIssueGrant(), { preventDefault: true }).children(
						FormField(h, { id: "grant-name", label: "Tool" }, (attrs) => Input(h).attrs({ ...attrs, placeholder: "Editor on my laptop", maxlength: "80" }).value(model.grant.name)
							.on("input", ({ value }) => SettingsPageMessage.EditedGrant({ field: "name", value }))),
						h.div.attrs(sx(styles.trio)).children(
							FormField(h, { id: "grant-scope", label: "Access" }, (attrs) => Select(h).attrs(attrs)
								.on("change", ({ value }) => SettingsPageMessage.EditedGrant({ field: "scope", value }))
								.children(...[["read", "Read"], ["drive", "Read and drive"]].map(([v, l]) => h.option.key(v!).attrs({ value: v!, selected: model.grant.scope === v ? "" : undefined }).children(l!)))),
							FormField(h, { id: "grant-repo", label: "Repository" }, (attrs) => Select(h).attrs(attrs)
								.on("change", ({ value }) => SettingsPageMessage.EditedGrant({ field: "repo", value }))
								.children(...[["*", "Every repository"], ...settings.repos.map((r) => [r.repo, repoName(r.repo)])].map(([v, l]) => h.option.key(v!).attrs({ value: v!, selected: model.grant.repo === v ? "" : undefined }).children(l!)))),
							FormField(h, { id: "grant-days", label: "Expires" }, (attrs) => Select(h).attrs(attrs)
								.on("change", ({ value }) => SettingsPageMessage.EditedGrant({ field: "days", value }))
								.children(...[["7", "In 7 days"], ["30", "In 30 days"], ["90", "In 90 days"], ["365", "In a year"]].map(([v, l]) => h.option.key(v!).attrs({ value: v!, selected: model.grant.days === v ? "" : undefined }).children(l!)))),
						),
						h.div.attrs(sx(styles.footer)).children(
							h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.status, noticeFor("access")?.tone === "error" && styles.error) }).children(noticeFor("access")?.text ?? null),
							Button(h, { tone: "primary" }).attrs({ type: "submit", "aria-disabled": model.saving === "access" ? "true" : undefined }).children(model.saving === "access" ? "Creating…" : "Create token"),
						),
					),
					grants.length > 0 && h.ul.attrs({ "aria-label": "Grants", ...sx(styles.grants) }).children(grants.map((g) => h.li.key(g.id).attrs(sx(styles.grant)).children(
						h.div.attrs(sx(styles.grow)).children(
							h.p.attrs(sx(styles.grantName, g.status !== "active" && styles.grantOff)).children(g.name),
							h.p.attrs(sx(styles.note)).children(grantLine(g, repoName)),
						),
						g.status === "active" && (model.revoking === g.id
							? h.div.attrs({ role: "group", "aria-label": `Revoke ${g.name}?`, ...sx(styles.footer) }).children(
								Button(h, { size: "sm", tone: "danger" }).on("click", SettingsPageMessage.ConfirmedRevokeGrant({ id: g.id })).children("Revoke"),
								Button(h, { size: "sm", emphasis: "ghost" }).on("click", SettingsPageMessage.ClickedRevokeGrant({ id: null })).children("Keep"),
							)
							: Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Revoke ${g.name}`, "aria-disabled": model.connecting === g.id ? "true" : undefined })
								.on("click", SettingsPageMessage.ClickedRevokeGrant({ id: g.id })).children(model.connecting === g.id ? "Revoking…" : "Revoke")),
					))),
				),
				sharing && h.section.attrs({ "aria-labelledby": "settings-shared", ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.sectionHead)).children(
						h.h2.attrs({ id: "settings-shared", ...sx(styles.heading) }).children("Shared links"),
						h.p.attrs(sx(styles.note)).children("Workspaces anyone with the link can read. Share one from its header."),
					),
					shared.length === 0
						? h.p.attrs(sx(styles.note)).children("Nothing is shared.")
						: h.div.attrs(sx(styles.connections)).children(shared.map((w) => PublicLink(h, {
							key: `shared:${w.id}`,
							props: {
								id: w.id,
								title: w.title,
								url: `${typeof location === "undefined" ? "" : location.origin}${sharedHref(w.share!)}`,
								scope: `${w.repo} · ${w.branch}`,
								can: ["share"],
								pending: model.connecting === w.id ? "stop" : null,
							},
							onEmit: only({ RequestedStop: () => SettingsPageMessage.RequestedStopShare({ id: w.id }) }),
						}))),
					h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.status, styles.error) }).children(noticeFor("share")?.tone === "error" ? noticeFor("share")!.text : null),
				),
			)
		}
		return h.div.attrs(sx(styles.page)).children(h.div.attrs(sx(styles.bar)).children(PageBar(h, { trail: [{ label: "Settings" }], sidebarId: SIDEBAR, back: { href: homeHref(), label: "All workspaces" } })), QueryView(h, h.queries.settings, {
			label: "Loading settings",
			loading: () => h.div.attrs(sx(styles.body)).children(SkeletonList(h, { label: "Loading settings", shape: "block" })),
			copy: { Unreachable: "Couldn’t load the settings." },
			retry: SettingsPageMessage.ClickedRetry(),
			ready,
		}))
	},
})

/** The settings page, reading and writing through `Workspaces`. */
export const SettingsPage = SettingsPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, ListRepos.layer, SaveSetting.layer, GetCapabilities.layer, ListWorkspaces.layer).pipe(Layer.provide(WorkspacesLive))))
