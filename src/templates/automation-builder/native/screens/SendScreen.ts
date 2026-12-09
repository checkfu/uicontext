import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { pasteRefusal } from "../../../../domain/PastedRecords.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { SEND_MAX, sendSummary } from "../../domain/Workflow.ts"
import { GetWorkflow } from "../../queries/GetWorkflow.ts"
import { ListSends } from "../../queries/ListSends.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { WorkflowRoute } from "../../routes.ts"
import { sendChoices, sendLabel, sendPreview } from "../../sendRecords.ts"
import { SendRecords } from "../../writes.ts"
import { Row, styles as shared } from "../parts.ts"

// Send records on a phone: the browser's Send records page (../../pages/workspace/SendPage.ts).
// Without a workflow it lists the ones that are on; with one, paste the records, read what they
// fill, and send. A big send runs the first ones and holds the rest on the workflow.

const styles = themed((t) => ({
	form: { gap: t.space.md, padding: t.space.lg, marginHorizontal: t.space.lg, marginTop: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	summary: { ...t.type.body, color: t.color.fg },
} as const))

const SendScreenMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedWorkflow: { id: Schema.String },
	EditedRecords: { text: Schema.String },
	PressedSend: {},
	Sent: { send: Schema.Struct({ workflow: Schema.String, total: Schema.Number, started: Schema.Number, held: Schema.Number }) },
	Refused: { reason: Schema.String },
	PressedRuns: { id: Schema.String },
})

export const SendScreen = Native.component({
	name: "SendScreen",
	props: Schema.Struct({ workflow: Schema.optional(Schema.String), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		text: Schema.String,
		busy: Schema.Boolean,
		error: Schema.NullOr(Schema.String),
		sent: Schema.NullOr(Schema.Struct({ workflow: Schema.String, total: Schema.Number, started: Schema.Number, held: Schema.Number })),
	}),
	message: SendScreenMessage,
	reads: { theme: themeSource },
	queries: {
		workflows: { query: ListWorkflows, args: () => ({}) },
		workflow: { query: GetWorkflow, args: ({ props }) => (props.workflow === undefined ? undefined : { id: props.workflow }) },
		sends: { query: ListSends, args: () => ({}) },
	},
}).make({
	init: () => ({ text: "", busy: false, error: null, sent: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		PressedWorkflow: ($, { id }) => $.run(Router.push(WorkflowRoute, WorkflowRoute.Send({ search: { workflow: id } })).pipe(Command.asNoop)),
		// a phone has no paste hook: megabytes of rows the send would refuse arrive as one edit, and
		// are refused here, so the field goes back to what it held and never draws them again
		EditedRecords: ($, { text }) => {
			const refused = pasteRefusal(text, SEND_MAX)
			return refused === null ? $.evolve({ text, error: null, sent: null }) : $.evolve({ error: refused, sent: null })
		},
		PressedSend: ($) => {
			const id = $.props.workflow
			if ($.model.busy || id === undefined) return $.model
			const trigger = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value.steps[0] : undefined
			const preview = sendPreview($.model.text, trigger)
			if (preview._tag === "Empty") return $.evolve({ error: "Paste the records to send." })
			if (preview._tag === "Invalid") return $.evolve({ error: preview.reason })
			return $.evolve({ busy: true, error: null, sent: null }).run(SendRecords.make({ id, records: preview.records, at: $.props.now }).pipe(Command.match({
				onSuccess: (send) => SendScreenMessage.Sent({ send }),
				onFailure: (error) => SendScreenMessage.Refused({ reason: error._tag === "NeverPublished" ? "Publish the workflow first." : "This workflow no longer exists." }),
			})))
		},
		Sent: ($, { send }) => $.evolve({ busy: false, text: "", sent: send }),
		Refused: ($, { reason }) => $.evolve({ busy: false, error: reason }),
		PressedRuns: ($, { id }) => $.run(Router.push(WorkflowRoute, WorkflowRoute.Runs({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const { now, workflow: id } = h.props
		if (!AsyncResult.isSuccess(h.queries.workflows)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, h.queries.workflows, { label: "Loading workflows", fill: true, retry: SendScreenMessage.PressedRetry(), ready: () => null }))
		const workflows = sendChoices(h.queries.workflows.value, id)
		const chosen = workflows.find((w) => w.id === id)
		const trigger = AsyncResult.isSuccess(h.queries.workflow) ? h.queries.workflow.value.steps[0] : undefined
		const preview = sendPreview(model.text, trigger)
		const sends = AsyncResult.getOrElse(h.queries.sends, () => [])
		const sent = model.sent
		const body = chosen === undefined
			? workflows.length === 0
				? EmptyState(h, { title: "No workflow is on", hint: "Publish a workflow and turn it on, then send records through it." })
				: h.view.children(
					h.view.style(s.padded).children(h.text.style(s.note).children("Run a workflow once for each record you already have, as if its trigger had just seen it.")),
					h.text.style(s.section).prop("role", "heading").children("Send through"),
					...workflows.map((w) => h.view.key(w.id).children(Row(h, { title: w.title, meta: `${w.steps} steps`, onPress: SendScreenMessage.PressedWorkflow({ id: w.id }), testID: `send-${w.id}` }))),
				)
			: h.view.style(s.form).children(
				h.text.style(s.title).prop("role", "heading").children(chosen.title),
				chosen.status !== "on" && h.text.style(s.meta).prop("testID", "send-off").children("Off: new records wait on its runs until it's on."),
				TextField(h, {
					key: "records", label: "Records", value: model.text, multiline: true, autoCapitalize: "none", testID: "send-records",
					description: "CSV with a header row, or a JSON list. Name the fields as the trigger does.",
					onChange: (text) => SendScreenMessage.EditedRecords({ text }),
					...(preview._tag === "Invalid" ? { error: preview.reason } : model.error === null ? {} : { error: model.error }),
				}),
				preview._tag === "Ready" && h.text.style(s.summary).prop("testID", "send-preview").children(preview.summary),
				preview._tag === "Ready" && preview.extra.length > 0 && h.text.style(s.meta).children(`The trigger has no ${preview.extra.join(", ")}; later steps still get ${preview.extra.length === 1 ? "it" : "them"} by name.`),
				sent !== null && Callout(h, { tone: sent.held > 0 ? "warning" : "success", testID: "send-result" }, sendSummary(sent)),
				Button(h, { label: sendLabel(preview), tone: "primary", busy: model.busy, busyLabel: "Sending…", disabled: preview._tag !== "Ready", onPress: SendScreenMessage.PressedSend(), testID: "send" }),
				sent !== null && Button(h, { label: sent.held > 0 ? "Run the rest" : "See its runs", emphasis: "ghost", onPress: SendScreenMessage.PressedRuns({ id: sent.workflow }), testID: "send-runs" }),
			)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").prop("testID", "send-records").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			body,
			sends.length > 0 && h.text.style(s.section).prop("role", "heading").children("Recent sends"),
			...sends.slice(0, 20).map((x) => h.view.key(x.id).children(Row(h, {
				title: x.title,
				meta: `${sendSummary(x)} ${x.by} · ${relativeTime(x.at, now)}`,
				onPress: SendScreenMessage.PressedRuns({ id: x.workflow }),
			}))),
		)
	},
})
