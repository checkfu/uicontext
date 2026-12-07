import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { QueryView } from "../../QueryView.ts"
import { EmptyState } from "../../States.ts"
import { Sheet } from "../../Sheet.ts"
import { sx } from "../../Sx.ts"
import { showToast, Toaster, ToastProvider } from "../../Toast.ts"
import { color, font, space } from "../../tokens.stylex.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { frame, AppFrame } from "../../AppFrame.ts"
import { followLinks } from "../shared/links.ts"
import { BagLines, FreeShipping, Summary } from "./components/Bag.ts"
import { SHOP_NAME, ShopFrame } from "./components/ShopFrame.ts"
import { itemCount, totalsOf, variantLabel, withEdits } from "./domain/Shop.ts"
import { type Cart, CartEdit, CartTag } from "./domain/Store.ts"
import { AccountPage } from "./pages/account/AccountPage.ts"
import { AccountOrderPage } from "./pages/account/AccountOrderPage.ts"
import { AddressesPage } from "./pages/account/AddressesPage.ts"
import { ReturnsPage } from "./pages/account/ReturnsPage.ts"
import { DashboardPage } from "./pages/admin/DashboardPage.ts"
import { CustomersPage } from "./pages/admin/customers/CustomersPage.ts"
import { DiscountsPage } from "./pages/admin/discounts/DiscountsPage.ts"
import { AdminOrderPage } from "./pages/admin/orders/AdminOrderPage.ts"
import { OrdersPage } from "./pages/admin/orders/OrdersPage.ts"
import { ProductEditorPage } from "./pages/admin/products/ProductEditorPage.ts"
import { ProductsPage } from "./pages/admin/products/ProductsPage.ts"
import { CartPage } from "./pages/cart/CartPage.ts"
import { CheckoutPage } from "./pages/checkout/CheckoutPage.ts"
import { ConfirmationPage } from "./pages/checkout/ConfirmationPage.ts"
import { CollectionPage } from "./pages/collections/CollectionPage.ts"
import { HomePage } from "./pages/HomePage.ts"
import { ProductPage } from "./pages/products/ProductPage.ts"
import { GetCart } from "./queries/GetCart.ts"
import { ListCatalog } from "./queries/ListCatalog.ts"
import { ListCollections } from "./queries/ListCollections.ts"
import { ListOrders } from "./queries/ListOrders.ts"
import { ReloadStore } from "./queries/ReloadStore.ts"
import { collectionHref, href, isAdmin, SIDEBAR, StoreRoute } from "./routes.ts"
import { Store, type StoreFixture, StoreFixtureRef, StoreLive } from "./services/Store.ts"
import { linkButton } from "./components/Bits.ts"
import { localeSource } from "../../Locale.ts"

// The shop's root. `Storefront` holds the route and the clock and draws the toasts, so "Removed ·
// Undo" survives a page change; `StoreShell`, inside it, owns the bag: the server's cart with the
// shopper's edits laid over it until the server answers, so every tap shows at once. The shell draws
// the shop's frame for the shopper's screens and the admin frame under /admin, and picks the page.
// `StorefrontApp` reads the route from the Router you provide (main.ts provides the browser's);
// `StorefrontTemplate` brings its own in-memory Router, for a docs page or another app.

/** An edit the server hasn't answered yet, by the order it was made. */
const PendingEdit = Schema.Struct({ id: Schema.Number, edit: CartEdit })

export const StoreShellMessage = UiSchema.TaggedEnum({
	RequestedCartEdit: { edit: CartEdit, open: Schema.Boolean },
	SucceededCartEdit: { id: Schema.Number },
	FailedCartEdit: { id: Schema.Number, reason: Schema.String },
	ClickedBag: {},
	RequestedCloseBag: {},
	ClickedMenu: {},
	RequestedCloseMenu: {},
	UpdatedSearch: { text: Schema.String },
	SubmittedSearch: {},
	ClickedRetry: {},
})
type StoreShellMessage = typeof StoreShellMessage.Type

