import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatNumber } from "../../../../domain/Format.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { Icon } from "../../../../native/Icon.ts"
import { a11yState } from "../../../../native/AccessibilityState.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { inStatus, kindLabels, matchesProduct, productStatuses, statusChanged, statusLabel, statusUndoId } from "../../domain/Products.ts"
import { count, money, stockOf } from "../../domain/Shop.ts"
import { type Product, ProductStatus } from "../../domain/Store.ts"
import { ListProducts } from "../../queries/ListProducts.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { StoreRoute } from "../../routes.ts"
import { SetStatus } from "../../writes.ts"
import { Tile } from "./Bits.ts"

// The merchant's products on a phone: search by title, type, tag or SKU, narrow by status, and tap
// one to edit it. A long press selects it; while any are selected a tap adds or drops one, and the
// bar sets them all active, draft or archived at once, with Undo.

const ProductsMessage = UiSchema.TaggedEnum({
	TypedSearch: { q: Schema.String },
	PickedStatus: { status: Schema.String },
	PressedProduct: { id: Schema.String },
	PressedNew: {},
	LongPressedProduct: { id: Schema.String },
	PressedSelectAll: {},
	PressedClear: {},
	PickedStatusForSelected: { status: ProductStatus },
	Changed: { id: Schema.String, title: Schema.String },
	Refused: {},
	PressedRetry: {},
})
type ProductsMessage = typeof ProductsMessage.Type

const ROW = 76
const selectAction = [{ name: "select", label: "Select" }]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	measure: { flex: 1, minHeight: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	bar: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm, paddingHorizontal: t.space.md, paddingTop: t.space.md },
	grow: { flex: 1, minWidth: 0 },
	tabs: { flexGrow: 0 },
	tabRow: { gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: ROW, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	meta: { ...t.type.meta, color: t.color.muted },
	out: { color: t.color.danger },
	end: { alignItems: "flex-end", gap: t.space.xs },
	price: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	count: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	rowSelected: { backgroundColor: t.color.selected },
	check: { width: 18, height: 18, borderRadius: 9, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	checkOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	selectBar: { gap: t.space.xs, paddingHorizontal: t.space.md, paddingBottom: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	selectRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	selectText: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.semibold, flex: 1 },
	selectAction: { flex: 1 },
} as const))

