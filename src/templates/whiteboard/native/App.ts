import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { Dialog } from "../../../native/Dialog.ts"
import { TextField } from "../../../native/TextField.ts"
import { contextMenuClosed, ContextMenuState, MenuEvents } from "../../../Menu.core.ts"
import { can, fileEntries, type LibraryChange } from "../../../canvas/FileLibrary.core.ts"
import { makeRequestNonce } from "../../../RequestNonce.ts"
import { type Page, pageOf, withPage } from "../../../native/LargeTitle.ts"
import { LayoutProvider, type ServicesOf, screenTransition } from "../../../native/Layout.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { localeSource } from "../../../locale/key.ts"
import { pushTo, topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { ChangeBoardLibrary, GetBoardLibrary } from "../queries/BoardLibrary.ts"
import { GetBoard } from "../queries/GetBoard.ts"
import { ListBoards } from "../queries/ListBoards.ts"
import { BoardRoute, boardHref } from "../routes.ts"
import { BoardsLive } from "../services/Boards.ts"
import { SaveShapes, SaveThreads } from "./commands.ts"
import { BoardList } from "./screens/BoardList.ts"
import { BoardScreen } from "./screens/BoardScreen.ts"

// The whiteboard on a phone or a tablet: the team's boards, and a board to draw on with the
// browser's tools and rules, move around, inspect, and comment on.
// Same routes, queries and Boards service as the browser's. On a tablet the boards sit in a sidebar
// and a board keeps the rest of the width. A long press on a board in the drawer opens, renames,
// duplicates or trashes it.

const WhiteboardMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(BoardRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	ChangedLinkMenu: { menu: ContextMenuState },
	PickedBoardAction: { board: Schema.String, event: MenuEvents },
	TypedName: { name: Schema.String },
	PressedSaveName: {},
	ClosedRename: {},
	Saved: {},
})

