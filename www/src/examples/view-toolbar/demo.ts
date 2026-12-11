import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { markView, SavedView, View, ViewMark, viewOf } from "../../../../src/domain/Record.ts"
import { Board } from "../../../../src/Board.ts"
import { filterItems, ViewToolbar } from "../../../../src/Filter.ts"
import { RecordList } from "../../../../src/RecordList.ts"
import { Item, Value } from "../../../../src/Property.ts"
import { DataGrid } from "../../../../src/DataGrid.ts"
import { sx } from "../../../../src/Sx.ts"
import { applyEdit, issueFields, issues } from "../_shared/issues.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

// One View in the model, passed to the toolbar and to the record view under it. Every record view
// takes the same `records`, `fields` and `view`, so switching the layout is swapping the component.

const savedViews: ReadonlyArray<SavedView> = [
	{ id: "triage", label: "Triage", shared: true, icon: "inbox", view: viewOf({ groupBy: "status", sort: [{ key: "priority", direction: "asc" }] }, "list") },
	{ id: "board", label: "By status", shared: true, icon: "board", tone: "blue", view: viewOf({ groupBy: "status", hidden: ["customer", "impact"] }, "board") },
	{
		id: "customers",
		label: "Customer asks",
		icon: "star",
		tone: "orange",
		view: viewOf(
			{
				filter: { match: "all", conditions: [{ key: "customer", op: "isNotEmpty", value: null }] },
				sort: [{ key: "impact", direction: "desc" }],
			},
			"table",
		),
	},
]

const styles = stylex.create({
	stack: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.lg },
	frame: { blockSize: 420, inlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({
	RequestedEditIssue: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedIssueView: { view: View },
	SelectedSavedView: { view: Schema.String },
	RequestedSaveIssueView: { view: Schema.NullOr(Schema.String), label: Schema.String, config: View },
	RequestedRenameIssueView: { view: Schema.String, label: Schema.String },
	RequestedShareIssueView: { view: Schema.String, shared: Schema.Boolean },
	RequestedMarkIssueView: { view: Schema.String, mark: ViewMark },
	RequestedDeleteIssueView: { view: Schema.String },
})

export const IssueViews = Html.component({
	name: "IssueViews",
	model: Schema.Struct({
		records: Schema.Array(Item),
		outcomes: Schema.Array(Outcome),
		views: Schema.Array(SavedView),
		active: Schema.NullOr(Schema.String),
		view: View,
	}),
	message: Message,
}).make({
	init: () => ({ records: issues, outcomes: [], views: savedViews, active: "triage", view: savedViews[0]!.view }),
	update: {
		RequestedEditIssue: ($, { request, item, key, value }) =>
			$.evolve({
				records: (records) => records.map((r) => (r.id === item ? applyEdit(r, key, value) : r)),
				outcomes: (o) => [...o.slice(-10), { _tag: "Accepted", request }],
			}),
		// the toolbar and the view under it both ask for changes the same way: the whole next view
		RequestedIssueView: ($, { view }) => $.evolve({ view }),
		SelectedSavedView: ($, { view }) =>
			$.evolve({ active: view, view: $.model.views.find((v) => v.id === view)?.view ?? $.model.view }),
		RequestedSaveIssueView: ($, { view, label, config }) => {
			if (view !== null) return $.evolve({ views: (all) => all.map((v) => (v.id === view ? { ...v, view: config } : v)) })
			const id = `view-${$.model.views.length + 1}`
			return $.evolve({ views: (all) => [...all, { id, label, view: config }], active: id, view: config })
		},
		RequestedRenameIssueView: ($, { view, label }) =>
			$.evolve({ views: (all) => all.map((v) => (v.id === view ? { ...v, label } : v)) }),
		RequestedShareIssueView: ($, { view, shared }) =>
			$.evolve({ views: (all) => all.map((v) => (v.id === view ? { ...v, shared } : v)) }),
		RequestedMarkIssueView: ($, { view, mark }) =>
			$.evolve({ views: (all) => all.map((v) => (v.id === view ? markView(v, mark) : v)) }),
		// deleting the view on screen moves to the first one left
		RequestedDeleteIssueView: ($, { view }) => {
			const views = $.model.views.filter((v) => v.id !== view)
			const next = $.model.active === view ? (views[0] ?? null) : undefined
			return $.evolve({
				views,
				...(next === undefined ? {} : { active: next?.id ?? null, view: next?.view ?? $.model.view }),
			})
		},
	},
	view: (h, { records, outcomes, views, active, view }) => {
		const props = { label: "Issues", records, fields: issueFields, view, outcomes }
		const shared = {
			RequestedEdit: (edit: { request: string; item: string; key: string; value: Value }) => Message.RequestedEditIssue(edit),
			RequestedNewChoice: () => undefined,
			RequestedColumnVisibility: () => undefined,
			RequestedView: ({ view }: { view: View }) => Message.RequestedIssueView({ view }),
			RequestedOpen: () => undefined,
			RequestedAction: () => undefined,
			RequestedCreate: () => undefined,
			RequestedReorder: () => undefined,
			Selected: () => undefined,
			// every record is already here
			RequestedMore: () => undefined,
		}
		return h.div.attrs(sx(styles.stack)).children(
			ViewToolbar(h, {
				props: {
					label: "Issues",
					fields: issueFields,
					view,
					views,
					active,
					layouts: ["list", "board", "table"],
					count: { shown: filterItems(records, view.filter, issueFields).length, total: records.length },
					can: ["shareViews"],
				},
				onEmit: only({
					RequestedView: ({ view }) => Message.RequestedIssueView({ view }),
					RequestedSelectView: ({ view }) => Message.SelectedSavedView({ view }),
					RequestedSaveView: ({ view, label, config }) => Message.RequestedSaveIssueView({ view, label, config }),
					RequestedDeleteView: ({ view }) => Message.RequestedDeleteIssueView({ view }),
					RequestedRenameView: ({ view, label }) => Message.RequestedRenameIssueView({ view, label }),
					RequestedShareView: ({ view, shared }) => Message.RequestedShareIssueView({ view, shared }),
					RequestedMarkView: ({ view, mark }) => Message.RequestedMarkIssueView({ view, mark }),
				}),
			}),
			h.div.attrs(sx(styles.frame)).children(
				view.layout === "board"
					? Board(h, { key: "board", props, onEmit: shared })
					: view.layout === "table"
						? DataGrid(h, {
								key: "table",
								props: { ...props, title: { label: "Issue", width: 300 }, resizable: true },
								onEmit: only({
									...shared,
								}),
							})
						: RecordList(h, {
								key: "list",
								props: {
									...props,
									columns: [
										{ key: "priority", at: "start", iconOnly: true },
										{ key: "status", at: "start", iconOnly: true },
										{ key: "labels" },
										{ key: "impact" },
										{ key: "due" },
										{ key: "assignee", iconOnly: true },
									],
								},
								onEmit: shared,
							}),
			),
		)
	},
})

export const example = {
	title: "Saved views",
	description:
		"Switch views as tabs. Change the filter, sort or grouping and Save or Reset; rename, duplicate, mark, share or delete a view from its menu.",
	stage: "fill",
	uses: "board record-list data-grid",
}