/** Sends one bag edit; the queue keeps them in the order they were made. */
export class EditCart extends Command.Service<EditCart>()("store/EditCart", {
	args: { id: Schema.Number, edit: CartEdit },
	success: StoreShellMessage,
	mode: "queue",
	invalidates: () => [CartTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => ({ id, edit }) =>
		store.editCart(edit).pipe(Effect.match({
			onSuccess: () => StoreShellMessage.SucceededCartEdit({ id }),
			onFailure: ({ reason }) => StoreShellMessage.FailedCartEdit({ id, reason }),
		}))))
}

const StoreShellModel = Schema.Struct({
	edits: Schema.Array(PendingEdit),
	nextEdit: Schema.Number,
	/** the page the bag was opened on: it closes when the page changes */
	bagOn: Schema.NullOr(Schema.String),
	menuOn: Schema.NullOr(Schema.String),
	search: Schema.String,
})
type StoreShellModel = typeof StoreShellModel.Type

const StoreShellProps = Schema.Struct({
	route: StoreRoute,
	now: Schema.String,
	/** Undo of a removal, sent from the toast above: laid over the bag like the shell's own edits */
	restoring: Schema.Array(CartEdit),
	account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
})

const narrow = "@container (max-width: 640px)"
const styles = stylex.create({
	sheetBody: { display: "grid", gap: space.xl, alignContent: "start" },
	sheetFoot: { display: "grid", gap: space.md, inlineSize: "100%" },
	wide: { inlineSize: "100%", boxSizing: "border-box", justifyContent: "center" },
	notFound: { paddingBlock: 64, paddingInline: { default: space.xxl, [narrow]: space.lg } },
})

const BagAgent = Agent.contract({
	component: "StoreShell",
	message: StoreShellMessage,
	id: () => "storefront-bag",
	label: () => "Bag",
	snapshot: {
		schema: Schema.Struct({ open: Schema.Boolean, pending: Schema.Number }),
		from: (model: StoreShellModel) => ({ open: model.bagOn !== null, pending: model.edits.length }),
	},
	actions: {
		RequestedCartEdit: { description: "Change the bag: Add { variant, quantity }, Set { variant, quantity }, Remove { variant }. open: true shows the bag after." },
		ClickedBag: { description: "Open the bag" },
	},
})

const nav = (route: StoreRoute) => Router.push(StoreRoute, route).pipe(Command.asNoop)
/** The page a route is on, without its search: what a sheet remembers it was opened over. */
const here = (route: StoreRoute) => StoreRoute.printPath(route)

