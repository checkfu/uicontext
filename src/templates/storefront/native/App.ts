import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeSource } from "../../../locale/key.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { sampleFilePicker } from "../../../FilePicker.core.ts"
import { headedPage, type Page, pageOf, pastPageTitle, withPage } from "../../../native/LargeTitle.ts"
import { LayoutProvider, layoutOf, layoutSource, type ServicesOf, splitPush, stackPanes } from "../../../native/Layout.ts"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { pushTo, topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { itemCount } from "../domain/Shop.ts"
import { statusUndoOf } from "../domain/Products.ts"
import { GetCart } from "../queries/GetCart.ts"
import { GetMyOrder } from "../queries/GetMyOrder.ts"
import { GetProduct } from "../queries/GetProduct.ts"
import { ListAddresses } from "../queries/ListAddresses.ts"
import { ListCatalog } from "../queries/ListCatalog.ts"
import { ListCollections } from "../queries/ListCollections.ts"
import { ListMyOrders } from "../queries/ListMyOrders.ts"
import { ListReturns } from "../queries/ListReturns.ts"
import { StoreRoute } from "../routes.ts"
import { shopper } from "../services/seed.ts"
import { StoreLive } from "../services/Store.ts"
import { GetOrder } from "../queries/GetOrder.ts"
import { ListOrders } from "../queries/ListOrders.ts"
import { GetDashboard } from "../queries/GetDashboard.ts"
import { ListCustomers } from "../queries/ListCustomers.ts"
import { ListDiscounts } from "../queries/ListDiscounts.ts"
import { ListProducts } from "../queries/ListProducts.ts"
import { GetAdminProduct } from "../queries/GetAdminProduct.ts"
import { AccountScreen } from "./screens/Account.ts"
import { AdminOrderScreen } from "./screens/AdminOrder.ts"
import { AdminOrdersScreen } from "./screens/AdminOrders.ts"
import { AdminProductScreen } from "./screens/AdminProduct.ts"
import { AdminProductsScreen } from "./screens/AdminProducts.ts"
import { AdminCustomersScreen } from "./screens/AdminCustomers.ts"
import { AdminDashboardScreen } from "./screens/AdminDashboard.ts"
import { AdminDiscountsScreen } from "./screens/AdminDiscounts.ts"
import { AddressesScreen } from "./screens/Addresses.ts"
import { Bag } from "./screens/Bag.ts"
import { Checkout } from "./screens/Checkout.ts"
import { OrderScreen } from "./screens/Order.ts"
import { picturesOf, ProductScreen, productTitlePast } from "./screens/Product.ts"
import { ReturnsScreen } from "./screens/Returns.ts"
import { Shop } from "./screens/Shop.ts"
import { ChangeDiscount, ChangeOrder, DeleteAddress, EditCart, PlaceOrderCommand, RequestReturn, SaveAddress, SaveProduct, SetPromo, SetStatus } from "../writes.ts"

// The shop on a phone: a stack of screens over the same routes, queries and service as the
// browser's. The tab bar holds Shop, Bag and Account; the drawer adds the collections. A product,
// checkout and an order push over their tab; Account leads to addresses and returns. The drawer's
// "Your store" holds the merchant's screens. On a tablet the places sit in a sidebar, and held
// sideways an order opens beside the account's list of them.

const StorefrontMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(StoreRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	/** a removed line's toast: Undo puts it back where it was */
	PressedUndo: { variant: Schema.String, quantity: Schema.Number, index: Schema.Number },
	Restored: {},
	/** a status change's toast: Undo sets each product back to what it was */
	PressedUndoStatuses: { toast: Schema.String },
})

/** The routes that open in the detail pane on a split screen. */
const isRecord = (route: StoreRoute) => route._tag === "AccountOrder"

