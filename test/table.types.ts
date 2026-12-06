import { type Component, type View, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expectTypeOf } from "vitest"
import { Table } from "../src/Table.ts"
import { SettingsSection } from "../src/Settings.ts"

type Message = { readonly _tag: "Opened" }
type Row = { readonly id: string; readonly name: string; readonly members: number }
type CellService = { readonly _tag: "CellService" }

declare const h: Html.H<Message>
declare const rows: ReadonlyArray<Row>
declare const action: View.Content<Message, CellService>

const text = Table(h, {
	rows,
	rowKey: (row) => row.id,
	columns: [
		{ key: "name", heading: "Name", rowHeader: true, cell: (row) => row.name },
		{ key: "members", heading: "Members", numeric: true, cell: (row) => String(row.members) },
	],
	empty: "No groups",
})
expectTypeOf<View.Requirements<typeof text>>().toEqualTypeOf<never>()

const interactive = h.div.children(Table(h, {
	rows,
	rowKey: (row) => row.id,
	columns: [
		{ key: "name", heading: "Name", cell: (row) => row.name },
		{ key: "action", heading: "Action", cell: () => action },
	],
	empty: "No groups",
}))
expectTypeOf<View.Requirements<typeof interactive>>().toEqualTypeOf<CellService>()

const Events = UiSchema.TaggedEnum({ Opened: {} })

const Groups = Html.component({
	name: "TableTypeFixture",
	props: Schema.Struct({ show: Schema.Boolean }),
	model: Schema.Struct({}),
	message: Events,
}).make({
	init: () => ({}),
	update: { Opened: ($) => $.model },
	view: (h) => SettingsSection(h, {
		title: "Groups",
		children: [
			h.div.children(h.props.show
				? [
					Table(h, {
						rows,
						rowKey: (row) => row.id,
						columns: [{ key: "name", heading: "Name", cell: (row) => row.name }],
						empty: "No groups",
					}),
					h.button.on("click", Events.Opened()).children("New group"),
				]
				: h.p.children("Groups are unavailable")),
		],
	}),
})
expectTypeOf<Component.Requirements<typeof Groups>>().toEqualTypeOf<never>()
