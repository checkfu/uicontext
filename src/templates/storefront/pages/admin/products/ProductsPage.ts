import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../../Button.ts"
import { accepted, Outcome, pending, refused } from "../../../../../domain/Outcome.ts"
import { type Item, type Property, Value, View } from "../../../../../domain/Record.ts"
import { Input } from "../../../../../FormControls.ts"
import { QueryView } from "../../../../../QueryView.ts"
import { DataGrid } from "../../../../../DataGrid.ts"
import { SegmentedControl } from "../../../../../SegmentedControl.ts"
import { sx } from "../../../../../Sx.ts"
import { space } from "../../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../../AppFrame.ts"
import { admin } from "../../../components/admin.ts"
import { count, offered, priceRange, stockOf } from "../../../domain/Shop.ts"
import { CatalogTag, type Product, ProductStatus } from "../../../domain/Store.ts"
import { ListProducts } from "../../../queries/ListProducts.ts"
import { ReloadStore } from "../../../queries/ReloadStore.ts"
import { productEditorHref, SIDEBAR, StoreRoute } from "../../../routes.ts"
import { Store, StoreLive } from "../../../services/Store.ts"
import { only } from "../../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../../Locale.ts"

// `/admin/products`: every product in the data grid. Sort and resize the columns, change a status in
// place, or select several and set them active, draft or archived at once. A row opens the editor.

export const ProductsPageMessage = UiSchema.TaggedEnum({
	PickedStatus: { status: Schema.String },
	UpdatedSearch: { q: Schema.String },
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	RequestedView: { view: View },
	RequestedOpen: { item: Schema.String },
	ClickedNew: {},
	SucceededSetStatus: { request: Schema.String },
	FailedSetStatus: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

export class SetStatus extends Command.Service<SetStatus>()("store/SetStatus", {
	args: { request: Schema.String, ids: Schema.Array(Schema.String), status: ProductStatus },
	success: ProductsPageMessage,
	mode: "queue",
	invalidates: () => [CatalogTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => ({ request, ids, status }) =>
		Effect.forEach(ids, (id) => store.setProductStatus(id, status), { discard: true }).pipe(Effect.match({
			onSuccess: () => ProductsPageMessage.SucceededSetStatus({ request }),
			onFailure: () => ProductsPageMessage.FailedSetStatus({ request, reason: "That product no longer exists." }),
		}))))
}

const kinds: Record<Product["kind"], string> = { tee: "Tee", sweater: "Sweater", beanie: "Beanie", cap: "Cap", tote: "Tote", backpack: "Backpack", mug: "Mug", bottle: "Bottle", candle: "Candle", vase: "Vase" }

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "active", label: "Active", tone: "green" }, { value: "draft", label: "Draft", tone: "yellow" }, { value: "archived", label: "Archived", tone: "gray" }] },
	{ key: "inventory", label: "Inventory", kind: "number", format: { style: "integer" }, readOnly: "The sum of the variants’ stock; change it in the editor" },
	{ key: "variants", label: "Variants", kind: "number", format: { style: "integer" }, readOnly: "Change sizes and colors in the editor" },
	{ key: "price", label: "Price", kind: "number", format: { style: "currency", currency: "USD", decimals: 2 }, readOnly: "The lowest variant price; set prices in the editor" },
	{ key: "kind", label: "Type", kind: "select", options: Object.entries(kinds).map(([value, label]) => ({ value, label, tone: "gray" as const })), readOnly: "Set in the editor" },
	{ key: "rating", label: "Rating", kind: "number", format: { style: "number", decimals: 1 }, readOnly: "From reviews", emptyAs: "dash" },
]

export const productItem = (p: Product): Item => ({
	id: p.id,
	title: p.title,
	href: productEditorHref(p.id),
	values: { status: p.status, inventory: stockOf(p), variants: offered(p).length, price: priceRange(p).min / 100, kind: p.kind, rating: p.reviews === 0 ? null : p.rating },
	...(p.status === "active" && stockOf(p) === 0 ? { note: "Sold out" } : {}),
})

const styles = stylex.create({
	tools: { display: "flex", flexWrap: "wrap", gap: space.sm, alignItems: "center", justifyContent: "space-between" },
	grid: { blockSize: "min(70dvh, 720px)", minBlockSize: 320, display: "flex", flexDirection: "column" },
})

const ProductsModel = Schema.Struct({ status: Schema.String, q: Schema.String, view: Schema.NullOr(View), outcomes: Schema.Array(Outcome), edits: Schema.Number })

