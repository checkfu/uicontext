import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { frame, FrameIcon } from "../../AppFrame.ts"
import { Button, ButtonLink } from "../../Button.ts"
import { CountBadge } from "../../CountBadge.ts"
import { InlineNotice } from "../../InlineNotice.ts"
import { localeSource } from "../../Locale.ts"
import { pageKeys } from "../../PageKeys.ts"
import { EmptyState } from "../../States.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, space, stroke, tracking, weight } from "../../tokens.stylex.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { BasketLine, type BasketRefused, countOf } from "./domain/Basket.ts"
import { Sort } from "./domain/Catalog.ts"
import { Category, shop } from "./domain/Product.ts"
import { BasketPage } from "./pages/BasketPage.ts"
import { CatalogPage } from "./pages/CatalogPage.ts"
import { CheckoutPage } from "./pages/CheckoutPage.ts"
import { OrderPage } from "./pages/OrderPage.ts"
import { ProductPage } from "./pages/ProductPage.ts"
import { GetBasket } from "./queries/GetBasket.ts"
import { basketHref, catalogHref, catalogRoute, ShopRoute } from "./routes.ts"
import { ShopFixture, ShopLive } from "./services/Shop.ts"
import { AddToBasket, RemoveFromBasket, SetQuantity } from "./writes.ts"
import type { Unreachable } from "../shared/sample.ts"

// The shop's root: the route, the header with the basket's count, and every edit to the basket. The
// pages ask for an edit and the root issues it, so when the shop refuses one, the reason is there
// even if the person has moved on to another page. The optimistic patch has already put the basket
// back by then. `ShopApp` reads the route from the Router you provide (main.ts provides the
// browser's); `ShopTemplate` brings its own in memory, for a page that embeds the shop.

export const ShopMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: ShopRoute },
	FollowedLink: { href: Schema.String },
	RequestedAdd: { line: BasketLine },
	RequestedQuantity: { variant: Schema.String, quantity: Schema.Int },
	RequestedRemove: { variant: Schema.String },
	SavedBasket: {},
	FailedBasket: { reason: Schema.String },
	DismissedRefusal: {},
	/** `g` then a letter, or an agent: open a screen by name */
	RequestedOpenScreen: { screen: Schema.Literals(["shop", "basket", "checkout"]) },
	/** an agent searches the shop */
	RequestedSearch: { query: Schema.String, category: Schema.optional(Category), sort: Schema.optional(Sort) },
	/** an agent opens a product */
	RequestedOpenProduct: { id: Schema.String },
})
type ShopMessage = typeof ShopMessage.Type

const ShopModel = Schema.Struct({
	route: ShopRoute,
	/** why the shop wouldn't make the last edit to the basket; null once it has, or once it's dismissed */
	refusal: Schema.NullOr(Schema.String),
})
type ShopModel = typeof ShopModel.Type

const FollowLinks = followLinks("Shop/FollowLinks", ShopRoute, (href) => ShopMessage.FollowedLink({ href }))
const push = (route: ShopRoute) => Router.push(ShopRoute, route).pipe(Command.asNoop)

const screens = { shop: catalogRoute(), basket: ShopRoute.Basket(), checkout: ShopRoute.Checkout() } as const

/** What an edit to the basket answers with. */
const answered = {
	onSuccess: () => ShopMessage.SavedBasket(),
	onFailure: (error: BasketRefused | Unreachable) => ShopMessage.FailedBasket({ reason: error._tag === "BasketRefused" ? error.reason : "Couldn’t reach the shop, so your basket is as it was. Try again." }),
}

const ShopAgent = Agent.contract({
	component: "Shop",
	message: ShopMessage,
	id: () => "shop",
	label: () => "Shop",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String, refusal: Schema.NullOr(Schema.String) }),
		from: (model: ShopModel) => ({ page: model.route._tag, path: ShopRoute.print(model.route), refusal: model.refusal }),
	},
	actions: {
		RequestedSearch: { description: "Search the shop by words, and by category (kitchen, desk, home, bags) and sort (featured, newest, price-low, price-high, name) if given" },
		RequestedOpenProduct: { description: "Open a product by its id, such as kestrel-mug" },
		RequestedOpenScreen: { description: "Open the shop, the basket or checkout" },
		RequestedQuantity: { description: "Set how many of a basket line there are, by its variant's id" },
		RequestedRemove: { description: "Take a line out of the basket, by its variant's id" },
	},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column" },
	header: {
		display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.lg, flexShrink: 0, paddingBlock: space.md, paddingInline: space.xl,
		backgroundColor: color.panel, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line,
	},
	brand: {
		display: "flex", alignItems: "center", gap: space.md, minBlockSize: { default: 32, "@media (pointer: coarse)": 44 }, color: color.fg, textDecoration: "none", fontSize: font.lg, fontWeight: weight.semibold, letterSpacing: tracking.title,
		borderRadius: corner.control, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	mark: { display: "grid", placeItems: "center", inlineSize: 28, blockSize: 28, borderRadius: corner.control, backgroundColor: color.accent, color: color.accentFg, fontSize: font.base },
	refusal: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.lg, flexShrink: 0, paddingBlock: space.sm, paddingInline: space.xl, backgroundColor: `color-mix(in srgb, ${color.danger} 8%, ${color.panel})`, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	main: { display: "flex", flexDirection: "column", flexGrow: 1, minBlockSize: 0 },
})

