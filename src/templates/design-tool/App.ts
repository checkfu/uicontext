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
import { color, density, space, stroke } from "../../tokens.stylex.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { frame } from "../../AppFrame.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { FilePage } from "./pages/FilePage.ts"
import { GetFile } from "./queries/GetFile.ts"
import { ReloadFile } from "./queries/ReloadFile.ts"
import { DesignRoute, filesHref, pageHref } from "./routes.ts"
import { FilesPage } from "./pages/FilesPage.ts"
import { SettingsPage } from "./pages/SettingsPage.ts"
import { AddTrigger, ChangeSettings, GetSettings, MakeGrant } from "./queries/Settings.ts"
import { ChangeLibrary, GetLibrary } from "./queries/GetLibrary.ts"
import { MakeImages } from "./queries/Imagery.ts"
import { ImageryLive } from "./services/Imagery.ts"
import { DesignLive } from "./services/Design.ts"
import { localeSource } from "../../Locale.ts"

// The design tool's root: it holds the route and the clock, shows the team's files at the top, and
// loads a file to show the editor on the routed page. It owns the `Design` service's lifetime. `DesignToolApp` reads the route from the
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

/** The file a route opens, if any. */
const fileOf = (route: DesignRoute) => (route._tag === "File" || route._tag === "Page" ? route.params.file : null)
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
	actions: { RequestedOpenPage: { description: "Open a page of the open file by its id: in the habit app, cover, flows or components" } },
})

const styles = stylex.create({
	loading: { display: "grid", gridTemplateRows: `${density.header} minmax(0, 1fr)`, height: "100%", backgroundColor: color.panel },
	loadingBar: { minWidth: 0, overflow: "hidden", borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, padding: space.md },
	// the file's own shape as it opens: layers, canvas and properties; on a phone, the canvas alone
	loadingBody: { display: "grid", gridTemplateColumns: { default: "240px minmax(0, 1fr) 272px", "@media (max-width: 1099px)": "240px minmax(0, 1fr)", "@media (max-width: 699px)": "minmax(0, 1fr)" }, gap: space.lg, padding: space.lg, minWidth: 0, overflow: "hidden" },
	loadingLayers: { display: { default: null, "@media (max-width: 699px)": "none" } },
	loadingProperties: { display: { default: null, "@media (max-width: 1099px)": "none" } },
})

export const DesignToolNoDeps = Html.component({
	name: "DesignTool",
	props: Schema.Struct({ route: Schema.optional(DesignRoute) }),
	model: DesignToolModel,
	message: DesignToolMessage,
	reads: { locale: localeSource },
	queries: { file: { query: GetFile, args: ({ model }) => { const id = fileOf(model.route); return id === null ? undefined : { id } } } },
}).make({
	init: ($) => ({ route: $.props.route ?? DesignRoute.Files({ search: {} }), now: sampleNow }),
	subscriptions: ($) => [
		Router.subscription(DesignRoute, $.model.route, (route) => DesignToolMessage.ChangedRoute({ route })),
		clock((now) => DesignToolMessage.Ticked({ now })),
		DesignToolAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		FollowedLink: ($, { href }) => Option.match(DesignRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		Ticked: ($, { now }) => $.evolve({ now }),
		RequestedOpenPage: ($, { page }) => $.run(push(DesignRoute.Page({ params: { file: fileOf($.model.route) ?? "habit-app", page } }))),
		ClickedRetry: ($) => $.run(ReloadFile.make()),
	},
	view: (h, { route, now }) => {
		if (route._tag === "Files") return h.div.attrs(sx(frame.root, frame.column)).onMount(FollowLinks()).children(FilesPage(h, { key: "files", props: { folder: route.search.folder ?? null, now } }))
		if (route._tag === "Settings" || route._tag === "SettingsTab")
			return h.div.attrs(sx(frame.root, frame.column)).onMount(FollowLinks()).children(SettingsPage(h, { key: "settings", props: { tab: route._tag === "Settings" ? "members" : route.params.tab, now } }))
		if (route._tag === "NotFound")
			return h.div.attrs(sx(frame.root, frame.column, frame.middle)).onMount(FollowLinks()).children(
				EmptyState(h, { headingLevel: 2, title: "Page not found", hint: "Nothing lives at this link.", actions: [h.a.attrs({ href: filesHref() }).children("Go to your files")] }),
			)
		const result = h.queries.file
		const missing = AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "FileNotFound")
		const body = missing
			? h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, { headingLevel: 2, title: "This file isn't here", hint: "It may have been deleted, or the link is wrong.", actions: [h.a.attrs({ href: filesHref() }).children("Go to your files")] }))
			: QueryView(h, result, {
				label: "Opening the file",
				fill: true,
				loading: () => h.div.attrs({ "aria-busy": "true", ...sx(styles.loading) }).children(
					h.div.attrs(sx(styles.loadingBar)).children(SkeletonList(h, { label: "Opening the file", count: 1 })),
					h.div.attrs(sx(styles.loadingBody)).children(
						h.div.attrs(sx(styles.loadingLayers)).children(SkeletonList(h, { label: "Loading layers", shape: "rows", count: 8 })),
						h.div(),
						h.div.attrs(sx(styles.loadingProperties)).children(SkeletonList(h, { label: "Loading properties", count: 6 })),
					),
				),
				copy: { Unreachable: "Couldn’t load this file." },
				retry: DesignToolMessage.ClickedRetry(),
				ready: (file) => {
					const page = route._tag === "Page" ? route.params.page : file.pages[0]!.id
					if (!file.pages.some((p) => p.id === page)) {
						return h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, {
							headingLevel: 2, title: "Page not found", hint: "This file has no page at that link.",
							actions: [h.a.attrs({ href: pageHref(file.id, file.pages[0]!.id) }).children(`Open ${file.pages[0]!.name}`)],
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
export const DesignToolApp = DesignToolNoDeps.pipe(Component.provide(Layer.mergeAll(GetFile.layer, GetLibrary.layer, ChangeLibrary.layer, GetSettings.layer, ChangeSettings.layer, MakeGrant.layer, AddTrigger.layer, MakeImages.layer.pipe(Layer.provideMerge(ImageryLive))).pipe(Layer.provideMerge(DesignLive))))

/** The whole app on its own in-memory Router, starting at `route` (the team's files by default). */
export const DesignTool = DesignToolApp.pipe(Component.provide((props: { readonly route?: DesignRoute | undefined }) =>
	inMemory({ routes: DesignRoute, url: DesignRoute.print(props.route ?? DesignRoute.Files({ search: {} })) })))
