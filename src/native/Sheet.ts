import { KeyboardAvoidingView } from "@effect/ui-native/kit/KeyboardAvoidingView"
import { Modal } from "@effect/ui-native/kit/Modal"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { SafeArea } from "@effect/ui-native/kit/SafeArea"
import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { sheetLabels } from "../locale/en/sheet.ts"
import { type LayoutValue, WithLayout } from "./Layout.ts"
import { alpha, themed, themeOf, pressFeedback } from "./Theme.ts"

const { t } = labels(sheetLabels)

// Sheet on a phone: a panel over the screen, from the bottom (the default) or an edge, in a native
// modal window. Back on Android, a press on the dimmed screen and the close button ask to close. The
// caller owns whether it's open: pass `open`, and store what `onOpenChange` asks for.
//
// From a medium window up, a sheet from the bottom is a dialog in the middle of the screen, and one
// from an edge keeps a width a hand can reach across. It reads the window's size itself.
//
//   Sheet(h, { open: model.filters, title: "Filters", onOpenChange: (open) => Msg.ChangedFilters({ open }),
//     children: [...], footer: [...] })

/** `right` and `left` are `end` and `start` in a left-to-right language. */
export type SheetSide = "end" | "start" | "bottom" | "right" | "left"

/** `R` is what the body needs, such as the Router for its links. */
export interface SheetOptions<M, R = never> {
	/** names the sheet among others in the same view; needed for more than one */
	readonly key?: string | undefined
	/** whether the sheet shows; the caller keeps it */
	readonly open: boolean
	/** the edge it comes in from; the bottom by default, the way phones show sheets */
	readonly side?: SheetSide | undefined
	/** the width of a side sheet, as a share of the screen */
	readonly size?: "sm" | "md" | "lg" | undefined
	/** the sheet's heading and accessible name; empty for content that names itself */
	readonly title: string
	/** names the sheet without showing the heading, where the body opens with the same name */
	readonly titleHidden?: boolean | undefined
	/** a sentence under the heading */
	readonly description?: string | undefined
	/** a request to close (Back, a press outside, the close button): the Model decides */
	readonly onOpenChange: (open: boolean) => M | undefined
	/** the sheet's body */
	readonly children: Native.NoTextInput<M, R>
	/** actions at the bottom, the primary one last */
	readonly footer?: Native.NoTextInput<M> | undefined
	/** `grouped` for a sheet of inset groups (GroupedList.ts' GroupedSection): the panel takes their gray ground */
	readonly ground?: "grouped" | undefined
	/** over the sheet and its scrim, inside the safe area, taking no presses of its own: the app's toasts while it's open */
	readonly overlay?: Native.NoTextInput<M, R> | undefined
}

const widths = { sm: "70%", md: "85%", lg: "100%" } as const

/** A side sheet's width on a tablet, where a share of the screen would be a wall. */
const wideWidths = { sm: 320, md: 400, lg: 560 } as const

// Android's sheets and dialogs round to 28 and carry a slimmer handle further down; iOS keeps the
// theme's corner and its grabber
const styles = themed((t) => ({
	frame: { flex: 1 },
	overlay: { position: "absolute", inset: 0 },
	scrim: { position: "absolute", inset: 0, backgroundColor: t.color.scrim },
	bottom: { flex: 1, justifyContent: "flex-end" },
	center: { flex: 1, justifyContent: "center", alignItems: "center", padding: t.space.xxl },
	panelCenter: { width: "100%", maxWidth: 560, maxHeight: "85%", borderRadius: t.os === "android" ? 28 : t.corner.modal, borderCurve: "continuous", overflow: "hidden" },
	side: { flex: 1, flexDirection: "row" },
	sideEnd: { justifyContent: "flex-end" },
	panel: {
		backgroundColor: t.color.overlay,
		...t.shadow.modal,
	},
	panelBottom: { maxHeight: "90%", borderTopStartRadius: t.os === "android" ? 28 : t.corner.modal, borderTopEndRadius: t.os === "android" ? 28 : t.corner.modal, borderCurve: "continuous" },
	panelSide: { height: "100%", flexDirection: "column" },
	// Android: the panel's color carries on under the navigation bar, below the screen's safe area
	flat: { elevation: 0, shadowOpacity: 0 },
	skirt: { position: "absolute", bottom: 0, start: 0, end: 0, height: 96, backgroundColor: t.color.overlay },
	grouped: { backgroundColor: t.color.grouped },
	handle: t.os === "android"
		? { alignSelf: "center" as const, width: 32, height: 4, borderRadius: t.corner.pill, marginTop: t.space.xl, backgroundColor: alpha(t.color.muted, 0.4) }
		: { alignSelf: "center" as const, width: 36, height: 5, borderRadius: t.corner.pill, marginTop: t.space.sm, backgroundColor: t.color.lineStrong },
	header: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.md },
	headings: { flex: 1, minWidth: 0, gap: t.space.xxs, paddingTop: t.space.sm },
	title: { ...t.type.section, color: t.color.fg },
	description: { ...t.type.body, color: t.color.muted },
	close: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control, marginEnd: -t.space.sm },
	closePressed: { backgroundColor: t.color.hover },
	x: { fontSize: t.font.xl, lineHeight: t.font.xl + 2, color: t.color.muted },
	scrollBottom: { flexGrow: 0, flexShrink: 1 },
	scrollSide: { flex: 1 },
	body: { paddingHorizontal: t.space.xl, paddingBottom: t.space.lg, gap: t.space.lg },
	footer: {
		flexDirection: "row",
		justifyContent: "flex-end",
		gap: t.space.md,
		paddingHorizontal: t.space.xl,
		paddingVertical: t.space.lg,
		borderTopWidth: t.stroke.hairline,
		borderColor: t.color.line,
	},
} as const))

