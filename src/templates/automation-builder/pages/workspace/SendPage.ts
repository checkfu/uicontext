import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Button } from "../../../../Button.ts"
import { Callout } from "../../../../Callout.ts"
import { FormField, Select, Textarea } from "../../../../FormControls.ts"
import { Kbd } from "../../../../Kbd.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, family, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { type RecordSend, SEND_MAX, sendSummary, type Step } from "../../domain/Workflow.ts"
import { pasteRefusal } from "../../../../domain/PastedRecords.ts"
import { GetWorkflow } from "../../queries/GetWorkflow.ts"
import { ListSends } from "../../queries/ListSends.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { homeHref, runsHref, SIDEBAR, WorkflowRoute } from "../../routes.ts"
import { sendable, sendChoices, sendLabel, type SendPreview, sendPreview } from "../../sendRecords.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"
import { SendRecords } from "../../writes.ts"

// `/send`: run a workflow once for each record you already have, as if its trigger had just seen
// it. Paste CSV with a header row, or a JSON list; the preview says which of the trigger's fields
// they fill before anything runs. A big send runs the first ones and holds the rest on the
// workflow's runs, to run or discard. Use it to backfill a new workflow, or to move data between apps.

export const SendPageMessage = UiSchema.TaggedEnum({
	PickedWorkflow: { id: Schema.String },
	EditedRecords: { text: Schema.String },
	/** a paste too big to send was kept out of the field */
	RefusedPaste: { reason: Schema.String },
	SubmittedSend: {},
	Sent: { send: Schema.Struct({ workflow: Schema.String, total: Schema.Number, started: Schema.Number, held: Schema.Number }) },
	Refused: { reason: Schema.String },
	ClickedRetry: {},
})
type SendPageMessage = typeof SendPageMessage.Type

const SendPageModel = Schema.Struct({
	text: Schema.String,
	busy: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	sent: Schema.NullOr(Schema.Struct({ workflow: Schema.String, total: Schema.Number, started: Schema.Number, held: Schema.Number })),
})
type SendPageModel = typeof SendPageModel.Type

const SendPageAgent = Agent.contract({
	component: "SendPage",
	message: SendPageMessage,
	id: () => "send-records",
	label: () => "Send records",
	snapshot: { schema: Schema.Struct({ busy: Schema.Boolean }), from: (model: SendPageModel) => ({ busy: model.busy }) },
	actions: {
		PickedWorkflow: { description: "Pick the workflow to send records through, by its id" },
		EditedRecords: { description: "Set the records: CSV with a header row, or a JSON list of objects" },
		SubmittedSend: { description: "Send the records: one run each" },
	},
})

