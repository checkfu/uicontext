import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Input } from "./FormControls.ts"
import { orderTotals } from "./OrderSummary.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { currencyOf, labels, localeOf, localeSource } from "./Locale.ts"
import { cartLabels } from "./locale/en/cart.ts"

const { t } = labels(cartLabels)

// Cart: what someone is about to buy, to change before paying: a shop's bag, a ticket basket, seats
// and add-ons in a plan. Each line's quantity steps or takes a typed number, stops at what's in
// stock and says so; removing a line leaves an Undo in its place. A bar shows how far off free
// shipping is; a promo code applies, or says why not. The totals follow, then Checkout. Amounts
// are whole minor units (cents), as in OrderSummary, written in the cart's currency for the
// reader's locale. The caller keeps the lines: store what the events ask for and pass them back.
//
//   Cart(h, { props: { lines: model.cart, currency: "USD", freeShippingAt: 7500, shipping: 595 },
//     onEmit: { RequestedQuantity: ({ id, quantity }) => Msg.UpdatedQuantity({ id, quantity }), … } })

export const CartLine = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** Size, color, plan: "Oat · Large". */
	detail: Schema.optional(Schema.String),
	quantity: Schema.Number,
	/** One unit's price, in minor units (cents). */
	unitPrice: Schema.Number,
	/** The price before a sale, per unit, struck through. */
	compareAt: Schema.optional(Schema.Number),
	image: Schema.optional(Schema.String),
	/** The product's page. */
	href: Schema.optional(Schema.String),
	/** How many are left; the stepper stops there. */
	stock: Schema.optional(Schema.Number),
})
export type CartLine = typeof CartLine.Type

export const CartProps = /* @__PURE__ */ Schema.Struct({
	lines: Schema.Array(CartLine),
	/** ISO 4217: "USD", "EUR", "JPY". */
	currency: Schema.String,
	/** Shipping, in minor units, until free shipping; 0 reads "Free"; leave out while it's not known. */
	shipping: Schema.optional(Schema.Number),
	/** The subtotal, in minor units, from which shipping is free. */
	freeShippingAt: Schema.optional(Schema.Number),
	/** The promo applied, as the shop worked it out: { label: "SPRING15", amount: 1350 }. */
	discount: Schema.optional(Schema.Struct({ label: Schema.String, amount: Schema.Number })),
	/** Why the last code didn't apply: "That code has expired." */
	promoError: Schema.optional(Schema.String),
	/** A rate such as 0.0825; leave out to say tax comes at checkout. */
	taxRate: Schema.optional(Schema.Number),
	/** Where the empty cart's Continue shopping goes. */
	browseHref: Schema.optional(Schema.String),
	/** Checkout is on its way: the button waits. */
	busy: Schema.optional(Schema.Boolean),
	/** Starts the ids inside it, unique on the page; "cart" by default. */
	id: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type CartProps = typeof CartProps.Type

export const CartEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedQuantity: { id: Schema.String, quantity: Schema.Number },
	RequestedRemove: { id: Schema.String },
	/** Undo a removal: put this line back at this place. */
	RequestedRestore: { line: CartLine, index: Schema.Number },
	RequestedPromo: { code: Schema.String },
	RequestedRemovePromo: {},
	RequestedCheckout: {},
})

const Removed = /* @__PURE__ */ Schema.Struct({ line: CartLine, index: Schema.Number })

const CartMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedStep: { id: Schema.String, by: Schema.Number },
	TypedQuantity: { id: Schema.String, text: Schema.String },
	CommittedQuantity: { id: Schema.String },
	ClickedRemove: { id: Schema.String },
	ClickedUndo: { id: Schema.String },
	ClickedAddPromo: {},
	TypedPromo: { text: Schema.String },
	SubmittedPromo: {},
	ClickedRemovePromo: {},
	ClickedCheckout: {},
})

const PromoRef = /* @__PURE__ */ Html.ref("Cart.promo", "input")
const UndoRef = /* @__PURE__ */ Html.ref("Cart.undo", "button")
const silent = () => Component.noop

