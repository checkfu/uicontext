import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { ancestorsOf, type TreePage } from "../../../domain/PageTree.ts"
import { AppFrame, type FrameLink, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { Icon } from "../../../native/Icon.ts"
import { headedPage, type Page, pageOf, withPage } from "../../../native/LargeTitle.ts"
import { LayoutProvider, layoutSource, type ServicesOf, splitPush, stackPanes } from "../../../native/Layout.ts"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { postToast, Toaster, ToastPost } from "../../../native/Toast.ts"
import { sampleBytesFile, sampleFilePicker, sampleFiles } from "../../../FilePicker.core.ts"
import { zipFiles } from "../../../domain/Zip.ts"
import { SendFile } from "../services/Files.ts"
import { localeSource } from "../../../locale/key.ts"
import { pushTo, topOf, switchTab, SwitchTab } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { company, homePage, inboxBadge, me, outsidePages, pageLink } from "../domain/Doc.ts"
import { pageMenu, pagePick, pickedToast } from "../domain/PageMenu.ts"
import { contextMenuClosed, ContextMenuState } from "../../../Menu.core.ts"
import { CopyText } from "../../../Clipboard.ts"
import { deviceClipboard } from "../../../native/Clipboard.ts"
import { GetChat, GetChats } from "../queries/GetChat.ts"
import { GetDatabase } from "../queries/GetDatabase.ts"
import { GetInbox } from "../queries/GetInbox.ts"
import { GetMyRequest } from "../queries/GetMyRequest.ts"
import { GetNotify } from "../queries/GetNotify.ts"
import { GetPage } from "../queries/GetPage.ts"
import { GetPublicPage } from "../queries/GetPublicPage.ts"
import { GetPublicForm } from "../queries/GetPublicForm.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { ListTrash } from "../queries/ListTrash.ts"
import { SearchPages } from "../queries/SearchPages.ts"
import { askHref, DocWorkspaceRoute, homeHref, importHref, inboxHref, notificationsHref, settingsHref, pageHref, pageRoute, teamspaceHref, teamspacesHref, todayHref, trashHref } from "../routes.ts"
import { DocsLive } from "../services/Docs.ts"

import { AddRecord, MovePage, DeletePageForever, ApplyRowTemplate, AnswerRequest, ReadNotices, AskQuestion, AskToJoin, EditTeamspace, ChangeSharing, ClearChat, CreatePage, DeleteChat, LabelChat, OpenChat, ImportPicked, DeleteComment, EditCollection, EditComment, EditPage, EditRecord, FillAi, GenerateRow, ImportRows, SetRowDefault, SetProperty, MoveBlocks, FavoritePage, OpenDailyNote, PostComment, PublishPage, RequestAccess, ResolveThread, RestorePage, SetNotify, SubmitForm, TrashPage, VerifyPage, ViewPage, WriteWithAi, DecideChange, SettleSuggestion, SetPageStyle, PageMarkdown } from "../writes.ts"
import { AskScreen } from "./screens/AskScreen.ts"
import { ImportScreen } from "./screens/ImportScreen.ts"
import { DatabaseScreen } from "./screens/DatabaseScreen.ts"
import { FormScreen } from "./screens/FormScreen.ts"
import { InboxScreen } from "./screens/InboxScreen.ts"
import { NotificationsScreen } from "./screens/NotificationsScreen.ts"
import { AgentsScreen } from "./screens/AgentsScreen.ts"
import { SettingsScreen } from "./screens/SettingsScreen.ts"
import { ChangeAgent, ChangeApp, ChangeSettings, CreateToken, GetAskApps, GetSettings, PreviewLink, RevokeToken, SetAi } from "../queries/Settings.ts"
import { PageScreen, titlePast } from "./screens/PageScreen.ts"
import { PublicScreen } from "./screens/PublicScreen.ts"
import { Search } from "./screens/Search.ts"
import { TeamspaceScreen } from "./screens/TeamspaceScreen.ts"
import { TeamspacesScreen } from "./screens/TeamspacesScreen.ts"
import { TodayScreen } from "./screens/TodayScreen.ts"
import { TrashScreen } from "./screens/TrashScreen.ts"

// The company brain on a phone: a stack of screens over the same routes, queries and service as the
// browser's. The wiki is the bottom screen and a page pushes over it. The tab bar holds Home, Ask
// and Inbox; the drawer the favorites, the teamspaces, private pages, Today and the trash. Search
// and New page sit on every screen's bar; search's Ask carries its words to Ask. On a tablet the
// places sit in a sidebar, and a page opened from the inbox sits beside it.

const DocMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(DocWorkspaceRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	PressedSearch: {},
	ClosedSearch: {},
	OpenedHit: { page: Schema.String, block: Schema.NullOr(Schema.String) },
	AskedSearch: { question: Schema.String },
	PressedNewPage: {},
	CreatedPage: { id: Schema.String },
	ChangedLinkMenu: { menu: ContextMenuState },
	PickedPageAction: { page: Schema.String, value: Schema.String },
	CopiedLink: { page: Schema.String, copied: Schema.Boolean },
	MovedPage: { page: Schema.String, to: Schema.String },
	TrashedPage: { page: Schema.String },
})

