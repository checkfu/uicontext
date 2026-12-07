import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { addDays, IsoDate } from "../../../../dates/DateMath.ts"
import { Button } from "../../../../native/Button.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { localDate } from "../../components/format.ts"
import { LogTouch } from "../../writes.ts"
import { CreateTask } from "../commands.ts"

// What a deal, a company or a person can have added from the phone: a call, a meeting, an email
// or a note in its history, and a task to follow up. Each opens a sheet and says when it's done.

const Kind = Schema.Literals(["note", "call", "meeting", "email"])
type Kind = typeof Kind.Type

const Open = Schema.NullOr(Schema.Literals(["log", "task"]))

const RecordActionsMessage = UiSchema.TaggedEnum({
	Opened: { sheet: Open },
	PickedKind: { kind: Schema.String },
	ChangedSubject: { value: Schema.String },
	ChangedBody: { value: Schema.String },
	ChangedMinutes: { value: Schema.String },
	ChangedTitle: { value: Schema.String },
	PickedDue: { value: Schema.NullOr(Schema.String) },
	Submitted: {},
	Succeeded: { title: Schema.String },
	Failed: { reason: Schema.String },
})

const placeholders: Record<Kind, readonly [string, string]> = {
	note: ["Pricing feedback", "What did you learn?"],
	call: ["Who you spoke with", "What was said, and what happens next?"],
	meeting: ["Who was there", "What was decided?"],
	email: ["Subject", "Paste the email, or sum it up"],
}

