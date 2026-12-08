import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeRead } from "../../../../locale/labels.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { inStatus, kindLabels, matchesProduct, productStatuses, statusLabel } from "../../domain/Products.ts"
import { count, money, stockOf } from "../../domain/Shop.ts"
import { type Product, ProductStatus } from "../../domain/Store.ts"
import { ListProducts } from "../../queries/ListProducts.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { StoreRoute } from "../../routes.ts"
import { SetStatus } from "../../writes.ts"
import { Tile } from "./Bits.ts"

// The merchant's products on a phone: search by title, type, tag or SKU, narrow by status, and tap
// one to edit it. A long press sets it active, draft or archived without opening it.

const ProductsMessage = UiSchema.TaggedEnum({
	TypedSearch: { q: Schema.String },
	PickedStatus: { status: Schema.String },
	PressedProduct: { id: Schema.String },
	PressedNew: {},
	LongPressedProduct: { id: Schema.String },
	ClosedStatus: {},
	PickedProductStatus: { status: ProductStatus },
	Changed: { title: Schema.String },
	Refused: {},
	PressedRetry: {},
})
type ProductsMessage = typeof ProductsMessage.Type

const ROW = 76
const statusAction = [{ name: "status", label: "Set status" }]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	measure: { flex: 1, minHeight: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	bar: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm, paddingHorizontal: t.space.md, paddingTop: t.space.md },
	grow: { flex: 1, minWidth: 0 },
	tabs: { flexGrow: 0 },
	tabRow: { gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: ROW, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	meta: { ...t.type.meta, color: t.color.muted },
	out: { color: t.color.danger },
	end: { alignItems: "flex-end", gap: t.space.xs },
	price: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	count: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	sheet: { gap: t.space.sm },
} as const))

export const AdminProductsScreen = Native.component({
	name: "AdminProductsScreen",
	props: Schema.Struct({}),
	model: Schema.Struct({ q: Schema.String, status: Schema.String, acting: Schema.NullOr(Schema.String) }),
	message: ProductsMessage,
	reads: { theme: themeSource },
	queries: { products: { query: ListProducts, args: () => ({}) } },
}).make({
	init: () => ({ q: "", status: "all", acting: null }),
	update: ($, message) => ProductsMessage.match(message, {
		TypedSearch: ({ q }) => $.evolve({ q }),
		PickedStatus: ({ status }) => $.evolve({ status }),
		PressedProduct: ({ id }) => $.run(Router.push(StoreRoute, StoreRoute.ProductEditor({ params: { id } })).pipe(Command.asNoop)),
		PressedNew: () => $.run(Router.push(StoreRoute, StoreRoute.NewProduct()).pipe(Command.asNoop)),
		LongPressedProduct: ({ id }) => $.evolve({ acting: id }),
		ClosedStatus: () => $.evolve({ acting: null }),
		PickedProductStatus: ({ status }) => {
			const product = AsyncResult.getOrElse($.queries.products, () => [] as ReadonlyArray<Product>).find((p) => p.id === $.model.acting)
			if (product === undefined) return $.evolve({ acting: null })
			const title = `${product.title}: ${statusLabel(status).label}`
			return $.evolve({ acting: null }).run(SetStatus.make({ ids: [product.id], status }).pipe(Command.match({
				onSuccess: () => ProductsMessage.Changed({ title }),
				onFailure: () => ProductsMessage.Refused(),
			}), Command.afterRefetch("3 seconds")))
		},
		Changed: ({ title }) => $.send(ToastProvider, showToast({ id: `status:${title}`, title, variant: "success" })),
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
		const acting = all.find((p) => p.id === model.acting)

		const row = (p: Product) => {
			const st = statusLabel(p.status)
			const stock = stockOf(p)
			const variants = count(p.variants.filter((v) => v.offered).length, "variant", "variants", locale)
			const left = p.status === "active" && stock === 0 ? "Sold out" : `${count(stock, "unit", "units", locale)} in stock`
			const price = Math.min(...p.variants.map((v) => v.price))
			return Pressable(h, { onPress: ProductsMessage.PressedProduct({ id: p.id }), onLongPress: ProductsMessage.LongPressedProduct({ id: p.id }), props: { pressedStyle: s.rowPressed } })
				.key(p.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", `${p.title}, ${st.label}, ${variants}, ${left}, ${money(price, locale)}`)
				.prop("accessibilityHint", "Hold to set its status")
				.prop("accessibilityActions", statusAction)
				.on("accessibilityAction", () => ProductsMessage.LongPressedProduct({ id: p.id }))
				.prop("testID", `product-${p.id}`)
				.children(
					Tile(h, theme, { kind: p.kind, color: p.colors[0] ?? null }, 44),
					h.view.style(s.text).children(
						h.text.style(s.title).prop("numberOfLines", 1).children(p.title),
						h.text.style(left === "Sold out" ? { ...s.meta, ...s.out } : s.meta).prop("numberOfLines", 1).children(`${kindLabels[p.kind]} · ${variants} · ${left}`),
					),
					h.view.style(s.end).children(Badge(h, { label: st.label, tone: st.tone, size: "sm" }), h.text.style(s.price).children(money(price, locale))),
				)
		}

		const list = () => {
			if (!AsyncResult.isSuccess(h.queries.products)) return QueryView(h, h.queries.products, { label: "Loading products", fill: true, retry: ProductsMessage.PressedRetry(), ready: () => null })
			if (rows.length === 0) {
				return EmptyState(h, all.length === 0
					? { title: "No products yet", hint: "Add one to start selling." }
					: typed !== "" ? { title: `No products match “${typed}”`, hint: "Clear the search or pick All." } : { title: "No products here", hint: "Pick All to see every product." })
			}
			const counted = h.text.key("count").style(s.count).prop("role", "status").children(count(rows.length, "product", "products", locale))
			return VirtualList(h, {
				props: { keys: rows.map((p) => p.id), itemSize: ROW },
				view: (v) => v.list(h.scroll.style(s.list).contentContainerStyle(s.content)).children(counted, ...v.items.map((index) => v.item({ element: row(rows[index]!), index }))),
			})
		}

		const tabs = [{ value: "all", label: "All" }, ...productStatuses]
		return h.view.style(s.screen).children(
			h.view.style(s.measure).children(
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
				list(),
			),
			Sheet<ProductsMessage>(h, {
				key: "status", open: acting !== undefined, title: acting?.title ?? "Product", description: "Set its status.",
				onOpenChange: (open) => (open ? undefined : ProductsMessage.ClosedStatus()),
				children: h.view.style(s.sheet).children(...productStatuses.map((st) => h.view.key(st.value).children(Button(h, {
					label: st.value === "archived" ? "Archive" : `Set ${st.label.toLowerCase()}`,
					tone: st.value === "archived" ? "danger" : "neutral",
					disabled: acting?.status === st.value,
					onPress: ProductsMessage.PickedProductStatus({ status: st.value }),
					testID: `set-${st.value}`,
				})))),
			}),
		)
	},
})