export const StoreShell = Html.component({
	name: "StoreShell",
	props: StoreShellProps,
	model: StoreShellModel,
	message: StoreShellMessage,
	reads: { locale: localeSource },
	queries: {
		cart: { query: GetCart, args: () => ({}) },
		catalog: { query: ListCatalog, args: () => ({}) },
		collections: { query: ListCollections, args: () => ({}) },
		orders: { query: ListOrders, args: ({ props }) => (isAdmin(props.route) ? {} : undefined) },
	},
	restore: (model) => ({ ...model, edits: [], bagOn: null, menuOn: null }),
}).make({
	init: () => ({ edits: [], nextEdit: 0, bagOn: null, menuOn: null, search: "" }),
	subscriptions: ($) => [BagAgent($)],
	update: {
		RequestedCartEdit: ($, { edit, open }) => {
			const id = $.model.nextEdit
			const step = $.evolve({ edits: (e) => [...e, { id, edit }], nextEdit: (n) => n + 1, bagOn: (o) => (open ? here($.props.route) : o) })
				.run(EditCart.make({ id, edit }).pipe(Command.afterRefetch("3 seconds")))
			if (edit._tag !== "Remove") return step
			// the removed line, as it was, so Undo puts it back where it sat
			const cart = shown($.queries.cart, $.queries.catalog, $.model.edits, $.props.restoring)
			const index = cart?.lines.findIndex((l) => l.variant === edit.variant) ?? -1
			const line = cart?.lines[index]
			if (line === undefined) return step
			const what = [line.title, variantLabel(line)].filter(Boolean).join(", ")
			return step.send(ToastProvider, showToast({ id: `removed:${line.variant}:${line.quantity}:${index}:${id}`, title: "Removed from your bag", description: what }))
		},
		SucceededCartEdit: ($, { id }) => $.evolve({ edits: (e) => e.filter((x) => x.id !== id) }),
		FailedCartEdit: ($, { id, reason }) =>
			$.evolve({ edits: (e) => e.filter((x) => x.id !== id) })
				.send(ToastProvider, showToast({ id: `cart-failed:${id}`, title: "Couldn’t update your bag", description: reason, variant: "danger" })),
		ClickedBag: ($) => $.evolve({ bagOn: here($.props.route) }),
		RequestedCloseBag: ($) => $.evolve({ bagOn: null }),
		ClickedMenu: ($) => $.evolve({ menuOn: here($.props.route) }),
		RequestedCloseMenu: ($) => $.evolve({ menuOn: null }),
		UpdatedSearch: ($, { text }) => $.evolve({ search: text }),
		SubmittedSearch: ($) => {
			const q = $.model.search.trim()
			return $.evolve({ menuOn: null }).run(nav(StoreRoute.Collection({ params: { id: "all" }, search: { sort: "featured", page: 1, ...(q === "" ? {} : { q }) } })))
		},
		ClickedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h, model) => {
		const { route, now } = h.props
		const cart = shown(h.queries.cart, h.queries.catalog, model.edits, h.props.restoring)
		const lines = cart?.lines ?? []
		const count = cart === undefined ? 0 : itemCount(cart)
		const busy = model.edits.length > 0 || h.props.restoring.length > 0
		const edit = (e: CartEdit, open = false) => StoreShellMessage.RequestedCartEdit({ edit: e, open })
		const onEmit = { RequestedCartEdit: ({ edit: e, open }: { readonly edit: CartEdit; readonly open: boolean }) => edit(e, open) }
		const collections = AsyncResult.getOrElse(h.queries.collections, () => [])
		if (isAdmin(route)) return AdminFrame(h, route, now, h.queries.orders, h.props.account)
		// the bag couldn't be read: its pages and its sheet say so, rather than show it empty
		const bagFailed = AsyncResult.isFailure(h.queries.cart)
		const bagFailure = QueryView(h, h.queries.cart, {
			label: "Loading your bag",
			copy: { Unreachable: "Couldn’t load your bag." },
			retry: StoreShellMessage.ClickedRetry(),
			ready: () => null,
		})
		const page = StoreRoute.match(route, {
			Home: () => HomePage(h, { key: "home", props: { now }, onEmit }),
			Collection: (r) => CollectionPage(h, { key: `collection:${r.params.id}`, props: { route: r, now }, onEmit }),
			Product: (r) => ProductPage(h, { key: `product:${r.params.handle}`, props: { handle: r.params.handle, variant: r.search.variant ?? null, now }, onEmit }),
			Cart: () => bagFailed ? h.div.attrs(sx(styles.notFound)).children(bagFailure) : CartPage(h, { key: "cart", props: { cart: cart ?? null, busy, now }, onEmit }),
			Checkout: () => bagFailed ? h.div.attrs(sx(styles.notFound)).children(bagFailure) : CheckoutPage(h, { key: "checkout", props: { cart: cart ?? null, busy, now }, onEmit }),
			Confirmation: (r) => ConfirmationPage(h, { key: `thanks:${r.params.id}`, props: { id: r.params.id, now } }),
			Account: () => AccountPage(h, { key: "account", props: { now } }),
			AccountOrder: (r) => AccountOrderPage(h, { key: `my-order:${r.params.id}`, props: { id: r.params.id, now } }),
			Addresses: () => AddressesPage(h, { key: "addresses", props: {} }),
			Returns: () => ReturnsPage(h, { key: "returns", props: { now } }),
			Dashboard: () => null, Orders: () => null, AdminOrder: () => null, Products: () => null, NewProduct: () => null, ProductEditor: () => null, Customers: () => null, Discounts: () => null,
			NotFound: () => h.div.attrs(sx(styles.notFound)).children(EmptyState(h, {
				headingLevel: 2, title: "Page not found", hint: "This link doesn’t match a product or a page in the shop.",
				actions: [h.a.attrs({ href: collectionHref("all"), ...linkButton({ tone: "primary" }) }).children("Shop all")],
			})),
		})
		const subtotal = lines.reduce((n, l) => n + l.price * l.quantity, 0)
		const over = lines.some((l) => l.quantity > l.stock)
		return ShopFrame(h, {
			route, collections, bagCount: count, menuOpen: model.menuOn === here(route), search: model.search, main: page,
			onBag: StoreShellMessage.ClickedBag(), onMenu: StoreShellMessage.ClickedMenu(), onCloseMenu: StoreShellMessage.RequestedCloseMenu(),
			onSearchInput: (text) => StoreShellMessage.UpdatedSearch({ text }), onSearch: StoreShellMessage.SubmittedSearch(),
			overlays: Sheet(h, {
				key: "bag", open: model.bagOn === here(route), title: count === 0 ? "Your bag" : `Your bag (${count})`, onOpenChange: () => StoreShellMessage.RequestedCloseBag(),
				children: [bagFailed
					? h.div.children(bagFailure)
					: lines.length === 0
					? EmptyState(h, { headingLevel: 3, title: "Your bag is empty", hint: "Find something you’ll use every day.", actions: [h.a.attrs({ href: collectionHref("new"), ...linkButton({ tone: "primary" }) }).children("Shop new arrivals")] })
					: h.div.attrs({ "aria-busy": busy ? "true" : "false", ...sx(styles.sheetBody) }).children(
							FreeShipping(h, subtotal),
							BagLines(h, {
								lines,
								onQuantity: (line, quantity) => edit({ _tag: "Set", variant: line.variant, quantity }),
								onRemove: (line) => edit({ _tag: "Remove", variant: line.variant }),
							}),
						)],
				footer: lines.length === 0 ? [] : [h.div.attrs(sx(styles.sheetFoot)).children(
					Summary(h, { totals: totalsOf(lines, cart?.promo?.problem === null ? cart.promo : null, null, null), code: cart?.promo?.code ?? null }),
					over
						? h.span.attrs({ "aria-disabled": "true", ...linkButton({ tone: "primary", size: "lg", style: styles.wide }) }).children("Check out")
						: h.a.attrs({ href: href(StoreRoute.Checkout()), "data-checkout": "", ...linkButton({ tone: "primary", size: "lg", style: styles.wide }) }).children("Check out"),
					h.a.attrs({ href: href(StoreRoute.Cart()), ...linkButton({ emphasis: "ghost", style: styles.wide }) }).children("View bag and estimate shipping"),
				)],
			}),
		})
	},
})