export const SendPageNoDeps = Html.component({
	name: "SendPage",
	props: Schema.Struct({ workflow: Schema.optional(Schema.String), now: Schema.String }),
	model: SendPageModel,
	message: SendPageMessage,
	reads: { locale: localeSource },
	queries: {
		workflows: { query: ListWorkflows, args: () => ({}) },
		workflow: { query: GetWorkflow, args: ({ props }) => (props.workflow === undefined ? undefined : { id: props.workflow }) },
		sends: { query: ListSends, args: () => ({}) },
	},
	restore: (model) => ({ ...model, busy: false }),
}).make({
	init: () => ({ text: "", busy: false, error: null, sent: null }),
	subscriptions: ($) => [SendPageAgent($)],
	update: ($, message: SendPageMessage) => {
		switch (message._tag) {
			case "PickedWorkflow":
				return $.evolve({ error: null, sent: null }).run(Router.replace(WorkflowRoute, WorkflowRoute.Send({ search: message.id === "" ? {} : { workflow: message.id } })).pipe(Command.asNoop))
			case "EditedRecords": return $.evolve({ text: message.text, error: null, sent: null })
			case "RefusedPaste": return $.evolve({ error: message.reason, sent: null })
			case "SubmittedSend": {
				if ($.model.busy) return $.model
				const id = $.props.workflow
				if (id === undefined) return $.evolve({ error: "Pick the workflow to send the records through." })
				const trigger = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value.steps[0] : undefined
				const preview = sendPreview($.model.text, trigger)
				if (preview._tag === "Empty") return $.evolve({ error: "Paste the records to send." })
				if (preview._tag === "Invalid") return $.evolve({ error: preview.reason })
				return $.evolve({ busy: true, error: null, sent: null }).run(SendRecords.make({ id, records: preview.records, at: $.props.now }).pipe(Command.match({
					onSuccess: (send) => SendPageMessage.Sent({ send }),
					onFailure: (error) => SendPageMessage.Refused({ reason: error._tag === "NeverPublished" ? "Publish the workflow first." : "This workflow no longer exists." }),
				})))
			}
			case "Sent": return $.evolve({ busy: false, text: "", sent: message.send })
			case "Refused": return $.evolve({ busy: false, error: message.reason })
			case "ClickedRetry": return $.run(ReloadWorkflows.make())
		}
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const id = h.props.workflow
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Send records" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.intro)).children(
					h.h1.attrs(sx(frame.title)).children("Send records"),
					h.p.attrs(sx(frame.hint)).children("Run a workflow once for each record you already have, as if its trigger had just seen it. Backfill a new workflow, or move data between apps."),
				),
				QueryView(h, h.queries.workflows, {
					label: "Loading workflows",
					loading: () => SkeletonList(h, { label: "Loading workflows", shape: "rows", count: 3 }),
					isEmpty: (list) => sendable(list).length === 0,
					empty: () => EmptyState(h, { title: "No workflow is on", hint: "Publish a workflow and turn it on, then send records through it.", actions: [h.a.attrs({ href: homeHref() }).children("All workflows")] }),
					copy: { Unreachable: "Couldn’t load the workflows." },
					retry: SendPageMessage.ClickedRetry(),
					ready: (list) => SendForm(h, model, sendChoices(list, id), id, AsyncResult.isSuccess(h.queries.workflow) ? h.queries.workflow.value.steps[0] : undefined, locale),
				}),
				h.section.attrs({ "aria-labelledby": "sends-title", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "sends-title", ...sx(styles.h2) }).children("Recent sends"),
					QueryView(h, h.queries.sends, {
						label: "Loading sends",
						loading: () => SkeletonList(h, { label: "Loading sends", shape: "rows", count: 2 }),
						isEmpty: (list) => list.length === 0,
						empty: () => h.p.attrs(sx(styles.meta)).children("Nothing sent yet."),
						copy: { Unreachable: "Couldn’t load the sends." },
						retry: SendPageMessage.ClickedRetry(),
						ready: (list) => h.ul.attrs({ "aria-label": "Recent sends", ...sx(styles.list) }).children(...list.map((s) => SendRow(h, s, h.props.now, locale))),
					}),
				),
			)),
		)
	},
})

const SendForm = (h: Html.H<SendPageMessage>, model: SendPageModel, workflows: ReadonlyArray<{ readonly id: string; readonly title: string; readonly status: string }>, id: string | undefined, trigger: Step | undefined, locale: string) => {
	const preview = id === undefined ? ({ _tag: "Empty" } as const) : sendPreview(model.text, trigger)
	const sent = model.sent
	return h.form.attrs(sx(styles.form)).on("submit", SendPageMessage.SubmittedSend(), { preventDefault: true }).children(
		FormField(h, { id: "send-workflow", label: "Workflow" }, (attrs) =>
			Select(h).attrs({ ...attrs }).value(id ?? "").on("change", ({ value }) => SendPageMessage.PickedWorkflow({ id: value })).children(
				h.option.attrs({ value: "" }).children("Pick a workflow"),
				...workflows.map((w) => h.option.key(w.id).attrs({ value: w.id }).children(w.status === "on" ? w.title : `${w.title} (off)`)),
			)),
		FormField(h, {
			id: "send-records",
			label: "Records",
			description: "CSV with a header row, or a JSON list. Name the fields as the trigger does: Name, Email.",
			...(preview._tag === "Invalid" ? { error: preview.reason } : {}),
		}, (attrs) =>
			Textarea(h, { style: styles.records }).attrs({ ...attrs, rows: "8", spellcheck: "false", autocomplete: "off", placeholder: "name,email\nAda Lovelace,ada@example.com" })
				.value(model.text)
				.on("input", ({ value }) => SendPageMessage.EditedRecords({ text: value }))
				// megabytes of rows the send would refuse never reach the field, whose layout alone took half a second
				.on("paste", ({ text }) => {
					const reason = pasteRefusal(text, SEND_MAX)
					return reason === null ? undefined : SendPageMessage.RefusedPaste({ reason })
				}, { preventDefault: true })
				.on("keydown", ({ key, meta, ctrl, composing }) => (key === "Enter" && (meta || ctrl) && !composing ? SendPageMessage.SubmittedSend() : undefined), { preventDefault: true })),
		preview._tag === "Ready" && Preview(h, preview, locale),
		model.error !== null && Callout(h, { tone: "danger" }, model.error),
		sent !== null && Callout(h, { tone: sent.held > 0 ? "warning" : "success", href: runsHref(sent.workflow), linkLabel: sent.held > 0 ? "Run the rest" : "See its runs" }, sendSummary(sent)),
		h.div.attrs(sx(styles.actions)).children(
			Button(h, { tone: "primary", type: "submit" }).attrs({ disabled: model.busy || id === undefined || preview._tag !== "Ready" ? "" : undefined, "aria-keyshortcuts": "Meta+Enter Control+Enter" })
				.children(model.busy ? "Sending…" : sendLabel(preview)),
			h.span.attrs(sx(styles.meta, styles.keys)).children(Kbd(h, "Mod+Enter")),
		),
	)
}