const WhiteboardModel = Schema.Struct({
	stack: RouterStack.Stack(BoardRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** a drawer board's long-press menu */
	linkMenu: ContextMenuState,
	/** the board being renamed from that menu, and its name so far */
	renaming: Schema.NullOr(Schema.Struct({ board: Schema.String, name: Schema.String })),
	/** names the copies the menu makes */
	nonce: Schema.String,
	made: Schema.Number,
})

const BOARD = "board:"

const changeLibrary = (change: LibraryChange, at: string) =>
	ChangeBoardLibrary.make({ change, at }).pipe(Command.match({ onSuccess: () => WhiteboardMessage.Saved(), onFailure: () => WhiteboardMessage.Saved() }))

const push = pushTo(BoardRoute)


/** Each route's screen. */
const screen = (s: Native.H<never>, route: BoardRoute, now: string, page?: Page) =>
	BoardRoute.match(route, {
		Home: () => BoardList(s, { key: "list", props: { folder: null, now, ...withPage(page) } }),
		Boards: ({ search }) => BoardList(s, { key: "list", props: { folder: search.folder ?? null, now, ...withPage(page) } }),
		Board: ({ params }) => BoardScreen(s, { key: `board:${params.id}`, props: { id: params.id, now } }),
		NotFound: () => BoardList(s, { key: "list", props: { folder: null, now, ...withPage(page) } }),
	})

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const WhiteboardShell = Native.component({
	name: "WhiteboardShell",
	props: Schema.Struct({ stack: RouterStack.Stack(BoardRoute) }),
	model: WhiteboardModel,
	message: WhiteboardMessage,
	reads: { theme: themeSource, locale: localeSource },
	// the library says what the person may do with each board, as its own menu does
	queries: { boards: { query: ListBoards, args: () => ({}) }, library: { query: GetBoardLibrary, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, linkMenu: contextMenuClosed, renaming: null, nonce: makeRequestNonce().slice(0, 6), made: 0 }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(BoardRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) =>
			Option.match(BoardRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(push(route)) }),
		ChangedLinkMenu: ($, { menu }) => $.evolve({ linkMenu: menu }),
		PickedBoardAction: ($, { board, event }) => {
			const closed = $.evolve({ linkMenu: contextMenuClosed })
			const file = AsyncResult.getOrElse($.queries.library, () => undefined)?.files.find((f) => f.id === board)
			if (file === undefined) return closed
			if (event._tag === "RequestedPickRadio")
				return can(file.role, "editor") ? closed.run(changeLibrary({ _tag: "MoveFile", id: board, folder: event.value === "" ? null : event.value }, $.model.now)) : closed
			if (event._tag !== "RequestedPick") return closed
			const top = topOf($.model.stack)
			switch (event.value) {
				case "open": return $.evolve({ linkMenu: contextMenuClosed, drawer: false }).run(push(BoardRoute.Board({ params: { id: board }, search: {} })))
				case "rename": return can(file.role, "editor") ? $.evolve({ linkMenu: contextMenuClosed, drawer: false, renaming: { board, name: file.name } }) : closed
				case "duplicate": return $.evolve({ linkMenu: contextMenuClosed, made: (n) => n + 1 }).run(changeLibrary({ _tag: "DuplicateFile", id: board, copy: `board-${$.model.nonce}-${$.model.made}` }, $.model.now))
				// a board trashed while open leaves for the boards; Trash in the list brings it back
				case "trash": {
					if (!can(file.role, "owner")) return closed
					const trash = changeLibrary({ _tag: "TrashFile", id: board }, $.model.now)
					if (top._tag !== "Board" || top.params.id !== board) return closed.run(trash)
					const leave = $.model.stack.length > 1 ? Router.Back.make().pipe(Command.asNoop) : Router.replace(BoardRoute, BoardRoute.Home({ search: {} })).pipe(Command.asNoop)
					return $.evolve({ linkMenu: contextMenuClosed, drawer: false }).run(trash, leave)
				}
				default: return closed
			}
		},
		TypedName: ($, { name }) => $.evolve({ renaming: (r) => (r === null ? null : { ...r, name }) }),
		PressedSaveName: ($) => {
			const r = $.model.renaming
			const name = r?.name.trim() ?? ""
			if (r === null || name === "") return $.model
			const closed = $.evolve({ renaming: null })
			const before = AsyncResult.getOrElse($.queries.library, () => undefined)?.files.find((f) => f.id === r.board)?.name
			return before === name ? closed : closed.run(changeLibrary({ _tag: "RenameFile", id: r.board, name }, $.model.now))
		},
		ClosedRename: ($) => $.evolve({ renaming: null }),
		Saved: ($) => $.model,
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(BoardRoute, model.stack, (navigation) => WhiteboardMessage.Navigated({ navigation })),
		clock((now) => WhiteboardMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const top = topOf(model.stack)
		const boards = AsyncResult.getOrElse(h.queries.boards, () => [])
		const home = BoardRoute.print(BoardRoute.Home({ search: {} }))
		const sections: ReadonlyArray<FrameSection> = [
			{ items: [{ id: "boards", label: "Boards", href: home, icon: "board" }] },
			{ label: "Recent", items: boards.map((b) => ({ id: `board:${b.id}`, label: b.name, href: boardHref(b.id), icon: "grid" })) },
		]
		const title = top._tag === "Board" ? (boards.find((b) => b.id === top.params.id)?.name ?? "Board") : "Boards"
		// the board list draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<BoardRoute>): Page | undefined =>
			entry.id === model.stack[0]?.id && entry.route._tag !== "Board" ? pageOf(entry, "Boards") : undefined
		const first = model.stack.length === 1 ? model.stack[0] : undefined
		const library = AsyncResult.getOrElse(h.queries.library, () => undefined)
		const renaming = model.renaming
		const rename = Dialog(h, {
			key: "rename-board",
			open: renaming !== null,
			title: "Rename board",
			onOpenChange: (o) => (o ? undefined : WhiteboardMessage.ClosedRename()),
			children: [TextField(h, { key: "name", label: "Name", value: renaming?.name ?? "", returnKey: "done", onChange: (name) => WhiteboardMessage.TypedName({ name }), onSubmit: WhiteboardMessage.PressedSaveName(), testID: "board-name" })],
			footer: [
				Button(h, { label: "Cancel", emphasis: "ghost", onPress: WhiteboardMessage.ClosedRename() }).key("cancel"),
				Button(h, { label: "Save", tone: "accent", disabled: (renaming?.name ?? "").trim() === "", onPress: WhiteboardMessage.PressedSaveName(), testID: "board-name-save" }).key("save"),
			],
		})
		return h.view.style({ flex: 1 }).children(AppFrame(h, {
			app: { name: "Whiteboard", mark: "W", href: home },
			// a long press on a board opens, renames, duplicates or trashes it
			linkMenu: {
				state: model.linkMenu,
				onStateChange: (menu) => WhiteboardMessage.ChangedLinkMenu({ menu }),
				entries: (link) => {
					const file = library?.files.find((f) => `${BOARD}${f.id}` === link.id)
					// what the boards list's own menu offers, less what the trash needs
					return file === undefined || file.trashed ? [] : fileEntries(h, file, library?.folders ?? [])
				},
				onSelect: (event, link) => (link.startsWith(BOARD) ? WhiteboardMessage.PickedBoardAction({ board: link.slice(BOARD.length), event }) : undefined),
			},
			sections,
			current: top._tag === "Board" ? `board:${top.params.id}` : "boards",
			title,
			navigate: (href) => WhiteboardMessage.Opened({ href }),
			drawer: { open: model.drawer, onOpenChange: (open) => WhiteboardMessage.ChangedDrawer({ open }) },
			// a board ends in its tools
			bottomBar: top._tag === "Board",
			largeTitle: top._tag !== "Board",
			page: first === undefined ? undefined : pageFor(first),
			...(model.stack.length > 1 ? { back: { onPress: WhiteboardMessage.PressedBack() } } : {}),
			main: Stack(h, {
				transition: screenTransition(h),
				entries: model.stack,
				screen: (s, entry): Native.NoTextInput<never, ScreenServices> => screen(s, entry.route, model.now, pageFor(entry)),
			}),
		}), rename)
	},
})

const WhiteboardNoDeps = Native.component({
	name: "WhiteboardNative",
	props: Schema.Struct({ stack: RouterStack.Stack(BoardRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => WhiteboardShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(ListBoards.layer, GetBoard.layer, SaveShapes.layer, SaveThreads.layer, GetBoardLibrary.layer, ChangeBoardLibrary.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const WhiteboardNative = WhiteboardNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(BoardsLive))))