/** The page a drawer link opens, for a favorite or a page; none for a place. */
const pageOfLink = (id: string): string | undefined => (id.startsWith("fav:") ? id.slice(4) : id.startsWith("page:") ? id.slice(5) : undefined)

/** The routes that open in the detail pane on a split screen. */
const isRecord = (route: DocWorkspaceRoute) => route._tag === "Page"

const DocModel = Schema.Struct({
	stack: RouterStack.Stack(DocWorkspaceRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** how many times search opened, naming each opening; null while it's closed */
	searching: Schema.NullOr(Schema.Number),
	/** a question search handed to Ask, and how many so far: each starts Ask over with it */
	ask: Schema.Struct({ question: Schema.NullOr(Schema.String), n: Schema.Number }),
	opened: Schema.Number,
	/** the page New page just made, which opens ready to write in */
	created: Schema.NullOr(Schema.String),
	/** a drawer page's actions, open from a long press */
	linkMenu: ContextMenuState,
	/** the drawer's latest toast: the shell draws the Toaster, so it posts rather than sends */
	toast: Schema.NullOr(ToastPost),
})

const push = pushTo(DocWorkspaceRoute)

/** The wiki page Home shows: the start page, or the first top-level page. */
const homeOf = (pages: ReadonlyArray<TreePage>) =>
	pages.some((p) => p.id === homePage)
		? homePage
		: (pages.find((p) => (p.parent ?? null) === null && p.section !== "private") ?? pages.find((p) => (p.parent ?? null) === null))?.id ?? homePage

/** The link a route lights up, in the drawer and the tab bar: a page lights its top-level page. */
const currentLink = (route: DocWorkspaceRoute, pages: ReadonlyArray<TreePage>, home: string): string | undefined => {
	switch (route._tag) {
		case "Home": return "home"
		case "Ask": return "ask"
		case "Inbox": return "inbox"
		case "Trash": return "trash"
		case "Today": return "today"
		case "Teamspace": return `teamspace:${route.params.id}`
		case "Teamspaces": return "teamspaces"
		case "Notifications": return "notifications"
		case "Settings": return "settings"
		case "SettingsTab": return route.params.tab === "agents" ? "agents" : "settings"
		case "Import": return "import"
		case "Page": {
			if (route.params.id === home) return "home"
			if (route.params.id.startsWith("daily-")) return "today"
			return `page:${ancestorsOf(pages, route.params.id).at(-1) ?? route.params.id}`
		}
		default: return undefined
	}
}

/** The names the bar needs beyond the pages': the teamspaces' and the databases'. */
interface Names {
	readonly spaces: ReadonlyArray<{ readonly id: string; readonly name: string }>
	readonly databases: ReadonlyArray<{ readonly id: string; readonly title: string }>
	readonly linkedViews: ReadonlyArray<{ readonly id: string; readonly title: string }>
}

const titleOf = (route: DocWorkspaceRoute, pages: ReadonlyArray<TreePage>, home: string, { spaces, databases, linkedViews }: Names): string => {
	switch (route._tag) {
		case "Home": return pages.find((p) => p.id === home)?.title || "Home"
		// a page the person can't open names nothing
		case "Page": { const page = pages.find((p) => p.id === route.params.id); return page === undefined ? "" : page.title || "Untitled" }
		case "Ask": return "Ask AI"
		case "Inbox": return "Inbox"
		case "Trash": return "Trash"
		case "Today": return "Today"
		case "Teamspace": return spaces.find((t) => t.id === route.params.id)?.name ?? "Teamspace"
		case "Teamspaces": return "Teamspaces"
		case "Notifications": return "Notifications"
		case "Settings": return "Settings"
		case "SettingsTab": return route.params.tab === "agents" ? "Agents" : "Settings"
		case "Import": return "Import"
		// a linked view goes by its own name, not its database's
		case "Database": return [...databases, ...linkedViews].find((d) => d.id === route.params.id)?.title || "Untitled"
		case "Public": return "On the web"
		case "Form": return "Form"
		default: return "Page not found"
	}
}

/** The places whose screens draw their large title at the top of their list. */
const scrollsTitle = (route: DocWorkspaceRoute) => {
	switch (route._tag) {
		case "Inbox": case "Trash": case "Teamspaces": case "Teamspace": case "Notifications": case "Settings": case "SettingsTab": case "Import": return true
		default: return false
	}
}

/** Each route's screen. */
const screen = (s: Native.H<never>, route: DocWorkspaceRoute, o: { readonly now: string; readonly home: string; readonly created: string | null; readonly ask: { readonly question: string | null; readonly n: number } }, page?: Page) =>
	DocWorkspaceRoute.match(route, {
		Home: () => PageScreen(s, { key: `page:${o.home}`, props: { id: o.home, now: o.now, block: null, ...withPage(page) } }),
		Page: ({ params, search }) => PageScreen(s, { key: `page:${params.id}`, props: { id: params.id, now: o.now, block: search.block ?? null, editing: params.id === o.created, ...withPage(page) } }),
		Database: ({ params }) => DatabaseScreen(s, { key: `database:${params.id}`, props: { id: params.id, now: o.now } }),
		Ask: () => AskScreen(s, { key: `ask:${o.ask.n}`, props: { question: o.ask.question, now: o.now } }),
		AskChat: ({ params }) => AskScreen(s, { key: `ask:${o.ask.n}:${params.chat}`, props: { question: null, chat: params.chat, now: o.now } }),
		Inbox: () => InboxScreen(s, { key: "inbox", props: { now: o.now, ...withPage(page) } }),
		Teamspace: ({ params }) => TeamspaceScreen(s, { key: `teamspace:${params.id}`, props: { id: params.id, ...withPage(page) } }),
		Teamspaces: () => TeamspacesScreen(s, { key: "teamspaces", props: withPage(page) }),
		Trash: () => TrashScreen(s, { key: "trash", props: { now: o.now, ...withPage(page) } }),
		Notifications: () => NotificationsScreen(s, { key: "notifications", props: withPage(page) }),
		Settings: () => SettingsScreen(s, { key: "settings", props: { tab: "ai", ...withPage(page) } }),
		// notifications and agents have screens of their own here
		SettingsTab: ({ params }) => params.tab === "notifications"
			? NotificationsScreen(s, { key: "notifications", props: withPage(page) })
			: params.tab === "agents"
			? AgentsScreen(s, { key: "agents", props: withPage(page) })
			: SettingsScreen(s, { key: "settings", props: { tab: params.tab, ...withPage(page) } }),
		Today: () => TodayScreen(s, { key: "today" }),
		Form: ({ params, search }) => FormScreen(s, { key: `form:${params.collection}:${search.view ?? ""}`, props: { collection: params.collection, view: search.view ?? null } }),
		Public: ({ params, search }) => PublicScreen(s, { key: `public:${params.link}:${search.page ?? ""}`, props: { link: params.link, page: search.page ?? null } }),
		Import: () => ImportScreen(s, { key: "import", props: withPage(page) }),
		NotFound: () => PageScreen(s, { key: `page:${o.home}`, props: { id: o.home, now: o.now, block: null } }),
	})

/** What the screens need, together. */
type Screens = ServicesOf<ReturnType<typeof screen>>

const DocShell = Native.component({
	name: "DocShell",
	props: Schema.Struct({ stack: RouterStack.Stack(DocWorkspaceRoute) }),
	model: DocModel,
	message: DocMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: {
		workspace: { query: GetWorkspace, args: () => ({}) },
		inbox: { query: GetInbox, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, searching: null, ask: { question: null, n: 0 }, opened: 0, created: null, linkMenu: contextMenuClosed, toast: null }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(DocWorkspaceRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		// a place from the tab bar or the drawer takes the screen's place, so it has no way back
		Opened: ($, { href }) => Option.match(DocWorkspaceRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(switchTab(DocWorkspaceRoute, route).pipe(Command.asNoop)) }),
		PressedSearch: ($) => $.evolve({ searching: $.model.opened, opened: (n) => n + 1, drawer: false }),
		ClosedSearch: ($) => $.evolve({ searching: null }),
		OpenedHit: ($, { page, block }) => $.evolve({ searching: null }).run(push(pageRoute(page, block))),
		AskedSearch: ($, { question }) =>
			$.evolve({ searching: null, ask: (a) => ({ question, n: a.n + 1 }) }).run(push(DocWorkspaceRoute.Ask())),
		// a new page starts private, at the top; More on a page makes one inside it
		PressedNewPage: ($) => $.evolve({ drawer: false }).run(CreatePage.make({ parent: null, section: "private" }).pipe(Command.map((id) => DocMessage.CreatedPage({ id })))),
		CreatedPage: ($, { id }) => $.evolve({ created: id }).run(push(pageRoute(id))),
		ChangedLinkMenu: ($, { menu }) => $.evolve({ linkMenu: menu }),
		// a drawer page's action: the menu closes, and Open closes the drawer too
		PickedPageAction: ($, { page, value }) => {
			const pick = pagePick(page, value)
			const closed = $.evolve({ linkMenu: contextMenuClosed })
			if (pick === undefined) return closed
			switch (pick._tag) {
				case "Open": return $.evolve({ linkMenu: contextMenuClosed, drawer: false }).run(push(pageRoute(page)))
				case "Copy": return closed.run(CopyText.make({ text: pageLink(page) }).pipe(Command.map((copied) => DocMessage.CopiedLink({ page, copied }))))
				case "Move": return closed.run(MovePage.make(pick.move).pipe(Command.as(DocMessage.MovedPage({ page, to: pick.move.parent ?? pick.move.section }))))
				case "Trash": return closed.run(TrashPage.make({ page }).pipe(Command.as(DocMessage.TrashedPage({ page }))))
			}
		},
		// the drawer sits outside the Toaster, so its toasts are posted
		CopiedLink: ($, { page, copied }) => $.evolve({ toast: (post) => postToast(post, pickedToast(AsyncResult.getOrElse($.queries.workspace, () => null)?.pages ?? [], page, { _tag: "Copied", copied })) }),
		MovedPage: ($, { page, to }) => $.evolve({ toast: (post) => postToast(post, pickedToast(AsyncResult.getOrElse($.queries.workspace, () => null)?.pages ?? [], page, { _tag: "Moved", to })) }),
		TrashedPage: ($, { page }) => $.evolve({ toast: (post) => postToast(post, pickedToast(AsyncResult.getOrElse($.queries.workspace, () => null)?.pages ?? [], page, { _tag: "Trashed" })) }),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(DocWorkspaceRoute, model.stack, (navigation) => DocMessage.Navigated({ navigation })),
		clock((now) => DocMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => null)
		const pages = workspace?.pages ?? []
		const home = homeOf(pages)
		const names: Names = { spaces: workspace?.teamspaces ?? [], databases: workspace?.databases ?? [], linkedViews: workspace?.linkedViews ?? [] }
		// the lists draw their large titles and scroll them away
		// a page heads itself with its path, icon and title; the bar's title waits until that title is under it
		const headed = (entry: RouterStack.Entry<DocWorkspaceRoute>): Page | undefined => {
			const id = entry.route._tag === "Home" ? home : entry.route._tag === "Page" ? entry.route.params.id : undefined
			const shown = id === undefined ? undefined : pages.find((p) => p.id === id)
			if (shown === undefined) return undefined
			return headedPage(entry, titleOf(entry.route, pages, home, names), titlePast(themeOf(h), { trail: ancestorsOf(pages, shown.id).length > 0, icon: shown.icon !== undefined }))
		}
		const pageFor = (entry: RouterStack.Entry<DocWorkspaceRoute>): Page | undefined =>
			headed(entry) ?? (entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route, pages, home, names), entry.route._tag === "Notifications" || entry.route._tag === "Settings" || entry.route._tag === "SettingsTab" ? "grouped" : undefined) : undefined)
		// a page reads best at full width; one opened from the inbox sits beside it
		const panes = stackPanes(h, {
			entries: model.stack,
			isRecord,
			lists: (route) => route._tag === "Inbox",
			screen: (s, entry): Native.NoTextInput<never, Screens> => screen(s, entry.route, { now: model.now, home, created: model.created, ask: model.ask }, pageFor(entry)),
			empty: EmptyState(h, { title: "Nothing open", hint: "Pick a mention to read the page." }),
		})
		const top = topOf(panes.list)
		const first = panes.list.length === 1 ? panes.list[0] : undefined
		const topEntry = panes.list.at(-1)
		const waiting = AsyncResult.getOrElse(h.queries.inbox, () => [])
		const byId = new Map(pages.map((p) => [p.id, p]))
		// a page without an icon of its own shows the page glyph, so its name lines up with the rest
		const pageLink = (prefix: string, p: TreePage): FrameLink => ({ id: `${prefix}${p.id}`, label: `${p.icon === undefined ? "" : `${p.icon} `}${p.title || "Untitled"}`, href: pageHref(p.id), ...(p.icon === undefined ? { icon: "doc" as const } : {}) })
		const places: ReadonlyArray<FrameLink> = [
			{ id: "home", label: "Home", href: homeHref(), icon: "doc" },
			{ id: "ask", label: "Ask AI", href: askHref(), icon: "spark" },
			{ id: "inbox", label: "Inbox", href: inboxHref(), icon: "inbox", count: inboxBadge(waiting).count || undefined },
		]
		// a teamspace's pages join the menu once the person joins it
		const outside = workspace === null ? new Set<string>() : outsidePages(pages, workspace.teamspaces, me.id)
		const joined = (workspace?.teamspaces ?? []).filter((t) => t.members.some((m) => m.person === me.id))
		const topLevel = (section: "workspace" | "private") => pages.filter((p) => (p.parent ?? null) === null && (p.section ?? "workspace") === section && p.id !== home)
		const favorites = (workspace?.favorites ?? []).flatMap((id) => {
			const p = byId.get(id)
			return p === undefined ? [] : [pageLink("fav:", p)]
		})
		const sections: ReadonlyArray<FrameSection> = [
			{ items: places },
			{ label: "Favorites", items: favorites },
			{ label: "Teamspaces", items: [
				...topLevel("workspace").filter((p) => !outside.has(p.id)).map((p) => pageLink("page:", p)),
				...joined.map((t) => ({ id: `teamspace:${t.id}`, label: `${t.name} members`, href: teamspaceHref(t.id), icon: "people" as const })),
				{ id: "teamspaces", label: "Browse teamspaces", href: teamspacesHref(), icon: "search" as const },
			] },
			{ label: "Private", items: topLevel("private").map((p) => pageLink("page:", p)) },
			{ items: [
				{ id: "today", label: "Today", href: todayHref(), icon: "calendar" },
				{ id: "trash", label: "Trash", href: trashHref(), icon: "trash", count: workspace !== null && workspace.trashed > 0 ? workspace.trashed : undefined },
				{ id: "notifications", label: "Notifications", href: notificationsHref(), icon: "bell" },
				{ id: "agents", label: "Agents", href: settingsHref("agents"), icon: "bot" },
				{ id: "settings", label: "Settings", href: settingsHref(), icon: "settings" },
				{ id: "import", label: "Import", href: importHref(), icon: "upload" },
			], end: true },
		]
		const link = DocWorkspaceRoute.print
		return Toaster(h, {
			post: model.toast,
			// one view around the frame and search, so the toaster sees what both need
			children: (toasts) => h.view.style({ flex: 1 }).children(
				AppFrame(h, {
					overlay: toasts,
					app: { name: company, mark: "O", href: link(DocWorkspaceRoute.Home()) },
					sections,
					tabBar: places,
					current: currentLink(topOf(model.stack), pages, home),
					title: titleOf(top, pages, home, names),
					// a page heads itself; the lists' titles show large
					largeTitle: top._tag !== "Home" && top._tag !== "Page",
					// a list's large title on a first screen; a page's own title on any
					page: first !== undefined ? pageFor(first) : topEntry === undefined ? undefined : headed(topEntry),
					account: { name: me.name, meta: "Head of Product" },
					navigate: (href) => DocMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => DocMessage.ChangedDrawer({ open }) },
					// a page in the drawer: a long press offers Open, Copy link, Move to and Move to trash
					linkMenu: {
						state: model.linkMenu,
						onStateChange: (menu) => DocMessage.ChangedLinkMenu({ menu }),
						entries: (link) => (pageOfLink(link.id) === undefined ? [] : pageMenu(pages, pageOfLink(link.id)!)),
						onSelect: (event, link) => (event._tag === "RequestedPick" && pageOfLink(link) !== undefined ? DocMessage.PickedPageAction({ page: pageOfLink(link)!, value: event.value }) : undefined),
					},
					...(panes.list.length > 1 ? { back: { onPress: DocMessage.PressedBack() } } : {}),
					actions: h.view.style({ flexDirection: "row" }).children(
						Button(h, { label: "Search", iconOnly: true, emphasis: "ghost", icon: Icon(h, "search", 20), onPress: DocMessage.PressedSearch(), testID: "search" }),
						// dims while the page is made, so a slow one isn't pressed twice
						Button(h, { label: "New page", iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 20), onPress: DocMessage.PressedNewPage(), busy: h.isRunning(CreatePage), busyLabel: "Making a page…", testID: "new-page" }),
					),
					main: panes.main,
					...(panes.detail === undefined ? {} : { detail: panes.detail, detailTitle: panes.record === undefined ? undefined : titleOf(panes.record, pages, home, names) }),
				}),
				model.searching !== null && Search(h, {
					key: `search:${model.searching}`,
					props: { now: model.now },
					onEmit: {
						Opened: ({ page, block }) => DocMessage.OpenedHit({ page, block }),
						Asked: ({ question }) => DocMessage.AskedSearch({ question }),
						Closed: () => DocMessage.ClosedSearch(),
					},
				}),
			),
		})
	},
})