export const AdminProductsScreen = Native.component({
	name: "AdminProductsScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		q: Schema.String,
		status: Schema.String,
		/** the products a long press selected; while any are, a tap selects rather than opens */
		selected: Schema.Array(Schema.String),
		/** status changes so far, so each one's Undo is its own */
		round: Schema.Number,
	}),
	message: ProductsMessage,
	reads: { theme: themeSource },
	queries: { products: { query: ListProducts, args: () => ({}) } },
}).make({
	init: () => ({ q: "", status: "all", selected: [], round: 0 }),
	update: ($, message) => ProductsMessage.match(message, {
		TypedSearch: ({ q }) => $.evolve({ q }),
		PickedStatus: ({ status }) => $.evolve({ status, selected: [] }),
		PressedProduct: ({ id }) => {
			const { selected } = $.model
			if (selected.length > 0) return $.evolve({ selected: selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id] })
			return $.run(Router.push(StoreRoute, StoreRoute.ProductEditor({ params: { id } })).pipe(Command.asNoop))
		},
		PressedNew: () => $.run(Router.push(StoreRoute, StoreRoute.NewProduct()).pipe(Command.asNoop)),
		LongPressedProduct: ({ id }) => ($.model.selected.includes(id) ? $.model : $.evolve({ selected: [...$.model.selected, id] })),
		PressedSelectAll: () => {
			const all = AsyncResult.getOrElse($.queries.products, () => [] as ReadonlyArray<Product>)
			return $.evolve({ selected: all.filter((p) => inStatus(p, $.model.status) && matchesProduct(p, $.model.q)).map((p) => p.id) })
		},
		PressedClear: () => $.evolve({ selected: [] }),
		PickedStatusForSelected: ({ status }) => {
			const all = AsyncResult.getOrElse($.queries.products, () => [] as ReadonlyArray<Product>)
			// only the ones that change, so Undo puts back just what moved
			const moving = all.filter((p) => $.model.selected.includes(p.id) && p.status !== status)
			if (moving.length === 0) return $.evolve({ selected: [] })
			const title = statusChanged(moving.length === 1 ? moving[0]!.title : count(moving.length, "product", "products"), status)
			const id = statusUndoId($.model.round, moving)
			return $.evolve({ selected: [], round: (n) => n + 1 }).run(SetStatus.make({ ids: moving.map((p) => p.id), status }).pipe(Command.match({
				onSuccess: () => ProductsMessage.Changed({ id, title }),
				onFailure: () => ProductsMessage.Refused(),
			}), Command.afterRefetch("3 seconds")))
		},
		Changed: ({ id, title }) => $.send(ToastProvider, showToast({ id, title, variant: "success" })),
		Refused: () => $.send(ToastProvider, showToast({ id: "status-failed", title: "That product no longer exists.", variant: "danger" })),
		PressedRetry: () => $.run(ReloadStore.make()),
	}),
	view: (h, model) => {
		const s = styles(themeOf(h))
		const theme = themeOf(h)
		const locale = localeRead(h)?.locale ?? "en-US"
		const all = AsyncResult.getOrElse(h.queries.products, () => [] as ReadonlyArray<Product>)
		const searched = all.filter((p) => matchesProduct(p, model.q))
		const rows = searched.filter((p) => inStatus(p, model.status))
		const typed = model.q.trim()
		const selecting = model.selected.length > 0

		const row = (p: Product, last: boolean) => {
			const st = statusLabel(p.status)
			const stock = stockOf(p)
			const variants = count(p.variants.filter((v) => v.offered).length, "variant", "variants", locale)
			const left = p.status === "active" && stock === 0 ? "Sold out" : `${count(stock, "unit", "units", locale)} in stock`
			const price = Math.min(...p.variants.map((v) => v.price))
			const on = model.selected.includes(p.id)
			return Pressable(h, { onPress: ProductsMessage.PressedProduct({ id: p.id }), onLongPress: ProductsMessage.LongPressedProduct({ id: p.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(p.id)
				.style(on ? { ...s.row, ...s.rowSelected } : s.row)
				.prop("role", selecting ? "checkbox" : "button")
				.prop("accessibilityState", selecting ? a11yState({ checked: on }) : undefined)
				.prop("accessibilityLabel", `${p.title}, ${st.label}, ${variants}, ${left}, ${money(price, locale)}`)
				.prop("accessibilityHint", selecting ? undefined : "Hold to select")
				.prop("accessibilityActions", selecting ? undefined : selectAction)
				.on("accessibilityAction", () => ProductsMessage.LongPressedProduct({ id: p.id }))
				.prop("testID", `product-${p.id}`)
				.children(
					selecting ? h.view.style(on ? { ...s.check, ...s.checkOn } : s.check).children(on && Icon(h, "check", { size: 14, color: theme.color.accentFg })) : null,
					Tile(h, theme, { kind: p.kind, color: p.colors[0] ?? null }, 44),
					h.view.style(s.text).children(
						h.text.style(s.title).prop("numberOfLines", 1).children(p.title),
						h.text.style(left === "Sold out" ? { ...s.meta, ...s.out } : s.meta).prop("numberOfLines", 1).children(`${kindLabels[p.kind]} · ${variants} · ${left}`),
					),
					h.view.style(s.end).children(Badge(h, { label: st.label, tone: st.tone, size: "sm" }), h.text.style(s.price).children(money(price, locale))),
					// from the title's edge: the check and the picture hang in the margin
					!last && RowSeparator(h, { inset: theme.space.xl + (selecting ? 18 + theme.space.md : 0) + 44 + theme.space.md }),
				)
		}

		const page = h.props.page
		const tabs = [{ value: "all", label: "All" }, ...productStatuses]
		// the title, the search and the tabs head the list and scroll away with it
		const header = h.view.key("header").children(
			LargeTitle(h, page),
			h.view.style(s.bar).children(
				h.view.style(s.grow).children(TextField(h, {
					key: "search", label: "Search products", size: "sm", value: model.q, placeholder: "Title, type or SKU",
					onChange: (q) => ProductsMessage.TypedSearch({ q }), returnKey: "search", autoCapitalize: "none", testID: "products-search",
				})),
				Button(h, { label: "Add product", tone: "primary", size: "sm", onPress: ProductsMessage.PressedNew(), testID: "products-new" }),
			),
			h.scroll.horizontal().style(s.tabs).contentContainerStyle(s.tabRow).prop("role", "tablist").prop("accessibilityLabel", "Product status").children(
				tabs.map((t) => h.view.key(t.value).children(Chip(h, {
					label: AsyncResult.isSuccess(h.queries.products) ? `${t.label} ${searched.filter((p) => inStatus(p, t.value)).length}` : t.label,
					selected: model.status === t.value,
					onPress: ProductsMessage.PickedStatus({ status: t.value }),
					testID: `products-tab-${t.value}`,
				}))),
			),
		)
		// what shows under the header when there are no rows: loading, or nothing matches
		const none = () => !AsyncResult.isSuccess(h.queries.products)
			? QueryView(h, h.queries.products, { label: "Loading products", fill: true, retry: ProductsMessage.PressedRetry(), ready: () => null })
			: rows.length > 0 ? null : EmptyState(h, all.length === 0
				? { title: "No products yet", hint: "Add one to start selling." }
				: typed !== "" ? { title: `No products match “${typed}”`, hint: "Clear the search or pick All." } : { title: "No products here", hint: "Pick All to see every product." })
		const shown = AsyncResult.isSuccess(h.queries.products) ? rows : []
		const counted = shown.length > 0 && h.text.key("count").style(s.count).prop("role", "status").children(count(rows.length, "product", "products", locale))
		// one list whether or not anything matches, so the search keeps its focus as the rows change
		const list = () => VirtualList(h, {
			props: { keys: shown.map((p) => p.id), itemSize: ROW },
			view: (v) => v.list(h.scroll.style(s.list).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, page))).children(
				header,
				none(),
				counted,
				...v.items.map((index) => v.item({ element: row(shown[index]!, index === shown.length - 1), index })),
			),
		})

		// what a long press starts: set the selected products' status together
		const selectBar = () =>
			h.view.key("selected").style(s.selectBar).prop("role", "toolbar").prop("accessibilityLabel", "Selected products").children(
				h.view.style(s.selectRow).children(
					h.text.style(s.selectText).prop("accessibilityLiveRegion", "polite").children(`${formatNumber(model.selected.length, locale)} selected`),
					model.selected.length < rows.length ? Button(h, { label: "Select all", size: "sm", emphasis: "ghost", onPress: ProductsMessage.PressedSelectAll(), testID: "selected-all" }) : null,
					Button(h, { label: "Clear", size: "sm", emphasis: "ghost", onPress: ProductsMessage.PressedClear(), testID: "selected-clear" }),
				),
				h.view.style(s.selectRow).children(...productStatuses.map((st) => h.view.key(st.value).style(s.selectAction).children(Button(h, {
					label: st.value === "archived" ? "Archive" : `Set ${st.label.toLowerCase()}`,
					size: "sm",
					tone: st.value === "archived" ? "danger" : "neutral",
					emphasis: "outline",
					onPress: ProductsMessage.PickedStatusForSelected({ status: st.value }),
					testID: `selected-${st.value}`,
				})))),
			)

		return h.view.style(s.screen).children(
			h.view.style(s.measure).children(
				// a selection's actions stay over the list
				selecting ? selectBar() : null,
				list(),
			),
		)
	},
})