/** The bag to draw: the server's, with what's on its way laid over it. Undefined until both load. */
const shown = (
	cart: AsyncResult.AsyncResult<Cart, unknown>,
	catalog: AsyncResult.AsyncResult<ReadonlyArray<import("./domain/Store.ts").Product>, unknown>,
	edits: ReadonlyArray<{ readonly edit: CartEdit }>,
	restoring: ReadonlyArray<CartEdit>,
): Cart | undefined => {
	if (!AsyncResult.isSuccess(cart)) return undefined
	return withEdits(cart.value, [...restoring, ...edits.map((e) => e.edit)], AsyncResult.getOrElse(catalog, () => []))
}

type ShellH = Html.H<StoreShellMessage>

const adminCurrent = (route: StoreRoute) => {
	switch (route._tag) {
		case "Dashboard": return "dashboard"
		case "Orders": return route.search.status === "unfulfilled" ? "unfulfilled" : "orders"
		case "AdminOrder": return "orders"
		case "Products": case "NewProduct": case "ProductEditor": return "products"
		case "Customers": return "customers"
		case "Discounts": return "discounts"
		default: return undefined
	}
}

const AdminFrame = (h: ShellH, route: StoreRoute, now: string, orders: AsyncResult.AsyncResult<ReadonlyArray<import("./domain/Store.ts").Order>, unknown>, account: { readonly name: string; readonly meta: string } | undefined) => {
	const toFulfill = AsyncResult.isSuccess(orders) ? orders.value.filter((o) => o.fulfillment === "unfulfilled").length : undefined
	const main = StoreRoute.match(route, {
		Dashboard: () => DashboardPage(h, { key: "dashboard", props: { now } }),
		Orders: (r) => OrdersPage(h, { key: "orders", props: { route: r, now } }),
		AdminOrder: (r) => AdminOrderPage(h, { key: `order:${r.params.id}`, props: { id: r.params.id, now } }),
		Products: () => ProductsPage(h, { key: "products", props: { now } }),
		NewProduct: () => ProductEditorPage(h, { key: "product:new", props: { id: null, now } }),
		ProductEditor: (r) => ProductEditorPage(h, { key: `product:${r.params.id}`, props: { id: r.params.id, now } }),
		Customers: () => CustomersPage(h, { key: "customers", props: { now } }),
		Discounts: () => DiscountsPage(h, { key: "discounts", props: { now } }),
		Home: () => null, Collection: () => null, Product: () => null, Cart: () => null, Checkout: () => null, Confirmation: () => null,
		Account: () => null, AccountOrder: () => null, Addresses: () => null, Returns: () => null, NotFound: () => null,
	})
	return h.div.attrs(sx(frame.root)).children(AppFrame(h, {
		sidebarId: SIDEBAR,
		app: { name: SHOP_NAME, mark: "F", href: href(StoreRoute.Dashboard()) },
		agentId: "storefront-admin-shell",
		account: account ?? { name: "Jonah Reyes", meta: "Store owner" },
		current: adminCurrent(route),
		sections: [
			{ items: [
				{ id: "dashboard", label: "Home", href: href(StoreRoute.Dashboard()), icon: "chart" },
				{ id: "orders", label: "Orders", href: href(StoreRoute.Orders({ search: { page: 1 } })), icon: "inbox" },
				{ id: "unfulfilled", label: "To fulfill", href: href(StoreRoute.Orders({ search: { page: 1, status: "unfulfilled" } })), icon: "flag", count: toFulfill },
				{ id: "products", label: "Products", href: href(StoreRoute.Products()), icon: "grid4" },
				{ id: "customers", label: "Customers", href: href(StoreRoute.Customers()), icon: "people" },
				{ id: "discounts", label: "Discounts", href: href(StoreRoute.Discounts()), icon: "key" },
			] },
			{ label: "Sales channels", items: [{ id: "shop", label: "Online store", href: href(StoreRoute.Home()), icon: "globe" }] },
		],
		main,
	}))
}

