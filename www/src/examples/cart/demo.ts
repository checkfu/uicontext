import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Cart, CartLine } from "../../../../src/Cart.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 26rem)" },
})

const art = (fill: string, shape: string) =>
	`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" fill="#f1ece4"/>${shape.replaceAll("FILL", fill)}</svg>`)}`

// a homeware shop's bag
export const lines: ReadonlyArray<CartLine> = [
	{ id: "mug", name: "Harbor stoneware mug", detail: "Oat · 350 ml", quantity: 2, unitPrice: 1800, image: art("#c9a27c", `<path d="M34 40h52v46a14 14 0 0 1-14 14H48a14 14 0 0 1-14-14z" fill="FILL"/><path d="M86 52h8a10 10 0 0 1 0 20h-8" stroke="FILL" stroke-width="7" fill="none"/>`), href: "#mug" },
	{ id: "throw", name: "Birchwood wool throw", detail: "Moss", quantity: 1, unitPrice: 8900, compareAt: 11000, image: art("#5f7f6a", `<rect x="22" y="30" width="84" height="68" rx="8" fill="FILL"/><path d="M22 50h84M22 70h84" stroke="#fff" stroke-opacity=".3" stroke-width="4"/>`), href: "#throw", stock: 3 },
	{ id: "candle", name: "Cedar and fig candle", detail: "200 g", quantity: 1, unitPrice: 2400, image: art("#d9c27a", `<rect x="40" y="46" width="48" height="56" rx="6" fill="FILL"/><path d="M64 46v-10" stroke="#333" stroke-width="3"/><path d="M64 22c5 6 5 10 0 13-5-3-5-7 0-13z" fill="#f2a600"/>`), href: "#candle", stock: 1 },
]

const codes: Record<string, number> = { SPRING15: 0.15 }

const Message = UiSchema.TaggedEnum({
	Quantity: { id: Schema.String, quantity: Schema.Number },
	Removed: { id: Schema.String },
	Restored: { line: CartLine, index: Schema.Number },
	Promo: { code: Schema.String },
	DroppedPromo: {},
	Checkout: {},
})

export const HomewareCart = Html.component({
	name: "HomewareCart",
	model: Schema.Struct({ lines: Schema.Array(CartLine), code: Schema.NullOr(Schema.String), error: Schema.NullOr(Schema.String), busy: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ lines, code: null, error: null, busy: false }),
	update: {
		Quantity: ($, { id, quantity }) => $.evolve({ lines: $.model.lines.map((l) => (l.id === id ? { ...l, quantity } : l)) }),
		Removed: ($, { id }) => $.evolve({ lines: $.model.lines.filter((l) => l.id !== id) }),
		Restored: ($, { line, index }) => $.evolve({ lines: [...$.model.lines.slice(0, index), line, ...$.model.lines.slice(index)] }),
		Promo: ($, { code }) => (codes[code] === undefined ? $.evolve({ error: `${code} isn't a code we know. Try SPRING15.` }) : $.evolve({ code, error: null })),
		DroppedPromo: ($) => $.evolve({ code: null }),
		Checkout: ($) => $.evolve({ busy: true }),
	},
	view: (h, model) => {
		const subtotal = model.lines.reduce((n, l) => n + l.unitPrice * l.quantity, 0)
		const rate = model.code === null ? undefined : codes[model.code]
		return h.div.attrs(sx(styles.wrap)).children(
			Cart(h, {
				key: "cart",
				props: {
					lines: model.lines,
					currency: "USD",
					locale: "en-US",
					shipping: 695,
					freeShippingAt: 15000,
					browseHref: "#shop",
					busy: model.busy,
					...(rate === undefined || model.code === null ? {} : { discount: { label: model.code, amount: Math.round(subtotal * rate) } }),
					...(model.error === null ? {} : { promoError: model.error }),
				},
				onEmit: {
					RequestedQuantity: ({ id, quantity }) => Message.Quantity({ id, quantity }),
					RequestedRemove: ({ id }) => Message.Removed({ id }),
					RequestedRestore: ({ line, index }) => Message.Restored({ line, index }),
					RequestedPromo: ({ code }) => Message.Promo({ code }),
					RequestedRemovePromo: () => Message.DroppedPromo(),
					RequestedCheckout: () => Message.Checkout(),
				},
			}),
		)
	},
})

export const example = { title: "A shop's bag", description: "Step or type a quantity; the throw stops at its stock. Remove leaves an Undo. Try the code SPRING15, then another, and watch free shipping come and go." }
