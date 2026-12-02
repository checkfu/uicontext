import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { defaultView, View } from "../../../src/domain/Record.ts"
import { Filter, FilterBar, filterItems, SavedView } from "../../../src/kit/Filter.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"
import { sampleItems, sampleProperties } from "./List.ts"
import { RecordPreview } from "./ViewToolbar.ts"

// K-FILTER over five thousand issues, filtered on the client with `filterItems`. Saved views are
// kept in the section's Model, as an app would keep them on its server; each keeps a whole View,
// so the bar is given the rest of it as `current` and a save asks for that view with this filter.

const FilterSectionMessage = UiSchema.TaggedEnum({
	ChangedFilterSection: { filter: Filter },
	SelectedViewSection: { view: Schema.String },
	RequestedSaveViewSection: {
		view: Schema.NullOr(Schema.String),
		label: Schema.String,
		config: View,
		request: Schema.optional(Schema.String),
	},
	RequestedDeleteViewSection: { view: Schema.String },
	ClickedLockViews: {},
})

const items = sampleItems(5000)

const initialViews: ReadonlyArray<SavedView> = [
	{ id: "all", label: "All issues", view: defaultView("list"), shared: true },
	{
		id: "urgent-bugs",
		label: "Urgent bugs",
		view: defaultView("list", {
			filter: {
				conditions: [
					{ key: "priority", op: "is", value: ["urgent"] },
					{ key: "labels", op: "hasAny", value: ["bug"] },
				],
				match: "all",
			},
			sort: [{ key: "due", direction: "asc" }],
		}),
		shared: true,
	},
	{
		id: "mine",
		label: "Ada's open work",
		view: defaultView("list", {
			filter: {
				conditions: [
					{ key: "assignee", op: "is", value: ["ada"] },
					{ key: "status", op: "isNot", value: ["done"] },
				],
				match: "all",
			},
			hidden: ["assignee"],
		}),
	},
]

export const FilterSection = Html.component({
	name: "FilterSection",
	model: Schema.Struct({
		views: Schema.Array(SavedView),
		view: Schema.String,
		filter: Filter,
		locked: Schema.Boolean,
		said: Schema.String,
	}),
	message: FilterSectionMessage,
}).make({
	init: () => ({ views: initialViews, view: "urgent-bugs", filter: initialViews[1]!.view.filter, locked: false, said: "" }),
	update: {
		ChangedFilterSection: ($, { filter }) => $.evolve({ filter }),
		SelectedViewSection: ($, { view }) =>
			$.evolve({ view, filter: $.model.views.find((v) => v.id === view)?.view.filter ?? $.model.filter }),
		RequestedSaveViewSection: ($, { view, label, config }) => {
			if (view !== null) {
				return $.evolve({
					views: (all) => all.map((v) => (v.id === view ? { ...v, view: config } : v)),
					said: `Saved ${label}`,
				})
			}
			const id = `v${$.model.views.length + 1}`
			return $.evolve({ views: (all) => [...all, { id, label, view: config }], view: id, said: `Created ${label}` })
		},
		RequestedDeleteViewSection: ($, { view }) => $.evolve({ views: (all) => all.filter((v) => v.id !== view) }),
		ClickedLockViews: ($) => $.evolve({ locked: (l) => !l }),
	},
	view: (h, model) => {
		const shown = filterItems(items, model.filter, sampleProperties)
		const current = model.views.find((v) => v.id === model.view)?.view
		return Section(h, {
			title: "Filter bar and saved views",
			children: [
				h.div.attrs(sx(gallery.row)).children(
					h.button
						.attrs({ type: "button" })
						.on("click", FilterSectionMessage.ClickedLockViews())
						.children(model.locked ? "Unlock views" : "Lock views"),
					model.said !== "" && h.span.attrs(sx(gallery.note)).children(model.said),
				),
				FilterBar(h, {
					props: {
						label: "Issues",
						agentId: "gallery-filter",
						properties: sampleProperties,
						filter: model.filter,
						current,
						views: model.views,
						view: model.view,
						locked: model.locked ? "Views are locked. Unlock them to change a view." : undefined,
						count: { shown: shown.length, total: items.length },
					},
					onEmit: {
						ChangedFilter: ({ filter }) => FilterSectionMessage.ChangedFilterSection({ filter }),
						SelectedView: ({ view }) => FilterSectionMessage.SelectedViewSection({ view }),
						RequestedSaveView: (e) => FilterSectionMessage.RequestedSaveViewSection(e),
						RequestedDeleteView: ({ view }) => FilterSectionMessage.RequestedDeleteViewSection({ view }),
					},
				}),
				RecordPreview(h, {
					records: shown,
					limit: 8,
					fields: sampleProperties,
					view: { ...current, filter: { conditions: [], match: "all" }, layout: "list" },
					label: "Issues",
					columns: 5,
				}),
			],
		})
	},
})
