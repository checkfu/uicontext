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
import { harnesses, Mode, models } from "../../domain/Workspace.ts"
import { ListModels } from "../../queries/ListModels.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { ListBranches } from "../../queries/ListBranches.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { StartWorkspace } from "../commands.ts"

// A new workspace, in a sheet: the repository and the branch it starts from (search the repository's
// branches to work on one that exists), the task in the person's words, Code, Plan or Ask, and the
// model. Start makes the worktree and starts the agent; the app then opens the workspace.

const NewWorkspaceMessage = UiSchema.TaggedEnum({
	PickedRepo: { repo: Schema.String },
	ToggledBranches: {},
	SearchedBranches: { query: Schema.String },
	PickedBranch: { name: Schema.String, existing: Schema.Boolean },
	ChangedTask: { task: Schema.String },
	PickedMode: { mode: Mode },
	PickedModel: { model: Schema.String },
	PickedHarness: { harness: Schema.String },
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
	branchText: { flex: 1, minWidth: 0, gap: 2 },
	branchLabel: { ...t.type.meta, color: t.color.muted },
	branchName: { ...t.type.code, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.faint },
} as const))

export const NewWorkspace = Native.component({
	name: "NewWorkspace",
	props: Schema.Struct({}),
	model: Schema.Struct({ repo: Schema.NullOr(Schema.String), base: Schema.NullOr(Schema.String), existing: Schema.Boolean, branchOpen: Schema.Boolean, branchQuery: Schema.String, task: Schema.String, mode: Mode, model: Schema.NullOr(Schema.String), harness: Schema.String, error: Schema.NullOr(Schema.String), starting: Schema.Boolean }),
	message: NewWorkspaceMessage,
	events: NewWorkspaceEvents,
	reads: { theme: themeSource },
	queries: {
		repos: { query: ListRepos, args: () => ({}) },
		models: { query: ListModels, args: () => ({}) },
		// read as the person types, while the branch search is open
		branches: { query: ListBranches, args: ({ model, queries }) => {
			const repo = model.repo ?? (AsyncResult.isSuccess(queries.repos) ? queries.repos.value[0]?.id : undefined)
			return model.branchOpen && repo !== undefined ? { repo, query: model.branchQuery } : undefined
		} },
	},
}).make({
	init: () => ({ repo: null, base: null, existing: false, branchOpen: false, branchQuery: "", task: "", mode: "code" as const, model: null, harness: harnesses[0]?.id ?? "", error: null, starting: false }),
	update: {
		PickedRepo: ($, { repo }) => $.evolve({ repo, base: null, existing: false }),
		ToggledBranches: ($) => $.evolve({ branchOpen: !$.model.branchOpen, branchQuery: "" }),
		SearchedBranches: ($, { query }) => $.evolve({ branchQuery: query }),
		PickedBranch: ($, { name, existing }) => $.evolve({ base: name, existing, branchOpen: false, branchQuery: "" }),
		ChangedTask: ($, { task }) => $.evolve({ task, error: null }),
		PickedMode: ($, { mode }) => $.evolve({ mode }),
		PickedModel: ($, { model }) => $.evolve({ model }),
		PickedHarness: ($, { harness }) => $.evolve({ harness }),
		PressedStart: ($) => {
			if ($.model.starting) return $.model
			const repos = AsyncResult.getOrElse($.queries.repos, () => [])
			const repo = repos.find((r) => r.id === $.model.repo) ?? repos[0]
			if (repo === undefined) return $.evolve({ error: "Connect a repository first." })
			const task = $.model.task.trim()
			if (task === "") return $.evolve({ error: "Say what the agent should do." })
			const model = $.model.model ?? AsyncResult.getOrElse($.queries.models, () => models)[0]?.id ?? "quill-4"
			return $.evolve({ starting: true, error: null }).run(StartWorkspace.make({ repo: repo.id, base: $.model.base ?? repo.base, ...($.model.existing && $.model.base !== null ? { branch: $.model.base } : {}), task, model, effort: "medium", mode: $.model.mode, ...($.model.harness === "" ? {} : { harness: $.model.harness }) }).pipe(Command.match({
				onSuccess: (id) => NewWorkspaceMessage.Started({ id }),
				onFailure: (e) => NewWorkspaceMessage.Failed({ reason: e.reason }),
			})))
		},
		RequestedClose: ($) => $.emit(NewWorkspaceEvents.Closed()),
		Started: ($, { id }) => $.emit(NewWorkspaceEvents.Created({ id })),
		Failed: ($, { reason }) => $.evolve({ starting: false, error: reason }),
	},
	view: (h, model) => {
		const repos = AsyncResult.getOrElse(h.queries.repos, () => [])
		const list = AsyncResult.getOrElse(h.queries.models, () => models)
		const repo = model.repo ?? repos[0]?.id ?? null
		const s = styles(themeOf(h))
		const base = model.base ?? repos.find((r) => r.id === repo)?.base ?? "main"
		const found = AsyncResult.getOrElse(h.queries.branches, () => ({ branches: [], truncated: false }))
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
				harnesses.length > 1 && RadioGroup(h, {
					key: "harness",
					label: "Agent",
					value: model.harness,
					options: harnesses.map((x) => ({ value: x.id, label: x.name, ...(x.hint === undefined ? {} : { description: x.hint }) })),
					onChange: (value) => NewWorkspaceMessage.PickedHarness({ harness: value }),
				}),
				RadioGroup(h, {
					key: "model",
					label: "Model",
					value: model.model ?? list[0]?.id ?? null,
					options: list.map((m) => ({ value: m.id, label: m.name, description: `$${m.price.input} in · $${m.price.output} out per million tokens` })),
					onChange: (value) => NewWorkspaceMessage.PickedModel({ model: value }),
				}),
			],
			footer: [
				Button(h, { label: "Start", tone: "accent", busy: model.starting, busyLabel: "Starting…", onPress: NewWorkspaceMessage.PressedStart(), testID: "new-workspace-start" }),
			],
		}))
	},
})
