import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { type TransferItem, TransferList } from "../../../../src/TransferList.ts"

const styles = stylex.create({
	stack: { display: "grid", gap: space.md, inlineSize: "min(100%, 44rem)" },
	order: { margin: 0, color: color.muted, fontSize: font.sm },
})

// the order moved is the order shown: the report's columns run left to right as they were picked
const fields: ReadonlyArray<TransferItem> = [
	{ id: "id", label: "Order", disabled: true },
	{ id: "date", label: "Date" },
	{ id: "customer", label: "Customer" },
	{ id: "email", label: "Email" },
	{ id: "country", label: "Country" },
	{ id: "items", label: "Items" },
	{ id: "subtotal", label: "Subtotal" },
	{ id: "tax", label: "Tax" },
	{ id: "total", label: "Total" },
	{ id: "status", label: "Status" },
]

const Message = UiSchema.TaggedEnum({ Picked: { chosen: Schema.Array(Schema.String) } })

export const ReportColumns = Html.component({
	name: "ReportColumns",
	model: Schema.Struct({ columns: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ columns: ["id", "date", "total"] }),
	update: { Picked: ($, { chosen }) => $.evolve({ columns: chosen }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.stack)).children(
			TransferList(h, {
				props: { items: fields, chosen: model.columns, titles: ["Fields", "Columns"], searchable: false, id: "report" },
				onEmit: { RequestedChange: ({ chosen }) => Message.Picked({ chosen }) },
			}),
			h.p.attrs(sx(styles.order)).children(`Columns: ${model.columns.map((id) => fields.find((f) => f.id === id)?.label).join(" · ")}`),
		),
})

export const example = { title: "Report columns", description: "Order stays put; new columns join the end in the order moved." }
