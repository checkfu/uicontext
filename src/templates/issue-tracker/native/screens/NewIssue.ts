import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Value } from "../../../../domain/Record.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip, ChipList } from "../../../../native/Chip.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { me } from "../../domain/Issue.ts"
import { emptyWorkspace, teams, activeTeams } from "../../domain/Workspace.ts"
import { templatesFor } from "../../domain/Team.ts"
import { applyTemplate } from "../../issueTemplates.ts"
import { plain } from "../../../shared/plain.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { similarIssues } from "../../domain/Similar.ts"
import { settledText } from "../../../../domain/Similarity.ts"
import { SimilarList } from "../../../../native/SimilarList.ts"
import { CreateIssue } from "../../writes.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { CreateWithAi } from "../CreateWithAi.ts"

// A new issue, in a sheet over any screen: the template it starts from, a title, its team, a few words
// of description, and whether it's yours. Create files it and says so in a toast with a way to open it.

const NewIssueMessage = UiSchema.TaggedEnum({
	ChangedTitle: { value: Schema.String },
	ChangedDescription: { value: Schema.String },
	PickedTemplate: { id: Schema.NullOr(Schema.String) },
	PickedTeam: { team: Schema.String },
	ToggledMine: { on: Schema.Boolean },
	PressedCreate: {},
	/** a likely duplicate: the sheet closes and it opens */
	PressedSimilar: { id: Schema.String },
	RequestedClose: {},
	SucceededCreate: { id: Schema.String },
	FailedCreate: { reason: Schema.String },
	PickedMode: { mode: Schema.String },
	CreatedWithAi: { keys: Schema.Array(Schema.String) },
})

export const NewIssueEvents = UiSchema.TaggedEnum({
	/** filed; the toast offers to open it */
	Created: { id: Schema.String },
	Closed: {},
})

const NewIssueProps = Schema.Struct({
	/** where it starts: the team on screen, for one */
	values: Schema.Record(Schema.String, Value),
})

const NewIssueModel = Schema.Struct({
	title: Schema.String,
	description: Schema.String,
	team: Schema.String,
	/** the template it started from, and the priority and labels that brought */
	template: Schema.NullOr(Schema.String),
	values: Schema.Record(Schema.String, Value),
	mine: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	busy: Schema.Boolean,
	/** writing it by hand, or handing the AI what you have */
	mode: Schema.Literals(["write", "ai"]),
})

