import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themeSource } from "../../../../native/Theme.ts"
import { harnesses, Mode, models } from "../../domain/Workspace.ts"
import { ListModels } from "../../queries/ListModels.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { StartWorkspace } from "../commands.ts"

// A new workspace, in a sheet: the repository, the task in the person's words, Code or Ask, and the
// model. Start makes the worktree and starts the agent; the app then opens the workspace.

const NewWorkspaceMessage = UiSchema.TaggedEnum({
	PickedRepo: { repo: Schema.String },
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

export const NewWorkspace = Native.component({
	name: "NewWorkspace",
	props: Schema.Struct({}),
	model: Schema.Struct({ repo: Schema.NullOr(Schema.String), task: Schema.String, mode: Mode, model: Schema.NullOr(Schema.String), harness: Schema.String, error: Schema.NullOr(Schema.String), starting: Schema.Boolean }),
	message: NewWorkspaceMessage,
	events: NewWorkspaceEvents,
	reads: { theme: themeSource },
	queries: { repos: { query: ListRepos, args: () => ({}) }, models: { query: ListModels, args: () => ({}) } },
}).make({
	init: () => ({ repo: null, task: "", mode: "code" as const, model: null, harness: harnesses[0]?.id ?? "", error: null, starting: false }),
	update: {
		PickedRepo: ($, { repo }) => $.evolve({ repo }),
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
			return $.evolve({ starting: true, error: null }).run(StartWorkspace.make({ repo: repo.id, base: repo.base, task, model, effort: "medium", mode: $.model.mode, ...($.model.harness === "" ? {} : { harness: $.model.harness }) }).pipe(Command.match({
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
