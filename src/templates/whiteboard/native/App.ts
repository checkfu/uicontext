import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { LayoutProvider, layoutSource, type ServicesOf } from "../../../native/Layout.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { localeSource } from "../../../locale/key.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { GetBoard } from "../queries/GetBoard.ts"
import { ListBoards } from "../queries/ListBoards.ts"
import { BoardRoute, boardHref } from "../routes.ts"
import { BoardsLive } from "../services/Boards.ts"
import { SaveThreads } from "./commands.ts"
import { BoardList } from "./screens/BoardList.ts"
import { BoardScreen } from "./screens/BoardScreen.ts"

// The whiteboard on a phone is a viewer: the team's boards, and a board you pan and zoom around,
// tap a shape to inspect it, and read and add comments. Drawing and editing stay in the browser.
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

const topOf = (stack: RouterStack.Stack<BoardRoute>) => stack[stack.length - 1]!.route

/** Each route's screen. */
const screen = (s: Native.H<never>, route: BoardRoute, now: string) =>
	BoardRoute.match(route, {
		Home: () => BoardList(s, { key: "list", props: {} }),
		Board: ({ params }) => BoardScreen(s, { key: `board:${params.id}`, props: { id: params.id, now } }),
		NotFound: () => BoardList(s, { key: "list", props: {} }),
	})

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const WhiteboardShell = Native.component({
	name: "WhiteboardShell",
	props: Schema.Struct({ stack: RouterStack.Stack(BoardRoute) }),
	model: WhiteboardModel,
	message: WhiteboardMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: { boards: { query: ListBoards, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(BoardRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) =>
			Option.match(BoardRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(Router.push(BoardRoute, route).pipe(Command.asNoop)) }),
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
		return AppFrame(h, {
			app: { name: "Whiteboard", mark: "W", href: home },
			sections,
			current: top._tag === "Board" ? `board:${top.params.id}` : "boards",
			title,
			navigate: (href) => WhiteboardMessage.Opened({ href }),
			drawer: { open: model.drawer, onOpenChange: (open) => WhiteboardMessage.ChangedDrawer({ open }) },
			...(model.stack.length > 1 ? { back: { onPress: WhiteboardMessage.PressedBack() } } : {}),
			main: Stack(h, {
				entries: model.stack,
				screen: (s, { route }): Native.NoTextInput<never, ScreenServices> => screen(s, route, model.now),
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

const services = Layer.mergeAll(ListBoards.layer, GetBoard.layer, SaveThreads.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const WhiteboardNative = WhiteboardNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(BoardsLive))))
