import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { Kbd } from "../../Kbd.ts"
import { EmptyState } from "../../States.ts"
import { SkeletonList } from "../../Skeleton.ts"
import { sx } from "../../Sx.ts"
import { color, corner, density, font, motion, space, weight, stroke } from "../../tokens.stylex.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { frame, AppFrame, FrameIcon, PageBar, type FrameLink, type FrameSection } from "../../AppFrame.ts"
import { Button } from "../../Button.ts"
import { Menu } from "../../Menu.ts"
import { ancestorsOf, PageSection, sectionOf, type TreePage } from "../../PageTree.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { HostFrame } from "../shared/hostFrame.ts"
import { hostFrameLabels } from "../../locale/en/hostFrame.ts"
import { pageTreeLabels } from "../../locale/en/pageTree.ts"
import { PagesSidebar } from "./components/PagesSidebar.ts"
import { TitleDrafts } from "./components/TitleDrafts.ts"
import { SearchModal } from "./components/SearchModal.ts"
import { company, homePage, inboxBadge, me, MOVED_BLOCKS, outsidePages } from "./domain/Doc.ts"
import { PagePage } from "./pages/pages/PagePage.ts"
import { Toaster } from "../../Toast.ts"
import { GetInbox } from "./queries/GetInbox.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { DocWorkspaceRoute, homeHref, importHref, inboxHref, pageHref, settingsHref, SIDEBAR, teamspacesHref, todayHref, trashHref } from "./routes.ts"
import { DocsFixture, DocsLive } from "./services/Docs.ts"
import { labels, localeSource } from "../../Locale.ts"
import { CreatePage } from "./writes.ts"

// Every screen but a page loads on its first visit, and the Ask panel when it first opens, so the
// start page doesn't wait for them.
const AskPanel = Component.lazy("AskPanel", () => import("./components/AskPanel.ts").then((module) => module.AskPanel))
const InboxPage = Component.lazy("InboxPage", () => import("./pages/inbox/InboxPage.ts").then((module) => module.InboxPage))
const SettingsPage = Component.lazy("SettingsPage", () => import("./pages/settings/SettingsPage.ts").then((module) => module.SettingsPage))
const DatabasePage = Component.lazy("DatabasePage", () => import("./pages/databases/DatabasePage.ts").then((module) => module.DatabasePage))
const PublicPage = Component.lazy("PublicPage", () => import("./pages/public/PublicPage.ts").then((module) => module.PublicPage))
const FormPage = Component.lazy("FormPage", () => import("./pages/forms/FormPage.ts").then((module) => module.FormPage))
const TeamspacePage = Component.lazy("TeamspacePage", () => import("./pages/teamspaces/TeamspacePage.ts").then((module) => module.TeamspacePage))
const TeamspacesPage = Component.lazy("TeamspacesPage", () => import("./pages/teamspaces/TeamspacesPage.ts").then((module) => module.TeamspacesPage))
const TodayPage = Component.lazy("TodayPage", () => import("./pages/today/TodayPage.ts").then((module) => module.TodayPage))
const TrashPage = Component.lazy("TrashPage", () => import("./pages/trash/TrashPage.ts").then((module) => module.TrashPage))
const ImportPage = Component.lazy("ImportPage", () => import("./pages/import/ImportPage.ts").then((module) => module.ImportPage))

// The company brain's root: it holds the route and the clock, draws the app frame (Search, Ask AI,
// Home and Inbox, then the teamspaces' page tree, then Today and the trash) and picks the page. It
// owns the `Docs` service's lifetime, so every screen shares one workspace. Mod+K opens search and
// Mod+J opens Ask AI beside any page; search's "Ask AI" carries its query over. `DocWorkspaceApp`
// reads the route from the Router you provide (main.ts provides the browser's); `DocWorkspace`
// brings its own in-memory Router, for mounting inside another app or a docs page.

