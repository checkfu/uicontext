import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeSource } from "../../../../locale/key.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { NumberInput } from "../../../../native/NumberInput.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { count, FREE_SHIPPING, itemCount, lineTotal, money, subtotalOf, totalsOf, variantLabel } from "../../domain/Shop.ts"
import type { CartEdit, CartLine } from "../../domain/Store.ts"
import { GetCart } from "../../queries/GetCart.ts"
import { StoreRoute } from "../../routes.ts"
import { Price, Tile } from "./Bits.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { EditCart, SetPromo } from "../../writes.ts"

// The bag on a phone: each line with its quantity and Remove, the subtotal, how far it is from free
// shipping, and Checkout. A removed line can come back from its toast.

const BagMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	ChangedQuantity: { variant: Schema.String, value: Schema.NullOr(Schema.Number) },
	CommittedQuantity: { variant: Schema.String, value: Schema.NullOr(Schema.Number) },
	PressedRemove: { variant: Schema.String },
	PressedCheckout: {},
	PressedShop: {},
	Saved: { variant: Schema.String },
	Removed: { variant: Schema.String, title: Schema.String, quantity: Schema.Number, index: Schema.Number },
	Failed: { variant: Schema.String, reason: Schema.String },
	ChangedCode: { code: Schema.String },
	PressedApply: {},
	PressedRemoveCode: {},
	SettledPromo: { applied: Schema.Boolean },
	FailedPromo: { reason: Schema.String },
})

const BagModel = Schema.Struct({
	/** a quantity being typed, by variant, until it's committed */
	drafts: Schema.Record(Schema.String, Schema.NullOr(Schema.Number)),
	error: Schema.NullOr(Schema.String),
	code: Schema.String,
	promoBusy: Schema.Boolean,
	promoError: Schema.NullOr(Schema.String),
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl * 2 },
	line: { flexDirection: "row", gap: t.space.lg, padding: t.space.xl, backgroundColor: t.color.panel },
	text: { flex: 1, minWidth: 0, gap: t.space.xs },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	controls: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: t.space.md, marginTop: t.space.sm },
	quantity: { width: 150 },
	summary: { padding: t.space.xl, gap: t.space.md },
	total: { flexDirection: "row", justifyContent: "space-between" },
	totalLabel: { ...t.type.section, color: t.color.fg },
	totalValue: { ...t.type.section, color: t.color.fg, fontVariant: ["tabular-nums"] },
	note: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	promo: { flexDirection: "row", alignItems: "flex-start", gap: t.space.sm },
	grow: { flex: 1 },
	section: { gap: t.space.xs },
	apply: { marginTop: t.space.xl + t.space.sm },
	applied: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
	code: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	saving: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
} as const))

const edit = (variant: string, e: CartEdit, done: (cartVariant: string) => BagMessage) =>
	EditCart.make({ edit: e }).pipe(Command.match({ onSuccess: () => done(variant), onFailure: (x) => BagMessage.Failed({ variant, reason: x.reason }) }))
type BagMessage = typeof BagMessage.Type

const promo = (code: string | null) =>
	SetPromo.make({ code }).pipe(Command.match({ onSuccess: () => BagMessage.SettledPromo({ applied: code !== null }), onFailure: ({ reason }) => BagMessage.FailedPromo({ reason }) }))

