import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Detail } from "../../../src/Detail.ts"
import { Item, Outcome, type Property, Value } from "../../../src/Property.ts"
import { sx } from "../../../src/Sx.ts"
import { color, font, leading, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"
import { Toaster } from "../../../src/Toast.ts"
import { backlogFields } from "./Board.ts"
import { only } from "../../../src/Emit.ts"

// Record Detail: one issue's page, with every field kind: choices, people, labels, numbers, a rating,
// dates, a customer relation, linked issues, files, a link, an email and a phone number, a rollup,
// and a formula that fails. The body and footer are slots the app fills (an editor, activity). A
// pretend server answers after a moment and refuses estimates over 8: the old value comes back
// under the field, and a toast says why.

const DetailSectionMessage = UiSchema.TaggedEnum({
	RequestedEditDetail: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	CompletedAnswerDetail: {
		request: Schema.String,
		key: Schema.String,
		value: Value,
		refused: Schema.NullOr(Schema.String),
	},
	RequestedActionDetail: { action: Schema.String, items: Schema.Array(Schema.String) },
	ClickedDetailState: { state: Schema.String },
})

const AnswerDetail = Command.make(
	"AnswerDetail",
	{ args: { request: Schema.String, key: Schema.String, value: Value, refused: Schema.NullOr(Schema.String) } },
	(args) => Effect.sleep("500 millis").pipe(Effect.as(DetailSectionMessage.CompletedAnswerDetail(args))),
)

const properties: ReadonlyArray<Property> = [
	...backlogFields,
	{
		key: "related",
		label: "Related",
		kind: "relation",
		relation: { target: "Issues" },
		options: [
			{ value: "eng-2", label: "ENG-2 Search results flash on slow networks" },
			{ value: "eng-31", label: "ENG-31 Paging skips a page after a filter" },
			{ value: "eng-44", label: "ENG-44 Export queue stalls on large views" },
		],
		empty: "No related issues",
	},
	{
		key: "open",
		label: "Open related",
		kind: "rollup",
		rollup: { relation: "related", field: "status", aggregate: "count" },
		result: "number",
	},
	{
		key: "points",
		label: "Points",
		kind: "formula",
		formula: 'prop("Estimate") * prop("Impact")',
		result: "number",
	},
	{
		key: "risk",
		label: "Risk score",
		kind: "formula",
		formula: 'prop("Severty") * 2',
		result: "number",
		error: "Unknown field Severty",
	},
	{ key: "trace", label: "Trace", kind: "url", empty: "No trace" },
	{ key: "reporter", label: "Reporter", kind: "email" },
	{ key: "phone", label: "Callback", kind: "phone", empty: "No number" },
]

const issue: Item = {
	id: "eng-12",
	prefix: "ENG-12",
	title: "Export to CSV drops the last row",
	values: {
		status: "doing",
		priority: "high",
		assignee: "priya",
		labels: ["bug", "perf"],
		estimate: 3,
		impact: 4,
		start: "2026-12-07",
		due: "2026-12-14",
		customer: ["acct-1", "acct-3"],
		files: ["/files/ENG-12-repro.mov", "/files/export-sample.csv"],
		blocked: false,
		related: ["eng-31", "eng-44"],
		open: 2,
		points: 12,
		risk: null,
		trace: "https://traces.example.com/t/9f2c41",
		reporter: "dana@northwind.example",
		phone: "+1 415 555 0134",
	},
	cells: { labels: { setBy: { label: "Triage suggestion, accepted by Maya", agent: true } } },
}

const styles = stylex.create({
	body: { margin: 0, color: color.muted, lineHeight: leading.prose },
	footer: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		paddingTop: space.lg,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		color: color.faint,
		fontSize: font.sm,
	},
})

export const DetailSection = Html.component({
	name: "DetailSection",
	model: Schema.Struct({ item: Item, outcomes: Schema.Array(Outcome), state: Schema.String, ran: Schema.String }),
	message: DetailSectionMessage,
}).make({
	init: () => ({ item: issue, outcomes: [], state: "normal", ran: "" }),
	update: {
		RequestedEditDetail: ($, { request, key, value }) =>
			$.run(
				AnswerDetail.make({
					request,
					key,
					value,
					refused: key === "estimate" && typeof value === "number" && value > 8 ? "Estimates go up to 8 points." : null,
				}),
			),
		CompletedAnswerDetail: ($, { request, key, value, refused }) =>
			refused === null
				? $.evolve({
						item: (i) =>
							key === "title"
								? { ...i, title: String(value) }
								: {
										...i,
										values: {
											...i.values,
											[key]: value,
											points:
												key !== "estimate" && key !== "impact"
													? (i.values.points ?? null)
													: Number(key === "estimate" ? value : i.values.estimate) * Number(key === "impact" ? value : i.values.impact),
											open: key === "related" && Array.isArray(value) ? value.length : (i.values.open ?? null),
										},
									},
						outcomes: (o) => [...o.slice(-20), { _tag: "Accepted" as const, request }],
					})
				: $.evolve({ outcomes: (o) => [...o.slice(-20), { _tag: "Refused" as const, request, reason: refused }] }),
		RequestedActionDetail: ($, { action }) =>
			action === "restore" ? $.evolve({ state: "normal", ran: "Restored" }) : $.evolve({ ran: `Requested: ${action}` }),
		ClickedDetailState: ($, { state }) => $.evolve({ state }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Detail",
			children: [
				Toaster(h, {
					children: [
						h.div.attrs(sx(gallery.row)).children(
							...[
								["normal", "Normal"],
								["duplicate", "A duplicate"],
								["trashed", "In the trash"],
								["loading", "Loading"],
							].map(([state, label]) =>
								h.button
									.key(state!)
									.attrs({ type: "button", "aria-pressed": `${model.state === state}` })
									.on("click", DetailSectionMessage.ClickedDetailState({ state: state! }))
									.children(label!),
							),
							model.ran !== "" && h.span.attrs(sx(gallery.note)).children(model.ran),
						),
						Detail(h, {
							props: {
								agentId: "gallery-detail",
								record: model.state === "duplicate" ? { ...model.item, locked: "This is a duplicate of ENG-2" } : model.item,
								fields: properties,
								titleEditable: true,
								trail: ["Engineering", model.item.prefix ?? ""],
								banner:
									model.state === "duplicate"
										? { tone: "warning", text: "This is a duplicate of ENG-2. Its properties follow ENG-2." }
										: model.state === "trashed"
											? {
													tone: "danger",
													text: "This issue is in the trash and will be deleted in 30 days.",
													action: { id: "restore", label: "Restore" },
												}
											: null,
								readOnly: model.state === "trashed" ? "This issue is in the trash." : undefined,
								loading: model.state === "loading",
								actions: [
									{ id: "archive", label: "Archive" },
									{ id: "delete", label: "Delete", tone: "danger", consequential: true },
								],
								outcomes: model.outcomes,
							},
							slots: {
								body: h.p
									.attrs(sx(styles.body))
									.children(
										"Exporting a view with more than 1,000 rows leaves out the last one. It happens for every format, so the bug is in the paging, not the writer.",
									),
								footer: h.div
									.attrs(sx(styles.footer))
									.children(
										h.span.children("Dana from Northwind Foods reported the issue · 2 days ago"),
										h.span.children("Scout added the labels Bug and Performance, for Maya · yesterday"),
									),
							},
							onEmit: only({
								RequestedEdit: (e) => DetailSectionMessage.RequestedEditDetail(e),
								RequestedAction: (e) => DetailSectionMessage.RequestedActionDetail(e),
							}),
						}),
					],
				}),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
