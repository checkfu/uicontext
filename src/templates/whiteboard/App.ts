import * as stylex from "@stylexjs/stylex"
import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { QueryView } from "../../QueryView.ts"
import { EmptyState } from "../../States.ts"
import { SkeletonList } from "../../Skeleton.ts"
import { sx } from "../../Sx.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { frame } from "../../AppFrame.ts"
import { color, space, stroke } from "../../tokens.stylex.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { BoardsTag } from "./domain/Board.ts"
import { BoardPage } from "./pages/BoardPage.ts"
import { BoardsPage } from "./pages/BoardsPage.ts"
import { ChangeBoardLibrary, GetBoardLibrary } from "./queries/BoardLibrary.ts"
import { GetBoard } from "./queries/GetBoard.ts"
import { ListBoards } from "./queries/ListBoards.ts"
import { ReloadBoards } from "./queries/ReloadBoards.ts"
import { BoardRoute } from "./routes.ts"
import { Boards, BoardsLive } from "./services/Boards.ts"
import { firstBoard } from "./services/seed.ts"
import { localeSource } from "../../Locale.ts"

// The whiteboard's root: it holds the route and the clock, loads the board the route names and shows
// it, opened on a frame when the link names one. `WhiteboardApp` reads the route from the Router you
// provide; `Whiteboard` brings its own in-memory Router, for mounting inside another app or a docs page.

const WhiteboardMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: BoardRoute },
	FollowedLink: { href: Schema.String },
	Ticked: { now: Schema.String },
	RequestedOpenSection: { section: Schema.String },
	RequestedBoard: { id: Schema.String },
	RequestedNewBoard: {},
	RequestedAllBoards: {},
	SucceededCreateBoard: { id: Schema.String },
	FailedCreateBoard: {},
	ClickedRetry: {},
})

const WhiteboardModel = Schema.Struct({ route: BoardRoute, now: Schema.String, created: Schema.Number })
type WhiteboardModel = typeof WhiteboardModel.Type

const FollowLinks = followLinks("Whiteboard/FollowLinks", BoardRoute, (href) => WhiteboardMessage.FollowedLink({ href }))
const push = (route: BoardRoute) => Router.push(BoardRoute, route).pipe(Command.asNoop)
// a board as it opens: its bar, then the canvas still empty
const styles = stylex.create({
	loading: { display: "grid", gridTemplateRows: "48px minmax(0, 1fr)", height: "100%" },
	loadingBar: { minWidth: 0, overflow: "hidden", borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, padding: space.md },
})

const boardOf = (route: BoardRoute) => (route._tag === "Board" ? route.params.id : firstBoard)
/** Whether a route shows the list of boards rather than one board. */
const listing = (route: BoardRoute) => route._tag === "Boards" || (route._tag === "Home" && route.search.section === undefined)
const sectionOf = (route: BoardRoute) => (route._tag === "Home" || route._tag === "Board" ? route.search.section : undefined)

/** Starts a blank board and opens it. */
export class CreateBoard extends Command.Service<CreateBoard>()("whiteboard/CreateBoard", {
	args: { id: Schema.String, name: Schema.String },
	success: WhiteboardMessage,
	invalidates: () => [BoardsTag],
}) {
	static readonly layer = this.toLayer(Boards.useSync((boards) => ({ id, name }) =>
		boards.create(id, name).pipe(Effect.match({ onSuccess: (b) => WhiteboardMessage.SucceededCreateBoard({ id: b.id }), onFailure: () => WhiteboardMessage.FailedCreateBoard() }))))
}

const WhiteboardAgent = Agent.contract({
	component: "Whiteboard",
	message: WhiteboardMessage,
	id: () => "whiteboard",
	label: () => "Whiteboard",
	snapshot: { schema: Schema.Struct({ path: Schema.String }), from: (model: WhiteboardModel) => ({ path: BoardRoute.print(model.route) }) },
	actions: {
		RequestedOpenSection: { description: "Bring a frame into view by its id. On the retro board: well, improve, actions or flow. On the checkout board: cart, ship, pay or done." },
		RequestedBoard: { description: "Open a board by id: retro or checkout" },
	},
})

