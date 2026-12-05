import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { VariantEditor } from "../../../../src/VariantEditor.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

// a new print with no options yet: one row until sizes or papers are added, in euros
export const NewPrint = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		VariantEditor(h, {
			key: "print",
			props: {
				id: "print",
				label: "Harbor at dusk, print",
				value: { options: [], variants: [{ values: [], price: null, sku: "", stock: null, offered: true }] },
				price: 35,
				currency: "EUR",
				skuPrefix: "PRT",
				locale: "de-DE",
			},
			onEmit: { RequestedChange: () => undefined },
		}),
	)

export const example = { title: "Starting out", description: "With no options there's one row, marked until it has a price. Add options like size or color names one for you; new rows start at price.", order: 1 }