export const ProductsPageNoDeps = Html.component({
	name: "ProductsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: ProductsModel,
	message: ProductsPageMessage,
	reads: { locale: localeSource },
	queries: { products: { query: ListProducts, args: () => ({}) } },
	restore: (model) => ({ ...model, outcomes: [] }),
}).make({
	init: () => ({ status: "all", q: "", view: null, outcomes: [], edits: 0 }),
	update: {
		PickedStatus: ($, { status }) => $.evolve({ status }),
		UpdatedSearch: ($, { q }) => $.evolve({ q }),
		RequestedEdit: ($, { request, item, key, value }) =>
			key !== "status" || !Schema.is(ProductStatus)(value) ? $.model
				: $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(SetStatus.make({ request, ids: [item], status: value }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedAction: ($, { action, items }) => {
			if (!Schema.is(ProductStatus)(action) || items.length === 0) return $.model
			const request = `bulk:${$.model.edits}`
			return $.evolve({ edits: (n) => n + 1, outcomes: (o) => [...o.slice(-40), pending(request)] }).run(SetStatus.make({ request, ids: items, status: action }).pipe(Command.afterRefetch("3 seconds")))
		},
		RequestedView: ($, { view }) => $.evolve({ view }),
		RequestedOpen: ($, { item }) => $.run(Router.push(StoreRoute, StoreRoute.ProductEditor({ params: { id: item } })).pipe(Command.asNoop)),
		ClickedNew: ($) => $.run(Router.push(StoreRoute, StoreRoute.NewProduct()).pipe(Command.asNoop)),
		SucceededSetStatus: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedSetStatus: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		ClickedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h, model) => {
		const all = AsyncResult.getOrElse(h.queries.products, () => [] as ReadonlyArray<Product>)
		const words = model.q.toLowerCase().split(/\s+/u).filter(Boolean)
		const shown = all.filter((p) => (model.status === "all" || p.status === model.status) && words.every((w) => `${p.title} ${p.kind} ${p.tags.join(" ")} ${p.variants.map((v) => v.sku).join(" ")}`.toLowerCase().includes(w)))
		const n = (status: string) => all.filter((p) => status === "all" || p.status === status).length
		const table = () => h.div.attrs(sx(styles.grid)).children(DataGrid(h, {
			key: "products",
			props: {
				label: "Products", agentId: "storefront-products-table", records: shown.map(productItem), fields, view: model.view ?? { widths: { status: 130, inventory: 124, variants: 116, price: 120, kind: 130, rating: 110 } }, outcomes: model.outcomes,
				title: { label: "Product", width: 300 }, openable: true, resizable: true, hideable: true, selectable: true, rowHeight: 44, locale: localeOf(h, undefined) ?? "en-US",
				loading: !AsyncResult.isSuccess(h.queries.products),
				actions: [{ id: "active", label: "Set active" }, { id: "draft", label: "Set draft" }, { id: "archived", label: "Archive", tone: "danger" }],
				empty: model.q !== "" || model.status !== "all" ? { title: "No products match", hint: "Clear the search or pick All." } : { title: "No products yet", hint: "Add one to start selling." },
			},
			onEmit: only({
				RequestedEdit: (e) => ProductsPageMessage.RequestedEdit(e),
				RequestedOpen: ({ item }) => ProductsPageMessage.RequestedOpen({ item }),
				RequestedAction: ({ action, items }) => ProductsPageMessage.RequestedAction({ action, items }),
				RequestedView: ({ view }) => ProductsPageMessage.RequestedView({ view }),
				RequestedCreate: () => ProductsPageMessage.ClickedNew(),
			}),
		}))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Products" }], actions: Button(h, { tone: "primary", size: "sm" }).on("click", ProductsPageMessage.ClickedNew()).children("Add product") }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(admin.body)).children(
				h.div.attrs(sx(styles.tools)).children(
					SegmentedControl(h, { label: "Status", size: "sm", value: model.status, onChange: (status) => ProductsPageMessage.PickedStatus({ status }),
						options: [{ value: "all", label: `All ${n("all")}` }, { value: "active", label: `Active ${n("active")}` }, { value: "draft", label: `Draft ${n("draft")}` }, { value: "archived", label: `Archived ${n("archived")}` }] }),
					Input(h, { style: admin.search }).attrs({ type: "search", "aria-label": "Search products", placeholder: "Title, type or SKU", autocomplete: "off" })
						.value(model.q).on("input", ({ value }) => ProductsPageMessage.UpdatedSearch({ q: value })),
				),
				QueryView(h, h.queries.products, {
					label: "Loading products",
					fill: true,
					loading: table,
					copy: { Unreachable: "Couldn’t load products." },
					retry: ProductsPageMessage.ClickedRetry(),
					ready: table,
				}),
				AsyncResult.isSuccess(h.queries.products) && h.p.attrs(sx(admin.muted)).children(`${count(shown.length, "product", "products", localeOf(h, undefined) ?? "en-US")} shown`),
			)),
		)
	},
})

export const ProductsPage = ProductsPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListProducts.layer, SetStatus.layer).pipe(Layer.provide(StoreLive))))