/** Ask, full page, with or without a past chat open. */
const isAsk = (route: DocWorkspaceRoute) => route._tag === "Ask" || route._tag === "AskChat"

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
	/** the empty workspace's New page */
	ClickedNewPage: { parent: Schema.NullOr(Schema.String), section: PageSection },
	/** the new page, to open; null when the workspace made none */
	CreatedPage: { id: Schema.NullOr(Schema.String) },
})

const DocWorkspaceProps = Schema.Struct({
	route: Schema.optional(DocWorkspaceRoute),
	/** who is signed in, for the sidebar; the sample person when left out */
	account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
	/** the sample to start from, for a preview: the stress case; read where the service is built */
	fixture: Schema.optional(Schema.Literals(["sample", "worst", "huge"])),
	/**
	 * "own" (the default): the app frame with its sidebar. "host": the host's frame holds the app, so
	 * it draws no sidebar, and the sidebar's links become tabs over the page
	 */
	frame: Schema.optional(Schema.Literals(["own", "host"])),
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
	refused: { margin: 0, padding: space.lg, color: color.muted },
	nav: { display: "grid", gap: space.xxs, marginBottom: space.md },
	item: {
		display: "flex", alignItems: "center", gap: space.md, width: "100%", minWidth: 0, minHeight: density.navRow,
		paddingInline: space.md, borderWidth: 0, borderRadius: corner.control, boxSizing: "border-box",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		// held with a fill, not a squeeze; the highlight arrives at once and lingers as it leaves
		backgroundColor: { default: "transparent", ":active": color.pressed, "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover, ":active": color.pressed } },
		fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, textAlign: "start", textDecoration: "none", cursor: "pointer",
		transitionProperty: "background-color, color", transitionDuration: { default: motion.hover, "@media (hover: hover) and (pointer: fine)": { default: motion.hover, ":hover": "0s" } }, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	current: { color: color.fg, backgroundColor: { default: color.selected, "@media (hover: hover) and (pointer: fine)": { default: color.selected, ":hover": color.selected } } },
	label: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	kbd: { flexShrink: 0, display: { default: "inline-flex", "@media (pointer: coarse)": "none" } },
	count: { flexShrink: 0, minWidth: 18, paddingInline: space.xs, borderRadius: corner.pill, textAlign: "center",
		color: color.faint, fontSize: font.meta, fontWeight: weight.regular, fontVariantNumeric: "tabular-nums" },
	// unread mentions read stronger than other counts, without a badge
	mention: { color: color.fg, fontWeight: weight.medium },
	ask: { color: { default: color.agent, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.agent } } },
	state: { display: "grid", placeItems: "center", flexGrow: 1, minHeight: 0, padding: space.xl },
	// the host frame's buttons keep only their icons on a phone, so the tabs keep their room
	wideOnly: { display: { default: "inline", "@container (max-width: 639px)": "none" } },
})

/**
 * The page Home shows: the wiki's start page, else the first top-level page of the workspace, else
 * none, when the workspace has no pages yet.
 */
const homeOf = (pages: ReadonlyArray<TreePage>): string | null =>
	pages.some((p) => p.id === homePage)
		? homePage
		: (pages.find((p) => (p.parent ?? null) === null && p.section !== "private") ?? pages.find((p) => (p.parent ?? null) === null))?.id ?? null

/**
 * The ⋯ menu's groups in a host's frame: every page, as the sidebar's tree sections and orders them.
 * A menu draws no tree, so a subpage's label names the pages above it ("Roof / Quotes").
 */
const { t } = labels({ ...hostFrameLabels, ...pageTreeLabels })

const pageGroups = (from: object, pages: ReadonlyArray<TreePage>, favorites: ReadonlyArray<string>): ReadonlyArray<FrameSection> => {
	const name = (page: TreePage) => page.title || t(from, "pageTree.untitled")
	const link = (page: TreePage, path: string): FrameLink => ({ id: page.id, label: page.icon === undefined ? path : `${page.icon} ${path}`, href: pageHref(page.id) })
	// depth first, so each page follows the one it sits in
	const under = (parent: TreePage, path: string): ReadonlyArray<FrameLink> =>
		pages.filter((p) => p.parent === parent.id).flatMap((p) => {
			const here = `${path} / ${name(p)}`
			return [link(p, here), ...under(p, here)]
		})
	const roots = pages.filter((p) => (p.parent ?? null) === null)
	const tree = (section: (page: TreePage) => boolean) => roots.filter(section).flatMap((p) => [link(p, name(p)), ...under(p, name(p))])
	return [
		{ label: t(from, "pageTree.favorites"), items: favorites.flatMap((id) => pages.filter((p) => p.id === id)).map((p) => ({ ...link(p, name(p)), id: `favorite:${p.id}` })) },
		{ label: t(from, "hostFrame.teamspaces"), items: tree((p) => p.section !== "private") },
		{ label: t(from, "pageTree.private"), items: tree((p) => p.section === "private") },
	]
}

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
	init: ($) => ({ route: $.props.route ?? DocWorkspaceRoute.Home(), now: sampleNow, searchOpen: false, askOpen: false, ask: { question: null, n: 0 } }),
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
		ClickedAsk: ($) => (isAsk($.model.route) ? $.model : $.evolve({ askOpen: !$.model.askOpen })),
		RequestedCloseSearch: ($) => $.evolve({ searchOpen: false }),
		RequestedAskSearch: ($, { question }) => $.evolve({ searchOpen: false, askOpen: !isAsk($.model.route), ask: { question, n: $.model.ask.n + 1 } }),
		RequestedAskQuestion: ($, { question }) => $.evolve({ askOpen: !isAsk($.model.route), ask: { question, n: $.model.ask.n + 1 } }),
		RequestedCloseAsk: ($) => $.evolve({ askOpen: false }),
		ClickedNewPage: ($, place) => $.run(CreatePage.make(place).pipe(
			Command.map((id) => DocWorkspaceMessage.CreatedPage({ id })),
		)),
		CreatedPage: ($, { id }) => (id === null ? $.model : $.run(push(DocWorkspaceRoute.Page({ params: { id } })))),
	},
	view: (h, { route, now, searchOpen, askOpen, ask }) => {
		// a screen whose code is on its way: its bar and grey rows (after a beat, so a quick load shows
		// nothing), or a line saying it couldn't load
		const loading = (label: string, bar = true) => (result: { readonly _tag: string }) => {
			if (result._tag === "Failure") return h.p.attrs({ role: "alert", ...sx(styles.refused) }).children("Couldn’t load this screen. Reload to try again.")
			const rows = SkeletonList(h, { label: `Loading ${label}`, count: 4 })
			return bar ? h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label }] }), rows) : rows
		}
		// a published page is what anyone with its link reads: the page alone, with no app around it
		if (route._tag === "Public") {
			return h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(
				PublicPage(h, { key: `public:${route.params.link}:${route.search.page ?? ""}`, props: { link: route.params.link, page: route.search.page ?? null, now }, fallback: loading("the page", false) }),
			)
		}
		// so is a database's form: anyone with its link fills it in
		if (route._tag === "Form") {
			return h.div.attrs(sx(frame.root)).children(
				FormPage(h, { key: `form:${route.params.collection}:${route.search.view ?? ""}`, props: { collection: route.params.collection, view: route.search.view ?? null }, fallback: loading("the form", false) }),
			)
		}
		const waiting = AsyncResult.isSuccess(h.queries.inbox) ? h.queries.inbox.value : []
		const badge = inboxBadge(waiting)
		const inbox = badge.count
		const tree = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value : null
		const home = tree === null ? homePage : homeOf(tree.pages)
		// the pages of teamspaces the person is in, and their own
		const outside = tree === null ? new Set<string>() : outsidePages(tree.pages, tree.teamspaces, me.id)
		const joined = (tree?.pages ?? []).filter((p) => !outside.has(p.id))
		const current = route._tag === "Page" ? route.params.id : route._tag === "Home" ? home : null
		const pageId = current
		// the open page, which a new page can go inside
		const inside = route._tag === "Page" ? tree?.pages.find((page) => page.id === route.params.id) : undefined
		const askHere = isAsk(route)
		const askPanel = (layout: "panel" | "page", chat: string | null = null) => AskPanel(h, {
			key: `ask:${ask.n}:${chat ?? ""}`,
			props: { layout, page: pageId, initialQuestion: ask.question, chat, now },
			onEmit: { RequestedClose: () => DocWorkspaceMessage.RequestedCloseAsk() },
			fallback: loading("Ask AI", false),
		})
		const label = (text: string) => h.span.attrs(sx(styles.label)).children(text)
		const keys = (k: string) => h.span.attrs({ "aria-hidden": "true", ...sx(styles.kbd) }).children(Kbd(h, k))
		const link = (id: string, href: string, on: boolean) =>
			h.a.key(id).attrs({ href, "aria-current": on ? "page" : undefined, ...sx(styles.item, on && styles.current) })
		// a view without a page of its own gets a bar, which leads with the narrow frame's sidebar button
		const homeBar = PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Home" }] })
		// Home shows the start page, which the page tree names; a workspace with no pages yet offers to
		// write the first. The usual start page loads at once, beside the tree rather than after it.
		// Should the tree fail, the start page shows its own error, with a retry.
		const homePageView = home !== null
			? PagePage(h, { key: `page:${home}`, props: { id: home, now, block: null } })
			: h.div.attrs(sx(frame.page)).children(homeBar, h.div.attrs(sx(styles.state)).children(EmptyState(h, {
					headingLevel: 2, title: "This workspace has no pages yet.",
					actions: [Button(h, { tone: "primary" }).disabled(h.isRunning(CreatePage)).on("click", DocWorkspaceMessage.ClickedNewPage({ parent: null, section: "workspace" })).children("New page")],
				})))
		const main = DocWorkspaceRoute.match(route, {
			Home: () => homePageView,
			Page: (route) => PagePage(h, { key: `page:${route.params.id}`, props: { id: route.params.id, now, block: route.search.block ?? null } }),
			Database: (route) => DatabasePage(h, { key: `database:${route.params.id}`, props: { id: route.params.id, now }, fallback: loading("Database") }),
			Ask: () => h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Ask AI" }] }), askPanel("page")),
			AskChat: ({ params }) => h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Ask AI" }] }), askPanel("page", params.chat)),
			Inbox: () => InboxPage(h, { key: "inbox", props: { now }, fallback: loading("Inbox") }),
			Teamspaces: () => TeamspacesPage(h, { key: "teamspaces", fallback: loading("Teamspaces") }),
			Teamspace: (route) => TeamspacePage(h, { key: `teamspace:${route.params.id}`, props: { id: route.params.id }, fallback: loading("Teamspace") }),
			Trash: () => TrashPage(h, { key: "trash", fallback: loading("Trash") }),
			Import: () => ImportPage(h, { key: "import", fallback: loading("Import") }),
			Notifications: () => SettingsPage(h, { key: "settings", props: { tab: "notifications" }, fallback: loading("Settings") }),
			Settings: () => SettingsPage(h, { key: "settings", props: { tab: "ai" }, fallback: loading("Settings") }),
			SettingsTab: (route) => SettingsPage(h, { key: "settings", props: { tab: route.params.tab }, fallback: loading("Settings") }),
			Today: () => TodayPage(h, { key: "today", fallback: loading("Today") }),
			Public: () => null,
			Form: () => null,
			NotFound: () => h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Page not found" }] }), h.div.attrs(sx(styles.state)).children(EmptyState(h, {
				headingLevel: 2, title: "Page not found", hint: "This link doesn’t match any page in the workspace.",
				actions: [h.a.attrs({ href: homeHref() }).children("Go to the wiki")],
			}))),
		})
		const trashed = (tree?.trashed ?? 0) || undefined
		const daily = route._tag === "Today" || (route._tag === "Page" && route.params.id.startsWith("daily-"))
		const search = DocWorkspaceMessage.ClickedSearch()
		return h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(Toaster(h, {
			style: frame.root,
			// "Move to" on a block says where it went, with a way there
			action: (toast) => (toast.id.startsWith(MOVED_BLOCKS) ? { label: "Open", message: DocWorkspaceMessage.RequestedOpenPage({ id: toast.id.slice(MOVED_BLOCKS.length).split(":")[0]! }) } : undefined),
			children: [
				SearchModal(h, {
					props: { open: searchOpen, now },
					onEmit: {
						RequestedClose: () => DocWorkspaceMessage.RequestedCloseSearch(),
						RequestedAsk: ({ question }) => DocWorkspaceMessage.RequestedAskSearch({ question }),
					},
				}),
				h.props.frame === "host"
					? HostFrame(h, {
						label: t(h, "hostFrame.pages"),
						tabs: [
							{ id: "home", label: t(h, "hostFrame.home"), href: homeHref() },
							{ id: "inbox", label: t(h, "hostFrame.inbox"), href: inboxHref(), count: inbox > 0 ? inbox : undefined },
							{ id: "today", label: t(h, "hostFrame.today"), href: todayHref() },
							{ id: "trash", label: t(h, "hostFrame.trash"), href: trashHref(), count: trashed },
						],
						more: pageGroups(h, joined, tree?.favorites ?? []),
						// a page shows as its top-level page, the one the menu lists
						current: route._tag === "Home" ? "home" : route._tag === "Inbox" ? "inbox" : route._tag === "Trash" ? "trash" : daily ? "today"
							: route._tag === "Page" ? (ancestorsOf(tree?.pages ?? [], route.params.id).at(-1) ?? route.params.id) : undefined,
						open: (href) => DocWorkspaceMessage.FollowedLink({ href }),
						actions: [
							Button(h, { emphasis: "ghost", size: "sm" }).key("search").attrs({ "aria-label": t(h, "hostFrame.search"), "aria-keyshortcuts": "Control+K Meta+K" }).on("click", search)
								.children(FrameIcon(h, "search", 16)),
							Button(h, { emphasis: "ghost", size: "sm", style: styles.ask }).key("ask").attrs({ "aria-pressed": `${askOpen || askHere}`, "aria-keyshortcuts": "Control+J Meta+J" })
								.on("click", DocWorkspaceMessage.ClickedAsk()).children(FrameIcon(h, "spark", 16), h.span.attrs(sx(styles.wideOnly)).children(t(h, "hostFrame.askAi"))),
							// the sidebar's tree made a page in a section or inside another; this menu offers the same places
							Menu(h, {
								key: "new",
								props: {
									label: t(h, "hostFrame.newPage"), emphasis: "outline", size: "sm", align: "end", disabled: h.isRunning(CreatePage),
									entries: [
										{ _tag: "Item", value: "workspace", label: t(h, "hostFrame.inTeamspaces") },
										{ _tag: "Item", value: "private", label: t(h, "hostFrame.inPrivate") },
										...(inside === undefined ? [] : [{ _tag: "Item", value: "inside", label: t(h, "hostFrame.inside", { title: inside.title || t(h, "pageTree.untitled") }) } as const]),
									],
								},
								onEmit: {
									RequestedPick: ({ value }) => value === "inside" && inside !== undefined
										? DocWorkspaceMessage.ClickedNewPage({ parent: inside.id, section: sectionOf(tree?.pages ?? [], inside.id) })
										: DocWorkspaceMessage.ClickedNewPage({ parent: null, section: value === "private" ? "private" : "workspace" }),
									RequestedToggle: () => undefined,
									RequestedPickRadio: () => undefined,
								},
							}),
						],
						main,
						panel: { open: askOpen && !askHere, label: t(h, "hostFrame.askAi"), content: askPanel("panel") },
					})
					: AppFrame(h, {
						app: { name: company, mark: "O", href: homeHref() },
						agentId: "doc-workspace-shell",
						sidebarId: SIDEBAR,
						account: h.props.account ?? { name: me.name, meta: "Head of Product" },
						current: route._tag === "Trash" ? "trash" : route._tag === "Import" ? "import" : daily ? "today" : route._tag === "Teamspaces" ? "teamspaces" : route._tag === "Notifications" || route._tag === "Settings" || route._tag === "SettingsTab" ? "settings" : undefined,
						sidebarTop: [
							h.nav.key("top").attrs({ "aria-label": "Workspace", ...sx(styles.nav) }).children(
								h.button.key("search").attrs({ type: "button", "aria-keyshortcuts": "Control+K Meta+K", ...sx(styles.item) }).on("click", search)
									.children(FrameIcon(h, "search", 16), label("Search"), keys("mod+k")),
								h.button.key("ask").attrs({ type: "button", "aria-keyshortcuts": "Control+J Meta+J", "aria-pressed": `${askOpen || askHere}`, ...sx(styles.item, styles.ask, (askOpen || askHere) && styles.current) })
									.on("click", DocWorkspaceMessage.ClickedAsk()).children(FrameIcon(h, "spark", 16), label("Ask AI"), keys("mod+j")),
								link("home", homeHref(), route._tag === "Home").children(FrameIcon(h, "doc", 16), label("Home")),
								link("inbox", inboxHref(), route._tag === "Inbox").children(FrameIcon(h, "inbox", 16), label("Inbox"),
									// the same number as the phone's; it turns red when something names you
									inbox > 0 && h.span.attrs({ "aria-label": badge.label, ...sx(styles.count, badge.mentions > 0 && styles.mention) }).children(String(inbox))),
							),
							PagesSidebar(h, { key: "tree", props: { current } }),
						],
						sections: [{ items: [
							{ id: "teamspaces", label: "Browse teamspaces", href: teamspacesHref(), icon: "people" },
							{ id: "today", label: "Today", href: todayHref(), icon: "calendar" },
							{ id: "import", label: "Import", href: importHref(), icon: "upload" },
							{ id: "trash", label: "Trash", href: trashHref(), icon: "trash", count: trashed },
							{ id: "settings", label: "Settings", href: settingsHref(), icon: "settings" },
						] }],
						main,
						panel: { open: askOpen && !askHere, label: "Ask AI", header: false, closed: DocWorkspaceMessage.RequestedCloseAsk(), content: askPanel("panel") },
					}),
			],
		}))
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const DocWorkspaceApp = DocWorkspaceNoDeps.pipe(
	// the title a page is being given shows in the sidebar as it's typed
	Component.provide([TitleDrafts, Layer.mergeAll(GetWorkspace.layer, GetInbox.layer, CreatePage.layer).pipe(Layer.provideMerge(DocsLive))]),
)

/** The whole app on its own in-memory Router, starting at `route` (the wiki by default), from the `fixture` sample. */
export const DocWorkspace = DocWorkspaceApp.pipe(Component.provide((props: { readonly route?: DocWorkspaceRoute | undefined; readonly fixture?: "sample" | "worst" | "huge" | undefined }) =>
	props.fixture === undefined
		? inMemory({ routes: DocWorkspaceRoute, url: DocWorkspaceRoute.print(props.route ?? DocWorkspaceRoute.Home()) })
		: Layer.mergeAll(inMemory({ routes: DocWorkspaceRoute, url: DocWorkspaceRoute.print(props.route ?? DocWorkspaceRoute.Home()) }), Layer.succeed(DocsFixture, props.fixture))))