export const ShopNoDeps = Html.component({
	name: "Shop",
	props: Schema.Struct({
		route: Schema.optional(ShopRoute),
		/** the sample to start from, for a preview: the stress case or a shop with nothing in it */
		fixture: Schema.optional(Schema.Literals(["sample", "worst", "empty"])),
	}),
	model: ShopModel,
	message: ShopMessage,
	reads: { locale: localeSource },
	queries: { basket: { query: GetBasket, args: () => ({}) } },
}).make({
	init: ($) => ({ route: $.props.route ?? catalogRoute(), refusal: null }),
	subscriptions: ($) => [
		Router.subscription(ShopRoute, $.model.route, (route) => ShopMessage.ChangedRoute({ route })),
		ShopAgent($),
		pageKeys([
			{ keys: ["g", "s"], message: ShopMessage.RequestedOpenScreen({ screen: "shop" }) },
			{ keys: ["g", "b"], message: ShopMessage.RequestedOpenScreen({ screen: "basket" }) },
		]),
	],
	update: {
		// what the shop refused earlier is no news beside a finished order
		ChangedRoute: ($, { route }) => $.evolve({ route, refusal: (refusal) => (route._tag === "Order" ? null : refusal) }),
		FollowedLink: ($, { href }) => Option.match(ShopRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		RequestedAdd: ($, { line }) => $.evolve({ refusal: null }).run(AddToBasket.make({ line }).pipe(Command.match(answered))),
		RequestedQuantity: ($, { variant, quantity }) => $.evolve({ refusal: null }).run(SetQuantity.make({ variant, quantity }).pipe(Command.match(answered))),
		RequestedRemove: ($, { variant }) => $.evolve({ refusal: null }).run(RemoveFromBasket.make({ variant }).pipe(Command.match(answered))),
		// the basket query has the answer already
		SavedBasket: ($) => $.model,
		FailedBasket: ($, { reason }) => $.evolve({ refusal: reason }),
		DismissedRefusal: ($) => $.evolve({ refusal: null }),
		RequestedOpenScreen: ($, { screen }) => $.run(push(screens[screen])),
		RequestedSearch: ($, { query, category, sort }) => $.run(push(catalogRoute({ q: query, category, sort }))),
		RequestedOpenProduct: ($, { id }) => $.run(push(ShopRoute.Product({ params: { id }, search: {} }))),
	},
	view: (h, { route, refusal }) => {
		const count = AsyncResult.isSuccess(h.queries.basket) ? countOf(h.queries.basket.value) : 0
		const main = ShopRoute.match(route, {
			Catalog: (r) => CatalogPage(h, { key: "catalog", props: { search: r.search } }),
			Product: (r) => ProductPage(h, { key: ShopRoute.printPath(r), props: { id: r.params.id, search: r.search }, onEmit: { RequestedAdd: ({ line }) => ShopMessage.RequestedAdd({ line }) } }),
			Basket: () => BasketPage(h, { key: "basket", props: {}, onEmit: {
				RequestedQuantity: ({ variant, quantity }) => ShopMessage.RequestedQuantity({ variant, quantity }),
				RequestedRemove: ({ variant }) => ShopMessage.RequestedRemove({ variant }),
			} }),
			Checkout: () => CheckoutPage(h, { key: "checkout", props: {} }),
			Order: (r) => OrderPage(h, { key: ShopRoute.printPath(r), props: { id: r.params.id } }),
			NotFound: () => h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, {
				headingLevel: 2, title: "Page not found", hint: "This link doesn’t match a page here.", actions: [ButtonLink(h, catalogHref(), { size: "sm" }).children("Go to the shop")],
			})),
		})
		return h.div.attrs(sx(frame.root, styles.root)).onMount(FollowLinks()).children(
			h.header.attrs(sx(styles.header)).children(
				h.a.attrs({ href: catalogHref(), ...sx(styles.brand) }).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(shop.mark), shop.name),
				ButtonLink(h, basketHref(), { emphasis: "ghost" }).attrs({ "aria-current": route._tag === "Basket" ? "page" : undefined }).children(FrameIcon(h, "bag", 18), "Basket", CountBadge(h, { count, noun: "item" })),
			),
			refusal !== null && h.div.key("refusal").attrs(sx(styles.refusal)).children(
				InlineNotice(h, { tone: "danger", text: refusal }),
				Button(h, { size: "sm", emphasis: "ghost" }).on("click", ShopMessage.DismissedRefusal()).children("Dismiss"),
			),
			h.main.attrs(sx(styles.main)).children(main),
		)
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const ShopApp = ShopNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetBasket.layer, AddToBasket.layer, SetQuantity.layer, RemoveFromBasket.layer).pipe(Layer.provideMerge(ShopLive)),
))

/** The whole app on its own in-memory Router, starting at `route` (the catalog by default), from the `fixture` sample. */
export const ShopTemplate = ShopApp.pipe(Component.provide((props: { readonly route?: ShopRoute | undefined; readonly fixture?: "sample" | "worst" | "empty" | undefined }) => {
	const router = inMemory({ routes: ShopRoute, url: ShopRoute.print(props.route ?? catalogRoute()) })
	return props.fixture === undefined ? router : Layer.mergeAll(router, Layer.succeed(ShopFixture, props.fixture))
}))
