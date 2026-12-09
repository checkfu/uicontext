import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import * as stylex from "@stylexjs/stylex"
import { SimilarList } from "../../../../src/SimilarList.ts"
import { sx } from "../../../../src/Sx.ts"

// a long unbroken title, a near-perfect match and a closed one, with Mark as duplicate, in a column
// as narrow as a phone's
const styles = stylex.create({ column: { inlineSize: 300 } })

const Message = UiSchema.TaggedEnum({ MarkedDuplicate: { of: Schema.String } })

export const SimilarWorstCase = (h: Html.H<typeof Message.Type>) =>
	h.div.attrs(sx(styles.column)).children(SimilarList(h, {
		items: [
			{ id: "a", key: "PLATFORM-10482", title: "TypeError: cannot read properties of undefined (reading 'lineItems.subtotalWithDiscountsApplied') in checkout", href: "#a", score: 0.97 },
			{ id: "b", key: "WEB-7", title: "Checkout total doesn't update after removing an item", href: "#b", score: 0.41, closed: true },
		],
		onMark: (of) => Message.MarkedDuplicate({ of }),
	}))

export const example = { title: "Worst case" }