const StorefrontModel = Schema.Struct({
	stack: RouterStack.Stack(StoreRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
})

const push = pushTo(StoreRoute)

const link = (route: StoreRoute) => StoreRoute.print(route)
const bagHref = link(StoreRoute.Cart())


/** The link a route lights up, in the drawer and the tab bar. */
const currentLink = (route: StoreRoute): string | undefined => {
	switch (route._tag) {
		case "Home": return "collection:all"
		case "Collection": return `collection:${route.params.id}`
		case "Product": return undefined
		case "Cart": case "Checkout": case "Confirmation": return "bag"
		case "Account": case "AccountOrder": case "Addresses": case "Returns": return "account"
		case "Dashboard": return "dashboard"
		case "Orders": case "AdminOrder": return "orders"
		case "Products": case "NewProduct": case "ProductEditor": return "products"
		case "Customers": return "customers"
		case "Discounts": return "discounts"
		default: return undefined
	}
}

/** "removed:2:1:v13" → the line's index, quantity and variant */
const removedLine = (id: string) => {
	const [, index, quantity, ...variant] = id.split(":")
	return { index: Number(index), quantity: Number(quantity), variant: variant.join(":") }
}

/** The places whose screens draw their large title at the top of what they scroll. */
const scrollsTitle = (route: StoreRoute) => {
	switch (route._tag) {
		case "Home": case "Collection": case "Cart": case "Account": case "Dashboard": case "Orders": case "Products": case "Customers": case "Discounts": return true
		default: return false
	}
}

/** Each route's screen. */
const screen = (s: Native.H<never>, route: StoreRoute, now: string, page?: Page) => {
	const shopScreen = (collection: string) => Shop(s, { key: "shop", props: { collection, now, ...withPage(page) } })
	return StoreRoute.match(route, {
		Home: () => shopScreen("all"),
		Collection: ({ params }) => shopScreen(params.id),
		Product: ({ params }) => ProductScreen(s, { key: `product:${params.handle}`, props: { handle: params.handle, ...withPage(page) } }),
		Cart: () => Bag(s, { key: "bag", props: { ...withPage(page) } }),
		Checkout: () => Checkout(s, { key: "checkout", props: { now } }),
		Confirmation: ({ params }) => OrderScreen(s, { key: `placed:${params.id}`, props: { id: params.id, confirmation: true } }),
		Account: () => AccountScreen(s, { key: "account", props: { ...withPage(page) } }),
		AccountOrder: ({ params }) => OrderScreen(s, { key: `order:${params.id}`, props: { id: params.id, confirmation: false, ...withPage(page) } }),
		Addresses: () => AddressesScreen(s, { key: "addresses", props: {} }),
		Returns: () => ReturnsScreen(s, { key: "returns", props: {} }),
		Dashboard: () => AdminDashboardScreen(s, { key: "admin-dashboard", props: { ...withPage(page) } }),
		Orders: ({ search }) => AdminOrdersScreen(s, { key: "admin-orders", props: { status: search.status ?? null, ...withPage(page) } }),
		AdminOrder: ({ params }) => AdminOrderScreen(s, { key: `admin-order:${params.id}`, props: { id: params.id, ...withPage(page) } }),
		Products: () => AdminProductsScreen(s, { key: "admin-products", props: { ...withPage(page) } }),
		NewProduct: () => AdminProductScreen(s, { key: "new-product", props: { id: null } }),
		ProductEditor: ({ params }) => AdminProductScreen(s, { key: `edit-product:${params.id}`, props: { id: params.id } }),
		Customers: () => AdminCustomersScreen(s, { key: "admin-customers", props: { now, ...withPage(page) } }),
		Discounts: () => AdminDiscountsScreen(s, { key: "admin-discounts", props: { now, ...withPage(page) } }),
		NotFound: () => s.view.key("not-found").style({ flex: 1 }).children(EmptyState(s, { title: "Page not found", hint: "This link doesn't go anywhere in the shop.", testID: "not-found" })),
	})
}

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const StorefrontShell = Native.component({
	name: "StorefrontShell",
	props: Schema.Struct({ stack: RouterStack.Stack(StoreRoute) }),
	model: StorefrontModel,
	message: StorefrontMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: {
		collections: { query: ListCollections, args: () => ({}) },
		catalog: { query: ListCatalog, args: () => ({}) },
		cart: { query: GetCart, args: () => ({}) },
		// an order heads its own page; the bar names it by number as that scrolls under
		orders: { query: ListOrders, args: () => ({}) },
		mine: { query: ListMyOrders, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(StoreRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) =>
			Option.match(StoreRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(push(route)) }),
		// the shell draws the toasts, so it can't post one: a line that can't come back stays out of the bag
		PressedUndo: ($, { variant, quantity, index }) =>
			$.run(EditCart.make({ edit: { _tag: "Restore", variant, quantity, index } }).pipe(Command.match({
				onSuccess: () => StorefrontMessage.Restored(),
				onFailure: () => StorefrontMessage.Restored(),
			}))),
		Restored: ($) => $.model,
		PressedUndoStatuses: ($, { toast }) =>
			$.run(...statusUndoOf(toast).map(({ ids, status }) => SetStatus.make({ ids, status }).pipe(Command.match({ onSuccess: () => StorefrontMessage.Restored(), onFailure: () => StorefrontMessage.Restored() }), Command.afterRefetch("3 seconds")))),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(StoreRoute, model.stack, (navigation) => StorefrontMessage.Navigated({ navigation })),
		clock((now) => StorefrontMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const collections = AsyncResult.getOrElse(h.queries.collections, () => [])
		const catalog = AsyncResult.getOrElse(h.queries.catalog, () => [])
		const bag = itemCount(AsyncResult.getOrElse(h.queries.cart, () => ({ lines: [], promo: null })))
		const shop = { id: "collection:all", label: "Shop", href: link(StoreRoute.Home()), icon: "grid" as const }
		const places: FrameSection = { items: [
			shop,
			{ id: "bag", label: "Bag", href: bagHref, icon: "bag", ...(bag === 0 ? {} : { count: bag }) },
			{ id: "account", label: "Account", href: link(StoreRoute.Account()), icon: "person" },
		] }
		const sections: ReadonlyArray<FrameSection> = [
			places,
			{ label: "Your store", items: [
				{ id: "dashboard", label: "Dashboard", href: link(StoreRoute.Dashboard()), icon: "chart" as const },
				{ id: "orders", label: "Orders", href: link(StoreRoute.Orders({ search: { page: 1 } })), icon: "inbox" as const },
				{ id: "products", label: "Products", href: link(StoreRoute.Products()), icon: "bag" as const },
				{ id: "customers", label: "Customers", href: link(StoreRoute.Customers()), icon: "people" as const },
				{ id: "discounts", label: "Discounts", href: link(StoreRoute.Discounts()), icon: "tag" as const },
			] },
			{ label: "Collections", items: collections.filter((c) => c.id !== "all").map((c) => ({ id: `collection:${c.id}`, label: c.title, href: link(StoreRoute.Collection({ params: { id: c.id }, search: { sort: "featured", page: 1 } })), icon: "tag" as const })) },
		]
		const titleOf = (route: StoreRoute): string => {
			switch (route._tag) {
				case "Collection": return collections.find((c) => c.id === route.params.id)?.title ?? "Shop"
				case "Product": return catalog.find((p) => p.handle === route.params.handle)?.title ?? "Product"
				case "Cart": return "Bag"
				case "Checkout": return "Checkout"
				case "Confirmation": return "Order placed"
				case "Account": return "Account"
				case "Addresses": return "Addresses"
				case "Returns": return "Returns"
				case "Orders": return "Orders"
				case "AdminOrder": return AsyncResult.getOrElse(h.queries.orders, () => []).find((o) => o.id === route.params.id)?.number ?? "Order"
				case "Dashboard": return "Your store"
				case "Customers": return "Customers"
				case "Discounts": return "Discounts"
				case "Products": return "Products"
				case "NewProduct": return "New product"
				case "ProductEditor": return "Product"
				case "NotFound": return "Not found"
				case "AccountOrder": return ((number) => (number === undefined ? "Order" : `Order ${number}`))(AsyncResult.getOrElse(h.queries.mine, () => []).find((o) => o.id === route.params.id)?.number)
				default: return "Shop"
			}
		}
		// a product and an order head themselves: the bar's title waits until theirs is under the bar
		const t = themeOf(h)
		const headed = (entry: RouterStack.Entry<StoreRoute>): Page | undefined => {
			const route = entry.route
			if (route._tag === "AdminOrder" || route._tag === "AccountOrder") return headedPage(entry, titleOf(route), pastPageTitle(t, t.space.xl))
			if (route._tag !== "Product") return undefined
			const product = catalog.find((p) => p.handle === route.params.handle)
			return product === undefined ? undefined : headedPage(entry, product.title, productTitlePast(t, layoutOf(h), picturesOf(product)))
		}
		// a place at the bottom of the stack draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<StoreRoute>): Page | undefined =>
			headed(entry) ?? (entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route)) : undefined)
		// a product keeps the whole width; an order opens beside the account
		const panes = stackPanes(h, {
			entries: model.stack,
			isRecord,
			lists: (route) => route._tag === "Account",
			screen: (s, entry): Native.NoTextInput<never, ScreenServices> => screen(s, entry.route, model.now, pageFor(entry)),
			empty: EmptyState(h, { title: "No order open", hint: "Pick one from your orders." }),
		})
		const top = topOf(panes.list)
		const first = panes.list.length === 1 ? panes.list[0] : undefined
		return Toaster(h, {
			action: (toast) =>
				toast.id.startsWith("added:") ? { label: "View bag", message: StorefrontMessage.Opened({ href: bagHref }) }
				: toast.id.startsWith("removed:") ? { label: "Undo", message: StorefrontMessage.PressedUndo(removedLine(toast.id)) }
				: statusUndoOf(toast.id).length > 0 ? { label: "Undo", message: StorefrontMessage.PressedUndoStatuses({ toast: toast.id }) }
				: undefined,
			children: (toasts) => [
				AppFrame(h, {
					overlay: toasts,
					app: { name: "Fernwood Supply", mark: "F", href: shop.href },
					sections,
					tabBar: places.items,
					current: currentLink(top),
					title: titleOf(top),
					// a list's large title on a first screen; a record's own title on any
					page: first !== undefined ? pageFor(first) : panes.list.length === 0 ? undefined : headed(panes.list.at(-1)!),
					account: { name: shopper.name, meta: shopper.email },
					navigate: (href) => StorefrontMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => StorefrontMessage.ChangedDrawer({ open }) },
					...(panes.list.length > 1 ? { back: { onPress: StorefrontMessage.PressedBack() } } : {}),
					main: panes.main,
					...(panes.detail === undefined ? {} : { detail: panes.detail, detailTitle: panes.record === undefined ? undefined : titleOf(panes.record) }),
				}),
			],
		})
	},
})

const StorefrontNoDeps = Native.component({
	name: "StorefrontNative",
	props: Schema.Struct({ stack: RouterStack.Stack(StoreRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => StorefrontShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(
	splitPush(isRecord),
	ListCatalog.layer, ListCollections.layer, GetProduct.layer, GetCart.layer, ListAddresses.layer, ListMyOrders.layer, GetMyOrder.layer, ListReturns.layer, ListOrders.layer, GetOrder.layer, GetDashboard.layer, ListCustomers.layer, ListDiscounts.layer, ListProducts.layer, GetAdminProduct.layer,
	ChangeOrder.layer, ChangeDiscount.layer, SetStatus.layer, SaveProduct.layer, EditCart.layer, PlaceOrderCommand.layer, SaveAddress.layer, DeleteAddress.layer, RequestReturn.layer, SetPromo.layer,
	// the sample's photos; an app gives its own pickers with `filePickerLayer`
	sampleFilePicker(),
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const StorefrontNative = StorefrontNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(StoreLive))))
