import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { Kbd } from "../../Kbd.ts"
import { EmptyState } from "../../States.ts"
import { sx } from "../../Sx.ts"
import { color, corner, density, font, motion, space } from "../../tokens.stylex.ts"
import { clock, clockStart } from "../shared/clock.ts"
import { frame, AppFrame, FrameIcon } from "../../AppFrame.ts"
import { followLinks } from "../shared/links.ts"
import { AskPanel } from "./components/AskPanel.ts"
import { PagesSidebar } from "./components/PagesSidebar.ts"
import { SearchModal } from "./components/SearchModal.ts"
import { company, homePage, me } from "./domain/Doc.ts"
import { InboxPage } from "./pages/inbox/InboxPage.ts"
import { PagePage } from "./pages/pages/PagePage.ts"
import { TeamspacePage } from "./pages/teamspaces/TeamspacePage.ts"
import { TodayPage } from "./pages/today/TodayPage.ts"
import { TrashPage } from "./pages/trash/TrashPage.ts"
import { GetInbox } from "./queries/GetInbox.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { DocWorkspaceRoute, homeHref, inboxHref, SIDEBAR, todayHref, trashHref } from "./routes.ts"
import { DocsFixture, DocsLive } from "./services/Docs.ts"
import { formatCount } from "../../domain/Format.ts"
import { localeSource } from "../../Locale.ts"

// The company brain's root: it holds the route and the clock, draws the app frame (Search, Ask AI,
// Home and Inbox, then the teamspaces' page tree, then Today and the trash) and picks the page. It
// owns the `Docs` service's lifetime, so every screen shares one workspace. Mod+K opens search and
// Mod+J opens Ask AI beside any page; search's "Ask AI" carries its query over. `DocWorkspaceApp`
// reads the route from the Router you provide (main.ts provides the browser's); `DocWorkspace`
// brings its own in-memory Router, for mounting inside another app or a docs page.

export const DocWorkspaceMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: DocWorkspaceRoute },
	FollowedLink: { href: Schema.String },
	Ticked: { now: Schema.String },
	/** an agent opens a page by its id ("p-pto") */
	RequestedOpenPage: { id: Schema.String },
	/** an agent opens the trash */
	RequestedOpenTrash: {},
	PressedShortcut: { key: Schema.Literals(["k", "j"]) },
	ClickedSearch: {},
	ClickedAsk: {},
	RequestedCloseSearch: {},
	RequestedAskSearch: { question: Schema.String },
	RequestedCloseAsk: {},
	/** an agent asks a question in the Ask panel */
	RequestedAskQuestion: { question: Schema.String },
})

const DocWorkspaceProps = Schema.Struct({
	route: Schema.optional(DocWorkspaceRoute),
	/** who is signed in, for the sidebar; the sample person when left out */
	account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
	/** the sample to start from, for a preview: the stress case; read where the service is built */
	fixture: Schema.optional(Schema.Literals(["sample", "worst"])),
})
const DocWorkspaceModel = Schema.Struct({
	route: DocWorkspaceRoute,
	now: Schema.String,
	searchOpen: Schema.Boolean,
	askOpen: Schema.Boolean,
	/** a question handed to Ask, and how many so far: each starts the panel over with it */
	ask: Schema.Struct({ question: Schema.NullOr(Schema.String), n: Schema.Number }),
})
type DocWorkspaceModel = typeof DocWorkspaceModel.Type

const FollowLinks = followLinks("DocWorkspace/FollowLinks", DocWorkspaceRoute, (href) => DocWorkspaceMessage.FollowedLink({ href }))

const DocWorkspaceAgent = Agent.contract({
	component: "DocWorkspace",
	message: DocWorkspaceMessage,
	id: () => "doc-workspace",
	label: () => "Company brain",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String, searchOpen: Schema.Boolean, askOpen: Schema.Boolean }),
		from: (model: DocWorkspaceModel) => ({ page: model.route._tag, path: DocWorkspaceRoute.print(model.route), searchOpen: model.searchOpen, askOpen: model.askOpen }),
	},
	actions: {
		RequestedOpenPage: { description: "Open a page by its id, such as p-pto" },
		RequestedOpenTrash: { description: "Show the pages in the trash" },
		ClickedSearch: { description: "Open search" },
		RequestedAskQuestion: { description: "Ask a question of the workspace in the Ask panel; the answer cites its pages" },
	},
})

const push = (route: DocWorkspaceRoute) => Router.push(DocWorkspaceRoute, route).pipe(Command.asNoop)

