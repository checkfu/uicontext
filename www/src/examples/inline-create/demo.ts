import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import type { Property } from "../../../../src/domain/Record.ts"
import { InlineCreate } from "../../../../src/InlineCreate.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

// a trip's packing list: each item added under its bag, with who carries it
const fields: ReadonlyArray<Property> = [
	{ key: "bag", label: "Bag", kind: "select", options: [{ value: "pack", label: "Backpack" }, { value: "duffel", label: "Duffel" }] },
	{ key: "carrier", label: "Carrier", kind: "person", empty: "Anyone", options: [{ value: "noa", label: "Noa" }, { value: "sam", label: "Sam" }] },
]

const styles = stylex.create({
	page: { display: "grid", gap: space.md, maxInlineSize: 480 },
	list: { margin: 0, paddingInlineStart: space.xl },
})

const Message = UiSchema.TaggedEnum({ Created: { request: Schema.String, title: Schema.String } })

export const InlineCreateDemo = Html.component({
	name: "InlineCreateDemo",
	model: Schema.Struct({ items: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ items: ["Rain jacket", "Headlamp"] }),
	update: { Created: ($, { title }) => $.evolve({ items: (all) => [...all, title] }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.page)).children(
			h.ul.attrs(sx(styles.list)).children(...model.items.map((item, i) => h.li.key(`${i}`).children(item))),
			InlineCreate(h, {
				props: { id: "trip", label: "Add item", placeholder: "Item to pack", fields, values: { bag: "pack" } },
				onEmit: { RequestedCreate: ({ request, title }) => Message.Created({ request, title }) },
			}),
		),
})

export const example = { title: "Packing list", description: "Type an item and press Enter: the card stays open for the next one, with the same bag and carrier." }
