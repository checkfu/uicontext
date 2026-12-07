import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../../domain/Outcome.ts"
import { type Item } from "../../../../../domain/Record.ts"
import { Detail } from "../../../../../Detail.ts"
import { Edit } from "../../../../../Property.ts"
import { EmptyState } from "../../../../../States.ts"
import { SkeletonList } from "../../../../../Skeleton.ts"
import { sx } from "../../../../../Sx.ts"
import { Toaster } from "../../../../../Toast.ts"
import { color, corner, font, space, stroke, weight } from "../../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../../AppFrame.ts"
import { noun, RecordsTag, TableName } from "../../../domain/Base.ts"
import { GetRecord } from "../../../queries/GetRecord.ts"
import { ListFields } from "../../../queries/ListFields.ts"
import { recordHref, SIDEBAR, tableHref, TablesRoute } from "../../../routes.ts"
import { Base, BaseLive } from "../../../services/Base.ts"
import { only } from "../../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../../Locale.ts"
import { EditRecord } from "../../../writes.ts"

// `/tables/:table/records/:id`: one record on its own page, every field editable in place, with the
// records it links to in the other table. The link is the one to share; the grid's expand opens it.

export const RecordPageMessage = UiSchema.TaggedEnum({
	RequestedEdit: Edit.fields,
	RequestedAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	SucceededEditRecord: { request: Schema.String },
	FailedEditRecord: { request: Schema.String, reason: Schema.String },
	SucceededRemoveRecord: {},
})

export class RemoveRecord extends Command.Service<RemoveRecord>()("tables/RemoveRecord", {
	args: { table: TableName, id: Schema.String },
	success: RecordPageMessage,
	invalidates: () => [RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, id }) => Effect.as(base.remove(table, [id]), RecordPageMessage.SucceededRemoveRecord())))
}

const narrow = "@container (max-width: 640px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 920, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg } },
	about: { display: "grid", gap: space.sm },
	aboutTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted },
	people: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden" },
	person: { display: "flex", alignItems: "baseline", flexWrap: "wrap", columnGap: space.md, paddingBlock: space.sm, paddingInline: space.md,
		borderTopWidth: { default: 1, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line, fontSize: font.sm },
	personName: { fontWeight: weight.medium, color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent } }, textDecoration: "none" },
	muted: { margin: 0, color: color.muted, fontSize: font.sm },
})

const About = <M>(h: Html.H<M>, table: TableName, record: Item, links: ReadonlyArray<Item>) => {
	const other: TableName = table === "Companies" ? "Contacts" : "Companies"
	return h.section.attrs({ "aria-label": table === "Companies" ? "People" : "Company", ...sx(styles.about) }).children(
		h.h3.attrs(sx(styles.aboutTitle)).children(table === "Companies" ? `People at ${record.title}` : "Works at"),
		links.length === 0
			? h.p.attrs(sx(styles.muted)).children(table === "Companies" ? "No contacts linked yet. Add them in the Contacts field." : "Not linked to a company yet.")
			: h.ul.attrs(sx(styles.people)).children(links.map((r) => h.li.key(r.id).attrs(sx(styles.person)).children(
				h.a.attrs({ href: recordHref(other, r.id), ...sx(styles.personName) }).children(r.title),
				h.span.attrs(sx(styles.muted)).children(String(table === "Companies" ? (r.values["role"] ?? "") : (r.values["industry"] ?? ""))),
				h.span.attrs(sx(styles.muted)).children(String(table === "Companies" ? (r.values["email"] ?? "") : (r.values["website"] ?? "")).replace(/^https:\/\//u, "")),
			))),
	)
}

const actions = [{ id: "delete", label: "Delete", tone: "danger", consequential: true }] as const

export const RecordPageNoDeps = Html.component({
	name: "RecordPage",
	props: Schema.Struct({ table: TableName, id: Schema.String }),
	model: Schema.Struct({ outcomes: Schema.Array(Outcome) }),
	message: RecordPageMessage,
	reads: { locale: localeSource },
	queries: {
		detail: { query: GetRecord, args: ({ props }) => ({ table: props.table, id: props.id }) },
		fields: { query: ListFields, args: ({ props }) => ({ table: props.table }) },
	},
	restore: () => ({ outcomes: [] }),
}).make({
	init: () => ({ outcomes: [] }),
	update: {
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(EditRecord.make({ table: $.props.table, id: item, key, value }).pipe(
					Command.match({
						onSuccess: () => RecordPageMessage.SucceededEditRecord({ request }),
						onFailure: (error) => RecordPageMessage.FailedEditRecord({ request, reason: error._tag === "RecordRefused" ? error.reason : "This record no longer exists." }),
					}),
					Command.afterRefetch("3 seconds"),
				)),
		SucceededEditRecord: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEditRecord: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		RequestedAction: ($, { action }) => (action === "delete" ? $.run(RemoveRecord.make({ table: $.props.table, id: $.props.id })) : $.model),
		SucceededRemoveRecord: ($) => $.run(Router.push(TablesRoute, TablesRoute.Table({ params: { table: $.props.table.toLowerCase() } })).pipe(Command.asNoop)),
	},
	view: (h, { outcomes }) => {
		const { table } = h.props
		const result = h.queries.detail
		const fields = AsyncResult.getOrElse(h.queries.fields, () => [])
		const current = AsyncResult.isSuccess(result) ? result.value.record.title : `${noun[table][0][0]!.toUpperCase()}${noun[table][0].slice(1)}`
		return h.div.attrs(sx(frame.page)).children(Toaster(h, { style: frame.page, children: [h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Customer CRM", href: TablesRoute.print(TablesRoute.Home()) }, { label: table, href: tableHref(table) }, { label: current }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				AsyncResult.isFailure(result)
					? EmptyState(h, { headingLevel: 2, title: `This ${noun[table][0]} doesn’t exist`, hint: "It may have been deleted, or the link is mistyped.",
						actions: [h.a.attrs({ href: tableHref(table) }).children(`Back to ${noun[table][1]}`)] })
					: !AsyncResult.isSuccess(result) || fields.length === 0
						? SkeletonList(h, { label: `Loading ${noun[table][0]}`, shape: "text", count: 6 })
						: Detail(h, {
							key: result.value.record.id,
							props: { record: result.value.record, fields, outcomes, actions, titleEditable: true, agentId: `tables-record:${table}:${result.value.record.id}`, locale: localeOf(h, undefined) ?? "en-US" },
							slots: { body: About(h, table, result.value.record, result.value.links) },
							onEmit: only({ RequestedEdit: (e) => RecordPageMessage.RequestedEdit(e), RequestedAction: (e) => RecordPageMessage.RequestedAction(e) }),
						}),
			)),
		)] }))
	},
})

export const RecordPage = RecordPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetRecord.layer, ListFields.layer, EditRecord.layer, RemoveRecord.layer).pipe(Layer.provide(BaseLive)),
))
