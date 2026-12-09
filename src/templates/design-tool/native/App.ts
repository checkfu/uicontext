import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame } from "../../../native/AppFrame.ts"
import { LayoutProvider, screenTransition } from "../../../native/Layout.ts"
import { pageOf, withPage } from "../../../native/LargeTitle.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { localeSource } from "../../../locale/key.ts"
import { topOf, switchTab, SwitchTab } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { GetFile } from "../queries/GetFile.ts"
import { DesignRoute, filesHref, pageHref, settingsHref } from "../routes.ts"
import { settingsTabs } from "../domain/Settings.ts"
import { AddTrigger, ChangeSettings, GetSettings, MakeGrant } from "../queries/Settings.ts"
import { SettingsScreen } from "./screens/Settings.ts"
import { TRASH } from "../../../canvas/FileLibrary.core.ts"
import { ChangeLibrary, GetLibrary } from "../queries/GetLibrary.ts"
import { MakeImages } from "../queries/Imagery.ts"
import { ImageryLive } from "../services/Imagery.ts"
import { DesignLive } from "../services/Design.ts"
import { DesignAgentLive } from "../services/DesignAgent.ts"
import { SaveFollowers, SavePage, SavePageList, SaveSharing, SaveThread, SaveTokens, SaveVersion, SaveWires } from "./commands.ts"
import { AskAgent, CanvasScreen } from "./screens/Canvas.ts"
import { FilesScreen } from "./screens/Files.ts"
import { PagesSheet } from "./screens/Pages.ts"
import { ShareSheet } from "./screens/ShareSheet.ts"
import { TokenModeProvider } from "./tokenMode.ts"

// The design tool on a phone or a tablet. Home is the team's files, with folders and the trash in
// the drawer; a file opens on top of it. In a file: pan and zoom a page, select, move, resize and
// turn layers, draw boxes, ellipses, text and ink, read a layer's properties, browse the layers, and
// read and add comments. Its pages are in the drawer, and a page picked there takes the place of the
// one showing; Pages in the top bar renames and reorders them, and Share says who can open the file.
// The design agent draws on a page too. Over the same routes, queries and service as the browser's.

/** The file a route opens, if any. */
const fileOf = (route: DesignRoute) => (route._tag === "File" || route._tag === "Page" ? route.params.file : null)

const DesignMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(DesignRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
})

const DesignModel = Schema.Struct({ stack: RouterStack.Stack(DesignRoute), now: Schema.String, drawer: Schema.Boolean })