const money = (currency: string, locale?: string) => {
	const format = new Intl.NumberFormat(locale, { style: "currency", currency })
	const digits = format.resolvedOptions().maximumFractionDigits ?? 2
	return (minor: number) => format.format(minor / 10 ** digits)
}

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, minInlineSize: 0, fontSize: font.sm, color: color.fg },
	head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	muted: { color: color.muted, fontSize: font.xs },
	meter: { display: "grid", gap: space.xs },
	meterTrack: { blockSize: 6, borderRadius: corner.pill, backgroundColor: color.hover, overflow: "hidden" },
	meterFill: {
		blockSize: "100%",
		backgroundColor: { default: color.accent, ":is([data-done])": color.success },
		transformOrigin: { default: "left", ":dir(rtl)": "right" },
		transitionProperty: "transform",
		transitionDuration: motion.slow,
		transitionTimingFunction: motion.easeOut,
	},
	fill: (f: number) => ({ transform: `scaleX(${f})` }),
	lines: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	line: {
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr) auto",
		gridTemplateAreas: '"pic name total" "pic qty qty"',
		columnGap: space.md,
		rowGap: space.sm,
		alignItems: "center",
		paddingBlock: space.md,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	pic: { gridArea: "pic", alignSelf: "start", inlineSize: 64, blockSize: 64, borderRadius: corner.control, objectFit: "cover", backgroundColor: color.hover },
	name: { gridArea: "name", display: "grid", gap: space.xxs, minInlineSize: 0 },
	nameText: { display: "inline-flex", alignItems: "center", justifySelf: "start", minBlockSize: { default: null, "@media (pointer: coarse)": 44 }, fontWeight: weight.medium, color: color.fg, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, overflowWrap: "anywhere" },
	total: { gridArea: "total", alignSelf: "start", display: "grid", justifyItems: "end", fontVariantNumeric: "tabular-nums", fontWeight: weight.medium },
	was: { color: color.muted, fontSize: font.xs, textDecoration: "line-through", fontWeight: weight.regular },
	qtyRow: { gridArea: "qty", display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
	stepper: { display: "inline-flex", alignItems: "center", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.controlLine, borderRadius: corner.control },
	step: {
		display: "grid",
		placeItems: "center",
		inlineSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.fg, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	count: {
		inlineSize: { default: "3ch", "@media (pointer: coarse)": 44 },
		blockSize: { default: null, "@media (pointer: coarse)": 44 },
		paddingInline: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		fontVariantNumeric: "tabular-nums",
		textAlign: "center",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		borderRadius: corner.tag,
	},
	note: { fontSize: font.xs, color: color.warning },
	link: {
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: "transparent",
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		textDecoration: { default: "underline", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "none" } },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	gone: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm, paddingBlock: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, color: color.muted },
	promo: { display: "grid", justifyItems: "start", gap: space.xs },
	promoRow: { display: "flex", gap: space.sm, justifySelf: "stretch" },
	grow: { flexGrow: 1, minInlineSize: 0 },
	applied: { display: "inline-flex", alignItems: "center", gap: space.xs, justifySelf: "start", paddingInlineStart: space.sm, borderRadius: corner.pill, backgroundColor: color.hover, fontSize: font.xs, fontWeight: weight.medium },
	error: { margin: 0, fontSize: font.xs, color: color.danger },
	sums: { display: "grid", gridTemplateColumns: "1fr auto", rowGap: space.xs, columnGap: space.md, margin: 0 },
	dt: { color: color.muted },
	dd: { margin: 0, textAlign: "end", fontVariantNumeric: "tabular-nums" },
	totalRow: { paddingBlockStart: space.sm, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, fontSize: font.base, fontWeight: weight.semibold, color: color.fg },
	button: {
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		textDecoration: "none",
		display: "inline-grid",
		placeItems: "center",
	},
	primary: { borderColor: "transparent", backgroundColor: { default: color.accent, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent }, ":disabled": color.hover }, color: { default: color.accentFg, ":disabled": color.muted } },
	empty: { display: "grid", justifyItems: "center", gap: space.md, paddingBlock: space.xxl, textAlign: "center", color: color.muted },
})

const icon = <M>(h: Html.H<M>, d: string) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round" }),
	)

const capOf = (line: CartLine) => Math.max(1, Math.min(99, line.stock ?? 99))