// ——— the root ———

const RestoreEntry = Schema.Struct({ id: Schema.String, edit: CartEdit })

export const StorefrontMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: StoreRoute },
	Ticked: { now: Schema.String },
	FollowedLink: { href: Schema.String },
	/** the toast's Undo: the line back where it was */
	UndidRemove: { toast: Schema.String, variant: Schema.String, quantity: Schema.Number, index: Schema.Number },
	SucceededRestore: { toast: Schema.String },
	FailedRestore: { toast: Schema.String },
	/** an agent opens a screen by name */
	RequestedOpenScreen: { screen: Schema.Literals(["home", "bag", "checkout", "account", "admin", "orders", "products", "customers", "discounts"]) },
	/** an agent opens a product by handle or a collection by id */
	RequestedOpenProduct: { handle: Schema.String },
	RequestedOpenCollection: { id: Schema.String },
})
type StorefrontMessage = typeof StorefrontMessage.Type

export class RestoreLine extends Command.Service<RestoreLine>()("store/RestoreLine", {
	args: { toast: Schema.String, edit: CartEdit },
	success: StorefrontMessage,
	mode: "queue",
	invalidates: () => [CartTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => ({ toast, edit }) =>
		store.editCart(edit).pipe(Effect.match({ onSuccess: () => StorefrontMessage.SucceededRestore({ toast }), onFailure: () => StorefrontMessage.FailedRestore({ toast }) }))))
}

const StorefrontModel = Schema.Struct({ route: StoreRoute, now: Schema.String, restoring: Schema.Array(RestoreEntry) })
type StorefrontModel = typeof StorefrontModel.Type

const FollowLinks = followLinks("Storefront/FollowLinks", StoreRoute, (link) => StorefrontMessage.FollowedLink({ href: link }))

const screens = {
	home: StoreRoute.Home(), bag: StoreRoute.Cart(), checkout: StoreRoute.Checkout(), account: StoreRoute.Account(), admin: StoreRoute.Dashboard(),
	orders: StoreRoute.Orders({ search: { page: 1 } }), products: StoreRoute.Products(), customers: StoreRoute.Customers(), discounts: StoreRoute.Discounts(),
} as const