/** What the pasted records hold: the sentence, then the first few as the trigger will read them. */
const Preview = (h: Html.H<SendPageMessage>, preview: Extract<SendPreview, { readonly _tag: "Ready" }>, locale: string) => {
	const shown = preview.records.slice(0, 5)
	const columns = preview.names.slice(0, 6)
	return h.div.attrs(sx(styles.preview)).children(
		h.p.attrs({ role: "status", ...sx(styles.summary) }).children(preview.summary),
		preview.extra.length > 0 && h.p.attrs(sx(styles.meta)).children(`The trigger has no ${preview.extra.join(", ")}; later steps still get ${preview.extra.length === 1 ? "it" : "them"} by name.`),
		h.div.attrs({ tabindex: "0", role: "region", "aria-label": "First records", ...sx(styles.tableWrap) }).children(h.table.attrs(sx(styles.table)).children(
			h.thead.children(h.tr.children(...columns.map((c) => h.th.key(c).attrs({ scope: "col", ...sx(styles.th, preview.extra.includes(c) && styles.extra) }).children(c)))),
			h.tbody.children(...shown.map((r, i) => h.tr.key(String(i)).children(...columns.map((c) => h.td.key(c).attrs(sx(styles.td)).children(r[c] ?? ""))))),
		)),
		preview.records.length > shown.length && h.p.attrs(sx(styles.meta)).children(`and ${formatNumber(preview.records.length - shown.length, locale)} more`),
	)
}

const SendRow = (h: Html.H<SendPageMessage>, s: RecordSend, now: string, locale: string) =>
	h.li.key(s.id).attrs(sx(styles.row)).children(
		h.div.attrs(sx(styles.rowText)).children(
			h.a.attrs({ href: runsHref(s.workflow), ...sx(styles.title) }).children(s.title),
			h.span.attrs(sx(styles.meta)).children(sendSummary(s)),
		),
		h.span.attrs(sx(styles.meta, styles.when)).children(`${s.by} · ${relativeTime(s.at, now, { locale })}`),
	)

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 760, marginInline: "auto", display: "grid", alignContent: "start", gap: space.xl, padding: { default: space.xl, [narrow]: space.lg } },
	intro: { display: "grid", gap: space.xs },
	section: { display: "grid", gap: space.md },
	h2: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	form: { display: "grid", gap: space.lg, padding: { default: space.lg, [narrow]: space.md }, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	records: { fontFamily: family.mono, fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, minHeight: "10rem", resize: "vertical" },
	preview: { display: "grid", gap: space.xs, minWidth: 0 },
	summary: { margin: 0, fontSize: font.sm, color: color.fg },
	tableWrap: { overflowX: "auto", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	table: { width: "100%", borderCollapse: "collapse", fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	th: { textAlign: "start", fontWeight: weight.medium, color: color.fg, paddingBlock: space.xs, paddingInline: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, whiteSpace: "nowrap" },
	extra: { color: color.muted, fontWeight: weight.regular },
	td: { paddingBlock: space.xs, paddingInline: space.sm, color: color.muted, maxWidth: "14rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	actions: { display: "flex", alignItems: "center", gap: space.sm },
	list: { listStyle: "none", margin: 0, padding: 0, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden" },
	row: { display: "flex", flexDirection: { default: "row", [narrow]: "column" }, justifyContent: "space-between", gap: { default: space.md, [narrow]: space.xxs }, paddingBlock: space.md, paddingInline: space.lg,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: { default: color.line, ":last-child": "transparent" } },
	rowText: { display: "grid", gap: space.xxs, minWidth: 0 },
	title: { fontSize: font.base, fontWeight: weight.medium, color: color.fg, textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	meta: { margin: 0, fontSize: font.sm, color: color.muted },
	when: { flexShrink: 0 },
	// a phone has no keys to press
	keys: { display: { default: "inline-flex", "@media (pointer: coarse)": "none" } },
})

export const SendPage = SendPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListWorkflows.layer, GetWorkflow.layer, ListSends.layer, SendRecords.layer).pipe(Layer.provide(WorkflowsLive)),
))
