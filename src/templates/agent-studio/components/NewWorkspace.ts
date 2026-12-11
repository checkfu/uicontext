import { Command, Component, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { buttonStyle } from "../../../Button.ts"
import { Menu } from "../../../Menu.ts"
import { SearchList } from "../../../SearchList.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, state, stroke } from "../../../tokens.stylex.ts"
import { Effort, harnesses, hostRepoItems, Mode, Model, type ModelInfo, models } from "../domain/Workspace.ts"
import { AgentChoice, type ChoiceSource, type DefaultAgent, startingChoice, tuned } from "../../../domain/AgentDefault.ts"
import { AgentPicker } from "../../../AgentPicker.ts"
import { EnvironmentPicker } from "../../../EnvironmentPicker.ts"
import { GetSettings } from "../queries/GetSettings.ts"
import { EmptyState } from "../../../States.ts"
import { GetCapabilities } from "../queries/GetCapabilities.ts"
import { ListModels } from "../queries/ListModels.ts"
import { ListBranches } from "../queries/ListBranches.ts"
import { ListRepos } from "../queries/ListRepos.ts"
import { ListHostRepos } from "../queries/ListHostRepos.ts"
import { ConnectRepo } from "../queries/ConnectRepo.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { only } from "../../../Emit.ts"
import { Workspaces, WorkspacesLive } from "../services/Workspaces.ts"
import { localeSource } from "../../../Locale.ts"

// Start a workspace: the repository and the branch it starts from, what the agent should do, and how
// (Code or Ask, the model, the effort). Enter creates it; the runner makes the worktree, runs the
// repository's setup, and the agent starts. Used in the New workspace dialog and on the home screen.

export const NewWorkspaceMessage = UiSchema.TaggedEnum({
	PickedRepo: { repo: Schema.String },
	PickedBase: { base: Schema.String },
	DraftedTask: { task: Schema.String },
	PickedMode: { mode: Mode },
	PickedModel: { model: Schema.String },
	PickedEffort: { effort: Schema.String },
	PickedHarness: { harness: Schema.String },
	ToggledFast: { fast: Schema.Boolean },
	/** the agent, model, effort and fast mode at once, from the agent picker */
	PickedChoice: { choice: AgentChoice },
	ToggledBranchSearch: { open: Schema.Boolean },
	PickedBranch: { name: Schema.String, existing: Schema.Boolean },
	SearchedBranches: { query: Schema.String },
	ToggledDraft: { draft: Schema.Boolean },
	ToggledConnect: { open: Schema.Boolean },
	PickedHostRepo: { name: Schema.String },
	ConnectedRepo: { id: Schema.String },
	FailedConnectRepo: { reason: Schema.String },
	SubmittedTask: {},
	SucceededCreateWorkspace: { id: Schema.String },
	FailedCreateWorkspace: { reason: Schema.String },
})

export const NewWorkspaceEvents = UiSchema.TaggedEnum({
	/** the workspace exists and its agent has started */
	RequestedCreate: { id: Schema.String },
})

export class CreateWorkspace extends Command.Service<CreateWorkspace>()("agent-studio/CreateWorkspace", {
	args: { repo: Schema.String, base: Schema.String, task: Schema.String, model: Model, effort: Effort, fast: Schema.optional(Schema.Boolean), mode: Mode, harness: Schema.optional(Schema.String), branch: Schema.optional(Schema.String), draft: Schema.optional(Schema.Boolean) },
	success: NewWorkspaceMessage,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((workspaces) => (input) =>
		workspaces.create(input).pipe(Effect.match({
			onSuccess: ({ id }) => NewWorkspaceMessage.SucceededCreateWorkspace({ id }),
			onFailure: ({ reason }) => NewWorkspaceMessage.FailedCreateWorkspace({ reason }),
		}))))
}

const NewWorkspaceProps = Schema.Struct({
	/** the repository it starts in: the one whose New row was pressed */
	initialRepo: Schema.optional(Schema.String),
	autoFocus: Schema.optional(Schema.Boolean),
	agentId: Schema.optional(Schema.String),
})
type NewWorkspaceProps = typeof NewWorkspaceProps.Type

const NewWorkspaceModel = Schema.Struct({
	repo: Schema.NullOr(Schema.String),
	base: Schema.NullOr(Schema.String),
	task: Schema.String,
	mode: Mode,
	model: Model,
	effort: Effort,
	/** the agent it runs; fixed once the workspace starts */
	harness: Schema.String,
	/** the model's fast mode */
	fast: Schema.Boolean,
	/** the person picked the agent, model, effort or fast mode: until then the workspace starts where their default (or the repository's) says */
	chosen: Schema.Boolean,
	/** the branch search is open, and what was typed in it */
	branchOpen: Schema.Boolean,
	branchQuery: Schema.String,
	/** the picked branch is one that exists (from the search), so the workspace works on it */
	existing: Schema.Boolean,
	/** the pull request this workspace opens starts as a draft */
	draft: Schema.Boolean,
	/** "New environment…": the host's repositories are open to connect one, the one connecting, and why it couldn't */
	connectOpen: Schema.Boolean,
	connecting: Schema.NullOr(Schema.String),
	connectError: Schema.NullOr(Schema.String),
	creating: Schema.Boolean,
	/** Create was pressed before the repositories loaded: it goes once they do */
	queued: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
})
type NewWorkspaceModel = typeof NewWorkspaceModel.Type

const NewWorkspaceAgent = Agent.contract({
	component: "NewWorkspace",
	message: NewWorkspaceMessage,
	id: (props: NewWorkspaceProps) => props.agentId ?? "agent-studio-new-workspace",
	label: () => "New workspace",
	snapshot: {
		schema: Schema.Struct({ repo: Schema.NullOr(Schema.String), base: Schema.NullOr(Schema.String), task: Schema.String, mode: Schema.String, creating: Schema.Boolean }),
		from: (model: NewWorkspaceModel, props: NewWorkspaceProps) => ({ repo: model.repo ?? props.initialRepo ?? null, base: model.base, task: model.task, mode: model.mode, creating: model.creating }),
	},
	actions: {
		PickedRepo: { description: "Choose the repository: fieldwork/web or fieldwork/api" },
		PickedBase: { description: "Choose the branch the workspace starts from" },
		SearchedBranches: { description: "Type to search the repository's branches by name" },
		ToggledDraft: { description: "Open the pull request as a draft, or ready for review" },
		ToggledConnect: { description: "Open or close the list of the code host's repositories, to connect another" },
		PickedHostRepo: { description: "Connect a repository from the code host and start the workspace in it" },
		DraftedTask: { description: "Write what the agent should work on" },
		PickedMode: { description: "Code (edits files), Plan (proposes a plan and waits) or Ask (reads and answers)" },
		PickedHarness: { description: "Choose the agent the workspace runs; it can't change once started" },
		PickedModel: { description: "Choose the model; new workspaces start on your default, else the repository's" },
		PickedEffort: { description: "Choose how hard the agent thinks: the levels the model takes" },
		ToggledFast: { description: "Run the model in its fast mode, where it has one" },
		PickedChoice: { description: "Choose the agent, model, effort and fast mode at once" },
		SubmittedTask: { description: "Create the workspace and start the agent" },
	},
})

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.xs,
		minWidth: 0,
		padding: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.lineStrong, ":focus-within": color.controlLine },
		borderRadius: corner.card,
		backgroundColor: color.panel,
		transitionProperty: "border-color",
		transitionDuration: motion.fast,
	},
	task: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minBlockSize: 44,
		maxBlockSize: "40dvh",
		paddingInline: space.sm,
		paddingBlock: space.xs,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		lineHeight: leading.body,
		resize: "none",
		fieldSizing: "content",
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	bottom: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xxs, minWidth: 0 },
	spacer: { flexGrow: 1 },
	// what's picked under More, when it isn't the default: "Plan · rohan/onboarding-copy"
	tucked: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingInline: space.xs, fontSize: font.sm, color: color.faint },
	busy: { fontSize: font.sm, color: color.muted },
	send: { flexShrink: 0, inlineSize: density.field, blockSize: density.field, paddingInline: 0, borderRadius: corner.pill },
	// faded until there's a task to send; still pressable, so an empty press says what's missing
	sendIdle: { opacity: state.disabled },
	connect: { display: "grid", gap: space.md },
	connectError: { margin: 0, fontSize: font.sm, color: color.danger },
	error: { margin: 0, paddingInline: space.sm, fontSize: font.sm, color: color.danger },
	branchHint: { margin: 0, paddingInline: space.md, paddingBlockEnd: space.xs, fontSize: font.xs, color: color.faint },
})

