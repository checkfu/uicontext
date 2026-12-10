import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { SearchList } from "../../../../native/SearchList.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themeSource } from "../../../../native/Theme.ts"
import { only } from "../../../../Emit.ts"
import { Effort, harnesses, hostRepoItems, Mode, type ModelInfo, models } from "../../domain/Workspace.ts"
import { type AgentChoice, type DefaultAgent, startingChoice, tuned } from "../../../../domain/AgentDefault.ts"
import { AgentFields } from "../AgentFields.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListModels } from "../../queries/ListModels.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { ListBranches } from "../../queries/ListBranches.ts"
import { ListHostRepos } from "../../queries/ListHostRepos.ts"
import { ConnectRepo } from "../../queries/ConnectRepo.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { StartWorkspace } from "../commands.ts"

// A new workspace, in a sheet: the repository and the branch it starts from (search the repository's
// branches to work on one that exists), the task in the person's words, Code, Plan or Ask, and the
// model. Start makes the worktree and starts the agent; the app then opens the workspace.

const NewWorkspaceMessage = UiSchema.TaggedEnum({
	PickedRepo: { repo: Schema.String },
	ToggledBranches: {},
	ToggledConnect: {},
	PickedHostRepo: { name: Schema.String },
	Connected: { id: Schema.String },
	ConnectFailed: { reason: Schema.String },
	SearchedBranches: { query: Schema.String },
	PickedBranch: { name: Schema.String, existing: Schema.Boolean },
	ChangedTask: { task: Schema.String },
	PickedMode: { mode: Mode },
	PickedModel: { model: Schema.String },
	PickedHarness: { harness: Schema.String },
	PickedEffort: { effort: Schema.String },
	ToggledFast: { fast: Schema.Boolean },
	PressedStart: {},
	RequestedClose: {},
	Started: { id: Schema.String },
	Failed: { reason: Schema.String },
})

export const NewWorkspaceEvents = UiSchema.TaggedEnum({
	/** the workspace exists and its agent has started */
	Created: { id: Schema.String },
	Closed: {},
})

const styles = themed((t) => ({
	branch: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	branchText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	branchLabel: { ...t.type.meta, color: t.color.muted },
	branchName: { ...t.type.code, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.faint },
	error: { ...t.type.meta, color: t.color.danger },
	start: { alignItems: "flex-start" },
} as const))

/** What's in force: the person's picks, or until they pick, their default, the repository's, else the first model. */
const choiceOf = (model: { readonly chosen: boolean; readonly harness: string; readonly model: string | null; readonly effort: Effort; readonly fast: boolean }, list: ReadonlyArray<ModelInfo>, defaults: ReadonlyArray<DefaultAgent>, repo: string | undefined): AgentChoice => {
	if (!model.chosen) return startingChoice(defaults, list, harnesses.map((x) => x.id), repo)
	const picked = list.some((m) => m.id === model.model) ? model.model ?? "" : list[0]?.id ?? ""
	return { harness: model.harness, model: picked, ...tuned(list, picked, model.effort, model.fast) }
}

