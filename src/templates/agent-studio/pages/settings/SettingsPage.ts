import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { ConnectorCard } from "../../../../Connect.ts"
import { EnvEditor } from "../../../../EnvEditor.ts"
import { FormField, Input, Select, Textarea } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { only } from "../../../../Emit.ts"
import { EmptyState } from "../../../../States.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { localeSource } from "../../../../Locale.ts"
import { dollarsOf, EnvVar, promptNameProblem, RepoSettings, SavedPrompt, type StudioSettings } from "../../domain/Settings.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { Workspaces, WorkspacesLive } from "../../services/Workspaces.ts"
import { type Workspace, WorkspaceNotFound, WorkspaceRefused } from "../../domain/Workspace.ts"
import { GetCapabilities } from "../../queries/GetCapabilities.ts"
import { ListWorkspaces } from "../../queries/ListWorkspaces.ts"
import { sharedHref } from "../../routes.ts"
import { PublicLink } from "../../../../PublicLink.ts"

// `/settings`: how each repository's worktrees start (setup, the command that runs the app, its
// environment) and what its agents may spend; the prompts saved as slash commands; and the apps
// agents can use. A repository's settings and the prompts each save together, with a bar that says
// what's unsaved; an app connects or disconnects on its own.

/** The fields of a repository's form, as typed: the spend limits are text until saved. */
const RepoDraft = Schema.Struct({ repo: Schema.String, setup: Schema.String, run: Schema.String, env: Schema.Array(EnvVar), envValid: Schema.Boolean, budget: Schema.String, turnCap: Schema.String })
type RepoDraft = typeof RepoDraft.Type

const draftOf = (r: RepoSettings): RepoDraft => ({
	repo: r.repo, setup: r.setup.join("\n"), run: r.run, env: r.env, envValid: true,
	budget: r.budget === null ? "" : String(r.budget), turnCap: r.turnCap === null ? "" : String(r.turnCap),
})

export const SettingsPageMessage = UiSchema.TaggedEnum({
	PickedRepo: { repo: Schema.String },
	EditedSetup: { text: Schema.String },
	EditedRun: { text: Schema.String },
	EditedEnv: { env: Schema.Array(EnvVar), valid: Schema.Boolean },
	EditedBudget: { text: Schema.String },
	EditedTurnCap: { text: Schema.String },
	ClickedSaveRepo: {},
	ClickedDiscardRepo: {},
	EditedPrompt: { index: Schema.Number, field: Schema.Literals(["name", "description", "body"]), text: Schema.String },
	ClickedAddPrompt: {},
	ClickedRemovePrompt: { index: Schema.Number },
	ClickedSavePrompts: {},
	ClickedDiscardPrompts: {},
	RequestedConnection: { id: Schema.String, connected: Schema.Boolean },
	ClickedRetry: {},
	RequestedStopShare: { id: Schema.String },
	Saved: { what: Schema.Literals(["repo", "prompts", "connection", "share"]) },
	Refused: { what: Schema.Literals(["repo", "prompts", "connection", "share"]), reason: Schema.String },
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
	saving: Schema.NullOr(Schema.Literals(["repo", "prompts"])),
	connecting: Schema.NullOr(Schema.String),
	notice: Schema.NullOr(Schema.Struct({ what: Schema.Literals(["repo", "prompts", "connection", "share"]), tone: Schema.Literals(["saved", "error"]), text: Schema.String })),
})
type SettingsPageModel = typeof SettingsPageModel.Type

const what = Schema.Literals(["repo", "prompts", "connection", "share"])
type What = typeof what.Type