export const WhiteboardNoDeps = Html.component({
	name: "Whiteboard",
	props: Schema.Struct({ route: Schema.optional(BoardRoute) }),
	model: WhiteboardModel,
	message: WhiteboardMessage,
	reads: { locale: localeSource },
	queries: {
		board: { query: GetBoard, args: ({ model }) => (listing(model.route) || model.route._tag === "NotFound" ? undefined : { id: boardOf(model.route) }) },
		boards: { query: ListBoards, args: () => ({}) },
	},
}).make({
	init: ($) => ({ route: $.props.route ?? BoardRoute.Home({ search: {} }), now: sampleNow, created: 0 }),
	subscriptions: ($) => [
		Router.subscription(BoardRoute, $.model.route, (route) => WhiteboardMessage.ChangedRoute({ route })),
		clock((now) => WhiteboardMessage.Ticked({ now })),
		WhiteboardAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		FollowedLink: ($, { href }) => Option.match(BoardRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		Ticked: ($, { now }) => $.evolve({ now }),
		RequestedOpenSection: ($, { section }) => $.run(push(BoardRoute.Board({ params: { id: boardOf($.model.route) }, search: { section } }))),
		RequestedBoard: ($, { id }) => $.run(push(BoardRoute.Board({ params: { id }, search: {} }))),
		RequestedNewBoard: ($) => {
			const n = $.model.created + 1
			return $.set({ ...$.model, created: n }).run(CreateBoard.make({ id: `board-${n}`, name: n === 1 ? "Untitled board" : `Untitled board ${n}` }))
		},
		RequestedAllBoards: ($) => $.run(push(BoardRoute.Boards({ search: {} }))),
		SucceededCreateBoard: ($, { id }) => $.run(push(BoardRoute.Board({ params: { id }, search: {} }))),
		FailedCreateBoard: ($) => $.model,
		ClickedRetry: ($) => $.run(ReloadBoards.make()),
	},
	view: (h, { route, now }) => {
		const result = h.queries.board
		const boards = AsyncResult.isSuccess(h.queries.boards) ? h.queries.boards.value : []
		const section = sectionOf(route)
		const home = BoardRoute.print(BoardRoute.Home({ search: {} }))
		const body = listing(route)
			? BoardsPage(h, { key: "boards", props: { folder: route._tag === "Boards" ? (route.search.folder ?? null) : null, now } })
			: route._tag === "NotFound"
			? h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, { headingLevel: 2, title: "Page not found", hint: "This link doesn't match a board.", actions: [h.a.attrs({ href: home }).children("See all boards")] }))
			: AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "BoardNotFound")
				? h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, { headingLevel: 2, title: "This board didn't open", hint: "It may have been deleted, or the link is wrong.", actions: [h.a.attrs({ href: home }).children("See all boards")] }))
				: QueryView(h, result, {
					label: "Opening the board",
					fill: true,
					loading: () => h.div.attrs({ "aria-busy": "true", ...sx(styles.loading) }).children(
						h.div.attrs(sx(styles.loadingBar)).children(SkeletonList(h, { label: "Opening the board", count: 1 })),
						h.div(),
					),
					copy: { Unreachable: "Couldn’t load this board." },
					retry: WhiteboardMessage.ClickedRetry(),
					ready: (board) => BoardPage(h, {
						key: board.id,
						props: { initialBoard: board, boards, now, ...(section !== undefined && { section }) },
						onEmit: (event) => (event._tag === "RequestedBoard" ? WhiteboardMessage.RequestedBoard({ id: event.id }) : event._tag === "RequestedAllBoards" ? WhiteboardMessage.RequestedAllBoards() : WhiteboardMessage.RequestedNewBoard()),
					}),
				})
		return h.div.attrs(sx(frame.root, frame.column)).onMount(FollowLinks()).children(body)
	},
})

export const WhiteboardApp = WhiteboardNoDeps.pipe(Component.provide(Layer.mergeAll(GetBoard.layer, ListBoards.layer, CreateBoard.layer, GetBoardLibrary.layer, ChangeBoardLibrary.layer).pipe(Layer.provideMerge(BoardsLive))))

export const Whiteboard = WhiteboardApp.pipe(Component.provide((props: { readonly route?: BoardRoute | undefined }) =>
	inMemory({ routes: BoardRoute, url: BoardRoute.print(props.route ?? BoardRoute.Home({ search: {} })) })))
