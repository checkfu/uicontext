import { Command, Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Swipe } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { swipeListLabels } from "./locale/en/swipeList.ts"
import { EnterNew } from "./Motion.ts"

const { t } = labels(swipeListLabels)

// SwipeList: rows a phone user swipes to act on, as a mail inbox, notifications or a task list
// work: swipe left to archive, right to mark read. The action's color and name show under the row as
// it moves, and a swipe far or fast enough does it. Each action is also a button on the row, shown on
// hover or focus, so a mouse, the keyboard and a screen reader reach it too.
//
//   SwipeList(h, { key: "inbox", props: { label: "Inbox", items, left: archive, right: markRead },
//     onEmit: { Acted: ({ id, action }) => Msg.Acted({ id, action }) } })
//
// The kit's Swipe follows the finger. An action with `removes` slides the row away and the app drops
// it; one without (mark read) slides it away and back, as the app updates it.

export const SwipeAction = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	tone: Schema.Literals(["danger", "warning", "success", "info", "neutral"]),
	/** the app drops the row after it; the row slides away for good */
	removes: Schema.optional(Schema.Boolean),
})
export type SwipeAction = typeof SwipeAction.Type

export const SwipeItem = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	description: Schema.optional(Schema.String),
	/** at the row's end: "9:41", "2d" */
	meta: Schema.optional(Schema.String),
	/** drawn bolder, with a dot */
	unread: Schema.optional(Schema.Boolean),
})
export type SwipeItem = typeof SwipeItem.Type

export const SwipeListProps = Schema.Struct({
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

export const SwipeListEvents = UiSchema.TaggedEnum({ Acted: { id: Schema.String, action: Schema.String } })

const Message = UiSchema.TaggedEnum({
	Swiped: { id: Schema.String, event: Swipe.Event },
	Exited: { id: Schema.String },
	Pressed: { id: Schema.String, side: Schema.Literals(["left", "right"]) },
})

// the slide out takes motion.slow (250ms); the action lands once it has
const WaitExit = Command.make("SwipeList.WaitExit", { args: { id: Schema.String } }, ({ id }) => Effect.sleep(260).pipe(Effect.as(Message.Exited({ id }))))

const Leaving = Schema.Struct({ id: Schema.String, side: Schema.Literals(["left", "right"]) })

const enter = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })

