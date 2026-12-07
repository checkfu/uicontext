import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Value } from "../../../../domain/Record.ts"
import { Button } from "../../../../native/Button.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { layoutSource } from "../../../../native/Layout.ts"
import { themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { me } from "../../domain/Issue.ts"
import { teams } from "../../domain/Workspace.ts"
import { CreateIssue } from "../commands.ts"

// A new issue, in a sheet over any screen: a title, its team, a few words of description, and
// whether it's yours. Create files it in Todo and says so in a toast with a way to open it.

const NewIssueMessage = UiSchema.TaggedEnum({
	ChangedTitle: { value: Schema.String },
	ChangedDescription: { value: Schema.String },
	PickedTeam: { team: Schema.String },
	ToggledMine: { on: Schema.Boolean },
	PressedCreate: {},
	RequestedClose: {},
	SucceededCreate: { id: Schema.String },
	FailedCreate: { reason: Schema.String },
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
	mine: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	busy: Schema.Boolean,
})

export const NewIssue = Native.component({
	name: "NewIssue",
	props: NewIssueProps,
	model: NewIssueModel,
	message: NewIssueMessage,
	events: NewIssueEvents,
	reads: { theme: themeSource, layout: layoutSource },
}).make({
	init: ($) => ({
		title: "",
		description: "",
		team: typeof $.props.values["team"] === "string" ? $.props.values["team"] : (teams[0]?.id ?? "web"),
		mine: false,
		error: null,
		busy: false,
	}),
	update: {
		ChangedTitle: ($, { value }) => $.evolve({ title: value, error: null }),
		ChangedDescription: ($, { value }) => $.evolve({ description: value }),
		PickedTeam: ($, { team }) => $.evolve({ team }),
		ToggledMine: ($, { on }) => $.evolve({ mine: on }),
		PressedCreate: ($) => {
			const title = $.model.title.trim()
			if ($.model.busy) return $.model
			if (title === "") return $.evolve({ error: "Give it a title." })
			const values: Record<string, Value> = {
				status: "todo", priority: null, labels: [], estimate: null, cycle: null, project: null,
				...$.props.values,
				team: $.model.team,
				assignee: $.model.mine ? me.id : ($.props.values["assignee"] ?? null),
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
	},
	view: (h, model) =>
		h.view.children(Sheet(h, {
			open: true,
			title: "New issue",
			onOpenChange: (open) => (open ? undefined : NewIssueMessage.RequestedClose()),
			children: [
				TextField(h, { key: "title", label: "Title", value: model.title, placeholder: "What needs doing?", onChange: (value) => NewIssueMessage.ChangedTitle({ value }), returnKey: "next", testID: "new-issue-title", ...(model.error === null ? {} : { error: model.error }) }),
				SegmentedControl(h, {
					key: "team",
					label: "Team",
					value: model.team,
					fullWidth: true,
					options: teams.map((t) => ({ value: t.id, label: t.name })),
					onChange: (team) => NewIssueMessage.PickedTeam({ team }),
				}),
				TextField(h, { key: "description", label: "Description", value: model.description, optional: true, multiline: true, onChange: (value) => NewIssueMessage.ChangedDescription({ value }), testID: "new-issue-description" }),
				Switch(h, { checked: model.mine, label: "Assign to me", onToggle: (on) => NewIssueMessage.ToggledMine({ on }) }),
			],
			footer: [
				Button(h, { label: "Create issue", tone: "accent", busy: model.busy, busyLabel: "Creating…", onPress: NewIssueMessage.PressedCreate(), testID: "new-issue-create" }),
			],
		})),
})
