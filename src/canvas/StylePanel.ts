import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { SegmentedControl } from "../SegmentedControl.ts"
import { SwatchPicker } from "../SwatchPicker.ts"
import { type Style, sx } from "../Sx.ts"
import { color, corner, elevation, font, space, weight } from "../tokens.stylex.ts"
import { type CanvasChange, indexScene, isConnector, patch, type Shape, type ShapePatch } from "./Scene.ts"
import type { DrawStyle } from "./Viewport.ts"
import { labels, localeSource } from "../Locale.ts"
import { stylePanelLabels } from "../locale/en/stylePanel.ts"

const { t } = labels(stylePanelLabels)

// StylePanel: the whiteboard's quick style controls. Color, fill, dash, size, connector route and
// sticky note color, in one compact floating panel. A pick changes the selected shapes and the
// style the next ones take, so people set it once and keep drawing.

export const boardColors = [
	{ name: "Black", color: "#1E1E1E" },
	{ name: "Grey", color: "#9AA0A6" },
	{ name: "Red", color: "#E5484D" },
	{ name: "Orange", color: "#F76B15" },
	{ name: "Yellow", color: "#FFC53D" },
	{ name: "Green", color: "#30A46C" },
	{ name: "Blue", color: "#0090FF" },
	{ name: "Violet", color: "#8E4EC6" },
] as const

export const stickyColors = [
	{ name: "Yellow", color: "#FFE58F" },
	{ name: "Green", color: "#B8F2C9" },
	{ name: "Blue", color: "#B9DDFF" },
	{ name: "Pink", color: "#FFC8DD" },
	{ name: "Orange", color: "#FFD6A5" },
	{ name: "Violet", color: "#DCCBFF" },
] as const

export const defaultDrawStyle: DrawStyle = { stroke: "#1E1E1E", fill: null, strokeWidth: 2, dash: "solid", fontSize: 20, sticky: "#FFE58F", route: "curved" }

export type FillMode = "none" | "tint" | "solid"
const sizes = { s: [2, 16], m: [4, 20], l: [6, 28], xl: [10, 40] } as const
export type BoardSize = keyof typeof sizes

export const fillModeOf = (style: DrawStyle): FillMode => (style.fill === null ? "none" : style.fill.length === 9 ? "tint" : "solid")
export const sizeOf = (style: DrawStyle): BoardSize => (Object.entries(sizes).find(([, [w]]) => w === style.strokeWidth)?.[0] ?? "s") as BoardSize

/** A tinted version of a color, for the "tint" fill: the color at 18% opacity. */
const tint = (hex: string) => `${hex.slice(0, 7)}2E`

/** The style after one pick. */
export const withStyle = (style: DrawStyle, pick: StylePick): DrawStyle => {
	switch (pick._tag) {
		case "color":
			return { ...style, stroke: pick.color, fill: style.fill === null ? null : fillModeOf(style) === "tint" ? tint(pick.color) : pick.color }
		case "fill":
			return { ...style, fill: pick.mode === "none" ? null : pick.mode === "tint" ? tint(style.stroke) : style.stroke }
		case "dash":
			return { ...style, dash: pick.dash }
		case "size":
			return { ...style, strokeWidth: sizes[pick.size][0], fontSize: sizes[pick.size][1] }
		case "route":
			return { ...style, route: pick.route }
		case "sticky":
			return { ...style, sticky: pick.color }
	}
}

export type StylePick =
	| { readonly _tag: "color"; readonly color: string }
	| { readonly _tag: "fill"; readonly mode: FillMode }
	| { readonly _tag: "dash"; readonly dash: DrawStyle["dash"] }
	| { readonly _tag: "size"; readonly size: BoardSize }
	| { readonly _tag: "route"; readonly route: DrawStyle["route"] }
	| { readonly _tag: "sticky"; readonly color: string }