const modeWords = { code: "Code", plan: "Plan", ask: "Ask" } as const


/**
 * The agent, model, effort and fast mode in force: what the person picked, or until they pick, where a new
 * workspace starts (their default, the repository's, else the first model), which can arrive after the form does.
 */
const choiceOf = (model: NewWorkspaceModel, list: ReadonlyArray<ModelInfo>, defaults: ReadonlyArray<DefaultAgent>, repo: string | undefined): AgentChoice & { readonly from: ChoiceSource } => {
	if (!model.chosen) return startingChoice(defaults, list, harnesses.map((x) => x.id), repo)
	const picked = list.some((m) => m.id === model.model) ? model.model : list[0]?.id ?? model.model
	return { harness: model.harness, model: picked, ...tuned(list, picked, model.effort, model.fast), from: "person" }
}

/** A Create held while the repositories loaded goes as soon as they're in. */
const sendQueued = (ready: boolean) =>
	Subscription.make("agent-studio-new-workspace-queued", [ready], () => (ready ? Stream.make(NewWorkspaceMessage.SubmittedTask()) : Stream.empty))

export const NewWorkspaceNoDeps = Html.component({
	name: "NewWorkspace",
	props: NewWorkspaceProps,
	model: NewWorkspaceModel,
	message: NewWorkspaceMessage,
	events: NewWorkspaceEvents,
	reads: { locale: localeSource },
	queries: {
		repos: { query: ListRepos, args: () => ({}) },
		// the branch search: read as the person types, while its list is open
		branches: { query: ListBranches, args: ({ model, props, queries }) => {
			const repo = model.repo ?? props.initialRepo ?? (AsyncResult.isSuccess(queries.repos) ? queries.repos.value[0]?.id : undefined)
			return model.branchOpen && repo !== undefined ? { repo, query: model.branchQuery } : undefined
		} },
		capabilities: { query: GetCapabilities, args: () => ({}) }, models: { query: ListModels, args: () => ({}) },
		// where a new workspace starts: the person's default, else the repository's
		settings: { query: GetSettings, args: () => ({}) },
		// read while "New environment…" is open
		hostRepos: { query: ListHostRepos, args: ({ model }) => (model.connectOpen ? {} : undefined) },
	},
	restore: (model) => ({ ...model, branchOpen: false, branchQuery: "", connectOpen: false, connecting: null, connectError: null, creating: false, queued: false, error: null }),
}).make({
	init: () => ({ repo: null, base: null, task: "", mode: "code" as const, model: models[0]?.id ?? "", effort: "default" as const, harness: harnesses[0]?.id ?? "", fast: false, chosen: false, branchOpen: false, branchQuery: "", existing: false, draft: true, connectOpen: false, connecting: null, connectError: null, creating: false, queued: false, error: null }),
	subscriptions: ($) => [NewWorkspaceAgent($), sendQueued($.model.queued && !AsyncResult.isInitial($.queries.repos))],
	update: (($, message) => {
		const list = AsyncResult.getOrElse($.queries.models, () => models)
		const defaults = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value.defaults ?? [] : []
		const repoId = $.model.repo ?? $.props.initialRepo ?? (AsyncResult.isSuccess($.queries.repos) ? $.queries.repos.value[0]?.id : undefined)
		const now = choiceOf($.model, list, defaults, repoId)
		// picking any of the four starts from what's in force, so the others don't jump
		const pick = (next: Partial<AgentChoice>) => {
			const c = { ...now, ...next }
			return $.evolve({ harness: c.harness, model: c.model, ...tuned(list, c.model, c.effort, c.fast), chosen: true })
		}
		return NewWorkspaceMessage.match(message, {
			PickedRepo: ({ repo }) => $.evolve({ repo, base: null, existing: false, error: null }),
			PickedBase: ({ base }) => $.evolve({ base, existing: false }),
			ToggledBranchSearch: ({ open }) => $.evolve({ branchOpen: open, branchQuery: open ? $.model.branchQuery : "" }),
			PickedBranch: ({ name, existing }) => $.evolve({ base: name, existing, branchOpen: false, branchQuery: "", error: null }),
			SearchedBranches: ({ query }) => $.evolve({ branchQuery: query }),
			ToggledDraft: ({ draft }) => $.evolve({ draft }),
			ToggledConnect: ({ open }) => ($.model.connecting !== null ? $.model : $.evolve({ connectOpen: open, connectError: null })),
			PickedHostRepo: ({ name }) => ($.model.connecting !== null ? $.model : $.evolve({ connecting: name, connectError: null }).run(ConnectRepo.make({ name }).pipe(Command.match({
				onSuccess: (repo) => NewWorkspaceMessage.ConnectedRepo({ id: repo.id }),
				onFailure: (e) => NewWorkspaceMessage.FailedConnectRepo({ reason: e.reason }),
			})))),
			// the new repository is where the workspace starts
			ConnectedRepo: ({ id }) => $.evolve({ repo: id, base: null, existing: false, connectOpen: false, connecting: null, error: null }),
			FailedConnectRepo: ({ reason }) => $.evolve({ connecting: null, connectError: reason }),
			DraftedTask: ({ task }) => $.evolve({ task, error: null }),
			PickedMode: ({ mode }) => $.evolve({ mode }),
			PickedModel: ({ model }) => list.some((m) => m.id === model) ? pick({ model }) : $.model,
			PickedEffort: ({ effort }) => Schema.is(Effort)(effort) ? pick({ effort }) : $.model,
			PickedHarness: ({ harness }) => (harnesses.some((x) => x.id === harness) ? pick({ harness }) : $.model),
			ToggledFast: ({ fast }) => pick({ fast }),
			PickedChoice: ({ choice: c }) => pick(c),
			SubmittedTask: () => {
				if ($.model.creating) return $.model
				if ($.model.task.trim() === "") return $.evolve({ error: "Say what the agent should work on.", queued: false })
				// the repositories are still loading: hold the submit and send it once they're in
				if (AsyncResult.isInitial($.queries.repos)) return $.model.queued ? $.model : $.evolve({ queued: true, error: null })
				if (AsyncResult.isFailure($.queries.repos)) return $.evolve({ queued: false, error: "The repositories didn’t load. Try again in a moment." })
				const repos = AsyncResult.getOrElse($.queries.repos, () => [])
				const repo = repos.find((r) => r.id === ($.model.repo ?? $.props.initialRepo)) ?? repos[0]
				if (repo === undefined) return $.evolve({ queued: false, error: "Connect a repository first." })
				return $.evolve({ creating: true, queued: false, error: null }).run(CreateWorkspace.make({
					repo: repo.id, base: $.model.base ?? repo.base, task: $.model.task, model: now.model, effort: now.effort, mode: $.model.mode,
					...(now.fast ? { fast: true } : {}),
					...(now.harness === "" ? {} : { harness: now.harness }),
					...($.model.existing && $.model.base !== null ? { branch: $.model.base } : {}),
					...(AsyncResult.isSuccess($.queries.capabilities) && $.queries.capabilities.value.draftPullRequests ? { draft: $.model.draft } : {}),
				}))
			},
			// stays Creating… until the new workspace opens in its place, so keys typed meanwhile don't start another
			SucceededCreateWorkspace: ({ id }) => $.emit(NewWorkspaceEvents.RequestedCreate({ id })),
			FailedCreateWorkspace: ({ reason }) => $.evolve({ creating: false, error: reason }),
		})
	}),
	view: (h, model) => {
		const repos = AsyncResult.getOrElse(h.queries.repos, () => [])
		const list = AsyncResult.getOrElse(h.queries.models, () => models)
		const repo = repos.find((r) => r.id === (model.repo ?? h.props.initialRepo)) ?? repos[0]
		const choice = choiceOf(model, list, AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value.defaults ?? [] : [], repo?.id)
		const errorId = h.id("error")
		const busy = model.creating || model.queued
		const caps = AsyncResult.isSuccess(h.queries.capabilities) ? h.queries.capabilities.value : null
		const branchSearch = caps?.branchSearch === true
		const found = AsyncResult.isSuccess(h.queries.branches) ? h.queries.branches.value : null
		const branchRows = found?.branches ?? []
		const branchesTruncated = found?.truncated === true
		// no repository yet: there's nothing to start a workspace in, so say where to connect one
		if (AsyncResult.isSuccess(h.queries.repos) && repos.length === 0) {
			const href = AsyncResult.isSuccess(h.queries.capabilities) ? h.queries.capabilities.value.connectHref : null
			return h.section.attrs({ "aria-label": "Connect a repository", ...sx(styles.card) }).children(EmptyState(h, {
				headingLevel: 2,
				title: "Connect a repository to start",
				hint: "An agent works in a branch of one of your repositories. Connect one, and its branches show here.",
				...(href === null ? {} : { actions: [h.a.attrs({ href, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) }).children("Connect a repository")] }),
			}))
		}
		const base = model.base ?? repo?.base ?? ""
		const branchItems = branchSearch
			? branchRows.map((b) => ({
				value: b.name, label: b.name,
				detail: b.workspace !== null ? "A workspace already works on it" : b.default ? "Default: the workspace starts a branch of its own from it" : b.pullRequest !== null ? `Open pull request #${b.pullRequest}` : "Work on this branch",
				disabled: b.workspace !== null,
			}))
			: (repo?.branches ?? []).map((b) => ({ value: b, label: b }))
		// the mode, the branch and a draft pull request wait in "More"; a choice off the default shows beside it
		const tucked = [model.mode === "code" ? null : modeWords[model.mode], repo !== undefined && base !== repo.base ? base : null].filter((x) => x !== null)
		return h.form.attrs({ "aria-label": "New workspace", novalidate: "", ...sx(styles.card) }).on("submit", NewWorkspaceMessage.SubmittedTask(), { preventDefault: true }).children(
			h.textarea.attrs({
				"aria-label": "What should the agent work on?", placeholder: "A bug to fix, a feature to build, a question…", rows: "2",
				"aria-invalid": model.error === null ? undefined : "true", "aria-describedby": model.error === null ? undefined : errorId,
				autofocus: h.props.autoFocus === true ? "" : undefined, ...sx(styles.task),
				// read-only, not disabled, while it works: the field keeps focus, so typing can't reach the page's shortcuts
				readonly: busy ? "" : undefined, "aria-busy": busy ? "true" : undefined,
			})
				.value(model.task)
				.on("input", ({ value }) => NewWorkspaceMessage.DraftedTask({ task: value }))
				.on("keydown", HtmlKeyboard.shortcuts([
					{ key: "Enter", shift: false, whileTyping: true, whileModal: true, message: NewWorkspaceMessage.SubmittedTask() },
					{ key: "Enter", mod: true, whileTyping: true, whileModal: true, message: NewWorkspaceMessage.SubmittedTask() },
				]), { preventDefault: true }),
			model.error !== null && h.p.attrs({ id: errorId, role: "alert", ...sx(styles.error) }).children(model.error),
			h.div.attrs(sx(styles.bottom)).children(
				// each connected repository is an environment its worktrees are set up in
				EnvironmentPicker(h, {
					key: "environment", disabled: busy, value: repo?.id ?? null,
					environments: repos.map((r) => ({ id: r.id, name: r.name, repo: r.name, location: "cloud" as const })),
					// no "No environment" here, so an id always comes back
					onChange: (id) => NewWorkspaceMessage.PickedRepo({ repo: id ?? repo?.id ?? "" }),
					onCreate: NewWorkspaceMessage.ToggledConnect({ open: true }),
				}),
				AgentPicker(h, {
					key: "agent-picker", agents: harnesses.map((x) => ({ id: x.id, name: x.name, description: x.hint })), disabled: busy,
					models: list.map((m) => ({ id: m.id, name: m.name, description: `$${m.price.input} in · $${m.price.output} out per million tokens`, ...(m.efforts === undefined ? {} : { efforts: m.efforts }), ...(m.fast === undefined ? {} : { fast: m.fast }) })),
					value: { harness: choice.harness, model: choice.model, effort: choice.effort, fast: choice.fast },
					onChange: (picked) => NewWorkspaceMessage.PickedChoice({ choice: picked }),
				}),
				Menu(h, {
					key: "more",
					props: {
						label: "More options", iconOnly: true, emphasis: "ghost", size: "sm", disabled: busy,
						entries: [
							{ _tag: "Radio", group: "mode", label: "Mode", value: model.mode, options: [
								{ value: "code", label: "Code", description: "Edits files and opens a pull request" },
								{ value: "plan", label: "Plan", description: "Proposes a plan and waits for your go" },
								{ value: "ask", label: "Ask", description: "Reads the code and answers" },
							] },
							{ _tag: "Separator" },
							{ _tag: "Item", value: "branch", label: base === "" ? "Start from branch…" : `Start from ${base}…` },
							...(caps?.draftPullRequests === true ? [{ _tag: "Checkbox" as const, value: "draft", label: "Draft pull request", checked: model.draft }] : []),
						],
					},
					onEmit: only({
						RequestedPickRadio: ({ value }) => (Schema.is(Mode)(value) ? NewWorkspaceMessage.PickedMode({ mode: value }) : undefined),
						RequestedPick: ({ value }) => (value === "branch" ? NewWorkspaceMessage.ToggledBranchSearch({ open: true }) : undefined),
						RequestedToggle: ({ value, checked }) => (value === "draft" ? NewWorkspaceMessage.ToggledDraft({ draft: checked }) : undefined),
					}),
				}),
				tucked.length > 0 && h.span.attrs(sx(styles.tucked)).children(tucked.join(" · ")),
				h.span.attrs(sx(styles.spacer)),
				h.span.attrs({ role: "status", ...sx(styles.busy) }).children(model.creating ? "Creating…" : model.queued ? "Loading repositories…" : null),
				h.button.attrs({ type: "submit", "aria-label": "Create", title: "Create", "aria-keyshortcuts": "Enter", "aria-disabled": busy ? "true" : undefined, ...sx(...buttonStyle({ tone: "primary", style: [styles.send, model.task.trim() === "" && styles.sendIdle] })) })
					.children(h.svg.attrs({ viewBox: "0 0 16 16", width: "16", height: "16", fill: "none", "aria-hidden": "true" }).children(
						h.path.attrs({ d: "M8 13V3M3.5 7.5 8 3l4.5 4.5", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round" }),
					)),
			),
			// "New environment…": the code host's repositories, to connect one
			Dialog(h, {
				key: "connect", open: model.connectOpen, size: "sm",
				onOpenChange: (open) => (open ? undefined : NewWorkspaceMessage.ToggledConnect({ open: false })),
				title: "Connect a repository",
				description: "Workspaces start in a branch of a connected repository.",
				children: [DialogBody(h, [h.div.attrs(sx(styles.connect)).children(
					AsyncResult.isFailure(h.queries.hostRepos)
						? h.p.attrs({ role: "alert", ...sx(styles.error) }).children("The repositories didn’t load. Try again in a moment.")
						: SearchList(h, {
							key: "host-repos",
							props: {
								label: "Find a repository", placeholder: "Find a repository…",
								items: hostRepoItems(AsyncResult.getOrElse(h.queries.hostRepos, () => []), model.connecting),
								empty: AsyncResult.isSuccess(h.queries.hostRepos) ? "No repository by that name on the host." : "Loading repositories…",
							},
							onEmit: only({ Picked: ({ value }) => NewWorkspaceMessage.PickedHostRepo({ name: value }) }),
						}),
					model.connectError !== null && h.p.attrs({ role: "alert", ...sx(styles.connectError) }).children(model.connectError),
				)])],
			}),
			// "Start from branch…": the repository's branches; on a host that searches them, as you type
			Dialog(h, {
				key: "branches", open: model.branchOpen, size: "sm",
				onOpenChange: (open) => (open ? undefined : NewWorkspaceMessage.ToggledBranchSearch({ open: false })),
				title: "Start from branch",
				description: "A new branch starts from it; pick one with work on it to carry on there.",
				children: [DialogBody(h, [h.div.attrs(sx(styles.connect)).children(
					SearchList(h, {
						key: `branches:${repo?.id ?? ""}`,
						props: {
							label: "Find a branch", placeholder: "Search branches…", selected: base, agentId: "agent-studio-branch-search",
							...(branchSearch ? { filter: "none" as const } : {}),
							empty: branchSearch && (AsyncResult.isInitial(h.queries.branches) || AsyncResult.isWaiting(h.queries.branches)) ? "Searching…" : model.branchQuery === "" ? "No branches" : `No branch matches “${model.branchQuery}”`,
							items: branchItems,
						},
						onEmit: {
							Searched: ({ query }) => NewWorkspaceMessage.SearchedBranches({ query }),
							Picked: ({ value }) => branchSearch
								? NewWorkspaceMessage.PickedBranch({ name: value, existing: branchRows.some((b) => b.name === value && !b.default) })
								: NewWorkspaceMessage.PickedBranch({ name: value, existing: false }),
						},
					}),
					branchesTruncated && h.p.attrs(sx(styles.branchHint)).children("Showing the first matches. Type more to narrow them."),
				)])],
			}),
		)
	},
})

export const NewWorkspace = NewWorkspaceNoDeps.pipe(Component.provide(Layer.mergeAll(Layer.mergeAll(CreateWorkspace.layer, ListRepos.layer, ListHostRepos.layer, ConnectRepo.layer, ListBranches.layer, GetCapabilities.layer, GetSettings.layer).pipe(Layer.provide(WorkspacesLive)), ListModels.layer)))
