import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { QueryView } from "../../QueryView.ts"
import { EmptyState } from "../../States.ts"
import { SkeletonList } from "../../Skeleton.ts"
import { sx } from "../../Sx.ts"
import { color, space, stroke } from "../../tokens.stylex.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { frame } from "../../AppFrame.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { FilePage } from "./pages/FilePage.ts"
import { GetFile } from "./queries/GetFile.ts"
import { ReloadFile } from "./queries/ReloadFile.ts"
import { DesignRoute, pageHref } from "./routes.ts"
import { DesignLive } from "./services/Design.ts"
import { localeSource } from "../../Locale.ts"

// The design tool's root: it holds the route and the clock, loads the file, and shows the editor on
// the routed page. It owns the `Design` service's lifetime. `DesignToolApp` reads the route from the
// Router you provide (main.ts provides the browser's); `DesignTool` brings its own in-memory Router,
// for mounting inside another app or a docs page.

export const DesignToolMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: DesignRoute },
	FollowedLink: { href: Schema.String },
	Ticked: { now: Schema.String },
	/** an agent opens a page by its id */
	RequestedOpenPage: { page: Schema.String },
	ClickedRetry: {},
})

const DesignToolModel = Schema.Struct({ route: DesignRoute, now: Schema.String })
type DesignToolModel = typeof DesignToolModel.Type

const FILE = "habit-app"
const FollowLinks = followLinks("DesignTool/FollowLinks", DesignRoute, (href) => DesignToolMessage.FollowedLink({ href }))
const push = (route: DesignRoute) => Router.push(DesignRoute, route).pipe(Command.asNoop)

const DesignToolAgent = Agent.contract({
	component: "DesignTool",
	message: DesignToolMessage,
	id: () => "design-tool",
	label: () => "Design tool",
	snapshot: {
		schema: Schema.Struct({ path: Schema.String }),
		from: (model: DesignToolModel) => ({ path: DesignRoute.print(model.route) }),
	},
	actions: { RequestedOpenPage: { description: "Open a page of the file by its id: cover, flows or components" } },
})

const styles = stylex.create({
	loading: { display: "grid", gridTemplateRows: "48px minmax(0, 1fr)", height: "100%", backgroundColor: color.panel },
	loadingBar: { borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, padding: space.md },
	loadingBody: { display: "grid", gridTemplateColumns: "240px minmax(0, 1fr) 272px", gap: space.lg, padding: space.lg },
})

export const DesignToolNoDeps = Html.component({
	name: "DesignTool",
	props: Schema.Struct({ route: Schema.optional(DesignRoute) }),
	model: DesignToolModel,
	message: DesignToolMessage,
	reads: { locale: localeSource },
	queries: { file: { query: GetFile, args: () => ({ id: FILE }) } },
}).make({
	init: ($) => ({ route: $.props.route ?? DesignRoute.File(), now: sampleNow }),
	subscriptions: ($) => [
		Router.subscription(DesignRoute, $.model.route, (route) => DesignToolMessage.ChangedRoute({ route })),
		clock((now) => DesignToolMessage.Ticked({ now })),
		DesignToolAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		FollowedLink: ($, { href }) => Option.match(DesignRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		Ticked: ($, { now }) => $.evolve({ now }),
		RequestedOpenPage: ($, { page }) => $.run(push(DesignRoute.Page({ params: { page } }))),
		ClickedRetry: ($) => $.run(ReloadFile.make()),
	},
	view: (h, { route, now }) => {
		const result = h.queries.file
		const missing = AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "FileNotFound")
		const body = missing
			? h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, { headingLevel: 2, title: "This file didn't open", hint: "Check your connection and reload the page." }))
			: QueryView(h, result, {
				label: "Opening the file",
				fill: true,
				loading: () => h.div.attrs({ "aria-busy": "true", ...sx(styles.loading) }).children(
					h.div.attrs(sx(styles.loadingBar)).children(SkeletonList(h, { label: "Opening the file", count: 1 })),
					h.div.attrs(sx(styles.loadingBody)).children(SkeletonList(h, { label: "Loading layers", shape: "rows", count: 8 }), h.div(), SkeletonList(h, { label: "Loading properties", count: 6 })),
				),
				copy: { Unreachable: "Couldn’t load this file." },
				retry: DesignToolMessage.ClickedRetry(),
				ready: (file) => {
					const page = route._tag === "Page" ? route.params.page : file.pages[0]!.id
					if (route._tag === "NotFound" || !file.pages.some((p) => p.id === page)) {
						return h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, {
							headingLevel: 2, title: "Page not found", hint: "This file has no page at that link.",
							actions: [h.a.attrs({ href: pageHref(file.pages[0]!.id) }).children(`Open ${file.pages[0]!.name}`)],
						}))
					}
					return FilePage(h, {
						key: file.id,
						props: { initialFile: file, page, ...(route._tag === "Page" && route.search.node !== undefined && { node: route.search.node }), now },
					})
				},
			})
		return h.div.attrs(sx(frame.root, frame.column)).onMount(FollowLinks()).children(body)
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const DesignToolApp = DesignToolNoDeps.pipe(Component.provide(GetFile.layer.pipe(Layer.provideMerge(DesignLive))))

/** The whole app on its own in-memory Router, starting at `route` (the file's first page by default). */
export const DesignTool = DesignToolApp.pipe(Component.provide((props: { readonly route?: DesignRoute | undefined }) =>
	inMemory({ routes: DesignRoute, url: DesignRoute.print(props.route ?? DesignRoute.File()) })))
