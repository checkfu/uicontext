import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { RadioGroup as KitRadioGroup, Toolbar as KitToolbar } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Popover, PopoverTrigger } from "../Popover.ts"
import { SegmentedControl } from "../SegmentedControl.ts"
import { type Style, sx } from "../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight, state } from "../tokens.stylex.ts"
import { ColorPicker, type ColorSwatch } from "./ColorPicker.ts"
import { parseHex, toCss, toHex6 } from "./Color.ts"
import { NumberScrubber } from "./NumberScrubber.ts"
import type { GridPattern, LayoutGrid } from "./LayoutGrid.ts"
import { addStop, type GradientKind, paintImage, paintKind, removeStop, toGradient, toSolid, withAngle, withStopAt, withStopColor } from "./Paint.ts"
import type { AlignEdge, EffectKind, LayoutAlign, Paint, ShapeEffect, Sizing, TextStyle } from "./Scene.ts"
import { labels, localeSource } from "../Locale.ts"
import { inspectorLabels } from "../locale/en/inspector.ts"

const { t } = labels(inspectorLabels)

// The inspector's controls, as view functions an app lays out in its properties panel: sections,
// the align and distribute bar, the nine-point alignment grid, the padding box, fixed / hug / fill
// sizing, stackable paint lists (fills, strokes, effects) with the color picker in a popover, and
// type controls. Each takes the current values and says what the person asked for through
// callbacks that return the caller's messages; numbers are NumberScrubbers, so they scrub, step and
// take maths.