const DocNoDeps = Native.component({
	name: "DocWorkspaceNative",
	props: Schema.Struct({ stack: RouterStack.Stack(DocWorkspaceRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => DocShell(h, { props: { stack: h.props.stack } }) }) }),
})

// a zip of a handbook first, so the first pick shows a zip landing as pages
const sampleImports = [
	sampleBytesFile("Handbook.zip", "application/zip", zipFiles([
		{ path: "Handbook/Time off.md", data: "# Time off\n\nAsk your lead a week ahead.\n" },
		{ path: "Handbook/Time off/Holidays.md", data: "# Holidays\n\nTwelve a year, and the week between the holidays.\n" },
		{ path: "Handbook/Team.csv", data: "Name,Role,Started\nAna,Lead,2023-04-03\nTariq,Design,2024-09-16\n" },
	])),
	...sampleFiles,
]

const services = Layer.mergeAll(
	SwitchTab.layer,
	splitPush(isRecord),
	GetWorkspace.layer, GetPage.layer, GetDatabase.layer, GetInbox.layer, GetChat.layer, ListTrash.layer, SearchPages.layer,
	ViewPage.layer, EditPage.layer, MoveBlocks.layer, MovePage.layer, CreatePage.layer, TrashPage.layer, RestorePage.layer, DeletePageForever.layer, FavoritePage.layer, VerifyPage.layer,
	PostComment.layer, EditComment.layer, DeleteComment.layer, ResolveThread.layer, AskQuestion.layer, ClearChat.layer, OpenChat.layer, DeleteChat.layer, LabelChat.layer, GetChats.layer, OpenDailyNote.layer,
	EditCollection.layer, AddRecord.layer, ApplyRowTemplate.layer, EditRecord.layer, SetProperty.layer, FillAi.layer, GenerateRow.layer, ImportRows.layer, SetRowDefault.layer, ChangeSharing.layer,
	GetMyRequest.layer, GetPublicPage.layer, PublishPage.layer, RequestAccess.layer, AnswerRequest.layer, ReadNotices.layer, EditTeamspace.layer, AskToJoin.layer,
	GetNotify.layer, SetNotify.layer, GetPublicForm.layer, SubmitForm.layer, ImportPicked.layer, WriteWithAi.layer, DecideChange.layer, SettleSuggestion.layer, SetPageStyle.layer, PageMarkdown.layer, GetSettings.layer, GetAskApps.layer, ChangeSettings.layer, ChangeApp.layer, SetAi.layer, CreateToken.layer, PreviewLink.layer, RevokeToken.layer, ChangeAgent.layer,
	// the sample's files; an app gives its own pickers with `filePickerLayer`, and its own storage for `SendFile`
	sampleFilePicker(sampleImports),
	SendFile.layer,
	// Copy link writes to the phone's clipboard
	deviceClipboard,
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const DocWorkspaceNative = DocNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(DocsLive))))