/** Writes a setting, then reads the settings again; answers Saved or Refused for `what`. */
class SaveSetting extends Command.Service<SaveSetting>()("agent-studio/SaveSetting", {
	args: {
		what,
		repo: Schema.optional(RepoSettings),
		prompts: Schema.optional(Schema.Array(SavedPrompt)),
		connection: Schema.optional(Schema.Struct({ id: Schema.String, connected: Schema.Boolean })),
		/** the workspace whose shared link stops */
		stopShare: Schema.optional(Schema.String),
	},
	success: SettingsPageMessage,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => (input) => {
		const missing = Effect.fail(new WorkspaceRefused({ reason: "This runner can’t save that." }))
		const write: Effect.Effect<unknown, WorkspaceRefused | WorkspaceNotFound> = input.repo !== undefined ? (ws.saveRepoSettings?.(input.repo) ?? missing)
			: input.prompts !== undefined ? (ws.savePrompts?.(input.prompts) ?? missing)
				: input.connection !== undefined ? (ws.setConnection?.(input.connection) ?? missing)
					: input.stopShare !== undefined ? (ws.shareWorkspace?.({ id: input.stopShare, on: false }) ?? missing)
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
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.01em" },
	section: { display: "flex", flexDirection: "column", gap: space.lg },
	sectionHead: { display: "flex", flexDirection: "column", gap: space.xs },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	note: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: 1.5 },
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
		ClickedSaveRepo: { description: "Save the repository's settings", consequential: true, reversible: true },
		ClickedAddPrompt: { description: "Add a saved prompt" },
		EditedPrompt: { description: "Edit a saved prompt's name, description or body; $ARGUMENTS stands for what follows the slash command" },
		ClickedSavePrompts: { description: "Save the prompts", consequential: true, reversible: true },
		RequestedConnection: { description: "Connect or disconnect an app agents can use", consequential: true, reversible: true },
		RequestedStopShare: { description: "Turn off a workspace's shared link; a new link gets a new address", consequential: true, reversible: false },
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
	return { repo: draft.repo, setup: draft.setup.split("\n").map((l) => l.trim()).filter((l) => l !== ""), run: draft.run.trim(), env: draft.env, budget, turnCap }
}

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
	restore: (model) => ({ ...model, saving: null, connecting: null, notice: null }),
}).make({
	init: () => ({ repo: null, draft: null, prompts: null, saving: null, connecting: null, notice: null }),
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
			RequestedStopShare: ({ id }) => ($.model.connecting !== null ? $.model
				: $.evolve({ connecting: id, notice: null }).run(SaveSetting.make({ what: "share", stopShare: id }))),
			ClickedRetry: () => $.run(ReloadSettings.make({})),
			Saved: ({ what: w }) => w === "connection" || w === "share" ? $.evolve({ connecting: null })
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
		const shared: ReadonlyArray<Workspace> = AsyncResult.getOrElse(h.queries.workspaces, () => []).filter((w) => w.share != null)
		const ready = (settings: StudioSettings) => {
			const { repo, draft, prompts } = savedOf(model, settings)
			const problems = promptProblems(prompts)
			return h.div.attrs(sx(styles.body)).children(
				h.h1.attrs(sx(styles.title)).children("Settings"),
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
				h.section.attrs({ "aria-labelledby": "settings-prompts", ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.sectionHead)).children(
						h.h2.attrs({ id: "settings-prompts", ...sx(styles.heading) }).children("Saved prompts"),
						h.p.attrs(sx(styles.note)).children("Each is a slash command in every message box: /review sends its prompt, with what you type after it in place of $ARGUMENTS."),
					),
					h.div.attrs(sx(styles.card)).children(
						prompts.length === 0 && h.p.attrs(sx(styles.note)).children("No saved prompts."),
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
						props: {
							id: c.id, name: c.name, agentId: `agent-studio-connection:${c.id}`,
							status: model.connecting === c.id ? (c.status === "connected" ? "disconnecting" : "connecting") : c.status,
							...(c.description === undefined ? {} : { description: c.description }),
							...(c.account === undefined ? {} : { account: c.account }),
							...(c.status === "failed" ? { detail: "It stopped answering. Reconnect to try again." } : {}),
							can: ["connect", "disconnect"],
							disconnectWarning: "Agents stop using it from their next step.",
						},
						onEmit: only({
							RequestedConnect: () => SettingsPageMessage.RequestedConnection({ id: c.id, connected: true }),
							RequestedReconnect: () => SettingsPageMessage.RequestedConnection({ id: c.id, connected: true }),
							RequestedDisconnect: () => SettingsPageMessage.RequestedConnection({ id: c.id, connected: false }),
						}),
					}))),
					h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.status, styles.error) }).children(noticeFor("connection")?.tone === "error" ? noticeFor("connection")!.text : null),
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
		return h.div.attrs(sx(styles.page)).children(QueryView(h, h.queries.settings, {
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
