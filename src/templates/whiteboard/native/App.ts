import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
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
// and a board keeps the rest of the width.

const WhiteboardMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(BoardRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
})

const WhiteboardModel = Schema.Struct({
	stack: RouterStack.Stack(BoardRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
})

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
	queries: { boards: { query: ListBoards, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(BoardRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) =>
			Option.match(BoardRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(push(route)) }),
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
		return AppFrame(h, {
			app: { name: "Whiteboard", mark: "W", href: home },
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
		})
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