export const Bag = Native.component({
	name: "Bag",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: BagModel,
	message: BagMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { cart: { query: GetCart, args: () => ({}) } },
}).make({
	init: () => ({ drafts: {}, error: null, code: "", promoBusy: false, promoError: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadStore.make()),
		ChangedQuantity: ($, { variant, value }) => $.evolve({ drafts: (d) => ({ ...d, [variant]: value }) }),
		CommittedQuantity: ($, { variant, value }) => {
			const line = AsyncResult.getOrElse($.queries.cart, () => ({ lines: [], promo: null })).lines.find((l) => l.variant === variant)
			if (line === undefined || value === null) return $.evolve({ drafts: ({ [variant]: _, ...rest }) => rest })
			const quantity = Math.max(1, Math.min(line.stock, Math.round(value)))
			if (quantity === line.quantity) return $.evolve({ drafts: ({ [variant]: _, ...rest }) => rest })
			return $.evolve({ error: null }).run(edit(variant, { _tag: "Set", variant, quantity }, (v) => BagMessage.Saved({ variant: v })))
		},
		PressedRemove: ($, { variant }) => {
			const lines = AsyncResult.getOrElse($.queries.cart, () => ({ lines: [], promo: null })).lines
			const index = lines.findIndex((l) => l.variant === variant)
			const line = lines[index]
			if (line === undefined) return $.model
			return $.evolve({ error: null }).run(edit(variant, { _tag: "Remove", variant }, () => BagMessage.Removed({ variant, title: line.title, quantity: line.quantity, index })))
		},
		PressedCheckout: ($) => $.run(Router.push(StoreRoute, StoreRoute.Checkout()).pipe(Command.asNoop)),
		PressedShop: ($) => $.run(Router.replace(StoreRoute, StoreRoute.Home()).pipe(Command.asNoop)),
		Saved: ($, { variant }) => $.evolve({ drafts: ({ [variant]: _, ...rest }) => rest }),
		// the toast's Undo carries the line back to where it was: the shell reads it from the id
		Removed: ($, { variant, title, quantity, index }) =>
			$.send(ToastProvider, showToast({ id: `removed:${index}:${quantity}:${variant}`, title: `Removed ${title}`, variant: "neutral" })),
		Failed: ($, { variant, reason }) => $.evolve({ error: reason, drafts: ({ [variant]: _, ...rest }) => rest }),
		ChangedCode: ($, { code }) => $.evolve({ code, promoError: null }),
		PressedApply: ($) => {
			if ($.model.promoBusy) return $.model
			const code = $.model.code.trim()
			if (code === "") return $.evolve({ promoError: "Enter a code." })
			return $.evolve({ promoBusy: true, promoError: null }).run(promo(code))
		},
		PressedRemoveCode: ($) => ($.model.promoBusy ? $.model : $.evolve({ promoBusy: true }).run(promo(null))),
		SettledPromo: ($, { applied }) => {
			const next = $.evolve({ promoBusy: false, code: "" })
			return applied ? next.send(ToastProvider, showToast({ id: "promo", title: "Code applied", variant: "success" })) : next
		},
		FailedPromo: ($, { reason }) => $.evolve({ promoBusy: false, promoError: reason }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.cart)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.cart, { label: "Loading your bag", fill: true, retry: BagMessage.PressedRetry(), ready: () => null }))
		const cart = AsyncResult.getOrElse(h.queries.cart, () => ({ lines: [], promo: null }))
		if (cart.lines.length === 0)
			return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, {
				title: "Your bag is empty",
				hint: "Things you add show here.",
				actions: Button(h, { label: "Shop now", onPress: BagMessage.PressedShop() }),
			}))
		const subtotal = subtotalOf(cart.lines)
		const applied = cart.promo
		const discount = applied === null || applied.problem !== null ? 0 : totalsOf(cart.lines, applied, null, null).discount
		const line = (l: CartLine, last: boolean) => {
			const label = variantLabel(l)
			return h.view.key(l.variant).style(s.line).prop("testID", `bag-line-${l.variant}`).children(
				Tile(h, theme, { kind: l.kind, color: l.color }, 64),
				h.view.style(s.text).children(
					h.text.style(s.title).prop("numberOfLines", 2).children(l.title),
					label !== "" && h.text.style(s.meta).children(label),
					Price(h, theme, { min: lineTotal(l), compareAt: l.compareAt === null ? null : l.compareAt * l.quantity }),
					h.view.style(s.controls).children(
						h.view.style(s.quantity).children(NumberInput(h, {
							key: `qty-${l.variant}`,
							label: "Quantity",
							value: model.drafts[l.variant] === undefined ? l.quantity : model.drafts[l.variant]!,
							min: 1,
							max: Math.max(1, l.stock),
							onChange: (value) => BagMessage.ChangedQuantity({ variant: l.variant, value }),
							onCommit: (value) => BagMessage.CommittedQuantity({ variant: l.variant, value }),
							testID: `bag-quantity-${l.variant}`,
						})),
						Button(h, { label: "Remove", size: "sm", emphasis: "ghost", onPress: BagMessage.PressedRemove({ variant: l.variant }), testID: `bag-remove-${l.variant}` }),
					),
				),
				!last && RowSeparator(h, { inset: theme.space.xl + 64 + theme.space.lg }),
			)
		}
		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			...cart.lines.map((l, i) => line(l, i === cart.lines.length - 1)),
			h.view.key("summary").style(s.summary).children(
				h.view.style(s.total).prop("accessible", true).prop("accessibilityLabel", `Subtotal, ${count(itemCount(cart), "item")}, ${money(subtotal)}`).children(
					h.text.style(s.totalLabel).children(`Subtotal · ${count(itemCount(cart), "item")}`),
					h.text.style(s.totalValue).children(money(subtotal)),
				),
				applied === null
					? h.view.style(s.promo).children(
						h.view.style(s.grow).children(TextField(h, {
							key: "promo-code",
							label: "Discount code",
							value: model.code,
							autoCapitalize: "characters",
							returnKey: "done",
							onChange: (code) => BagMessage.ChangedCode({ code }),
							onSubmit: BagMessage.PressedApply(),
							...(model.promoError === null ? {} : { error: model.promoError }),
							testID: "bag-code",
						})),
						h.view.style(s.apply).children(Button(h, { label: "Apply", busy: model.promoBusy, busyLabel: "Applying…", onPress: BagMessage.PressedApply(), testID: "bag-apply" })),
					)
					: h.view.style(s.section).children(
						h.view.style(s.applied).children(
							h.text.style(s.grow).children(h.text.style(s.code).children(applied.code), ` · ${applied.label}`),
							Button(h, { label: "Remove", size: "sm", emphasis: "ghost", busy: model.promoBusy, onPress: BagMessage.PressedRemoveCode(), testID: "bag-remove-code" }),
						),
						applied.problem !== null && h.text.style(s.error).children(applied.problem),
					),
				discount > 0 && h.view.style(s.total).prop("accessible", true).prop("accessibilityLabel", `Discount, ${money(discount)} off`).children(
					h.text.style(s.note).children(`Discount (${applied?.code ?? ""})`),
					h.text.style(s.saving).children(`−${money(discount)}`),
				),
				h.text.style(s.note).children(subtotal >= FREE_SHIPPING ? "Free standard shipping in the US. Tax at checkout." : `${money(FREE_SHIPPING - subtotal)} more for free US shipping. Tax at checkout.`),
				model.error !== null && h.text.style(s.error).prop("role", "alert").children(model.error),
				Button(h, { label: "Check out", tone: "accent", onPress: BagMessage.PressedCheckout(), testID: "bag-checkout" }),
			),
		)
	},
})
