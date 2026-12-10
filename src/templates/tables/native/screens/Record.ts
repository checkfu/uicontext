import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Edit } from "../../../../domain/RecordQuery.ts"
import { Detail } from "../../../../native/Detail.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { noun, TableName } from "../../domain/Base.ts"
import { GetRecord } from "../../queries/GetRecord.ts"
import { ListFields } from "../../queries/ListFields.ts"
import { recordRoute, TablesRoute } from "../../routes.ts"
import { ReloadTables } from "../../queries/ReloadTables.ts"
import { EditRecord, RemoveRecords } from "../../writes.ts"

// One record on a phone, pushed over its table: the title and every field as rows, then the records
// it links to in the other table. A tap on a field edits it in a sheet; the new value shows at once,
// and a refusal (Won needs a contract) puts the old one back and says why. Delete, under the title as
// in the browser, asks first.

const RecordMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	RequestedEdit: Edit.fields,
	SucceededEdit: { request: Schema.String },
	FailedEdit: { request: Schema.String, reason: Schema.String },
	PressedLink: { id: Schema.String },
	RequestedAction: { action: Schema.String },
	CanceledDelete: {},
	ConfirmedDelete: {},
	Deleted: { title: Schema.String },
})

// what the browser's record page offers
const actions = [{ id: "delete", label: "Delete", tone: "danger", consequential: true }] as const

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	// Detail pads itself to the screen's gutter
	content: { paddingBottom: t.space.xxl },
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	links: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.card, overflow: "hidden", backgroundColor: t.color.panel },
	link: { gap: 2, minHeight: t.density.control + t.space.md, justifyContent: "center", paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	pressed: { backgroundColor: t.color.hover },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	meta: { ...t.type.meta, color: t.color.muted },
	empty: { ...t.type.body, color: t.color.faint },
} as const))

export const RecordScreen = Native.component({
	name: "RecordScreen",
	props: Schema.Struct({ table: TableName, id: Schema.String }),
	model: Schema.Struct({ outcomes: Schema.Array(Outcome), confirming: Schema.Boolean }),
	message: RecordMessage,
	reads: { theme: themeSource },
	queries: {
		detail: { query: GetRecord, args: ({ props }) => ({ table: props.table, id: props.id }) },
		fields: { query: ListFields, args: ({ props }) => ({ table: props.table }) },
	},
}).make({
	init: () => ({ outcomes: [], confirming: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadTables.make()),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(
				EditRecord.make({ table: $.props.table, id: item, key, value }).pipe(Command.match({
					onSuccess: () => RecordMessage.SucceededEdit({ request }),
					onFailure: (e) => RecordMessage.FailedEdit({ request, reason: e._tag === "RecordRefused" ? e.reason : "This record no longer exists." }),
				})),
			),
		SucceededEdit: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEdit: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		RequestedAction: ($, { action }) => (action === "delete" ? $.evolve({ confirming: true }) : $.model),
		CanceledDelete: ($) => $.evolve({ confirming: false }),
		ConfirmedDelete: ($) => {
			const title = AsyncResult.getOrElse($.queries.detail, () => undefined)?.record.title ?? `this ${noun[$.props.table][0]}`
			return $.evolve({ confirming: false }).run(RemoveRecords.make({ table: $.props.table, ids: [$.props.id] }).pipe(Command.map(() => RecordMessage.Deleted({ title }))))
		},
		// the record is gone, so the screen goes back to its table and the toast says what went
		Deleted: ($, { title }) =>
			$.send(ToastProvider, showToast({ id: `deleted:${$.props.id}`, title: `Deleted ${title}`, variant: "neutral" })).run(Router.Back.make().pipe(Command.asNoop)),
		PressedLink: ($, { id }) =>
			$.run(Router.push(TablesRoute, recordRoute($.props.table === "Companies" ? "Contacts" : "Companies", id)).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { table } = h.props
		const result = h.queries.detail
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the record", fill: true, retry: RecordMessage.PressedRetry(), copy: { RecordNotFound: { sentence: "This record is gone.", nextStep: "It may have been deleted." } }, ready: () => null }),
			)
		}
		const { record, links } = result.value
		const companies = table === "Companies"
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
			Detail(h, {
				key: record.id,
				props: { record, fields: AsyncResult.getOrElse(h.queries.fields, () => []), outcomes: model.outcomes, actions, titleEditable: true, trail: [table] },
				onEmit: { RequestedNewChoice: () => undefined, RequestedEdit: (e) => RecordMessage.RequestedEdit(e), RequestedAction: ({ action }) => RecordMessage.RequestedAction({ action }), RequestedOpen: () => undefined },
				slots: {
					body: h.view.style(s.section).children(
						h.text.style(s.heading).prop("role", "heading").children(companies ? `People at ${record.title}` : "Works at"),
						links.length === 0
							? h.text.style(s.empty).children(companies ? "No contacts linked yet." : "Not linked to a company yet.")
							: h.view.style(s.links).children(links.map((r, i) => {
								const meta = String((companies ? r.values["role"] : r.values["industry"]) ?? "")
								return Pressable(h, { onPress: RecordMessage.PressedLink({ id: r.id }), props: { ...pressFeedback(s.pressed) } })
									.key(r.id)
									.style(s.link)
									.prop("role", "link")
									.prop("accessibilityLabel", meta === "" ? r.title : `${r.title}, ${meta}`)
									.prop("testID", `link-${r.id}`)
									.children(
										h.text.style(s.name).children(r.title),
										meta !== "" && h.text.style(s.meta).children(meta),
										i < links.length - 1 && RowSeparator(h, { inset: themeOf(h).space.lg }),
									)
							})),
					),
				},
			}),
			ConfirmDialog(h, {
				key: "delete",
				open: model.confirming,
				title: `Delete ${record.title}?`,
				description: "This can’t be undone.",
				confirmLabel: "Delete",
				onCancel: RecordMessage.CanceledDelete(),
				onConfirm: RecordMessage.ConfirmedDelete(),
			}),
		)
	},
})
