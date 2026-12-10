import { Image, type ImageStyle } from "@effect/ui-native/kit/Image"
import { Modal } from "@effect/ui-native/kit/Modal"
import { Pan } from "@effect/ui-native/kit/Pan"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { SafeArea } from "@effect/ui-native/kit/SafeArea"
import * as StatusBar from "@effect/ui-native/kit/StatusBar"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { LightboxCoreMessage, LightboxLogic, ZOOM } from "../Lightbox.core.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { lightboxLabels } from "../locale/en/lightbox.ts"
import { sheetLabels } from "../locale/en/sheet.ts"
import { Icon, PathIcon } from "./Icon.ts"
import { alpha, type Theme, themed, themeFor, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

const { t } = labels({ ...lightboxLabels, ...sheetLabels })

// The lightbox on a phone: the same pictures and rules as the browser's (../Lightbox.core.ts). A tap
// on a thumbnail opens it full screen on dark; a swipe goes to the next or the one before, a tap
// zooms in where it lands and dragging looks around, a tap again zooms out. The strip underneath
// jumps to any picture; Back or the close button closes.

const ZOOM_IN = "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM14 14l-3.5-3.5M5 7h4M7 5v4"
const ZOOM_OUT = "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM14 14l-3.5-3.5M5 7h4"
// how far a finger travels, mostly sideways, before it counts as a swipe
const SWIPE = 48

// enlarged around the point pressed, as fractions of the picture
const zoomAt = (x: number, y: number): ImageStyle => ({
	transform: [{ scale: ZOOM }],
	transformOrigin: [`${Math.round(x * 100)}%` as const, `${Math.round(y * 100)}%` as const, 0],
})

const NativeMessage = UiSchema.TaggedEnum({
	MeasuredStage: { x: Schema.Number, y: Schema.Number, width: Schema.Number, height: Schema.Number },
})

// the viewer is dark in both schemes, so pictures read as they are
const dark = (t: Theme) => themeFor({ name: t.name, scheme: "dark", reduceMotion: false, fonts: {} })

const styles = themed((t) => {
	const d = dark(t)
	return {
		grid: { gap: t.space.sm },
		row: { flexDirection: "row", gap: t.space.sm },
		cell: { flex: 1, minWidth: 0 },
		thumb: { aspectRatio: 4 / 3, borderRadius: t.corner.control, borderCurve: "continuous", overflow: "hidden", backgroundColor: t.color.hover },
		thumbPressed: { transform: [{ scale: t.motion.press }] },
		fill: { width: "100%", height: "100%" },
		viewer: { flex: 1, backgroundColor: d.color.app },
		bar: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
		count: { ...t.type.control, flex: 1, color: d.color.fg, opacity: 0.8, fontVariant: ["tabular-nums"] },
		tool: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
		toolPressed: { backgroundColor: alpha(t.color.onMedia, 0.12), transform: [{ scale: t.motion.press }] },
		stage: { flex: 1, overflow: "hidden", alignItems: "center", justifyContent: "center" },
		caption: { gap: t.space.xxs, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, minHeight: t.density.control },
		captionText: { ...t.type.body, color: d.color.fg, textAlign: "center" },
		credit: { fontSize: t.font.xs, color: d.color.muted, textAlign: "center" },
		strip: { flexGrow: 0 },
		stripBody: { gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
		stripThumb: { width: 56, height: 44, borderRadius: t.corner.tag, borderWidth: 2, borderColor: "transparent", overflow: "hidden", opacity: 0.55 },
		stripOn: { borderColor: d.color.fg, opacity: 1 },
		ink: { color: d.color.fg },
	} as const
})

/** Thumbnails that open full screen, one at a time, with swipes, zoom and a strip. */
export const Lightbox = Native.component(LightboxLogic, {
	message: NativeMessage,
	model: Schema.Struct({ stage: Schema.Struct({ x: Schema.Number, y: Schema.Number, width: Schema.Number, height: Schema.Number }) }),
}).make({
	init: () => ({ stage: { x: 0, y: 0, width: 0, height: 0 } }),
	update: {
		MeasuredStage: ($, stage) => $.evolve({ stage: { x: stage.x, y: stage.y, width: stage.width, height: stage.height } }),
	},
	// open, it's dark from edge to edge: the status bar's text goes light over it
	subscriptions: ({ model }) => [model.open ? StatusBar.configure({ style: "light-content" }) : null],
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const ink = s.ink.color
		const props = h.props
		const base = props.id ?? "lightbox"
		const items = props.items
		const n = items.length
		const columns = Math.max(1, props.columns ?? 2)
		const item = items[model.index]
		const rtl = localeRead(h)?.direction === "rtl"
		const stage = model.stage
		// a point on the screen as fractions of the stage
		const at = (x: number, y: number) => ({
			x: stage.width === 0 ? 0.5 : Math.min(1, Math.max(0, (x - stage.x) / stage.width)),
			y: stage.height === 0 ? 0.5 : Math.min(1, Math.max(0, (y - stage.y) / stage.height)),
		})
		const tool = (label: string, onPress: LightboxCoreMessage, icon: "zoomIn" | "zoomOut" | "close", pressed?: boolean) =>
			Pressable(h, { onPress, props: { ...pressFeedback(s.toolPressed), hitSlop: 4 } })
				.style(s.tool)
				.prop("role", "button")
				.prop("accessibilityLabel", label)
				.prop("accessibilityState", pressed === undefined ? undefined : { selected: pressed })
				.children(
					icon === "close"
						? Icon(h, "close", { size: 20, color: ink })
						: PathIcon(h, icon === "zoomOut" ? ZOOM_OUT : ZOOM_IN, { size: 20, viewBox: 16, color: ink, strokeWidth: 1.6 }),
				)

		const thumb = (i: number) => {
			const it = items[i]
			if (it === undefined) return h.view.key(`:pad-${i}`).style(s.cell)
			return Pressable(h, { onPress: LightboxCoreMessage.OpenedAt({ index: i }), props: { ...pressFeedback(s.thumbPressed) } })
				.key(it.id)
				.style({ ...s.cell, ...s.thumb })
				.prop("role", "button")
				.prop("accessibilityLabel", t(h, "lightbox.altOpenFullSize", { alt: it.alt }))
				.children(Image(h, { source: { uri: it.thumb ?? it.src }, resizeMode: "cover" }).style(s.fill).prop("importantForAccessibility", "no"))
		}
		// rows of equal cells; the last row is padded so its thumbnails keep their width
		const grid = h.view
			.style(s.grid)
			.prop("accessibilityLabel", props.label)
			.prop("testID", base)
			.children(
				Array.from({ length: Math.ceil(n / columns) }, (_, row) =>
					h.view.key(String(row)).style(s.row).children(Array.from({ length: columns }, (_, c) => thumb(row * columns + c))),
				),
			)

		// the picture; a press on it zooms in there, and the pan around it takes drags and swipes
		const picture =
			item === undefined
				? h.view
				: h.view
						.style(s.stage)
						.prop("accessibilityLabel", item.alt)
						.prop("role", "img")
						.on("layout", ({ layout }) => NativeMessage.MeasuredStage({ x: layout.x, y: layout.y, width: layout.width, height: layout.height }))
						.children(
							Image(h, { source: { uri: item.src, width: item.width, height: item.height }, resizeMode: "contain" })
								.key(item.id)
								.style({ ...s.fill, ...(model.zoomed ? zoomAt(model.x, model.y) : {}) })
								.prop("importantForAccessibility", "no"),
						)
		const viewer =
			!model.open || item === undefined
				? null
				: Modal(h, { onRequestClose: () => LightboxCoreMessage.ChangedOpen({ open: false }), animationType: theme.motion.move === 0 ? "none" : "fade", statusBarTranslucent: true })
						.key(`${base}-viewer`)
						// dark from edge to edge, under the status bar too, so its light text reads on it
						.children(h.view.style(s.viewer).children(
							SafeArea(h).style(s.viewer).prop("accessibilityViewIsModal", true).prop("accessibilityLabel", props.label).children(
								h.view.style(s.bar).children(
									h.text.style(s.count).prop("accessibilityLiveRegion", "polite").children(t(h, "lightbox.nOfN", { n: model.index + 1, n2: n })),
									tool(
										model.zoomed ? t(h, "lightbox.zoomOut") : t(h, "lightbox.zoomIn"),
										LightboxCoreMessage.ClickedZoom({ zoom: !model.zoomed }),
										model.zoomed ? "zoomOut" : "zoomIn",
										model.zoomed,
									),
									tool(t(h, "sheet.close"), LightboxCoreMessage.ChangedOpen({ open: false }), "close"),
								),
								Pan(h, {
									element: Pressable(h, { element: picture, onPress: (p) => LightboxCoreMessage.ClickedStage(at(p.x, p.y)) }),
									props: { threshold: 12 },
									// zoomed, a drag looks around; otherwise a sideways fling goes on or back
									onMove: (g) => (model.zoomed ? LightboxCoreMessage.MovedOnStage(at(g.moveX, g.moveY)) : undefined),
									onEnd: (g) =>
										model.zoomed || n < 2 || Math.abs(g.dx) < SWIPE || Math.abs(g.dx) < Math.abs(g.dy) * 1.5
											? undefined
											: LightboxCoreMessage.Swiped({ by: (g.dx < 0) !== rtl ? 1 : -1 }),
								}),
								h.view.style(s.caption).children(
									h.text.style(s.captionText).children(item.caption ?? item.alt),
									item.credit !== undefined && h.text.style(s.credit).children(item.credit),
								),
								n < 2
									? null
									: h.scroll
											.horizontal()
											.style(s.strip)
											.contentContainerStyle(s.stripBody)
											.prop("accessibilityLabel", t(h, "lightbox.allPictures"))
											.children(
												items.map((it, i) =>
													Pressable(h, { onPress: LightboxCoreMessage.Went({ index: i }) })
														.key(it.id)
														.style({ ...s.stripThumb, ...(i === model.index ? s.stripOn : {}) })
														.prop("role", "button")
														.prop("accessibilityLabel", `${i + 1}: ${it.alt}`)
														.prop("accessibilityState", a11yState({ selected: i === model.index }))
														.children(Image(h, { source: { uri: it.thumb ?? it.src }, resizeMode: "cover" }).style(s.fill)),
												),
											),
							),
						))

		return h.view.children(grid, viewer)
	},
})