const StorefrontAgent = Agent.contract({
	component: "Storefront",
	message: StorefrontMessage,
	id: () => "storefront",
	label: () => SHOP_NAME,
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String }),
		from: (model: StorefrontModel) => ({ page: model.route._tag, path: StoreRoute.print(model.route) }),
	},
	actions: {
		RequestedOpenScreen: { description: "Open a screen: home, bag, checkout, account, admin, orders, products, customers or discounts" },
		RequestedOpenProduct: { description: "Open a product page by its handle, such as everyday-crew-tee" },
		RequestedOpenCollection: { description: "Open a collection: all, new, apparel, bags, home, kitchen or sale" },
	},
})

export const StorefrontNoDeps = Html.component({
	name: "Storefront",
	props: Schema.Struct({
		route: Schema.optional(StoreRoute),
		account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
		/** the sample to start from, for a preview: the stress case or an empty shop; read where the service is built */
		fixture: Schema.optional(Schema.Literals(["sample", "worst", "empty"])),
	}),
	model: StorefrontModel,
	message: StorefrontMessage,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, restoring: [] }),
}).make({
	init: ($) => ({ route: $.props.route ?? StoreRoute.Home(), now: sampleNow, restoring: [] }),
	subscriptions: ($) => [
		Router.subscription(StoreRoute, $.model.route, (route) => StorefrontMessage.ChangedRoute({ route })),
		clock((now) => StorefrontMessage.Ticked({ now })),
		StorefrontAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		Ticked: ($, { now }) => $.evolve({ now }),
		FollowedLink: ($, { href: link }) => Option.match(StoreRoute.parse(link), { onNone: () => $.model, onSome: (route) => $.run(nav(route)) }),
		UndidRemove: ($, { toast, variant, quantity, index }) => {
			if ($.model.restoring.some((r) => r.id === toast)) return $.model
			const edit: CartEdit = { _tag: "Restore", variant, quantity, index }
			return $.evolve({ restoring: (r) => [...r, { id: toast, edit }] }).run(RestoreLine.make({ toast, edit }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededRestore: ($, { toast }) => $.evolve({ restoring: (r) => r.filter((x) => x.id !== toast) }),
		FailedRestore: ($, { toast }) => $.evolve({ restoring: (r) => r.filter((x) => x.id !== toast) }),
		RequestedOpenScreen: ($, { screen }) => $.run(nav(screens[screen])),
		RequestedOpenProduct: ($, { handle }) => $.run(nav(StoreRoute.Product({ params: { handle }, search: {} }))),
		RequestedOpenCollection: ($, { id }) => $.run(nav(StoreRoute.Collection({ params: { id }, search: { sort: "featured", page: 1 } }))),
	},
	view: (h, { route, now, restoring }) =>
		h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(Toaster(h, {
			style: frame.root,
			// a removal's toast offers Undo: its id carries the line and where it sat
			action: (toast) => {
				const [kind, variant, quantity, index] = toast.id.split(":")
				return kind === "removed" && variant !== undefined
					? { label: "Undo", message: StorefrontMessage.UndidRemove({ toast: toast.id, variant, quantity: Number(quantity), index: Number(index) }) }
					: undefined
			},
			children: [StoreShell(h, { props: { route, now, restoring: restoring.map((r) => r.edit), ...(h.props.account === undefined ? {} : { account: h.props.account }) } })],
		})),
})

const layers = Layer.mergeAll(GetCart.layer, ListCatalog.layer, ListCollections.layer, ListOrders.layer, EditCart.layer, RestoreLine.layer).pipe(Layer.provideMerge(StoreLive))

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const StorefrontApp = StorefrontNoDeps.pipe(Component.provide(layers))

/** The whole shop on its own in-memory Router, starting at `route` (home by default), from the `fixture` sample. */
export const StorefrontTemplate = StorefrontApp.pipe(Component.provide((props: { readonly route?: StoreRoute | undefined; readonly fixture?: StoreFixture | undefined }) =>
	props.fixture === undefined
		? Router.memory({ routes: StoreRoute, url: StoreRoute.print(props.route ?? StoreRoute.Home()) })
		: Layer.mergeAll(Router.memory({ routes: StoreRoute, url: StoreRoute.print(props.route ?? StoreRoute.Home()) }), Layer.succeed(StoreFixtureRef, props.fixture))))
