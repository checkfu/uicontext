import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Cart } from "../../../../src/Cart.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 26rem)" } })

export const EmptyCart = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		Cart(h, { key: "empty", props: { id: "empty-cart", lines: [], currency: "EUR", locale: "de-DE", browseHref: "#shop" } }),
	)

export const example = { title: "Empty", description: "With nothing in it, it says so and offers the way back to the shop.", order: 1 }
