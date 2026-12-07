import { Command, Component, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { Glyph } from "./domain/Glyph.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What a swipe list is, on any host: its rows and actions, and what a swipe or a press does. Each
// host follows the finger its own way (the browser's kit Swipe, a phone's Pan) and says where a
// swipe started, moved and ended; the core slides the row away and asks the app once it has.
// The browser's view is SwipeList.ts, the phone's native/SwipeList.ts.

export const SwipeAction = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	tone: Schema.Literals(["danger", "warning", "success", "info", "neutral"]),
	/** the app drops the row after it; the row slides away for good */
	removes: Schema.optional(Schema.Boolean),
})
export type SwipeAction = typeof SwipeAction.Type

export const SwipeItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	description: Schema.optional(Schema.String),
	/** at the row's end: "9:41", "2d" */
	meta: Schema.optional(Schema.String),
	/** drawn bolder, with a dot */
	unread: Schema.optional(Schema.Boolean),
	/** a mark before the text: who it's from, its status */
	glyph: Schema.optional(Glyph),
	/** where a tap on the row goes: a path the app's routes parse */
	href: Schema.optional(Schema.String),
})
export type SwipeItem = typeof SwipeItem.Type

export const SwipeListProps = /* @__PURE__ */ Schema.Struct({
	label: Schema.String,
	items: Schema.Array(SwipeItem),
	/** what a swipe to the left does */
	left: Schema.optional(SwipeAction),
	/** what a swipe to the right does */
	right: Schema.optional(SwipeAction),
	/** what the list says with no rows */
	empty: Schema.optional(Schema.String),
})
export type SwipeListProps = typeof SwipeListProps.Type

export const SwipeListEvents = /* @__PURE__ */ UiSchema.TaggedEnum({ Acted: { id: Schema.String, action: Schema.String } })

const Side = /* @__PURE__ */ Schema.Literals(["left", "right"])
export type SwipeSide = typeof Side.Type

export const SwipeListMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a finger took the row */
	Started: { id: Schema.String },
	/** it moved this far from where it started, in points; a host that moves the row itself needn't say */
	Dragged: { id: Schema.String, dx: Schema.Number },
	/** it let go: far or fast enough to one side, or `null` to settle back */
	Released: { id: Schema.String, side: Schema.NullOr(Side) },
	/** the row has slid out of sight */
	Exited: { id: Schema.String },
	/** an action's button, or a screen reader's action */
	Pressed: { id: Schema.String, side: Side },
	/** the list's width, so a host can slide a row out by it */
	Measured: { width: Schema.Number },
})
export type SwipeListMessage = typeof SwipeListMessage.Type

// the slide out takes motion.slow (250ms); the action lands once it has
const WaitExit = /* @__PURE__ */ Command.make("SwipeList.WaitExit", { args: { id: Schema.String } }, ({ id }) => Effect.sleep(260).pipe(Effect.as(SwipeListMessage.Exited({ id }))))

export const SwipeListModel = /* @__PURE__ */ Schema.Struct({
	dragging: Schema.NullOr(Schema.String),
	/** how far the held row has moved */
	dx: Schema.Number,
	leaving: Schema.NullOr(Schema.Struct({ id: Schema.String, side: Side })),
	/** a row that slid away and stays is drawn anew under its next round, so it comes back clean */
	rounds: Schema.Array(Schema.Struct({ id: Schema.String, n: Schema.Number })),
	width: Schema.Number,
})
export type SwipeListModel = typeof SwipeListModel.Type

/** How far a swipe goes before letting go does its action. */
export const SWIPE_DISTANCE = 96

/** The action a swipe to `side` does. */
export const actionOn = (props: SwipeListProps, side: SwipeSide) => (side === "left" ? props.left : props.right)

const SwipeListDefinition = /* @__PURE__ */ Component.define({
	name: "SwipeList",
	props: SwipeListProps,
	model: SwipeListModel,
	message: SwipeListMessage,
	events: SwipeListEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The swipe list with no view: hosts finish it with `Html.component(SwipeListLogic)` or `Native.component(SwipeListLogic)`. */
export const SwipeListLogic = SwipeListDefinition.logic({
	init: () => ({ dragging: null, dx: 0, leaving: null, rounds: [], width: 0 }),
	update: ($, message) =>
		SwipeListMessage.match(message, {
			Started: ({ id }) => ($.model.leaving === null ? $.evolve({ dragging: id, dx: 0 }) : $.model),
			Dragged: ({ id, dx }) => ($.model.dragging === id ? $.evolve({ dx }) : $.model),
			Released: ({ id, side }) =>
				side === null || actionOn($.props, side) === undefined || $.model.leaving !== null
					? $.evolve({ dragging: null, dx: 0 })
					: $.evolve({ dragging: null, leaving: { id, side } }).run(WaitExit.make({ id })),
			Exited: ({ id }) => {
				const leaving = $.model.leaving
				if (leaving === null || leaving.id !== id) return $.model
				const action = actionOn($.props, leaving.side)
				const bumped = (rounds: ReadonlyArray<{ readonly id: string; readonly n: number }>) => [...rounds.filter((r) => r.id !== id), { id, n: (rounds.find((r) => r.id === id)?.n ?? 0) + 1 }]
				const next = $.evolve({ leaving: null, dx: 0, rounds: (r) => (action?.removes === true ? r : bumped(r)) })
				return action === undefined ? next : next.emit(SwipeListEvents.Acted({ id, action: action.id }))
			},
			Pressed: ({ id, side }) =>
				actionOn($.props, side) === undefined || $.model.leaving !== null ? $.model : $.evolve({ leaving: { id, side } }).run(WaitExit.make({ id })),
			Measured: ({ width }) => ($.model.width === width ? $.model : $.evolve({ width })),
		}),
})