/** A cart to change before paying: quantities, removals with Undo, a promo code, free shipping and the totals. */
export const Cart = /* @__PURE__ */ Html.component({
	name: "Cart",
	props: CartProps,
	model: Schema.Struct({
		drafts: Schema.Record(Schema.String, Schema.String),
		removed: Schema.Array(Removed),
		promoOpen: Schema.Boolean,
		promo: Schema.String,
	}),
	message: CartMessage,
	events: CartEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ drafts: {}, removed: [], promoOpen: false, promo: "" }),
	update: {
		ClickedStep: ($, { id, by }) => {
			const line = $.props.lines.find((l) => l.id === id)
			if (line === undefined) return $.model
			const quantity = Math.min(capOf(line), Math.max(1, line.quantity + by))
			return quantity === line.quantity ? $.model : $.emit(CartEvents.RequestedQuantity({ id, quantity }))
		},
		TypedQuantity: ($, { id, text }) => $.evolve({ drafts: { ...$.model.drafts, [id]: text.replace(/[^\d]/g, "").slice(0, 2) } }),
		CommittedQuantity: ($, { id }) => {
			const line = $.props.lines.find((l) => l.id === id)
			const text = $.model.drafts[id]
			const drafts = Object.fromEntries(Object.entries($.model.drafts).filter(([k]) => k !== id))
			if (line === undefined || text === undefined) return $.evolve({ drafts })
			const typed = Number(text)
			// an empty box or 0 keeps the line; Remove is the way to drop it
			const quantity = text === "" || typed === 0 ? line.quantity : Math.min(capOf(line), typed)
			const next = $.evolve({ drafts })
			return quantity === line.quantity ? next : next.emit(CartEvents.RequestedQuantity({ id, quantity }))
		},
		ClickedRemove: ($, { id }) => {
			const index = $.props.lines.findIndex((l) => l.id === id)
			if (index === -1) return $.model
			return $.evolve({ removed: [...$.model.removed.filter((r) => r.line.id !== id), { line: $.props.lines[index]!, index }] })
				.emit(CartEvents.RequestedRemove({ id }))
				.run(HtmlCommand.focus(UndoRef.at(id), silent))
		},
		ClickedUndo: ($, { id }) => {
			const gone = $.model.removed.find((r) => r.line.id === id)
			if (gone === undefined) return $.model
			return $.evolve({ removed: $.model.removed.filter((r) => r.line.id !== id) }).emit(CartEvents.RequestedRestore(gone))
		},
		ClickedAddPromo: ($) => $.evolve({ promoOpen: true }).run(HtmlCommand.focus(PromoRef, silent)),
		TypedPromo: ($, { text }) => $.evolve({ promo: text }),
		SubmittedPromo: ($) => {
			const code = $.model.promo.trim().toUpperCase()
			return code === "" ? $.model : $.evolve({ promo: "" }).emit(CartEvents.RequestedPromo({ code }))
		},
		ClickedRemovePromo: ($) => $.emit(CartEvents.RequestedRemovePromo()),
		ClickedCheckout: ($) => ($.props.lines.length === 0 || $.props.busy === true ? $.model : $.emit(CartEvents.RequestedCheckout())),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "cart"
		const write = money(currencyOf(h, props.currency), localeOf(h, props.locale))
		const present = new Set(props.lines.map((l) => l.id))
		// a removed line shows until it's back in the cart
		const removed = model.removed.filter((r) => !present.has(r.line.id))
		const goods = props.lines.reduce((n, l) => n + l.unitPrice * l.quantity, 0) - (props.discount?.amount ?? 0)
		const free = props.freeShippingAt !== undefined && goods >= props.freeShippingAt
		const totals = orderTotals({
			lines: props.lines.map((l) => ({ id: l.id, name: l.name, quantity: l.quantity, unitPrice: l.unitPrice })),
			...(props.discount === undefined ? {} : { discount: props.discount }),
			...(props.shipping === undefined ? {} : { shipping: free ? 0 : props.shipping }),
			...(props.taxRate === undefined ? {} : { taxRate: props.taxRate }),
		})
		const toFree = props.freeShippingAt === undefined ? null : Math.max(0, props.freeShippingAt - (totals.subtotal - totals.discount))
		const rows: Array<{ readonly key: string; readonly at: number; readonly kind: "line" | "gone"; readonly line: CartLine }> = [
			...props.lines.map((line, i) => ({ key: line.id, at: i, kind: "line" as const, line })),
			...removed.map((r) => ({ key: `gone-${r.line.id}`, at: r.index - 0.5, kind: "gone" as const, line: r.line })),
		].sort((a, b) => a.at - b.at)

		if (props.lines.length === 0 && removed.length === 0) {
			return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
				h.h2.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(t(h, "cart.cart")),
				h.div.attrs(sx(styles.empty)).children(
					h.p.children(t(h, "cart.yourCartIsEmpty")),
					props.browseHref === undefined ? null : h.a.attrs({ href: props.browseHref, ...sx(styles.button) }).children(t(h, "cart.continueShopping")),
				),
			)
		}
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h2.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(t(h, "cart.cart")),
				h.span.attrs({ "aria-live": "polite", ...sx(styles.muted) }).children(totals.items === 1 ? t(h, "cart.item") : t(h, "cart.itemsItems", { items: totals.items })),
			),
			toFree === null || props.lines.length === 0
				? null
				: h.div.attrs(sx(styles.meter)).children(
					h.span.attrs({ "aria-live": "polite" }).children(toFree === 0 ? t(h, "cart.shippingIsFree") : t(h, "cart.addWriteMoreFor", { write: write(toFree) })),
					h.div.attrs({ "aria-hidden": "true", ...sx(styles.meterTrack) }).children(
						h.div.attrs({ ...(toFree === 0 ? { "data-done": "" } : {}), ...sx(styles.meterFill, styles.fill(Math.min(1, 1 - toFree / props.freeShippingAt!))) }),
					),
				),
			h.ul.attrs({ "aria-label": t(h, "cart.items"), ...sx(styles.lines) }).children(
				rows.map((row) => {
					const line = row.line
					if (row.kind === "gone") {
						return h.li.key(row.key).attrs(sx(styles.gone)).children(
							h.span.children(t(h, "cart.removedName", { name: line.name })),
							h.button.ref(UndoRef.at(line.id)).attrs({ type: "button", ...sx(styles.link) }).on("click", CartMessage.ClickedUndo({ id: line.id })).children(t(h, "cart.undo")),
						)
					}
					const cap = capOf(line)
					const draft = model.drafts[line.id]
					const nameId = `${base}-${line.id}-name`
					return h.li.key(row.key).attrs(sx(styles.line)).children(
						line.image === undefined
							? h.span.attrs({ "aria-hidden": "true", ...sx(styles.pic) })
							: h.img.attrs({ src: line.image, alt: "", width: "64", height: "64", loading: "lazy", ...sx(styles.pic) }),
						h.div.attrs(sx(styles.name)).children(
							line.href === undefined
								? h.span.attrs({ id: nameId, ...sx(styles.nameText) }).children(line.name)
								: h.a.attrs({ id: nameId, href: line.href, ...sx(styles.nameText) }).children(line.name),
							line.detail === undefined ? null : h.span.attrs(sx(styles.muted)).children(line.detail),
							line.quantity > 1 ? h.span.attrs(sx(styles.muted)).children(t(h, "cart.writeEach", { write: write(line.unitPrice) })) : null,
						),
						h.div.attrs(sx(styles.total)).children(
							h.span.children(write(line.unitPrice * line.quantity)),
							line.compareAt === undefined || line.compareAt <= line.unitPrice ? null : h.del.attrs(sx(styles.was)).children(write(line.compareAt * line.quantity)),
						),
						h.div.attrs(sx(styles.qtyRow)).children(
							h.div.attrs({ role: "group", "aria-label": t(h, "cart.quantityOfName", { name: line.name }), ...sx(styles.stepper) }).children(
								h.button.attrs({ type: "button", "aria-label": t(h, "cart.oneFewer"), ...sx(styles.step) }).disabled(line.quantity <= 1).on("click", CartMessage.ClickedStep({ id: line.id, by: -1 })).children(icon(h, "M4 8h8")),
								h.input
									.attrs({ type: "text", inputmode: "numeric", "aria-label": t(h, "cart.quantity"), autocomplete: "off", ...sx(styles.count) })
									.value(draft ?? String(line.quantity))
									.on("input", ({ value }) => CartMessage.TypedQuantity({ id: line.id, text: value }))
									.on("change", CartMessage.CommittedQuantity({ id: line.id }))
									.on("keydown", ({ key }) =>
										key === "ArrowUp" ? CartMessage.ClickedStep({ id: line.id, by: 1 })
										: key === "ArrowDown" ? CartMessage.ClickedStep({ id: line.id, by: -1 })
										: undefined, { preventDefault: true }),
								h.button.attrs({ type: "button", "aria-label": t(h, "cart.oneMore"), ...sx(styles.step) }).disabled(line.quantity >= cap).on("click", CartMessage.ClickedStep({ id: line.id, by: 1 })).children(icon(h, "M4 8h8M8 4v8")),
							),
							line.stock !== undefined && line.quantity >= line.stock ? h.span.attrs(sx(styles.note)).children(line.stock === 1 ? t(h, "cart.onlyLeft") : t(h, "cart.onlyStockLeft", { stock: line.stock })) : null,
							h.button.attrs({ type: "button", "aria-describedby": nameId, ...sx(styles.link) }).on("click", CartMessage.ClickedRemove({ id: line.id })).children(t(h, "cart.remove")),
						),
					)
				}),
			),
			props.lines.length === 0
				? null
				: h.div.attrs(sx(styles.promo)).children(
					props.discount !== undefined
						? h.span.attrs(sx(styles.applied)).children(
							t(h, "cart.codeLabel", { label: props.discount.label }),
							h.button.attrs({ type: "button", "aria-label": t(h, "cart.removeCodeLabel", { label: props.discount.label }), ...sx(styles.step) }).on("click", CartMessage.ClickedRemovePromo()).children(icon(h, "M4.5 4.5l7 7M11.5 4.5l-7 7")),
						)
						: model.promoOpen || props.promoError !== undefined
						? h.form.attrs({ "aria-label": t(h, "cart.promoCode"), novalidate: "", ...sx(styles.promoRow) }).on("submit", CartMessage.SubmittedPromo(), { preventDefault: true }).children(
							Input(h, { invalid: props.promoError !== undefined, style: styles.grow })
								.ref(PromoRef)
								.attrs({ type: "text", "aria-label": t(h, "cart.promoCode"), placeholder: t(h, "cart.promoCode"), autocomplete: "off", autocapitalize: "characters", "aria-describedby": props.promoError === undefined ? undefined : `${base}-promo-error` })
								.value(model.promo)
								.on("input", ({ value }) => CartMessage.TypedPromo({ text: value })),
							h.button.attrs({ type: "submit", ...sx(styles.button) }).children(t(h, "cart.apply")),
						)
						: h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", CartMessage.ClickedAddPromo()).children(t(h, "cart.addAPromoCode")),
					props.promoError === undefined || props.discount !== undefined ? null : h.p.attrs({ id: `${base}-promo-error`, role: "alert", ...sx(styles.error) }).children(props.promoError),
				),
			props.lines.length === 0
				? null
				: h.dl.attrs(sx(styles.sums)).children(
					h.dt.attrs(sx(styles.dt)).children(t(h, "cart.subtotal")),
					h.dd.attrs(sx(styles.dd)).children(write(totals.subtotal)),
					totals.discount === 0 ? null : h.dt.attrs(sx(styles.dt)).children(t(h, "cart.discountLabel", { label: props.discount!.label })),
					totals.discount === 0 ? null : h.dd.attrs(sx(styles.dd)).children(`−${write(totals.discount)}`),
					h.dt.attrs(sx(styles.dt)).children(t(h, "cart.shipping")),
					h.dd.attrs(sx(styles.dd)).children(totals.shipping === null ? t(h, "cart.atCheckout") : (totals.shipping === 0 ? t(h, "cart.free") : write(totals.shipping))),
					props.taxRate === undefined ? null : h.dt.attrs(sx(styles.dt)).children(t(h, "cart.tax")),
					props.taxRate === undefined ? null : h.dd.attrs(sx(styles.dd)).children(write(totals.tax)),
					h.dt.attrs(sx(styles.dt, styles.totalRow)).children(t(h, "cart.total")),
					h.dd.attrs(sx(styles.dd, styles.totalRow)).children(write(totals.total)),
				),
			props.lines.length === 0
				? null
				: h.button
					.attrs({ type: "button", "aria-disabled": props.busy === true ? "true" : undefined, ...sx(styles.button, styles.primary) })
					.on("click", CartMessage.ClickedCheckout())
					.children(props.busy === true ? t(h, "cart.goingToCheckout") : t(h, "cart.checkout")),
			props.lines.length === 0 || props.taxRate !== undefined ? null : h.span.attrs(sx(styles.muted)).children(t(h, "cart.taxIsWorkedOut")),
		)
	},
})