const styles = themed((t) => ({
	bar: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	form: { gap: t.space.lg },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const RecordActions = Native.component({
	name: "RecordActions",
	props: Schema.Struct({
		/** what the log and the task are on */
		deal: Schema.NullOr(Schema.String),
		company: Schema.NullOr(Schema.String),
		people: Schema.Array(Schema.String),
		/** a company's tasks have nowhere to go: the service ties a task to a deal or a person */
		tasks: Schema.Boolean,
		now: Schema.String,
	}),
	model: Schema.Struct({
		open: Open,
		kind: Kind,
		subject: Schema.String,
		body: Schema.String,
		minutes: Schema.String,
		title: Schema.String,
		due: Schema.NullOr(Schema.String),
		busy: Schema.Boolean,
		error: Schema.NullOr(Schema.String),
	}),
	message: RecordActionsMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ open: null, kind: "note" as const, subject: "", body: "", minutes: "", title: "", due: null, busy: false, error: null }),
	update: {
		Opened: ($, { sheet }) => $.evolve({ open: sheet, error: null, busy: false }),
		PickedKind: ($, { kind }) => $.evolve({ kind: Schema.is(Kind)(kind) ? kind : "note" }),
		ChangedSubject: ($, { value }) => $.evolve({ subject: value }),
		ChangedBody: ($, { value }) => $.evolve({ body: value, error: null }),
		ChangedMinutes: ($, { value }) => $.evolve({ minutes: value.replace(/\D/gu, "") }),
		ChangedTitle: ($, { value }) => $.evolve({ title: value, error: null }),
		PickedDue: ($, { value }) => $.evolve({ due: value }),
		Submitted: ($) => {
			const { deal, company, people, now } = $.props
			if ($.model.busy) return $.model
			if ($.model.open === "task") {
				const title = $.model.title.trim()
				if (title === "") return $.evolve({ error: "Say what the task is." })
				const due = Schema.is(IsoDate)($.model.due) ? $.model.due : addDays(localDate(now), 1)
				return $.evolve({ busy: true, error: null }).run(CreateTask.make({ task: { title, due, deal, person: deal === null ? people[0] ?? null : null } }).pipe(Command.match({
					onSuccess: () => RecordActionsMessage.Succeeded({ title: "Task added" }),
					onFailure: ({ reason }) => RecordActionsMessage.Failed({ reason }),
				})))
			}
			const { kind, subject, body } = $.model
			if (body.trim() === "") return $.evolve({ error: kind === "email" ? "Paste the email, or sum it up." : "Say what happened." })
			const minutes = Number.parseInt($.model.minutes, 10)
			const timed = (kind === "call" || kind === "meeting") && Number.isFinite(minutes) && minutes > 0
			return $.evolve({ busy: true, error: null }).run(LogTouch.make({ touch: { kind, deal, company, people, subject: subject.trim(), body: body.trim(), ...(timed ? { minutes } : {}) } }).pipe(Command.match({
				onSuccess: () => RecordActionsMessage.Succeeded({ title: kind === "note" ? "Note added" : kind === "call" ? "Call logged" : kind === "meeting" ? "Meeting logged" : "Email logged" }),
				onFailure: ({ reason }) => RecordActionsMessage.Failed({ reason }),
			})))
		},
		Succeeded: ($, { title }) =>
			$.evolve({ open: null, busy: false, subject: "", body: "", minutes: "", title: "", due: null }).send(ToastProvider, showToast({ id: `logged:${title}`, title, variant: "success" })),
		Failed: ($, { reason }) => $.evolve({ busy: false, error: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { kind } = model
		const [subjectHint, bodyHint] = placeholders[kind]
		const timed = kind === "call" || kind === "meeting"
		const close = (open: boolean) => (open ? undefined : RecordActionsMessage.Opened({ sheet: null }))
		const error = model.error !== null && h.text.style(s.error).prop("role", "alert").children(model.error)
		const footer = (label: string, testID: string) => [
			Button(h, { label: "Cancel", emphasis: "ghost", onPress: RecordActionsMessage.Opened({ sheet: null }) }).key("cancel"),
			Button(h, { label, tone: "accent", busy: model.busy, busyLabel: "Saving…", onPress: RecordActionsMessage.Submitted(), testID }).key("save"),
		]
		return h.view.style(s.bar).children(
			Button(h, { label: "Log activity", size: "sm", onPress: RecordActionsMessage.Opened({ sheet: "log" }), testID: "log-activity" }),
			h.props.tasks && Button(h, { label: "Add task", size: "sm", emphasis: "ghost", onPress: RecordActionsMessage.Opened({ sheet: "task" }), testID: "add-task" }),
			h.view.children(Sheet(h, {
				key: "log",
				open: model.open === "log",
				title: "Log activity",
				onOpenChange: close,
				children: h.view.style(s.form).children(
					SegmentedControl(h, {
						key: "kind",
						label: "Kind",
						value: kind,
						options: [{ value: "note", label: "Note" }, { value: "call", label: "Call" }, { value: "meeting", label: "Meeting" }, { value: "email", label: "Email" }],
						onChange: (value) => RecordActionsMessage.PickedKind({ kind: value }),
					}),
					TextField(h, { key: "subject", label: kind === "email" ? "Subject" : "Title", optional: kind !== "email", placeholder: subjectHint, value: model.subject, onChange: (value) => RecordActionsMessage.ChangedSubject({ value }), testID: "log-subject" }),
					TextField(h, { key: "body", label: "What happened", placeholder: bodyHint, multiline: true, value: model.body, onChange: (value) => RecordActionsMessage.ChangedBody({ value }), testID: "log-body" }),
					timed && TextField(h, { key: "minutes", label: "Minutes", optional: true, keyboard: "numeric", value: model.minutes, onChange: (value) => RecordActionsMessage.ChangedMinutes({ value }), testID: "log-minutes" }),
					error,
				),
				footer: footer(kind === "note" ? "Add note" : "Log it", "save-log"),
			})),
			h.view.children(Sheet(h, {
				key: "task",
				open: model.open === "task",
				title: "Add task",
				onOpenChange: close,
				children: h.view.style(s.form).children(
					TextField(h, { key: "title", label: "Task", placeholder: "Send the proposal", value: model.title, onChange: (value) => RecordActionsMessage.ChangedTitle({ value }), onSubmit: RecordActionsMessage.Submitted(), testID: "task-title" }),
					DatePicker(h, {
						key: "due",
						props: { label: "Due", clearable: false, value: (Schema.is(IsoDate)(model.due) ? model.due : addDays(localDate(h.props.now), 1)), today: localDate(h.props.now) },
						onEmit: { RequestedChange: ({ value }) => RecordActionsMessage.PickedDue({ value }) },
					}),
					error,
				),
				footer: footer("Add task", "save-task"),
			})),
		)
	},
})