export const NewIssue = Native.component({
	name: "NewIssue",
	props: NewIssueProps,
	model: NewIssueModel,
	message: NewIssueMessage,
	events: NewIssueEvents,
	reads: { theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) }, issues: { query: ListIssues, args: () => ({}) } },
}).make({
	init: ($) => ({
		title: "",
		description: "",
		team: typeof $.props.values["team"] === "string" ? $.props.values["team"] : (teams[0]?.id ?? "web"),
		template: null,
		values: $.props.values,
		mine: false,
		error: null,
		busy: false,
		mode: "write" as const,
	}),
	update: {
		ChangedTitle: ($, { value }) => $.evolve({ title: value, error: null }),
		ChangedDescription: ($, { value }) => $.evolve({ description: value }),
		PickedTeam: ($, { team }) => $.evolve({ team }),
		PickedTemplate: ($, { id }) => {
			// a phone's description is plain text: a template's Markdown comes in as its words, not its marks
			const templates = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).templates.map((t) => ({ ...t, description: plain(t.description) }))
			const next = templates.find((t) => t.id === id)
			return $.evolve({ ...applyTemplate($.model, templates.find((t) => t.id === $.model.template), next), template: next?.id ?? null })
		},
		ToggledMine: ($, { on }) => $.evolve({ mine: on }),
		PressedCreate: ($) => {
			const title = $.model.title.trim()
			if ($.model.busy) return $.model
			if (title === "") return $.evolve({ error: "Give it a title." })
			const values: Record<string, Value> = {
				priority: null, labels: [], estimate: null, cycle: null, project: null,
				...$.model.values,
				team: $.model.team,
				assignee: $.model.mine ? me.id : ($.model.values["assignee"] ?? null),
			}
			const description = $.model.description.trim()
			return $.evolve({ busy: true, error: null }).run(
				CreateIssue.make({ issue: { title, values, ...(description === "" ? {} : { description }) } }).pipe(Command.match({
					onSuccess: (issue) => NewIssueMessage.SucceededCreate({ id: issue.id }),
					onFailure: (e) => NewIssueMessage.FailedCreate({ reason: e.reason }),
				})),
			)
		},
		RequestedClose: ($) => $.emit(NewIssueEvents.Closed()),
		SucceededCreate: ($, { id }) =>
			$.evolve({ busy: false }).send(ToastProvider, showToast({ id: `created:${id}`, title: `Created ${id}`, variant: "success" })).emit(NewIssueEvents.Created({ id })),
		FailedCreate: ($, { reason }) => $.evolve({ busy: false, error: reason }),
		PickedMode: ($, { mode }) => $.evolve({ mode: mode === "ai" ? "ai" : "write" }),
		CreatedWithAi: ($, { keys }) => $.send(ToastProvider, showToast({ id: `created:${keys.join(",")}`, title: keys.length === 1 ? `Created ${keys[0]} in triage` : `Created ${formatCount(keys.length, "issue")} in triage`, variant: "success" })),
		PressedSimilar: ($, { id }) => $.evolve({}).emit(NewIssueEvents.Closed()).run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const templates = templatesFor(workspace.templates, model.team)
		const teamControl = SegmentedControl(h, {
			key: "team",
			label: "Team",
			value: model.team,
			fullWidth: true,
			options: activeTeams(workspace).map((t) => ({ value: t.id, label: t.name })),
			onChange: (team) => NewIssueMessage.PickedTeam({ team }),
		})
		return h.view.children(Sheet(h, {
			open: true,
			title: "New issue",
			onOpenChange: (open) => (open ? undefined : NewIssueMessage.RequestedClose()),
			children: [
				SegmentedControl(h, {
					key: "mode",
					label: "How",
					value: model.mode,
					fullWidth: true,
					options: [{ value: "write", label: "Write it" }, { value: "ai", label: "Create with AI" }],
					onChange: (mode) => NewIssueMessage.PickedMode({ mode }),
				}),
				...(model.mode === "ai"
					? [
						teamControl,
						CreateWithAi(h, { key: "ai", props: { team: model.team }, onEmit: { Created: ({ keys }) => NewIssueMessage.CreatedWithAi({ keys }), Opened: ({ key }) => NewIssueMessage.PressedSimilar({ id: key }) } }),
					]
					: [
						templates.length > 0 && ChipList(h, { label: "Start from" }, [
							Chip(h, { label: "Blank", selected: model.template === null, onPress: NewIssueMessage.PickedTemplate({ id: null }) }).key(":blank"),
							...templates.map((t) => Chip(h, { label: t.name, selected: model.template === t.id, onPress: NewIssueMessage.PickedTemplate({ id: t.id }) }).key(t.id)),
						]),
						TextField(h, { key: "title", label: "Title", value: model.title, placeholder: "What needs doing?", onChange: (value) => NewIssueMessage.ChangedTitle({ value }), returnKey: "next", autoFocus: true, testID: "new-issue-title", ...(model.error === null ? {} : { error: model.error }) }),
						teamControl,
						// likely duplicates, from the words typed so far
						SimilarList(h, {
							items: similarIssues(AsyncResult.getOrElse(h.queries.issues, () => []), workspace.states, settledText(model.title), model.description),
							onOpen: (id) => NewIssueMessage.PressedSimilar({ id }),
							testID: "new-issue-similar",
						}),
						TextField(h, { key: "description", label: "Description", value: model.description, optional: true, multiline: true, onChange: (value) => NewIssueMessage.ChangedDescription({ value }), testID: "new-issue-description" }),
						Switch(h, { checked: model.mine, label: "Assign to me", onToggle: (on) => NewIssueMessage.ToggledMine({ on }) }),
					]),
			],
			...(model.mode === "ai" ? {} : { footer: [
				Button(h, { label: "Create issue", tone: "accent", busy: model.busy, busyLabel: "Creating…", onPress: NewIssueMessage.PressedCreate(), testID: "new-issue-create" }),
			] }),
		}))
	},
})