export const Sheet = <M, R = never>(h: Native.H<M>, options: SheetOptions<M, R>) =>
	options.open ? WithLayout(h, { key: options.key, view: (layout) => panelFor(h, options, layout) }) : null

const panelFor = <M, R>(h: Native.H<M>, options: SheetOptions<M, R>, layout: LayoutValue) => {
	const s = styles(themeOf(h))
	const wide = layout.size !== "compact"
	const side = options.side === "right" ? "end" : options.side === "left" ? "start" : (options.side ?? "bottom")
	// on a tablet a sheet from the bottom stands in the middle, as a dialog
	const center = side === "bottom" && wide
	const close = options.onOpenChange(false)
	const scrim = Pressable(h, close === undefined ? {} : { onPress: close })
		.style(s.scrim)
		.prop("accessibilityLabel", t(h, "sheet.close"))
		.prop("importantForAccessibility", "no")
	// Android's safe area pads every system bar wherever it sits, so a panel at the bottom would open on
	// a blank band the status bar's height. There the whole screen takes the insets, the panel sits on
	// the bottom one, and a dialog in the middle needs none; iOS pads only what a view overlaps.
	const android = themeOf(h).os === "android"
	const sheet = side === "bottom" && !center
	const contents = [
		side === "bottom" && !center && h.view.style(s.handle).prop("importantForAccessibility", "no"),
		h.view.style(s.header).children(
			h.view.style(s.headings).children(
				options.title !== "" && options.titleHidden !== true && h.text.style(s.title).prop("role", "heading").children(options.title),
				options.description !== undefined && h.text.style(s.description).children(options.description),
			),
			Pressable(h, { ...(close === undefined ? {} : { onPress: close }), props: { ...pressFeedback(s.closePressed), hitSlop: 4 } })
				.style(s.close)
				.prop("role", "button")
				.prop("accessibilityLabel", t(h, "sheet.close"))
				.children(h.text.style(s.x).prop("importantForAccessibility", "no").children("✕")),
		),
		h.scroll.style(side === "bottom" ? s.scrollBottom : s.scrollSide).keyboardShouldPersistTaps("handled").contentContainerStyle(s.body).children(options.children),
		options.footer !== undefined && h.view.style(s.footer).children(options.footer),
	]
	const panel = h.view
		.style({
			...s.panel,
			// its shadow would fall on the color under the navigation bar
			...(android && sheet ? s.flat : {}),
			...(center ? s.panelCenter : side === "bottom" ? s.panelBottom : { ...s.panelSide, width: (wide ? wideWidths : widths)[options.size ?? "md"] }),
			...(options.ground === "grouped" ? s.grouped : {}),
		})
		.prop("accessibilityViewIsModal", true)
		.prop("accessibilityLabel", options.title === "" ? undefined : options.title)
		.children(
			android && side === "bottom" ? h.view.style(s.scrollBottom).children(...contents) : SafeArea(h).style(side === "bottom" ? s.scrollBottom : s.scrollSide).children(...contents),
		)
	const modal = Modal(h, {
		onRequestClose: () => options.onOpenChange(false),
		transparent: true,
		animationType: side === "bottom" && !center ? "slide" : "fade",
		statusBarTranslucent: true,
	}).children(
		h.view
			.style(s.frame)
			.children(
				scrim,
				// the panel rises with the keyboard, so the field being typed in stays in sight. On Android
				// the screen still pads the navigation bar's inset under it, so the skirt rises too and
				// fills that band with the panel's color
				KeyboardAvoidingView(h, {
					props: { behavior: "padding" },
					view: (avoiding) =>
						avoiding
							.root(h.view.style({ ...(center ? s.center : side === "bottom" ? s.bottom : s.side), ...(side === "end" ? s.sideEnd : {}) }))
							.prop("pointerEvents", "box-none")
							.children(...(android && sheet ? [h.view.style({ ...s.skirt, ...(options.ground === "grouped" ? s.grouped : {}), bottom: avoiding.inset }).prop("importantForAccessibility", "no"), SafeArea(h).style(s.bottom).prop("pointerEvents", "box-none").children(panel)] : [panel])),
				}),
				// a modal covers the app, so what must show over it, such as a toast, comes in with it
				options.overlay !== undefined && SafeArea(h).style(s.overlay).prop("pointerEvents", "box-none").children(options.overlay),
			),
	)
	return modal
}
