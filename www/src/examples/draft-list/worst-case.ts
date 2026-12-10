import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { DraftList } from "../../../../src/DraftList.ts"
import { sx } from "../../../../src/Sx.ts"

// a heading with no spaces, a long body, an untitled one and one with only fields, in a column as
// narrow as a phone's
const styles = stylex.create({ column: { inlineSize: 300 } })

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Discarded: { id: Schema.String } })

export const DraftListWorstCase = (h: Html.H<typeof Message.Type>) =>
	h.div.attrs(sx(styles.column)).children(DraftList(h, {
		label: "Drafts",
		drafts: [
			{ id: "a", heading: "TypeError:cannot_read_properties_of_undefined_reading_lineItems.subtotalWithDiscountsApplied", preview: "Seen on checkout after a coupon is removed and the page is reloaded twice in a row on a slow connection, then again after signing out and back in, every time the cart had more than forty items.", meta: "3 weeks ago" },
			{ id: "b", heading: null, preview: "", meta: "just now" },
			{ id: "c", heading: "Ask finance", meta: "2h ago" },
		],
		onOpen: (id) => Message.Opened({ id }),
		onDiscard: (id) => Message.Discarded({ id }),
	}))

export const example = { title: "Worst case" }