const styles = stylex.create({
	nav: { display: "grid", gap: space.xxs, marginBottom: space.md },
	item: {
		display: "flex", alignItems: "center", gap: space.md, width: "100%", minWidth: 0, minHeight: density.control,
		paddingInline: space.md, borderWidth: 0, borderRadius: corner.control, boxSizing: "border-box",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		fontFamily: "inherit", fontSize: font.sm, fontWeight: 500, textAlign: "start", textDecoration: "none", cursor: "pointer",
		transform: { default: null, ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color, color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
	},
	current: { color: color.fg, backgroundColor: { default: color.selected, "@media (hover: hover) and (pointer: fine)": { default: color.selected, ":hover": color.selected } } },
	label: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	kbd: { flexShrink: 0, display: { default: "inline-flex", "@media (pointer: coarse)": "none" } },
	count: { flexShrink: 0, minWidth: 18, paddingInline: space.xs, borderRadius: corner.pill, textAlign: "center",
		color: color.faint, fontSize: font.xs, fontWeight: 500, fontVariantNumeric: "tabular-nums" },
	mention: { color: color.accentFg, backgroundColor: color.danger, fontWeight: 600 },
	ask: { color: { default: color.agent, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.agent } } },
})

export const DocWorkspaceNoDeps = Html.component({
	name: "DocWorkspace",
	props: DocWorkspaceProps,
	model: DocWorkspaceModel,
	message: DocWorkspaceMessage,
	reads: { locale: localeSource },
	queries: {
		workspace: { query: GetWorkspace, args: () => ({}) },
		inbox: { query: GetInbox, args: () => ({}) },
	},
	restore: (model) => ({ ...model, searchOpen: false }),
}).make({
	init: ($) => ({ route: $.props.route ?? DocWorkspaceRoute.Home(), now: clockStart, searchOpen: false, askOpen: false, ask: { question: null, n: 0 } }),
	subscriptions: ($) => [
		Router.subscription(DocWorkspaceRoute, $.model.route, (route) => DocWorkspaceMessage.ChangedRoute({ route })),
		clock((now) => DocWorkspaceMessage.Ticked({ now })),
		DocWorkspaceAgent($),
		HtmlSubscription.onDocument(
			"keydown",
			({ key, ctrl, meta, alt, shift, composing, defaultPrevented }) => {
				const k = key.toLowerCase()
				// a focused control that claimed the keys (an editor linking text) keeps them
				return !composing && !defaultPrevented && (ctrl || meta) && !alt && !shift && (k === "k" || k === "j") ? DocWorkspaceMessage.PressedShortcut({ key: k }) : undefined
			},
			{ preventDefault: true },
		),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route, searchOpen: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		FollowedLink: ($, { href }) => Option.match(DocWorkspaceRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		RequestedOpenPage: ($, { id }) => $.run(push(DocWorkspaceRoute.Page({ params: { id } }))),
		RequestedOpenTrash: ($) => $.run(push(DocWorkspaceRoute.Trash())),
		PressedShortcut: ($, { key }) => (key === "k" ? $.evolve({ searchOpen: !$.model.searchOpen }) : $.evolve({ askOpen: !$.model.askOpen, searchOpen: false })),
		ClickedSearch: ($) => $.evolve({ searchOpen: true }),
		ClickedAsk: ($) => ($.model.route._tag === "Ask" ? $.model : $.evolve({ askOpen: !$.model.askOpen })),
		RequestedCloseSearch: ($) => $.evolve({ searchOpen: false }),
		RequestedAskSearch: ($, { question }) => $.evolve({ searchOpen: false, askOpen: $.model.route._tag !== "Ask", ask: { question, n: $.model.ask.n + 1 } }),
		RequestedAskQuestion: ($, { question }) => $.evolve({ askOpen: $.model.route._tag !== "Ask", ask: { question, n: $.model.ask.n + 1 } }),
		RequestedCloseAsk: ($) => $.evolve({ askOpen: false }),
	},
	view: (h, { route, now, searchOpen, askOpen, ask }) => {
		const waiting = AsyncResult.isSuccess(h.queries.inbox) ? h.queries.inbox.value : []
		const inbox = waiting.length
		const mentions = waiting.filter((item) => item.kind === "mention").length
		const current = route._tag === "Page" ? route.params.id : route._tag === "Home" ? homePage : null
		const pageId = route._tag === "Page" ? route.params.id : route._tag === "Home" ? homePage : null
		const askHere = route._tag === "Ask"
		const askPanel = (layout: "panel" | "page") => AskPanel(h, {
			key: `ask:${ask.n}`,
			props: { layout, page: pageId, initialQuestion: ask.question },
			onEmit: { RequestedClose: () => DocWorkspaceMessage.RequestedCloseAsk() },
		})
		const label = (text: string) => h.span.attrs(sx(styles.label)).children(text)
		const keys = (k: string) => h.span.attrs({ "aria-hidden": "true", ...sx(styles.kbd) }).children(Kbd(h, k))
		const link = (id: string, href: string, on: boolean) =>
			h.a.key(id).attrs({ href, "aria-current": on ? "page" : undefined, ...sx(styles.item, on && styles.current) })
		return h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(
			SearchModal(h, {
				props: { open: searchOpen, now },
				onEmit: {
					RequestedClose: () => DocWorkspaceMessage.RequestedCloseSearch(),
					RequestedAsk: ({ question }) => DocWorkspaceMessage.RequestedAskSearch({ question }),
				},
			}),
			AppFrame(h, {
				app: { name: company, mark: "O", href: homeHref() },
				agentId: "doc-workspace-shell",
			sidebarId: SIDEBAR,
				account: h.props.account ?? { name: me.name, meta: "Head of Product" },
				current: route._tag === "Trash" ? "trash" : route._tag === "Today" || (route._tag === "Page" && route.params.id.startsWith("daily-")) ? "today" : undefined,
				sidebarTop: [
					h.nav.key("top").attrs({ "aria-label": "Workspace", ...sx(styles.nav) }).children(
						h.button.key("search").attrs({ type: "button", "aria-keyshortcuts": "Control+K Meta+K", ...sx(styles.item) }).on("click", DocWorkspaceMessage.ClickedSearch())
							.children(FrameIcon(h, "search", 16), label("Search"), keys("mod+k")),
						h.button.key("ask").attrs({ type: "button", "aria-keyshortcuts": "Control+J Meta+J", "aria-pressed": `${askOpen || askHere}`, ...sx(styles.item, styles.ask, (askOpen || askHere) && styles.current) })
							.on("click", DocWorkspaceMessage.ClickedAsk()).children(FrameIcon(h, "spark", 16), label("Ask AI"), keys("mod+j")),
						link("home", homeHref(), route._tag === "Home").children(FrameIcon(h, "doc", 16), label("Home")),
						link("inbox", inboxHref(), route._tag === "Inbox").children(FrameIcon(h, "inbox", 16), label("Inbox"),
							// red asks for you by name: only a mention gets it; the rest is a quiet number
							mentions > 0
								? h.span.attrs({ "aria-label": `${inbox} waiting, ${formatCount(mentions, "mention")}`, ...sx(styles.count, styles.mention) }).children(String(mentions))
								: inbox > 0 && h.span.attrs({ "aria-label": `${inbox} waiting`, ...sx(styles.count) }).children(String(inbox))),
					),
					PagesSidebar(h, { key: "tree", props: { current } }),
				],
				sections: [{ items: [
					{ id: "today", label: "Today", href: todayHref(), icon: "calendar" },
					{ id: "trash", label: "Trash", href: trashHref(), icon: "trash", count: (AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.trashed : 0) || undefined },
				] }],
				main: DocWorkspaceRoute.match(route, {
					Home: () => PagePage(h, { key: `page:${homePage}`, props: { id: homePage, now, block: null } }),
					Page: (route) => PagePage(h, { key: `page:${route.params.id}`, props: { id: route.params.id, now, block: route.search.block ?? null } }),
					Ask: () => h.div.attrs(sx(frame.page)).children(askPanel("page")),
					Inbox: () => InboxPage(h, { key: "inbox", props: { now } }),
					Teamspace: (route) => TeamspacePage(h, { key: `teamspace:${route.params.id}`, props: { id: route.params.id } }),
					Trash: () => TrashPage(h, { key: "trash" }),
					Today: () => TodayPage(h, { key: "today" }),
					NotFound: () => h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, {
						heading: "h2", title: "Page not found", hint: "This link doesn’t match any page in the workspace.",
						actions: [h.a.attrs({ href: homeHref() }).children("Go to the wiki")],
					})),
				}),
				panel: { open: askOpen && !askHere, label: "Ask AI", header: false, closed: DocWorkspaceMessage.RequestedCloseAsk(), content: askPanel("panel") },
			}),
		)
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const DocWorkspaceApp = DocWorkspaceNoDeps.pipe(
	Component.provide(Layer.mergeAll(GetWorkspace.layer, GetInbox.layer).pipe(Layer.provideMerge(DocsLive))),
)

/** The whole app on its own in-memory Router, starting at `route` (the wiki by default), from the `fixture` sample. */
export const DocWorkspace = DocWorkspaceApp.pipe(Component.provide((props: { readonly route?: DocWorkspaceRoute | undefined; readonly fixture?: "sample" | "worst" | undefined }) =>
	props.fixture === undefined
		? Router.memory({ routes: DocWorkspaceRoute, url: DocWorkspaceRoute.print(props.route ?? DocWorkspaceRoute.Home()) })
		: Layer.mergeAll(Router.memory({ routes: DocWorkspaceRoute, url: DocWorkspaceRoute.print(props.route ?? DocWorkspaceRoute.Home()) }), Layer.succeed(DocsFixture, props.fixture))))
