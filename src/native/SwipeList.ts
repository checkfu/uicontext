import * as Animation from "@effect/ui-native/kit/Animation"
import { Link } from "@effect/ui-native/kit/Link"
import { Pan } from "@effect/ui-native/kit/Pan"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { swipeListLabels } from "../locale/en/swipeList.ts"
import { actionOn, SWIPE_DISTANCE, type SwipeAction, type SwipeItem, SwipeListLogic, SwipeListMessage, type SwipeSide } from "../SwipeList.core.ts"
import { GlyphView } from "./Glyph.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

export { SwipeAction, SwipeItem, SwipeListEvents, SwipeListProps } from "../SwipeList.core.ts"

const { t } = labels(swipeListLabels)

// Swipe List on a phone: rows you swipe to act on, as a mail inbox or a task list: left to archive,
// right to mark read. The row follows the finger over its action's color and name; let go far or
// fast enough and it slides away, and the app hears `Acted` once it has. A row with `href` opens
// it on a tap, through the app's router. A screen reader offers the
// same actions on each row. Past 50 rows the list draws only what's on screen, and scrolls itself.
//
//   SwipeList(h, { props: { label: "Inbox", items, left: archive, right: markRead }, onEmit: { Acted: ({ id, action }) => Msg.Acted({ id, action }) } })

const styles = themed((t) => ({
	list: { borderRadius: t.corner.card, borderCurve: "continuous", overflow: "hidden", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	scroll: { flex: 1 },
	row: { overflow: "hidden" },
	ruled: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	under: { position: "absolute", top: 0, bottom: 0, start: 0, end: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: t.space.xl },
	underEnd: { justifyContent: "flex-end" },
	underText: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.accentFg },
	front: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.listRow, paddingVertical: t.space.sm, paddingHorizontal: t.space.lg, backgroundColor: t.color.panel },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill },
	dotOn: { backgroundColor: t.color.info },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	titleUnread: { fontWeight: t.weight.semibold },
	description: { ...t.type.body, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	empty: { ...t.type.body, color: t.color.muted, textAlign: "center", paddingVertical: t.space.xl, paddingHorizontal: t.space.lg },
} as const))

const toneOf = (t: Theme, action: SwipeAction) => (action.tone === "neutral" ? t.color.muted : t.color[action.tone])

/** Where a let-go sends the row: past the distance, or flicked, toward a side that has an action. */
const sideOf = (dx: number, vx: number): SwipeSide | null =>
	dx <= -SWIPE_DISTANCE || (vx < -0.5 && dx < 0) ? "left" : dx >= SWIPE_DISTANCE || (vx > 0.5 && dx > 0) ? "right" : null

export const SwipeList = Native.component(SwipeListLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		if (props.items.length === 0) {
			return h.view.style(s.list).children(h.text.style(s.empty).prop("role", "status").children(props.empty ?? t(h, "swipeList.nothingHere")))
		}
		const sides = (["left", "right"] as const).filter((side) => actionOn(props, side) !== undefined)
		// a row slides out by the list's width; before the list is laid out, by far enough
		const away = model.width > 0 ? model.width : 800
		const slide = theme.motion.move === 0 ? Animation.immediate : Animation.timing({ duration: theme.motion.slow })

		const row = (item: SwipeItem, index: number) => {
			const leaving = model.leaving?.id === item.id ? model.leaving.side : null
			const held = model.dragging === item.id
			const dx = leaving === "left" ? -away : leaving === "right" ? away : held ? model.dx : 0
			// the action the row uncovers: a swipe left shows the left action at the end
			const shown = dx < 0 ? props.left : dx > 0 ? props.right : undefined
			const pan = Pan(h, {
				// a row with `href` is a link: a tap goes there through the app's router
				...(item.href === undefined ? {} : { element: Link(h, { href: item.href }).prop("role", "link") }),
				props: { axis: "x", threshold: 8 },
				...(sides.length === 0 || leaving !== null
					? {}
					: {
							onStart: SwipeListMessage.Started({ id: item.id }),
							onMove: (g: { readonly dx: number }) => SwipeListMessage.Dragged({ id: item.id, dx: clamp(g.dx, props.left !== undefined, props.right !== undefined) }),
							onEnd: (g: { readonly dx: number; readonly vx: number }) => SwipeListMessage.Released({ id: item.id, side: sideOf(g.dx, g.vx) }),
							onCancel: SwipeListMessage.Released({ id: item.id, side: null }),
						}),
			})
				.style(s.front)
				.prop("accessible", true)
				.prop("accessibilityLabel", [item.unread === true ? `${t(h, "swipeList.unread")}${item.title}` : item.title, item.description, item.meta].filter((x) => x !== undefined).join(", "))
				.prop("accessibilityActions", sides.map((side) => ({ name: side, label: actionOn(props, side)!.label })))
				.prop("testID", `swipe-${item.id}`)
				.on("accessibilityAction", ({ actionName }) => (actionName === "left" || actionName === "right" ? SwipeListMessage.Pressed({ id: item.id, side: actionName }) : undefined))
			const front = Animation.style(pan, { transform: [{ translateX: dx }] }, held ? Animation.immediate : leaving !== null ? slide : Animation.spring({ overshootClamping: true }))
				.children(
					h.view.style({ ...s.dot, ...(item.unread === true ? s.dotOn : {}) }),
					item.glyph !== undefined && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, item.glyph, 32)),
					h.view.style(s.text).children(
						h.text.style({ ...s.title, ...(item.unread === true ? s.titleUnread : {}) }).prop("numberOfLines", 1).children(item.title),
						item.description !== undefined && h.text.style(s.description).prop("numberOfLines", 1).children(item.description),
					),
					item.meta !== undefined && h.text.style(s.meta).children(item.meta),
				)
			return h.view
				.key(`${item.id}-${model.rounds.find((r) => r.id === item.id)?.n ?? 0}`)
				.style({ ...s.row, ...(index > 0 ? s.ruled : {}) })
				.children(
					shown !== undefined &&
						h.view
							.style({ ...s.under, ...(dx < 0 ? s.underEnd : {}), backgroundColor: toneOf(theme, shown) })
							.prop("importantForAccessibility", "no-hide-descendants")
							.children(h.text.style(s.underText).children(shown.label)),
					front,
				)
		}

		const onLayout = ({ layout }: { readonly layout: { readonly width: number } }) => (layout.width === model.width ? undefined : SwipeListMessage.Measured({ width: layout.width }))
		if (props.items.length <= 50) {
			return h.view.style(s.list).prop("role", "list").prop("accessibilityLabel", props.label).on("layout", onLayout).children(props.items.map(row))
		}
		return VirtualList(h, {
			props: { keys: props.items.map((i) => i.id), itemSize: 64 },
			view: (list) =>
				list
					.list(h.scroll.style({ ...s.scroll, ...s.list }).prop("accessibilityLabel", props.label).on("layout", onLayout))
					.children(list.items.map((index) => list.item({ element: row(props.items[index]!, index), index }))),
		})
	},
})

// a row moves only toward a side that has an action
const clamp = (dx: number, left: boolean, right: boolean) => (dx < 0 && !left ? 0 : dx > 0 && !right ? 0 : dx)
