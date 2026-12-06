import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Tabs } from "../../../../src/Tabs.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 30rem)" },
	list: { display: "grid", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	row: { display: "flex", justifyContent: "space-between", gap: space.md, fontSize: font.sm, color: color.fg },
	due: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	empty: { margin: 0, color: color.muted, fontSize: font.sm },
})

const Filter = Schema.Literals(["open", "mine", "done", "archived"])
type Filter = typeof Filter.Type
const Message = UiSchema.TaggedEnum({ SelectedFilter: { filter: Filter } })

const tasks = [
	{ id: "1", title: "Draft the Q3 launch email", owner: "me", done: false, due: "Jul 8" },
	{ id: "2", title: "Review the pricing page copy", owner: "Lena", done: false, due: "Jul 9" },
	{ id: "3", title: "Book the customer panel room", owner: "me", done: true, due: "Jul 2" },
	{ id: "4", title: "Export last month's signups", owner: "Omar", done: true, due: "Jul 1" },
]

const shown = (filter: Filter) =>
	filter === "open" ? tasks.filter((t) => !t.done)
		: filter === "mine" ? tasks.filter((t) => t.owner === "me")
		: filter === "done" ? tasks.filter((t) => t.done)
		: []

export const TaskFilters = Html.component({
	name: "TaskFilters",
	model: Schema.Struct({ filter: Filter }),
	message: Message,
}).make({
	init: () => ({ filter: "open" }),
	update: { SelectedFilter: ($, { filter }) => $.evolve({ filter }) },
	view: (h, { filter }) =>
		h.div.attrs(sx(styles.frame)).children(
			Tabs(h, {
				label: "Tasks",
				value: filter,
				// one list stays in place and only its rows change
				panelMode: "shared",
				items: [
					{ value: "open", label: "Open", count: shown("open").length },
					{ value: "mine", label: "Mine" },
					{ value: "done", label: "Done" },
					{ value: "archived", label: "Archived", disabled: true },
				],
				onChange: (filter) => Message.SelectedFilter({ filter }),
				panel: (filter) => {
					const rows = shown(filter)
					return rows.length === 0
						? h.p.attrs(sx(styles.empty)).children("Nothing here.")
						: h.ul.attrs(sx(styles.list)).children(rows.map((task) =>
							h.li.key(task.id).attrs(sx(styles.row)).children(
								h.span.children(task.title),
								h.span.attrs(sx(styles.due)).children(task.due),
							)))
				},
			}),
		),
})

export const example = {
	title: "Filters over one list",
	description: "With `panelMode: \"shared\"` every tab drives the same panel, for views of the same data. A disabled tab stays visible.",
	order: 1,
}