const DesignShell = Native.component({
	name: "DesignShell",
	props: Schema.Struct({ stack: RouterStack.Stack(DesignRoute) }),
	model: DesignModel,
	message: DesignMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		file: { query: GetFile, args: ({ model }) => { const id = fileOf(topOf(model.stack)); return id === null ? undefined : { id } } },
		library: { query: GetLibrary, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(DesignRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		// a page of the open file takes the top screen's place; files and folders go home first
		Opened: ($, { href }) => Option.match(DesignRoute.parse(href), {
			onNone: () => $.model,
			onSome: (route) => $.evolve({ drawer: false }).run(
				fileOf(route) !== null && fileOf(route) === fileOf(topOf($.model.stack))
					? Router.replace(DesignRoute, route).pipe(Command.asNoop)
					: switchTab(DesignRoute, route).pipe(Command.asNoop),
			),
		}),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(DesignRoute, model.stack, (navigation) => DesignMessage.Navigated({ navigation })),
		clock((now) => DesignMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const top = topOf(model.stack)
		const open = fileOf(top)
		const file = open === null ? undefined : AsyncResult.getOrElse(h.queries.file, () => undefined)
		const library = AsyncResult.getOrElse(h.queries.library, () => undefined)
		const pages = file?.pages ?? []
		const first = pages[0]?.id ?? ""
		const current = top._tag === "Page" ? top.params.page : top._tag === "Files" ? (top.search.folder ?? "all") : top._tag === "Settings" || top._tag === "SettingsTab" ? "settings" : first
		const folders = library?.folders ?? []
		const place = top._tag === "Files" ? (top.search.folder ?? null) : null
		const settingsTab = top._tag === "SettingsTab" ? top.params.tab : null
		const inSettings = top._tag === "Settings" || top._tag === "SettingsTab"
		const placeName = inSettings
			? (settingsTabs.find((t) => t.value === settingsTab)?.label ?? "Settings")
			: place === TRASH ? "Trash" : (folders.find((f) => f.id === place)?.name ?? "Files")
		// the files list and the settings index draw their large title at their top, so it scrolls
		// away with them; the settings groups sit on their gray ground, the bar included
		const bottom = model.stack[0]
		const filesPage = model.stack.length !== 1 || bottom === undefined ? undefined
			: top._tag === "Files" ? pageOf(bottom, placeName)
			: top._tag === "Settings" ? pageOf(bottom, placeName, "grouped")
			: undefined
		return AppFrame(h, {
			app: { name: "Design", mark: "D", href: filesHref() },
			sections: open === null
				? [{ label: "Files", items: [
					{ id: "all", label: "All files", href: filesHref(), icon: "files" as const },
					...folders.map((f) => ({ id: f.id, label: f.name, href: filesHref(f.id), icon: "folder" as const })),
					{ id: TRASH, label: "Trash", href: filesHref(TRASH), icon: "trash" as const },
				] }, { label: "Team", items: [{ id: "settings", label: "Settings", href: settingsHref(), icon: "settings" as const }] }]
				: [{ label: file?.name ?? "Pages", items: pages.map((p) => ({ id: p.id, label: p.name, href: pageHref(open, p.id), icon: "doc" as const })) }],
			current,
			title: open === null ? placeName : (pages.find((p) => p.id === current)?.name ?? file?.name ?? "Design"),
			...(file === undefined ? {} : { account: { name: file.me.name, meta: file.project } }),
			navigate: (href) => DesignMessage.Opened({ href }),
			...(open === null
				? {}
				: {
					actions: h.view.style({ flexDirection: "row", alignItems: "center" }).children(
						ShareSheet(h, { key: `share:${open}`, props: { file: open } }),
						PagesSheet(h, { key: `pages:${open}`, props: { file: open, current, now: model.now } }),
					),
				}),
			drawer: { open: model.drawer, onOpenChange: (open) => DesignMessage.ChangedDrawer({ open }) },
			// the canvas's tools and the files list run to the bottom edge; settings sit on their gray ground
			bottomBar: !inSettings,
			...(inSettings ? { ground: "grouped" as const } : {}),
			// the canvas takes the room a large title would; the files list has one
			largeTitle: open === null && settingsTab === null,
			page: filesPage,
			...(model.stack.length > 1 ? { back: { onPress: DesignMessage.PressedBack(), label: settingsTab !== null ? "Settings" : "Files" } } : {}),
			main: Stack(h, {
				transition: screenTransition(h),
				entries: model.stack,
				screen: (s, entry) => {
					const route = entry.route
					const id = fileOf(route)
					if (route._tag === "Settings" || route._tag === "SettingsTab") return SettingsScreen(s, { key: `settings:${route._tag === "SettingsTab" ? route.params.tab : ""}`, props: { tab: route._tag === "SettingsTab" ? route.params.tab : null, now: model.now, ...withPage(entry.id === bottom?.id ? filesPage : undefined) } })
					if (id === null) return FilesScreen(s, { key: `files:${route._tag === "Files" ? (route.search.folder ?? "") : ""}`, props: { folder: route._tag === "Files" ? (route.search.folder ?? null) : null, now: model.now, ...withPage(entry.id === bottom?.id ? filesPage : undefined) } })
					const page = route._tag === "Page" ? route.params.page : (id === open ? first : "")
					const node = route._tag === "Page" ? (route.search.node ?? null) : null
					return CanvasScreen(s, { key: `page:${id}:${page}:${node ?? ""}`, props: { file: id, page, node, now: model.now } })
				},
			}),
		})
	},
})

const DesignNoDeps = Native.component({
	name: "DesignToolNative",
	props: Schema.Struct({ stack: RouterStack.Stack(DesignRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => TokenModeProvider(h, { view: () => DesignShell(h, { props: { stack: h.props.stack } }) }) }) }),
})

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const DesignToolNative = DesignNoDeps.pipe(Component.provide(Layer.mergeAll(SwitchTab.layer, GetFile.layer, GetLibrary.layer, ChangeLibrary.layer, SavePage.layer, SaveFollowers.layer, SaveTokens.layer, SaveWires.layer, SaveVersion.layer, SavePageList.layer, SaveSharing.layer, SaveThread.layer, GetSettings.layer, ChangeSettings.layer, MakeGrant.layer, AddTrigger.layer, AskAgent.layer.pipe(Layer.provideMerge(DesignAgentLive)), MakeImages.layer.pipe(Layer.provideMerge(ImageryLive))).pipe(Layer.provideMerge(DesignLive))))