export const NewWorkspace = Native.component({
	name: "NewWorkspace",
	props: Schema.Struct({}),
	model: Schema.Struct({ repo: Schema.NullOr(Schema.String), base: Schema.NullOr(Schema.String), existing: Schema.Boolean, branchOpen: Schema.Boolean, branchQuery: Schema.String, task: Schema.String, mode: Mode, model: Schema.NullOr(Schema.String), harness: Schema.String, effort: Effort, fast: Schema.Boolean, chosen: Schema.Boolean, error: Schema.NullOr(Schema.String), starting: Schema.Boolean, connectOpen: Schema.Boolean, connecting: Schema.NullOr(Schema.String), connectError: Schema.NullOr(Schema.String) }),
	message: NewWorkspaceMessage,
	events: NewWorkspaceEvents,
	reads: { theme: themeSource },
	queries: {
		repos: { query: ListRepos, args: () => ({}) },
		models: { query: ListModels, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
		// read as the person types, while the branch search is open
		branches: { query: ListBranches, args: ({ model, queries }) => {
			const repo = model.repo ?? (AsyncResult.isSuccess(queries.repos) ? queries.repos.value[0]?.id : undefined)
			return model.branchOpen && repo !== undefined ? { repo, query: model.branchQuery } : undefined
		} },
		// the code host's repositories, while "Connect another" is open
		hostRepos: { query: ListHostRepos, args: ({ model }) => (model.connectOpen ? {} : undefined) },
	},
}).make({
	init: () => ({ repo: null, base: null, existing: false, branchOpen: false, branchQuery: "", task: "", mode: "code" as const, model: null, harness: harnesses[0]?.id ?? "", effort: "default" as const, fast: false, chosen: false, error: null, starting: false, connectOpen: false, connecting: null, connectError: null }),
	update: (($, message) => {
		const list = AsyncResult.getOrElse($.queries.models, () => models)
		const repoId = $.model.repo ?? AsyncResult.getOrElse($.queries.repos, () => [])[0]?.id
		const now = choiceOf($.model, list, AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value.defaults ?? [] : [], repoId)
		// picking one starts from what's in force, so the others don't jump
		const pick = (next: Partial<AgentChoice>) => {
			const c = { ...now, ...next }
			return $.evolve({ harness: c.harness, model: c.model, ...tuned(list, c.model, c.effort, c.fast), chosen: true })
		}
		return NewWorkspaceMessage.match(message, {
			PickedRepo: ({ repo }) => $.evolve({ repo, base: null, existing: false }),
			ToggledBranches: () => $.evolve({ branchOpen: !$.model.branchOpen, branchQuery: "", connectOpen: false }),
			ToggledConnect: () => ($.model.connecting !== null ? $.model : $.evolve({ connectOpen: !$.model.connectOpen, connectError: null, branchOpen: false })),
			PickedHostRepo: ({ name }) => ($.model.connecting !== null ? $.model : $.evolve({ connecting: name, connectError: null }).run(ConnectRepo.make({ name }).pipe(Command.match({
				onSuccess: (repo) => NewWorkspaceMessage.Connected({ id: repo.id }),
				onFailure: (e) => NewWorkspaceMessage.ConnectFailed({ reason: e.reason }),
			})))),
			// the new repository is where the workspace starts
			Connected: ({ id }) => $.evolve({ repo: id, base: null, existing: false, connectOpen: false, connecting: null }),
			ConnectFailed: ({ reason }) => $.evolve({ connecting: null, connectError: reason }),
			SearchedBranches: ({ query }) => $.evolve({ branchQuery: query }),
			PickedBranch: ({ name, existing }) => $.evolve({ base: name, existing, branchOpen: false, branchQuery: "" }),
			ChangedTask: ({ task }) => $.evolve({ task, error: null }),
			PickedMode: ({ mode }) => $.evolve({ mode }),
			PickedModel: ({ model }) => (list.some((m) => m.id === model) ? pick({ model }) : $.model),
			PickedHarness: ({ harness }) => (harnesses.some((x) => x.id === harness) ? pick({ harness }) : $.model),
			PickedEffort: ({ effort }) => (Schema.is(Effort)(effort) ? pick({ effort }) : $.model),
			ToggledFast: ({ fast }) => pick({ fast }),
			PressedStart: () => {
				if ($.model.starting) return $.model
				const repos = AsyncResult.getOrElse($.queries.repos, () => [])
				const repo = repos.find((r) => r.id === $.model.repo) ?? repos[0]
				if (repo === undefined) return $.evolve({ error: "Connect a repository first." })
				const task = $.model.task.trim()
				if (task === "") return $.evolve({ error: "Say what the agent should do." })
				return $.evolve({ starting: true, error: null }).run(StartWorkspace.make({ repo: repo.id, base: $.model.base ?? repo.base, ...($.model.existing && $.model.base !== null ? { branch: $.model.base } : {}), task, model: now.model, effort: now.effort, ...(now.fast ? { fast: true } : {}), mode: $.model.mode, ...(now.harness === "" ? {} : { harness: now.harness }) }).pipe(Command.match({
					onSuccess: (id) => NewWorkspaceMessage.Started({ id }),
					onFailure: (e) => NewWorkspaceMessage.Failed({ reason: e.reason }),
				})))
			},
			RequestedClose: () => $.emit(NewWorkspaceEvents.Closed()),
			Started: ({ id }) => $.emit(NewWorkspaceEvents.Created({ id })),
			Failed: ({ reason }) => $.evolve({ starting: false, error: reason }),
		})
	}),
	view: (h, model) => {
		const repos = AsyncResult.getOrElse(h.queries.repos, () => [])
		const list = AsyncResult.getOrElse(h.queries.models, () => models)
		const repo = model.repo ?? repos[0]?.id ?? null
		const s = styles(themeOf(h))
		const base = model.base ?? repos.find((r) => r.id === repo)?.base ?? "main"
		const found = AsyncResult.getOrElse(h.queries.branches, () => ({ branches: [], truncated: false }))
		const choice = choiceOf(model, list, AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value.defaults ?? [] : [], repo ?? undefined)
		return h.view.children(Sheet(h, {
			open: true,
			title: "New workspace",
			onOpenChange: (open) => (open ? undefined : NewWorkspaceMessage.RequestedClose()),
			children: [
				repos.length > 1 && RadioGroup(h, {
					key: "repo",
					label: "Repository",
					value: repo,
					options: repos.map((r) => ({ value: r.id, label: r.name, description: `From ${r.base}` })),
					onChange: (value) => NewWorkspaceMessage.PickedRepo({ repo: value }),
				}),
				h.view.key("connect").style(s.start).children(Button(h, { label: model.connectOpen ? "Done" : "Connect another repository", size: "sm", emphasis: "ghost", onPress: NewWorkspaceMessage.ToggledConnect(), testID: "new-workspace-connect" })),
				model.connectOpen && SearchList(h, {
					key: "host-repos",
					props: {
						label: "Find a repository", placeholder: "Find a repository",
						items: hostRepoItems(AsyncResult.getOrElse(h.queries.hostRepos, () => []), model.connecting),
						empty: AsyncResult.isFailure(h.queries.hostRepos) ? "The repositories didn’t load." : AsyncResult.isSuccess(h.queries.hostRepos) ? "No repository by that name" : "Loading…",
					},
					onEmit: only({ Picked: ({ value }) => NewWorkspaceMessage.PickedHostRepo({ name: value }) }),
				}),
				model.connectOpen && model.connectError !== null && h.text.key("connect-error").style(s.error).prop("accessibilityRole", "alert").children(model.connectError),
				h.view.key("branch").style(s.branch).children(
					h.view.style(s.branchText).children(
						h.text.style(s.branchLabel).children(model.existing ? "Works on" : "Starts from"),
						h.text.style(s.branchName).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(base),
					),
					Button(h, { label: model.branchOpen ? "Done" : "Change", size: "sm", emphasis: "ghost", onPress: NewWorkspaceMessage.ToggledBranches(), testID: "new-workspace-branch" }),
				),
				model.branchOpen && SearchList(h, {
					key: `branches:${repo ?? ""}`,
					props: {
						label: "Find a branch", placeholder: "Search branches", filter: "none", selected: base,
						empty: AsyncResult.isSuccess(h.queries.branches) && !AsyncResult.isWaiting(h.queries.branches) ? model.branchQuery === "" ? "No branches" : `No branch matches “${model.branchQuery}”` : "Searching…",
						items: found.branches.map((b) => ({
							value: b.name, label: b.name,
							detail: b.workspace !== null ? "A workspace already works on it" : b.default ? "Starts a branch of its own from it" : b.pullRequest !== null ? `Open pull request #${b.pullRequest}` : "Work on this branch",
							disabled: b.workspace !== null,
						})),
					},
					onEmit: only({
						Searched: ({ query }) => NewWorkspaceMessage.SearchedBranches({ query }),
						Picked: ({ value }) => NewWorkspaceMessage.PickedBranch({ name: value, existing: found.branches.some((b) => b.name === value && !b.default) }),
					}),
				}),
				model.branchOpen && found.truncated && h.text.key("more").style(s.hint).children("Showing the first matches. Type more to narrow them."),
				TextField(h, {
					key: "task",
					label: "Task",
					value: model.task,
					placeholder: "Add a dark mode to settings",
					multiline: true,
					onChange: (task) => NewWorkspaceMessage.ChangedTask({ task }),
					testID: "new-workspace-task",
					...(model.error === null ? {} : { error: model.error }),
				}),
				SegmentedControl(h, {
					key: "mode",
					label: "Mode",
					value: model.mode,
					options: [{ value: "code", label: "Code" }, { value: "plan", label: "Plan" }, { value: "ask", label: "Ask" }],
					onChange: (value) => NewWorkspaceMessage.PickedMode({ mode: value === "ask" || value === "plan" ? value : "code" }),
				}),
				...AgentFields(h, {
					choice, list, prices: true,
					picked: (field, value) => field === "harness" ? NewWorkspaceMessage.PickedHarness({ harness: value }) : field === "model" ? NewWorkspaceMessage.PickedModel({ model: value }) : NewWorkspaceMessage.PickedEffort({ effort: value }),
					toggledFast: (fast) => NewWorkspaceMessage.ToggledFast({ fast }),
				}),
			],
			footer: [
				Button(h, { label: "Start", tone: "accent", busy: model.starting, busyLabel: "Starting…", onPress: NewWorkspaceMessage.PressedStart(), testID: "new-workspace-start" }),
			],
		}))
	},
})
