import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { ConfirmDialog, Dialog } from "../../../native/Dialog.ts"
import { TextField } from "../../../native/TextField.ts"
import { contextMenuClosed, ContextMenuState, type MenuEntry } from "../../../Menu.core.ts"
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
import type { LibraryChange } from "../domain/Design.ts"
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
// A long press on a folder in the drawer opens, renames or deletes it; on a page of an open file, it
// opens, renames or moves the page.

/** The file a route opens, if any. */
const fileOf = (route: DesignRoute) => (route._tag === "File" || route._tag === "Page" ? route.params.file : null)

const DesignMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(DesignRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	ChangedLinkMenu: { menu: ContextMenuState },
	PickedPageAction: { page: Schema.String, value: Schema.String },
	PickedFolderAction: { folder: Schema.String, value: Schema.String },
	TypedName: { name: Schema.String },
	PressedSaveName: {},
	ClosedRename: {},
	ConfirmedDeleteFolder: {},
	ClosedDeleteFolder: {},
	Saved: {},
})

const DesignModel = Schema.Struct({
	stack: RouterStack.Stack(DesignRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** a drawer link's long-press menu */
	linkMenu: ContextMenuState,
	/** the page or folder being renamed from that menu, and its name so far */
	renaming: Schema.NullOr(Schema.Struct({ kind: Schema.Literals(["page", "folder"]), id: Schema.String, name: Schema.String })),
	/** the folder whose delete is being confirmed */
	deleting: Schema.NullOr(Schema.String),
})

type PageEntry = { readonly id: string; readonly name: string }

/** A drawer page's actions: Open and Rename, and a move for each way it can go. */
const pageEntries = (pages: ReadonlyArray<PageEntry>, id: string): ReadonlyArray<MenuEntry> => {
	const at = pages.findIndex((p) => p.id === id)
	if (at < 0) return []
	return [
		{ _tag: "Item", value: "open", label: "Open" },
		{ _tag: "Item", value: "rename", label: "Rename…" },
		...(at > 0 ? [{ _tag: "Item" as const, value: "up", label: "Move up" }] : []),
		...(at < pages.length - 1 ? [{ _tag: "Item" as const, value: "down", label: "Move down" }] : []),
	]
}

/** A drawer folder's actions. */
const folderEntries: ReadonlyArray<MenuEntry> = [
	{ _tag: "Item", value: "open", label: "Open" },
	{ _tag: "Item", value: "rename", label: "Rename…" },
	{ _tag: "Item", value: "delete", label: "Delete folder…", tone: "danger" },
]

/** The pages with `id` moved `by` places, or the same pages when it can't go there. */
const movedPage = (pages: ReadonlyArray<PageEntry>, id: string, by: number): ReadonlyArray<PageEntry> => {
	const from = pages.findIndex((p) => p.id === id)
	const to = from + by
	if (from < 0 || to < 0 || to >= pages.length) return pages
	const next = [...pages]
	const [page] = next.splice(from, 1)
	next.splice(to, 0, page!)
	return next
}



const savePages = (file: string, pages: ReadonlyArray<PageEntry>, at: string) =>
	SavePageList.make({ file, pages: pages.map((p) => ({ id: p.id, name: p.name })), at }).pipe(Command.match({ onSuccess: () => DesignMessage.Saved(), onFailure: () => DesignMessage.Saved() }))

const changeLibrary = (change: LibraryChange, at: string) =>
	ChangeLibrary.make({ change, at }).pipe(Command.match({ onSuccess: () => DesignMessage.Saved(), onFailure: () => DesignMessage.Saved() }))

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
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, linkMenu: contextMenuClosed, renaming: null, deleting: null }),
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
		ChangedLinkMenu: ($, { menu }) => $.evolve({ linkMenu: menu }),
		// the list saves whole, as the Pages sheet saves it; the drawer shows the new order at once after
		PickedPageAction: ($, { page, value }) => {
			const closed = $.evolve({ linkMenu: contextMenuClosed })
			const file = fileOf(topOf($.model.stack))
			const pages = AsyncResult.getOrElse($.queries.file, () => undefined)?.pages ?? []
			const named = pages.find((p) => p.id === page)
			if (file === null || named === undefined) return closed
			switch (value) {
				case "open": return $.evolve({ linkMenu: contextMenuClosed, drawer: false }).run(Router.replace(DesignRoute, DesignRoute.Page({ params: { file, page } })).pipe(Command.asNoop))
				case "rename": return $.evolve({ linkMenu: contextMenuClosed, drawer: false, renaming: { kind: "page", id: page, name: named.name } })
				case "up": case "down": return closed.run(savePages(file, movedPage(pages, page, value === "up" ? -1 : 1), $.model.now))
				default: return closed
			}
		},
		PickedFolderAction: ($, { folder, value }) => {
			const closed = $.evolve({ linkMenu: contextMenuClosed })
			const named = AsyncResult.getOrElse($.queries.library, () => undefined)?.folders.find((f) => f.id === folder)
			if (named === undefined) return closed
			switch (value) {
				case "open": return $.evolve({ linkMenu: contextMenuClosed, drawer: false }).run(switchTab(DesignRoute, DesignRoute.Files({ search: { folder } })).pipe(Command.asNoop))
				case "rename": return $.evolve({ linkMenu: contextMenuClosed, drawer: false, renaming: { kind: "folder", id: folder, name: named.name } })
				case "delete": return $.evolve({ linkMenu: contextMenuClosed, drawer: false, deleting: folder })
				default: return closed
			}
		},
		TypedName: ($, { name }) => $.evolve({ renaming: (r) => (r === null ? null : { ...r, name }) }),
		PressedSaveName: ($) => {
			const r = $.model.renaming
			const name = r?.name.trim() ?? ""
			if (r === null || name === "") return $.model
			const closed = $.evolve({ renaming: null })
			if (r.kind === "folder") {
				const before = AsyncResult.getOrElse($.queries.library, () => undefined)?.folders.find((f) => f.id === r.id)?.name
				return before === name ? closed : closed.run(changeLibrary({ _tag: "RenameFolder", id: r.id, name }, $.model.now))
			}
			const file = fileOf(topOf($.model.stack))
			const pages = AsyncResult.getOrElse($.queries.file, () => undefined)?.pages ?? []
			if (file === null || pages.find((p) => p.id === r.id)?.name === name) return closed
			return closed.run(savePages(file, pages.map((p) => ({ id: p.id, name: p.id === r.id ? name : p.name })), $.model.now))
		},
		ClosedRename: ($) => $.evolve({ renaming: null }),
		// its files stay, at the top; a folder deleted while open leaves the screen on All files
		ConfirmedDeleteFolder: ($) => {
			const folder = $.model.deleting
			if (folder === null) return $.model
			const top = topOf($.model.stack)
			const closed = $.evolve({ deleting: null }).run(changeLibrary({ _tag: "DeleteFolder", id: folder }, $.model.now))
			return top._tag === "Files" && top.search.folder === folder ? closed.run(switchTab(DesignRoute, DesignRoute.Files({ search: {} })).pipe(Command.asNoop)) : closed
		},
		ClosedDeleteFolder: ($) => $.evolve({ deleting: null }),
		Saved: ($) => $.model,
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
		const renaming = model.renaming
		const rename = Dialog(h, {
			key: "rename",
			open: renaming !== null,
			title: renaming?.kind === "folder" ? "Rename folder" : "Rename page",
			onOpenChange: (o) => (o ? undefined : DesignMessage.ClosedRename()),
			children: [TextField(h, { key: "name", label: "Name", value: renaming?.name ?? "", returnKey: "done", onChange: (name) => DesignMessage.TypedName({ name }), onSubmit: DesignMessage.PressedSaveName(), testID: "drawer-name" })],
			footer: [
				Button(h, { label: "Cancel", emphasis: "ghost", onPress: DesignMessage.ClosedRename() }).key("cancel"),
				Button(h, { label: "Save", tone: "accent", disabled: (renaming?.name ?? "").trim() === "", onPress: DesignMessage.PressedSaveName(), testID: "drawer-name-save" }).key("save"),
			],
		})
		const deletingName = folders.find((f) => f.id === model.deleting)?.name ?? ""
		const confirmDelete = ConfirmDialog(h, {
			key: "delete-folder",
			open: model.deleting !== null,
			title: `Delete the folder “${deletingName}”?`,
			description: "Its files stay, at the top.",
			confirmLabel: "Delete folder",
			onCancel: DesignMessage.ClosedDeleteFolder(),
			onConfirm: DesignMessage.ConfirmedDeleteFolder(),
		})
		return h.view.style({ flex: 1 }).children(AppFrame(h, {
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
			// a long press on a folder opens, renames or deletes it; on a page of the open file, it opens, renames or moves it
			linkMenu: {
				state: model.linkMenu,
				onStateChange: (menu) => DesignMessage.ChangedLinkMenu({ menu }),
				entries: (link) => (open !== null ? pageEntries(pages, link.id) : folders.some((f) => f.id === link.id) ? folderEntries : []),
				onSelect: (event, link) => (event._tag !== "RequestedPick" ? undefined
					: open !== null ? DesignMessage.PickedPageAction({ page: link, value: event.value })
					: DesignMessage.PickedFolderAction({ folder: link, value: event.value })),
			},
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
		}), rename, confirmDelete)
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