/** What a pick changes on the selected shapes: each takes the parts of the style that apply to it. */
export const styleChanges = (shapes: ReadonlyArray<Shape>, ids: ReadonlyArray<string>, style: DrawStyle, pick: StylePick): ReadonlyArray<CanvasChange> => {
	const index = indexScene(shapes)
	const patches = ids.flatMap((id): ReadonlyArray<{ readonly id: string; readonly patch: ShapePatch }> => {
		const s = index.byId.get(id)
		if (s === undefined || s.locked === true) return []
		const stroke = [{ id: `${s.id}-s`, color: style.stroke }]
		switch (pick._tag) {
			case "color":
				if (s.kind === "sticky") return []
				if (s.kind === "text") return [{ id, patch: { fills: [{ id: `${s.id}-f`, color: style.stroke }] } }]
				return [{ id, patch: { strokes: stroke, ...(s.kind === "rect" || s.kind === "ellipse" ? { fills: style.fill === null ? [] : [{ id: `${s.id}-f`, color: style.fill }] } : {}) } }]
			case "fill":
				return s.kind === "rect" || s.kind === "ellipse" ? [{ id, patch: { fills: style.fill === null ? [] : [{ id: `${s.id}-f`, color: style.fill }] } }] : []
			case "dash":
				return s.kind === "text" || s.kind === "sticky" || s.kind === "draw" ? [] : [{ id, patch: { dash: style.dash } }]
			case "size":
				if (s.kind === "text") return [{ id, patch: { font: { ...(s.font ?? { family: "Inter", size: 16, weight: 400, lineHeight: 1.4, letterSpacing: 0, align: "left" as const }), size: style.fontSize } } }]
				return s.kind === "sticky" ? [] : [{ id, patch: { strokeWidth: style.strokeWidth } }]
			case "route":
				return isConnector(s) ? [{ id, patch: { route: style.route } }] : []
			case "sticky":
				return s.kind === "sticky" ? [{ id, patch: { fills: [{ id: `${s.id}-f`, color: style.sticky }] } }] : []
		}
	})
	return patches.length === 0 ? [] : [patch(patches)]
}

const styles = stylex.create({
	panel: {
		display: "grid",
		gap: space.md,
		// eight 20px swatches and their gaps on one row
		width: 240,
		padding: space.md,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		pointerEvents: "auto",
	},
	label: { margin: 0, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
})

export const StylePanel = <M>(h: Html.H<M>, options: {
	readonly value: DrawStyle
	readonly onChange: (pick: StylePick) => M
	/** show what applies: connectors add the route, notes their color */
	readonly show?: { readonly route?: boolean; readonly sticky?: boolean } | undefined
	/** StyleX styles applied after the panel's own: a docked panel drops its float */
	readonly style?: Style | undefined
}) => {
	const v = options.value
	// real radios: one Tab stop per row, and the arrow keys move and choose
	const swatchRow = (name: string, label: string, colors: ReadonlyArray<{ readonly name: string; readonly color: string }>, current: string, pick: (c: string) => StylePick, shape: "round" | "square") =>
		SwatchPicker(h, {
			name: h.id(name),
			label,
			hideLabel: true,
			size: "sm",
			shape,
			swatches: colors.map((c) => ({ value: c.color, name: c.name })),
			value: colors.find((c) => c.color.toUpperCase() === current.toUpperCase())?.color ?? null,
			onChange: (c) => options.onChange(pick(c ?? colors[0]!.color)),
		})
	return h.div.attrs({ role: "group", "aria-label": t(h, "stylePanel.style"), ...sx(styles.panel, options.style) }).children(
		swatchRow("style-color", t(h, "stylePanel.color"), boardColors, v.stroke, (c) => ({ _tag: "color", color: c }), "round"),
		SegmentedControl(h, { key: "fill", label: t(h, "stylePanel.fill"), size: "sm", fullWidth: true, value: fillModeOf(v), options: [{ value: "none", label: t(h, "stylePanel.none") }, { value: "tint", label: t(h, "stylePanel.tint") }, { value: "solid", label: t(h, "stylePanel.solid") }], onChange: (mode) => options.onChange({ _tag: "fill", mode: mode as FillMode }) }),
		SegmentedControl(h, { key: "dash", label: t(h, "stylePanel.line"), size: "sm", fullWidth: true, value: v.dash, options: [{ value: "solid", label: t(h, "stylePanel.solid") }, { value: "dashed", label: t(h, "stylePanel.dashed") }, { value: "dotted", label: t(h, "stylePanel.dotted") }], onChange: (dash) => options.onChange({ _tag: "dash", dash: dash as DrawStyle["dash"] }) }),
		SegmentedControl(h, { key: "size", label: t(h, "stylePanel.size"), size: "sm", fullWidth: true, value: sizeOf(v), options: [{ value: "s", label: "S" }, { value: "m", label: "M" }, { value: "l", label: "L" }, { value: "xl", label: t(h, "stylePanel.xl") }], onChange: (size) => options.onChange({ _tag: "size", size: size as BoardSize }) }),
		options.show?.route === true && SegmentedControl(h, { key: "route", label: t(h, "stylePanel.connector"), size: "sm", fullWidth: true, value: v.route, options: [{ value: "straight", label: t(h, "stylePanel.straight") }, { value: "elbow", label: t(h, "stylePanel.elbow") }, { value: "curved", label: t(h, "stylePanel.curved") }], onChange: (route) => options.onChange({ _tag: "route", route: route as DrawStyle["route"] }) }),
		options.show?.sticky && [h.p.attrs(sx(styles.label)).children(t(h, "stylePanel.note")), swatchRow("style-note", t(h, "stylePanel.noteColor"), stickyColors, v.sticky, (c) => ({ _tag: "sticky", color: c }), "square")],
	)
}