const styles = stylex.create({
	section: {
		display: "grid",
		gap: space.md,
		paddingBlock: space.lg,
		paddingInline: space.lg,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		minWidth: 0,
	},
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, minHeight: 24 },
	title: { margin: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.fg },
	actions: { display: "flex", alignItems: "center", gap: space.xxs },
	grid2: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: space.sm },
	grid3: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: space.sm },
	icon: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: { default: 28, "@media (pointer: coarse)": density.control },
		height: { default: 28, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover:not(:disabled)": color.hover } },
		color: { default: color.muted, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": state.disabled },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		scale: { default: 1, ":active:not(:disabled)": motion.press },
		transitionProperty: "scale, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	iconOn: { backgroundColor: color.selected, color: color.fg },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0 },
	sep: { width: 1, height: 16, marginInline: space.xs, backgroundColor: color.line },
	// eight buttons and the line between them fit the panel's width in one row
	barIcon: { width: { default: 26, "@media (pointer: coarse)": density.control } },
	nine: {
		display: "grid",
		gridTemplateColumns: "repeat(3, 1fr)",
		gridTemplateRows: "repeat(3, 1fr)",
		// a finger gets a whole cell for each of the nine
		width: { default: 72, "@media (pointer: coarse)": `calc(3 * ${density.control} + 8px)` },
		height: { default: 72, "@media (pointer: coarse)": `calc(3 * ${density.control} + 8px)` },
		padding: space.xs,
		borderRadius: corner.tag,
		backgroundColor: color.raised,
		boxSizing: "border-box",
	},
	dot: {
		display: "grid",
		placeItems: "center",
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.tag} - 2px)`,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.faint,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	dotMark: { width: 3, height: 3, borderRadius: corner.pill, backgroundColor: "currentColor" },
	dotOn: { color: color.fg },
	dotOnMark: { width: 14, height: 4, borderRadius: `calc(${corner.tag} - 4px)` },
	dotOnColumn: { width: 4, height: 14 },
	padding: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 1fr)",
		gridTemplateRows: "auto auto auto",
		gap: space.xs,
		alignItems: "center",
	},
	padCenter: {
		gridColumn: "2",
		gridRow: "2",
		display: "grid",
		placeItems: "center",
		height: 28,
		borderRadius: corner.tag,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
		color: color.faint,
		fontSize: font.xs,
	},
	padTop: { gridColumn: "2", gridRow: "1" },
	padRight: { gridColumn: "3", gridRow: "2" },
	padBottom: { gridColumn: "2", gridRow: "3" },
	padLeft: { gridColumn: "1", gridRow: "2" },
	sizing: { display: "grid", gridTemplateColumns: "16px minmax(0, 1fr)", alignItems: "center", gap: space.sm },
	axis: { color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	paints: { display: "grid", gap: space.xs },
	paint: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 72px auto auto", alignItems: "center", gap: space.xs },
	// a hidden paint stays in the list, dimmed, so it can be shown again
	paintHidden: { opacity: 0.5 },
	chipButton: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minWidth: 0,
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: color.raised, "@media (hover: hover) and (pointer: fine)": { default: color.raised, ":hover": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontVariantNumeric: "tabular-nums",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	// content color: a swatch over the checkerboard that shows transparency, the same in any theme
	chip: {
		flexShrink: 0,
		width: 16,
		height: 16,
		borderRadius: `calc(${corner.tag} - 2px)`,
		boxShadow: "inset 0 0 0 1px rgb(0 0 0 / 0.12)",
		backgroundColor: "#fff",
		backgroundImage: "conic-gradient(#ddd 25%, transparent 0 50%, #ddd 0 75%, transparent 0)",
		backgroundSize: "6px 6px",
		overflow: "hidden",
	},
	chipFill: { display: "block", width: "100%", height: "100%" },
	chipText: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	token: { color: color.muted },
	gradient: { display: "grid", gap: space.sm, marginBottom: space.md },
	ramp: {
		position: "relative",
		height: 16,
		marginInline: space.md,
		borderRadius: corner.tag,
		boxShadow: "inset 0 0 0 1px rgb(0 0 0 / 0.12)",
	},
	stop: {
		position: "absolute",
		top: "50%",
		width: 14,
		height: 22,
		padding: 0,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: color.overlay,
		borderRadius: `calc(${corner.tag} - 2px)`,
		boxShadow: `0 0 0 1px ${color.lineStrong}`,
		transform: { default: "translate(-50%, -50%)", ":dir(rtl)": "translate(50%, -50%)" },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	stopOn: { boxShadow: `0 0 0 2px ${color.fg}` },
	stopRow: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto auto", alignItems: "center", gap: space.xs },
	picker: { padding: space.md, maxWidth: "min(92vw, 280px)", transformOrigin: { default: "top left", ":dir(rtl)": "top right" } },
	empty: { margin: 0, color: color.faint, fontSize: font.xs },
	select: {
		width: "100%",
		minWidth: 0,
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 36 },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: color.raised,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.xs, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	effectRow: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto", alignItems: "center", gap: space.xs },
	effectFields: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: space.xs, gridColumnStart: "1", gridColumnEnd: "-1" },
	gridFields: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: space.xs, gridColumnStart: "1", gridColumnEnd: "-1" },
})

const dyn = stylex.create({
	fill: (backgroundColor: string) => ({ backgroundColor }),
	image: (backgroundImage: string) => ({ backgroundImage }),
	at: (insetInlineStart: string) => ({ insetInlineStart }),
	family: (fontFamily: string) => ({ fontFamily }),
})

const iconPaths = {
	plus: "M12 5v14M5 12h14",
	minus: "M5 12h14",
	eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
	eyeOff: "M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.3 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.8 9.8 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2",
	alignLeft: "M4 3v18M8 7h10v4H8zM8 13h6v4H8z",
	alignHCenter: "M12 3v18M6 7h12v4H6zM8 13h8v4H8z",
	alignRight: "M20 3v18M6 7h10v4H6zM10 13h6v4h-6z",
	alignTop: "M3 4h18M7 8h4v10H7zM13 8h4v6h-4z",
	alignVCenter: "M3 12h18M7 6h4v12H7zM13 8h4v8h-4z",
	alignBottom: "M3 20h18M7 6h4v10H7zM13 10h4v6h-4z",
	distributeX: "M4 4v16M20 4v16M10 8h4v8h-4z",
	distributeY: "M4 4h16M4 20h16M8 10h8v4H8z",
	textLeft: "M4 6h16M4 10h10M4 14h16M4 18h10",
	textCenter: "M4 6h16M7 10h10M4 14h16M7 18h10",
	textRight: "M4 6h16M10 10h10M4 14h16M10 18h10",
} as const
export type InspectorIconName = keyof typeof iconPaths

/** A 16px stroked icon, hidden from assistive tech. */
export const InspectorIcon = <M>(h: Html.H<M>, name: InspectorIconName) =>
	h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })
		.children(h.path.attrs({ d: iconPaths[name] }))

/** A small icon button with a name; `pressed` makes it a toggle. */
export const IconButton = <M>(h: Html.H<M>, options: { readonly label: string; readonly icon: InspectorIconName; readonly onPress: M; readonly pressed?: boolean; readonly disabled?: boolean; readonly style?: Style }) =>
	h.button.attrs({
		type: "button",
		"aria-label": options.label,
		title: options.label,
		...(options.pressed === undefined ? {} : { "aria-pressed": options.pressed ? "true" : "false" }),
		...sx(styles.icon, options.pressed && styles.iconOn, options.style) }).disabled(options.disabled === true).on("click", options.onPress).children(InspectorIcon(h, options.icon))

/** One group of the properties panel: a title, actions beside it, and its controls. */
export const InspectorSection = <M, C extends View.Input<M, unknown>, A extends View.Input<M, unknown> = never>(h: Html.H<M>, options: {
	readonly title: string
	readonly key?: string | undefined
	readonly actions?: A | undefined
	readonly children: C
	readonly style?: Style | undefined
}) =>
	h.section.key(options.key ?? options.title).attrs({ "aria-label": options.title, ...sx(styles.section, options.style) }).children(
		h.div.attrs(sx(styles.head)).children(
			h.h3.attrs(sx(styles.title)).children(options.title),
			options.actions !== undefined && h.div.attrs(sx(styles.actions)).children(options.actions),
		),
		options.children,
	)

/** Two or three controls side by side. */
export const InspectorRow = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, children: C, columns: 2 | 3 = 2) =>
	h.div.attrs(sx(columns === 2 ? styles.grid2 : styles.grid3)).children(children)

// --- align and distribute -------------------------------------------------------------------------

const alignButtons: ReadonlyArray<readonly [AlignEdge, string, InspectorIconName]> = [
	["left", "Align left", "alignLeft"], ["hcenter", "Align horizontal centres", "alignHCenter"], ["right", "Align right", "alignRight"],
	["top", "Align top", "alignTop"], ["vcenter", "Align vertical centres", "alignVCenter"], ["bottom", "Align bottom", "alignBottom"],
]

/**
 * Align the selection's edges or centres (one layer aligns to its frame), and distribute three or
 * more evenly.
 */
export const AlignBar = <M>(h: Html.H<M>, options: {
	readonly onAlign: (edge: AlignEdge) => M
	readonly onDistribute: (axis: "x" | "y") => M
	/** how many layers are selected: none disables it, fewer than three disables distribute */
	readonly count: number
}) =>
	// the kit's toolbar: one Tab stop, the arrow keys move between buttons, Home and End jump to the ends
	KitToolbar(h, {
		key: "align",
		props: {
			items: [
				...alignButtons.map(([edge]) => ({ value: edge, disabled: options.count === 0 })),
				{ value: "x", disabled: options.count < 3 },
				{ value: "y", disabled: options.count < 3 },
			],
		},
		view: (toolbar) =>
			toolbar.root(h.div.attrs({ "aria-label": t(h, "inspector.align"), ...sx(styles.bar) })).children(
				alignButtons.map(([edge, label, icon]) => toolbar.button({ element: IconButton(h, { label, icon, onPress: options.onAlign(edge), style: styles.barIcon }), value: edge })),
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.sep) }),
				toolbar.button({ element: IconButton(h, { label: t(h, "inspector.distributeHorizontalSpacing"), icon: "distributeX", onPress: options.onDistribute("x"), style: styles.barIcon }), value: "x" }),
				toolbar.button({ element: IconButton(h, { label: t(h, "inspector.distributeVerticalSpacing"), icon: "distributeY", onPress: options.onDistribute("y"), style: styles.barIcon }), value: "y" }),
			),
	})

// --- the nine-point grid --------------------------------------------------------------------------

const places: ReadonlyArray<LayoutAlign> = ["start", "center", "end"]
const placeName = { start: ["top", "left"], center: ["middle", "centre"], end: ["bottom", "right"] } as const

/**
 * Where an auto-layout frame puts its children: nine points, one Tab stop, arrows move. The marks
 * show the direction the children run in.
 */
export const AlignmentGrid = <M>(h: Html.H<M>, options: {
	readonly key?: string | undefined
	readonly x: LayoutAlign
	readonly y: LayoutAlign
	readonly direction: "row" | "column"
	readonly onChange: (x: LayoutAlign, y: LayoutAlign) => M
	readonly disabled?: boolean | undefined
}) => {
	const items = places.flatMap((y) => places.map((x) => ({ value: `${x}:${y}`, label: `${(placeName[y][0] === "middle" && placeName[x][1] === "centre" ? t(h, "inspector.centre") : `${placeName[y][0]} ${placeName[x][1]}`)}` })))
	return KitRadioGroup(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: { value: `${options.x}:${options.y}`, items: items.map((i) => ({ value: i.value, disabled: options.disabled === true })), disabled: options.disabled === true, readOnly: false },
		onEmit: { Picked: ({ value }) => { const [x, y] = value.split(":") as [LayoutAlign, LayoutAlign]; return options.onChange(x, y) } },
		view: (radioGroup) => radioGroup.root(h.div).attrs({ "aria-label": t(h, "inspector.alignment"), ...sx(styles.nine) }).children(
			items.map((item) => {
				const on = item.value === `${options.x}:${options.y}`
				return radioGroup.radio({ element: h.button, value: item.value }).attrs({ title: item.label, "aria-label": item.label, ...sx(styles.dot, on && styles.dotOn) }).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.dotMark, on && styles.dotOnMark, on && options.direction === "column" && styles.dotOnColumn) }),
				)
			}),
		),
	})
}

// --- padding --------------------------------------------------------------------------------------

export type PaddingSide = "top" | "right" | "bottom" | "left"

/**
 * Padding as a box: the four sides around the content, each a scrubber. Values are null when the
 * selection differs on that side.
 */
export const PaddingBox = <M>(h: Html.H<M>, options: {
	readonly key: string
	readonly value: readonly [number | null, number | null, number | null, number | null]
	readonly onChange: (side: PaddingSide, value: number, live: boolean) => M
	readonly onShift: (side: PaddingSide, by: number, live: boolean) => M
	readonly disabled?: boolean | undefined
}) => {
	const field = (side: PaddingSide, index: number, label: string, style: Style) =>
		h.div.key(side).attrs(sx(style)).children(NumberScrubber(h, {
			key: `${options.key}-${side}`,
			props: { label, name: `Padding ${side}`, value: options.value[index] ?? null, min: 0, disabled: options.disabled === true },
			onEmit: {
				RequestedChange: ({ value, live }) => options.onChange(side, value, live),
				RequestedShift: ({ by, live }) => options.onShift(side, by, live),
			},
		}))
	return h.div.attrs({ role: "group", "aria-label": t(h, "inspector.padding"), ...sx(styles.padding) }).children(
		field("top", 0, "↑", styles.padTop),
		field("left", 3, "←", styles.padLeft),
		h.div.attrs({ "aria-hidden": "true", ...sx(styles.padCenter) }).children(t(h, "inspector.content")),
		field("right", 1, "→", styles.padRight),
		field("bottom", 2, "↓", styles.padBottom),
	)
}

// --- sizing ---------------------------------------------------------------------------------------

/**
 * Fixed, hug or fill for one axis. Hug sizes a frame around its contents; fill stretches a layer
 * in an auto-layout frame. `allow` lists what applies to the selection.
 */
export const SizingControl = <M>(h: Html.H<M>, options: {
	readonly axis: "w" | "h"
	readonly value: Sizing | null
	readonly allow: ReadonlyArray<Sizing>
	readonly onChange: (value: Sizing) => M
}) =>
	h.div.attrs(sx(styles.sizing)).children(
		h.span.attrs({ "aria-hidden": "true", ...sx(styles.axis) }).children(options.axis === "w" ? "W" : "H"),
		SegmentedControl(h, {
			key: `sizing-${options.axis}`,
			label: options.axis === "w" ? t(h, "inspector.widthSizing") : t(h, "inspector.heightSizing"),
			size: "sm",
			fullWidth: true,
			value: options.value,
			options: (["fixed", "hug", "fill"] as const).map((v) => ({ value: v, label: v === "fixed" ? t(h, "inspector.fixed") : (v === "hug" ? t(h, "inspector.hug") : t(h, "inspector.fill")), disabled: !options.allow.includes(v) })),
			onChange: (value) => options.onChange(value as Sizing),
		}),
	)

// --- paints ---------------------------------------------------------------------------------------

const hex = (c: string) => toHex6(parseHex(c) ?? { r: 0, g: 0, b: 0, a: 1 }).slice(1)
const paintLabel = <M>(h: Html.H<M>, paint: Paint) => (paint.image !== undefined ? t(h, "inspector.image") : paint.gradient !== undefined ? t(h, `inspector.${paintKind(paint) as GradientKind}`) : paint.token ?? hex(paint.color))

export interface PaintListOptions<M> {
	/** names the list's popovers and fields: "fill", "stroke" */
	readonly id: string
	/** "Fill", "Stroke" */
	readonly title: string
	/** in paint order: the last is on top */
	readonly paints: ReadonlyArray<Paint> | null
	/** the paint whose color picker is open */
	readonly open: string | null
	readonly swatches?: ReadonlyArray<ColorSwatch> | undefined
	readonly tokens?: ReadonlyArray<ColorSwatch> | undefined
	readonly onAdd: M
	readonly onRemove: (id: string) => M
	readonly onToggle: (id: string, visible: boolean) => M
	readonly onOpen: (id: string | null) => M
	readonly onColor: (id: string, color: string, live: boolean) => M
	readonly onToken: (id: string, token: string, color: string) => M
	readonly onOpacity: (id: string, opacity: number, live: boolean) => M
	/** a paint replaced whole: offers solid or linear, and a gradient's angle and stops */
	readonly onPaint?: ((id: string, paint: Paint, live: boolean) => M) | undefined
	/** the gradient stop the open picker edits */
	readonly stop?: number | undefined
	readonly onStop?: ((index: number) => M) | undefined
	/** extra rows after the paints, such as a stroke's weight */
	readonly footer?: unknown | undefined
	readonly disabled?: boolean | undefined
}

/**
 * Stacked paints, top first as people read them: a swatch that opens the color picker, the hex or
 * token name, opacity, show and hide, and remove. Null paints mean the selection differs: one click
 * on + replaces them.
 */
export const PaintList = <M>(h: Html.H<M>, options: PaintListOptions<M>) => {
	const paints = options.paints === null ? [] : [...options.paints].reverse()
	return InspectorSection(h, {
		title: options.title,
		actions: [IconButton(h, { label: t(h, "inspector.addTitle", { title: options.title.toLowerCase() }), icon: "plus", onPress: options.onAdd, disabled: options.disabled === true })],
		children: [
			h.div.attrs(sx(styles.paints)).children(
				options.paints === null
					? h.p.attrs(sx(styles.empty)).children(t(h, "inspector.mixedAddOneTo"))
					: paints.map((paint) => {
						const popover = `${options.id}-${paint.id}-picker`
						const visible = paint.visible !== false
						return h.div.key(paint.id).attrs(sx(styles.paint, !visible && styles.paintHidden)).children(
							PopoverTrigger(h, { target: popover, style: styles.chipButton }).attrs({ "aria-label": t(h, "inspector.titleColorPaintlabel", { title: options.title, paintLabel: paintLabel(h, paint) }) }).children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.chip) }).children(h.span.attrs(sx(styles.chipFill, dyn.image(paintImage(paint))))),
								h.span.attrs(sx(styles.chipText, paint.token !== undefined && styles.token)).children(paintLabel(h, paint)),
							),
							NumberScrubber(h, {
								key: `${options.id}-${paint.id}-opacity`,
								props: { label: "%", name: `${options.title} opacity`, value: Math.round((paint.opacity ?? 1) * 100), min: 0, max: 100, unit: "%", precision: 0, disabled: options.disabled === true },
								onEmit: {
									RequestedChange: ({ value, live }) => options.onOpacity(paint.id, value / 100, live),
									RequestedShift: ({ by, live }) => options.onOpacity(paint.id, Math.min(1, Math.max(0, (paint.opacity ?? 1) + by / 100)), live),
								},
							}),
							IconButton(h, { label: visible ? t(h, "inspector.hideTitle", { title: options.title.toLowerCase() }) : t(h, "inspector.showTitle", { title: options.title.toLowerCase() }), icon: visible ? "eye" : "eyeOff", onPress: options.onToggle(paint.id, !visible), disabled: options.disabled === true }),
							IconButton(h, { label: t(h, "inspector.removeTitle", { title: options.title.toLowerCase() }), icon: "minus", onPress: options.onRemove(paint.id), disabled: options.disabled === true }),
							Popover(h, {
								id: popover,
								open: options.open === paint.id,
								onOpenChange: (open) => options.onOpen(open ? paint.id : null),
								label: t(h, "inspector.titleColor", { title: options.title }),
								side: "bottom", align: "start",
								style: styles.picker,
								children: options.open === paint.id ? pickerOf(h, options, paint, popover) : [],
							}),
						)
					}),
			),
			options.footer as never,
		],
	})
}

/** The open picker: solid or linear, a gradient's stops and angle, and the color of the paint or of its picked stop. */
const pickerOf = <M>(h: Html.H<M>, options: PaintListOptions<M>, paint: Paint, popover: string) => {
	const gradient = paint.gradient
	const onPaint = options.onPaint
	const stop = gradient === undefined ? 0 : Math.min(options.stop ?? 0, gradient.stops.length - 1)
	const value = gradient?.stops[stop]?.color ?? paint.color
	const picker = ColorPicker(h, {
		key: `${popover}-${stop}`,
		props: { value, token: gradient === undefined ? paint.token ?? null : null, ...(options.swatches && { swatches: options.swatches }), ...(options.tokens && { tokens: options.tokens }) },
		onEmit: {
			RequestedColor: ({ color: c, live }) => (gradient === undefined || onPaint === undefined ? options.onColor(paint.id, c, live) : onPaint(paint.id, withStopColor(paint, stop, c), live)),
			RequestedToken: ({ token, color: c }) => (gradient === undefined || onPaint === undefined ? options.onToken(paint.id, token, c) : onPaint(paint.id, withStopColor(paint, stop, c), false)),
		},
	})
	if (onPaint === undefined) return [picker]
	const disabled = options.disabled === true
	return [
		h.div.key("gradient").attrs(sx(styles.gradient)).children(
			SegmentedControl(h, {
				key: `${popover}-kind`,
				label: t(h, "inspector.paintType"),
				size: "sm",
				fullWidth: true,
				disabled,
				value: paintKind(paint),
				options: (["solid", "linear", "radial", "angular"] as const).map((kind) => ({ value: kind, label: t(h, `inspector.${kind}`) })),
				onChange: (kind) => onPaint(paint.id, kind === "solid" ? toSolid(paint) : toGradient(paint, kind as GradientKind), false),
			}),
			...(gradient === undefined ? [] : [
				h.div.key("ramp").attrs({ role: "group", "aria-label": t(h, "inspector.stops"), ...sx(styles.ramp, dyn.image(paintImage({ ...paint, gradient: { stops: gradient.stops, angle: 90 } }))) }).children(
					...gradient.stops.map((s, i) => {
						const marker = h.button.key(`stop-${i}`).attrs({
							type: "button",
							"aria-label": t(h, "inspector.stopN", { n: String(i + 1) }),
							"aria-pressed": i === stop ? "true" : "false",
							...sx(styles.stop, i === stop && styles.stopOn, dyn.fill(toCss(s.color)), dyn.at(`${s.at * 100}%`)),
						}).disabled(options.onStop === undefined)
						return options.onStop === undefined ? marker : marker.on("click", options.onStop(i))
					}),
				),
				h.div.key("fields").attrs(sx(styles.stopRow)).children(
					// a radial gradient has no angle
					gradient.kind !== "radial" && NumberScrubber(h, {
						key: `${popover}-angle`,
						props: { label: "∠", name: t(h, "inspector.angle"), value: gradient.angle, unit: "°", precision: 0, disabled },
						onEmit: {
							RequestedChange: ({ value: v, live }) => onPaint(paint.id, withAngle(paint, v), live),
							RequestedShift: ({ by, live }) => onPaint(paint.id, withAngle(paint, gradient.angle + by), live),
						},
					}),
					NumberScrubber(h, {
						key: `${popover}-at-${stop}`,
						props: { label: "%", name: t(h, "inspector.stopPosition"), value: Math.round((gradient.stops[stop]?.at ?? 0) * 100), min: 0, max: 100, unit: "%", precision: 0, disabled },
						onEmit: {
							RequestedChange: ({ value: v, live }) => onPaint(paint.id, withStopAt(paint, stop, v / 100), live),
							RequestedShift: ({ by, live }) => onPaint(paint.id, withStopAt(paint, stop, (gradient.stops[stop]?.at ?? 0) + by / 100), live),
						},
					}),
					IconButton(h, { label: t(h, "inspector.addStop"), icon: "plus", onPress: onPaint(paint.id, addStop(paint), false), disabled }),
					IconButton(h, { label: t(h, "inspector.removeStop"), icon: "minus", onPress: onPaint(paint.id, removeStop(paint, stop), false), disabled: disabled || gradient.stops.length <= 2 }),
				),
			]),
		),
		picker,
	]
}

// --- effects --------------------------------------------------------------------------------------

const effectNames: Record<EffectKind, string> = { "drop-shadow": "Drop shadow", "inner-shadow": "Inner shadow", blur: "Layer blur" }

/** Shadows and blur, each with its kind, offsets, blur and spread, and show, hide and remove. */
export const EffectList = <M>(h: Html.H<M>, options: {
	readonly effects: ReadonlyArray<ShapeEffect>
	readonly onAdd: M
	readonly onRemove: (id: string) => M
	readonly onToggle: (id: string, visible: boolean) => M
	readonly onKind: (id: string, kind: EffectKind) => M
	readonly onField: (id: string, field: "x" | "y" | "blur" | "spread", value: number, live: boolean) => M
	readonly disabled?: boolean | undefined
}) =>
	InspectorSection(h, {
		title: t(h, "inspector.effects"),
		actions: [IconButton(h, { label: t(h, "inspector.addEffect"), icon: "plus", onPress: options.onAdd, disabled: options.disabled === true })],
		children: [h.div.attrs(sx(styles.paints)).children(options.effects.map((effect) => {
			const visible = effect.visible !== false
			const field = (name: "x" | "y" | "blur" | "spread", label: string, full: string) => NumberScrubber(h, {
				key: `effect-${effect.id}-${name}`,
				props: { label, name: full, value: effect[name], ...(name === "blur" && { min: 0 }), disabled: options.disabled === true },
				onEmit: {
					RequestedChange: ({ value, live }) => options.onField(effect.id, name, value, live),
					RequestedShift: ({ by, live }) => options.onField(effect.id, name, effect[name] + by, live),
				},
			})
			return h.div.key(effect.id).attrs(sx(styles.effectRow, !visible && styles.paintHidden)).children(
				h.select.attrs({ "aria-label": t(h, "inspector.effect"), ...sx(styles.select) }).disabled(options.disabled === true)
					.on("change", ({ value }) => options.onKind(effect.id, value as EffectKind))
					.children((Object.keys(effectNames) as Array<EffectKind>).map((k) => h.option.key(k).attrs({ value: k }).selected(k === effect.kind).children(effectNames[k]))),
				IconButton(h, { label: visible ? t(h, "inspector.hideEffect") : t(h, "inspector.showEffect"), icon: visible ? "eye" : "eyeOff", onPress: options.onToggle(effect.id, !visible), disabled: options.disabled === true }),
				IconButton(h, { label: t(h, "inspector.removeEffect"), icon: "minus", onPress: options.onRemove(effect.id), disabled: options.disabled === true }),
				h.div.attrs(sx(styles.effectFields)).children(
					effect.kind === "blur"
						? [field("blur", "B", "Blur")]
						: [field("x", "X", "Shadow x"), field("y", "Y", "Shadow y"), field("blur", "B", "Blur"), field("spread", "S", "Spread")],
				),
			)
		}))],
	})

// --- layout grids --------------------------------------------------------------------------------

const gridPatterns: ReadonlyArray<GridPattern> = ["columns", "rows", "grid"]

/** A frame's layout grids, each with its pattern, its numbers, and show, hide and remove. */
export const GridList = <M>(h: Html.H<M>, options: {
	readonly grids: ReadonlyArray<LayoutGrid>
	readonly onAdd: M
	readonly onRemove: (id: string) => M
	readonly onToggle: (id: string, visible: boolean) => M
	readonly onPattern: (id: string, pattern: GridPattern) => M
	readonly onField: (id: string, field: "count" | "gutter" | "margin" | "size", value: number, live: boolean) => M
	readonly disabled?: boolean | undefined
}) =>
	InspectorSection(h, {
		key: "layout-grid",
		title: t(h, "inspector.layoutGrid"),
		actions: [IconButton(h, { label: t(h, "inspector.addGrid"), icon: "plus", onPress: options.onAdd, disabled: options.disabled === true })],
		children: [h.div.attrs(sx(styles.paints)).children(options.grids.map((grid) => {
			const visible = grid.visible !== false
			const field = (name: "count" | "gutter" | "margin" | "size", label: string, full: string) => NumberScrubber(h, {
				key: `grid-${grid.id}-${name}`,
				props: { label, name: full, value: grid[name], min: name === "count" || name === "size" ? 1 : 0, precision: 0, disabled: options.disabled === true },
				onEmit: {
					RequestedChange: ({ value, live }) => options.onField(grid.id, name, value, live),
					RequestedShift: ({ by, live }) => options.onField(grid.id, name, grid[name] + by, live),
				},
			})
			const names: Record<GridPattern, string> = { columns: t(h, "inspector.columns"), rows: t(h, "inspector.rows"), grid: t(h, "inspector.grid") }
			return h.div.key(grid.id).attrs(sx(styles.effectRow, !visible && styles.paintHidden)).children(
				h.select.attrs({ "aria-label": t(h, "inspector.gridPattern"), ...sx(styles.select) }).disabled(options.disabled === true)
					.on("change", ({ value }) => options.onPattern(grid.id, gridPatterns.find((p) => p === value) ?? "columns"))
					.children(gridPatterns.map((p) => h.option.key(p).attrs({ value: p }).selected(p === grid.pattern).children(names[p]))),
				IconButton(h, { label: visible ? t(h, "inspector.hideGrid") : t(h, "inspector.showGrid"), icon: visible ? "eye" : "eyeOff", onPress: options.onToggle(grid.id, !visible), disabled: options.disabled === true }),
				IconButton(h, { label: t(h, "inspector.removeGrid"), icon: "minus", onPress: options.onRemove(grid.id), disabled: options.disabled === true }),
				h.div.attrs(sx(styles.gridFields)).children(
					grid.pattern === "grid"
						? [field("size", "▦", t(h, "inspector.cellSize"))]
						: [field("count", "#", t(h, "inspector.count")), field("gutter", "↔", t(h, "inspector.gutter")), field("margin", "⇤", t(h, "inspector.margin"))],
				),
			)
		}))],
	})

// --- type -----------------------------------------------------------------------------------------

export const fontFamilies = ["Inter", "Georgia", "Menlo", "system-ui", "Helvetica Neue", "Avenir Next", "Iowan Old Style"] as const
const weights = [[300, "Light"], [400, "Regular"], [500, "Medium"], [600, "Semibold"], [700, "Bold"], [800, "Extra bold"]] as const

export type TypeField = "size" | "weight" | "lineHeight" | "letterSpacing"

/**
 * Font, weight, size, line height, letter spacing and alignment. Each family in the list is drawn
 * in itself, so people pick by look. Null fields mean the selection differs.
 */
export const TypeControls = <M>(h: Html.H<M>, options: {
	readonly key: string
	readonly value: { readonly [K in keyof TextStyle]: TextStyle[K] | null }
	readonly onFamily: (family: string) => M
	readonly onNumber: (field: TypeField, value: number, live: boolean) => M
	readonly onShift: (field: TypeField, by: number, live: boolean) => M
	readonly onAlign: (align: TextStyle["align"]) => M
	readonly disabled?: boolean | undefined
}) => {
	const v = options.value
	const number = (field: Exclude<TypeField, "weight">, label: string, name: string, extra: { readonly min?: number; readonly step?: number; readonly precision?: number }) =>
		NumberScrubber(h, {
			key: `${options.key}-${field}`,
			props: { label, name, value: v[field] ?? null, ...extra, disabled: options.disabled === true },
			onEmit: {
				RequestedChange: ({ value, live }) => options.onNumber(field, value, live),
				RequestedShift: ({ by, live }) => options.onShift(field, by, live),
			},
		})
	return h.div.attrs(sx(styles.paints)).children(
		h.select.attrs({ "aria-label": t(h, "inspector.font"), ...sx(styles.select, v.family !== null && dyn.family(v.family)) }).disabled(options.disabled === true)
			.on("change", ({ value }) => options.onFamily(value))
			.children(
				v.family === null && h.option.attrs({ value: "" }).selected(true).disabled(true).children(t(h, "inspector.mixed")),
				[...new Set([...fontFamilies, ...(v.family === null ? [] : [v.family])])].map((f) => h.option.key(f).attrs({ value: f, ...sx(dyn.family(f)) }).selected(f === v.family).children(f)),
			),
		InspectorRow(h, [
			h.select.attrs({ "aria-label": t(h, "inspector.weight"), ...sx(styles.select) }).disabled(options.disabled === true)
				.on("change", ({ value }) => options.onNumber("weight", Number(value), false))
				.children(
					v.weight === null && h.option.attrs({ value: "" }).selected(true).disabled(true).children(t(h, "inspector.mixed")),
					weights.map(([w, name]) => h.option.key(String(w)).attrs({ value: String(w) }).selected(w === v.weight).children(name)),
				),
			number("size", "Aa", "Font size", { min: 1, precision: 1 }),
		]),
		InspectorRow(h, [
			number("lineHeight", "↕", "Line height", { min: 0.5, step: 0.05, precision: 2 }),
			number("letterSpacing", "↔", "Letter spacing", { step: 0.1, precision: 1 }),
		]),
		SegmentedControl(h, {
			key: `${options.key}-align`,
			label: t(h, "inspector.textAlignment"),
			size: "sm",
			fullWidth: true,
			value: v.align,
			disabled: options.disabled === true,
			options: [{ value: "left", label: t(h, "inspector.left") }, { value: "center", label: t(h, "inspector.centre") }, { value: "right", label: t(h, "inspector.right") }],
			onChange: (value) => options.onAlign(value as TextStyle["align"]),
		}),
	)
}