const styles = stylex.create({
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderRadius: corner.card, overflow: "hidden", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	row: {
		position: "relative",
		overflow: "hidden",
		borderBlockEndWidth: { default: stroke.hairline, ":last-child": 0 },
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
		animationName: enter,
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
	},
	under: {
		position: "absolute",
		insetBlock: 0,
		display: "flex",
		alignItems: "center",
		paddingInline: space.lg,
		overflow: "hidden",
		fontSize: font.sm,
		fontWeight: 600,
		color: color.accentFg,
		whiteSpace: "nowrap",
	},
	// physical sides: a swipe moves the row left or right on the screen in every direction
	// eslint-disable-next-line no-restricted-syntax -- uncovered on the screen's left by a swipe right
	underLeft: { left: 0, justifyContent: "flex-start", inlineSize: "max(0px, var(--swipe-movement-x, 0px))" },
	// eslint-disable-next-line no-restricted-syntax -- uncovered on the screen's right by a swipe left
	underRight: { right: 0, justifyContent: "flex-end", inlineSize: "max(0px, calc(-1 * var(--swipe-movement-x, 0px)))" },
	full: { inlineSize: "100%" },
	danger: { backgroundColor: color.danger },
	warning: { backgroundColor: color.warning },
	success: { backgroundColor: color.success },
	info: { backgroundColor: color.info },
	neutral: { backgroundColor: color.muted },
	front: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "10px minmax(0, 1fr) auto",
		alignItems: "center",
		columnGap: space.md,
		minBlockSize: 56,
		paddingBlock: space.sm,
		paddingInline: space.md,
		backgroundColor: color.panel,
		translate: "var(--swipe-movement-x, 0px) 0",
		transitionProperty: "translate",
		transitionDuration: { default: motion.slow, "@media (prefers-reduced-motion: reduce)": "0s" },
		transitionTimingFunction: motion.easeOut,
		userSelect: "none",
	},
	dragging: { transitionProperty: "none" },
	goneLeft: { translate: "-100% 0" },
	goneRight: { translate: "100% 0" },
	dot: { inlineSize: 8, blockSize: 8, borderRadius: corner.pill, backgroundColor: "transparent" },
	dotOn: { backgroundColor: color.info },
	text: { display: "grid", gap: 2, minInlineSize: 0 },
	title: { fontSize: font.base, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	titleUnread: { fontWeight: 600 },
	description: { fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	end: { display: "flex", alignItems: "center", gap: space.xs },
	meta: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	actions: {
		display: "flex",
		gap: space.xxs,
		// out of sight until the row is hovered or holds focus; always reachable by Tab
		opacity: { default: 0, ":is(li:hover *)": { default: 0, "@media (hover: hover) and (pointer: fine)": 1 }, ":focus-within": 1 },
		inlineSize: { default: 0, ":is(li:hover *)": { default: 0, "@media (hover: hover) and (pointer: fine)": "auto" }, ":focus-within": "auto" },
		overflow: "hidden",
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
	},
	action: {
		blockSize: `calc(${density.control} - 4px)`,
		paddingInline: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 500,
		cursor: "pointer",
		whiteSpace: "nowrap",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	srOnly: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	empty: { margin: 0, paddingBlock: space.xl, paddingInline: space.lg, textAlign: "center", fontSize: font.sm, color: color.muted },
})

export const SwipeList = Html.component({
	name: "SwipeList",
	props: SwipeListProps,
	model: Schema.Struct({
		dragging: Schema.NullOr(Schema.String),
		leaving: Schema.NullOr(Leaving),
		/** a row that slid away and stays is drawn anew under its next round, so it comes back clean */
		rounds: Schema.Array(Schema.Struct({ id: Schema.String, n: Schema.Number })),
	}),
	message: Message,
	events: SwipeListEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ dragging: null, leaving: null, rounds: [] }),
	update: {
		Swiped: ($, { id, event }) => {
			if (event._tag === "Started") return $.evolve({ dragging: id })
			if (event._tag === "Cancelled") return $.evolve({ dragging: null })
			const side = event.direction === "left" ? "left" : "right"
			return $.evolve({ dragging: null, leaving: { id, side } }).run(WaitExit.make({ id }))
		},
		Exited: ($, { id }) => {
			const leaving = $.model.leaving
			if (leaving === null || leaving.id !== id) return $.model
			const action = leaving.side === "left" ? $.props.left : $.props.right
			const bumped = (rounds: ReadonlyArray<{ readonly id: string; readonly n: number }>) => [...rounds.filter((r) => r.id !== id), { id, n: (rounds.find((r) => r.id === id)?.n ?? 0) + 1 }]
			const next = $.evolve({ leaving: null, rounds: (r) => (action?.removes === true ? r : bumped(r)) })
			return action === undefined ? next : next.emit(SwipeListEvents.Acted({ id, action: action.id }))
		},
		Pressed: ($, { id, side }) => {
			const action = side === "left" ? $.props.left : $.props.right
			return action === undefined || $.model.leaving !== null ? $.model : $.evolve({ leaving: { id, side } }).run(WaitExit.make({ id }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const directions = [...(props.left === undefined ? [] : ["left" as const]), ...(props.right === undefined ? [] : ["right" as const])]
		if (props.items.length === 0) return h.div.attrs(sx(styles.list)).children(h.p.attrs({ role: "status", ...sx(styles.empty) }).children(props.empty ?? t(h, "swipeList.nothingHere")))
		const button = (item: SwipeItem, side: "left" | "right", action: SwipeAction | undefined) =>
			action === undefined
				? null
				: h.button.attrs({ type: "button", "aria-label": `${action.label}: ${item.title}`, ...sx(styles.action) }).on("click", Message.Pressed({ id: item.id, side })).children(action.label)
		return h.ul.attrs({ "aria-label": props.label, ...sx(styles.list) }).onMount(EnterNew({ key: "" })).children(
			props.items.map((item) => {
				const round = model.rounds.find((r) => r.id === item.id)?.n ?? 0
				const leaving = model.leaving?.id === item.id ? model.leaving.side : null
				return h.li
					.key(`${item.id}-${round}`)
					.attrs(sx(styles.row))
					.onMount(Swipe.TrackSwipe({ directions: leaving === null ? directions : [], distance: 96 }).pipe(Mount.map((event) => Message.Swiped({ id: item.id, event }))))
					.children(
						props.right === undefined ? null : h.div.attrs({ "aria-hidden": "true", ...sx(styles.under, styles.underLeft, styles[props.right.tone], leaving === "right" && styles.full) }).children(props.right.label),
						props.left === undefined ? null : h.div.attrs({ "aria-hidden": "true", ...sx(styles.under, styles.underRight, styles[props.left.tone], leaving === "left" && styles.full) }).children(props.left.label),
						h.div
							.attrs(sx(styles.front, model.dragging === item.id && styles.dragging, leaving === "left" && styles.goneLeft, leaving === "right" && styles.goneRight))
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, item.unread && styles.dotOn) }),
								h.div.attrs(sx(styles.text)).children(
									h.span.attrs({ dir: "auto", ...sx(styles.title, item.unread && styles.titleUnread) }).children(item.unread === true ? [h.span.attrs(sx(styles.srOnly)).children(t(h, "swipeList.unread")), item.title] : item.title),
									item.description === undefined ? null : h.span.attrs({ dir: "auto", ...sx(styles.description) }).children(item.description),
								),
								h.div.attrs(sx(styles.end)).children(
									h.div.attrs(sx(styles.actions)).children(button(item, "right", props.right), button(item, "left", props.left)),
									item.meta === undefined ? null : h.span.attrs(sx(styles.meta)).children(item.meta),
								),
							),
					)
			}),
		)
	},
})
