import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { ColorSwatch } from "../../../canvas/ColorPicker.ts"
import {
	AlignBar, AlignmentGrid, EffectList, GridList, IconButton, InspectorRow, InspectorSection, PaddingBox, type PaddingSide, PaintList, SizingControl, TypeControls, type TypeField,
} from "../../../canvas/Inspector.ts"
import type { GridPattern } from "../../../canvas/LayoutGrid.ts"
import { NumberScrubber } from "../../../canvas/NumberScrubber.ts"
import type { BindField } from "../domain/Design.ts"
import { type OverrideField, overrideNames } from "./instances.ts"
import type { AlignEdge, Constraint, EffectKind, LayoutAlign, Paint, Shape, Sizing, TextStyle } from "../../../canvas/Scene.ts"
import { framePresetLabel, framePresets } from "../../../canvas/Viewport.ts"
import { Button } from "../../../Button.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { canvasColor } from "../../../canvas/canvas.stylex.ts"

// The design mode's properties panel for the selection: component and variants, position, layout
// and auto layout, a frame's layout grids, appearance, fill, stroke, effects and type. Values that differ across the
// selection read Mixed. Every control reports through `on`, which the file page turns into scene changes.

export type NumberField = "x" | "y" | "w" | "h" | "rotation" | "radius" | "opacity" | "gap" | "strokeWidth"
export type PaintListName = "fills" | "strokes"

export interface InspectorEvents<M> {
	readonly number: (field: NumberField, value: number, live: boolean) => M
	readonly shift: (field: NumberField, by: number, live: boolean) => M
	readonly align: (edge: AlignEdge) => M
	readonly distribute: (axis: "x" | "y") => M
	readonly sizing: (axis: "w" | "h", value: Sizing) => M
	readonly clip: (clip: boolean) => M
	readonly preset: (preset: string) => M
	readonly autoLayout: (on: boolean) => M
	readonly direction: (direction: "row" | "column") => M
	readonly layoutAlign: (x: LayoutAlign, y: LayoutAlign) => M
	readonly padding: (side: PaddingSide, value: number, live: boolean) => M
	readonly paddingShift: (side: PaddingSide, by: number, live: boolean) => M
	readonly addPaint: (list: PaintListName) => M
	readonly removePaint: (list: PaintListName, id: string) => M
	readonly togglePaint: (list: PaintListName, id: string, visible: boolean) => M
	readonly openPaint: (key: string | null) => M
	readonly colorPaint: (list: PaintListName, id: string, color: string, live: boolean) => M
	readonly tokenPaint: (list: PaintListName, id: string, token: string, color: string) => M
	readonly fadePaint: (list: PaintListName, id: string, opacity: number, live: boolean) => M
	readonly replacePaint: (list: PaintListName, id: string, paint: Paint, live: boolean) => M
	readonly pickStop: (index: number) => M
	readonly addEffect: M
	readonly removeEffect: (id: string) => M
	readonly toggleEffect: (id: string, visible: boolean) => M
	readonly effectKind: (id: string, kind: EffectKind) => M
	readonly effectField: (id: string, field: "x" | "y" | "blur" | "spread", value: number, live: boolean) => M
	readonly family: (family: string) => M
	readonly type: (field: TypeField, value: number, live: boolean) => M
	readonly typeShift: (field: TypeField, by: number, live: boolean) => M
	readonly textAlign: (align: TextStyle["align"]) => M
	readonly variant: (prop: string, value: string) => M
	readonly detach: M
	readonly reset: M
	readonly goToMain: M
	/** put one field of the selected instance layers back to their main's */
	readonly resetField: (field: OverrideField) => M
	/** make the selection a main component */
	readonly createComponent: M
	readonly constraint: (axis: "x" | "y", value: Constraint) => M
	readonly addGrid: M
	readonly removeGrid: (id: string) => M
	readonly toggleGrid: (id: string, visible: boolean) => M
	readonly gridPattern: (id: string, pattern: GridPattern) => M
	readonly gridField: (id: string, field: "count" | "gutter" | "margin" | "size", value: number, live: boolean) => M
	/** bind a field to a number or text token; null lets it go */
	readonly bind: (field: BindField, token: string | null) => M
}

const constraintNames = {
	x: { start: "Left", end: "Right", both: "Left and right", center: "Center", scale: "Scale" },
	y: { start: "Top", end: "Bottom", both: "Top and bottom", center: "Center", scale: "Scale" },
} as const
const constraintValues: ReadonlyArray<Constraint> = ["start", "end", "both", "center", "scale"]

/** The value every shape agrees on, or null. */
export const common = <A>(values: ReadonlyArray<A>): A | null => {
	if (values.length === 0) return null
	const first = JSON.stringify(values[0])
	return values.every((v) => JSON.stringify(v) === first) ? values[0]! : null
}

const styles = stylex.create({
	overrides: { display: "grid", gap: space.xxs, marginBlockStart: space.xs },
	overridesTitle: { margin: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted },
	overrideRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, fontSize: font.xs },
	bindRow: { display: "grid", gridTemplateColumns: "88px minmax(0, 1fr)", alignItems: "center", gap: space.sm },
	bindLabel: { fontSize: font.xs, color: color.muted },
	head: { display: "grid", gap: space.sm, paddingBlock: space.lg, paddingInline: space.lg, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	kind: { margin: 0, fontSize: font.xs, color: color.faint },
	name: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	componentName: { color: canvasColor.component },
	variants: { display: "grid", gridTemplateColumns: "64px minmax(0, 1fr)", alignItems: "center", gap: space.sm, fontSize: font.xs, color: color.muted },
	select: {
		width: "100%",
		minWidth: 0,
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 36 },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: color.raised,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.xs, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	actions: { display: "flex", flexWrap: "wrap", gap: space.xs },
	create: { justifySelf: "start", gap: space.xs },
	check: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.xs, color: color.fg, cursor: "pointer" },
	auto: { display: "grid", gridTemplateColumns: "72px minmax(0, 1fr)", gap: space.md, alignItems: "start" },
	autoFields: { display: "grid", gap: space.sm },
})

export const DesignInspector = <M>(h: Html.H<M>, options: {
	readonly shapes: ReadonlyArray<Shape>
	/** each selected shape's parent, for positions relative to their frame */
	readonly parents: ReadonlyArray<Shape | null>
	readonly mainName?: string | undefined
	readonly variants?: ReadonlyArray<readonly [string, ReadonlyArray<string>]> | undefined
	readonly currentVariant?: Readonly<Record<string, string>> | undefined
	readonly openPaint: string | null
	/** the gradient stop the open fill picker edits */
	readonly paintStop: number
	readonly swatches: ReadonlyArray<ColorSwatch>
	readonly tokens: ReadonlyArray<ColorSwatch>
	/** the file's number tokens and text styles, to bind fields to */
	readonly numberTokens?: ReadonlyArray<{ readonly name: string; readonly value: number }>
	readonly textTokens?: ReadonlyArray<{ readonly name: string; readonly size: number; readonly lineHeight: number }>
	/** offer Create component: the selection holds no component or instance */
	readonly canCreateComponent?: boolean
	/** the fields the selected instance layers changed from their main */
	readonly overrides?: ReadonlyArray<OverrideField>
	readonly on: InspectorEvents<M>
}) => {
	const { shapes, on } = options
	const one = shapes.length === 1 ? shapes[0]! : null
	const rel = (axis: "x" | "y") => common(shapes.map((s, i) => Math.round(s[axis] - (options.parents[i]?.[axis] ?? 0))))
	const num = (field: NumberField, label: string, name: string, value: number | null, extra: { readonly min?: number; readonly max?: number; readonly unit?: string; readonly precision?: number; readonly step?: number } = {}) =>
		NumberScrubber(h, {
			key: `field-${field}`,
			props: { label, name, value, ...extra },
			onEmit: { RequestedChange: ({ value: v, live }) => on.number(field, v, live), RequestedShift: ({ by, live }) => on.shift(field, by, live) },
		})
	const frames = shapes.filter((s) => s.kind === "frame" || s.kind === "component" || s.kind === "instance")
	const allFrames = frames.length === shapes.length
	const layout = allFrames ? common(frames.map((f) => f.layout ?? null)) : null
	const anyLayout = allFrames && frames.some((f) => f.layout !== undefined)
	const inLayout = shapes.every((s) => options.parents[shapes.indexOf(s)]?.layout !== undefined)
	const texts = shapes.filter((s) => s.kind === "text")
	const constrained = options.parents.every((p) => p !== null && (p.kind === "frame" || p.kind === "component" || p.kind === "instance") && p.layout === undefined)
	const paints = (list: PaintListName): ReadonlyArray<Paint> | null => {
		const all = shapes.map((s) => (s[list] ?? []).map((p) => ({ color: p.color, opacity: p.opacity ?? 1, visible: p.visible !== false, token: p.token ?? null, gradient: p.gradient ?? null })))
		return common(all) === null ? null : shapes[0]![list] ?? []
	}
	const typeValue = (key: keyof TextStyle) => common(texts.map((t) => t.font?.[key] ?? null)) as never
	const kindLabel = one === null ? `${shapes.length} layers` : one.componentSet === true ? "Component set" : one.kind === "frame" && one.layout !== undefined ? "Auto layout" : one.kind[0]!.toUpperCase() + one.kind.slice(1)
	return [
		h.div.key("head").attrs(sx(styles.head)).children(
			h.p.attrs(sx(styles.kind)).children(kindLabel),
			one !== null && h.p.attrs(sx(styles.name, (one.kind === "component" || one.kind === "instance") && styles.componentName)).children(one.kind === "instance" && options.mainName !== undefined ? options.mainName : one.name),
			one?.kind === "instance" && options.variants !== undefined && h.div.attrs(sx(styles.variants)).children(
				options.variants.flatMap(([prop, values]) => [
					h.label.key(`${prop}-l`).attrs({ for: `variant-${prop}` }).children(prop[0]!.toUpperCase() + prop.slice(1)),
					h.select.key(`${prop}-s`).attrs({ id: `variant-${prop}`, ...sx(styles.select) })
						.on("change", ({ value }) => on.variant(prop, value))
						.children(values.map((v) => h.option.key(v).attrs({ value: v }).selected(options.currentVariant?.[prop] === v).children(v[0]!.toUpperCase() + v.slice(1)))),
				]),
			),
			one?.kind === "instance" && h.div.attrs(sx(styles.actions)).children(
				Button(h, { size: "sm" }).on("click", on.goToMain).children("Go to main"),
				Button(h, { size: "sm", emphasis: "ghost" }).on("click", on.reset).children("Reset"),
				Button(h, { size: "sm", emphasis: "ghost" }).on("click", on.detach).children("Detach"),
			),
			(options.overrides ?? []).length > 0 && h.div.attrs({ role: "group", "aria-label": "Overrides", ...sx(styles.overrides) }).children(
				h.p.attrs(sx(styles.overridesTitle)).children("Overrides"),
				(options.overrides ?? []).map((field) => h.div.key(field).attrs(sx(styles.overrideRow)).children(
					h.span.children(overrideNames[field]),
					Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Reset ${overrideNames[field].toLowerCase()}` }).on("click", on.resetField(field)).children("Reset"),
				)),
			),
			options.canCreateComponent === true && Button(h, { size: "sm", style: styles.create }).on("click", on.createComponent).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.componentName) }).children("◇"),
				"Create component",
			),
		),
		InspectorSection(h, {
			key: "position",
			title: "Position",
			children: [
				AlignBar(h, { count: shapes.length, onAlign: on.align, onDistribute: on.distribute }),
				InspectorRow(h, [num("x", "X", "X position", rel("x"), { precision: 0 }), num("y", "Y", "Y position", rel("y"), { precision: 0 })]),
				InspectorRow(h, [num("rotation", "°", "Rotation", common(shapes.map((s) => s.rotation ?? 0)), { unit: "°", precision: 1 }), h.span()]),
			],
		}),
		InspectorSection(h, {
			key: "layout",
			title: anyLayout ? "Auto layout" : "Layout",
			// on loose layers, auto layout wraps them in a stack
			actions: allFrames || !anyLayout ? [IconButton(h, { label: anyLayout ? "Remove auto layout" : allFrames && shapes.length === 1 ? "Add auto layout" : "Wrap in auto layout", icon: anyLayout ? "minus" : "plus", onPress: on.autoLayout(!anyLayout) })] : undefined,
			children: [
				InspectorRow(h, [num("w", "W", "Width", common(shapes.map((s) => Math.round(s.w))), { min: 1, precision: 0 }), num("h", "H", "Height", common(shapes.map((s) => Math.round(s.h))), { min: 1, precision: 0 })]),
				(anyLayout || inLayout) && SizingControl(h, { axis: "w", value: common(shapes.map((s) => s.sizingW ?? "fixed")), allow: ["fixed", ...(anyLayout ? ["hug" as const] : []), ...(inLayout ? ["fill" as const] : [])], onChange: (v) => on.sizing("w", v) }),
				(anyLayout || inLayout) && SizingControl(h, { axis: "h", value: common(shapes.map((s) => s.sizingH ?? "fixed")), allow: ["fixed", ...(anyLayout ? ["hug" as const] : []), ...(inLayout ? ["fill" as const] : [])], onChange: (v) => on.sizing("h", v) }),
				anyLayout && layout !== null && h.div.attrs(sx(styles.auto)).children(
					AlignmentGrid(h, { key: "layout-align", x: layout.alignX, y: layout.alignY, direction: layout.direction, onChange: on.layoutAlign }),
					h.div.attrs(sx(styles.autoFields)).children(
						h.select.attrs({ "aria-label": "Direction", ...sx(styles.select) })
							.on("change", ({ value }) => on.direction(value === "row" ? "row" : "column"))
							.children(h.option.attrs({ value: "column" }).selected(layout.direction === "column").children("Vertical"), h.option.attrs({ value: "row" }).selected(layout.direction === "row").children("Horizontal")),
						num("gap", layout.direction === "row" ? "↔" : "↕", "Gap between items", layout.gap, { min: 0 }),
					),
				),
				anyLayout && PaddingBox(h, {
					key: "padding",
					value: [0, 1, 2, 3].map((i) => common(frames.map((f) => f.layout?.padding[i] ?? 0))) as unknown as readonly [number | null, number | null, number | null, number | null],
					onChange: on.padding,
					onShift: on.paddingShift,
				}),
				allFrames && one !== null && (one.parent ?? null) === null && one.componentSet !== true && h.select.attrs({ "aria-label": "Frame size", ...sx(styles.select) })
					.on("change", ({ value }) => on.preset(value))
					.children(
						h.option.attrs({ value: "" }).selected(true).disabled(true).children(((preset) => (preset === undefined ? "Custom size" : framePresetLabel(h, preset)))(framePresets.find((p) => p.w === one.w && p.h === one.h))),
						framePresets.map((p) => h.option.key(p.value).attrs({ value: p.value }).children(`${framePresetLabel(h, p)} · ${p.w}×${p.h}`)),
					),
				allFrames && h.label.attrs(sx(styles.check)).children(
					h.input.attrs({ type: "checkbox" }).checked(frames.every((f) => f.clip === true)).on("change", ({ checked }) => on.clip(checked)),
					"Clip content",
				),
			],
		}),
		// a layer in a plain frame follows it by its constraints when the frame resizes
		constrained && InspectorSection(h, {
			key: "constraints",
			title: "Constraints",
			children: [InspectorRow(h, (["x", "y"] as const).map((axis) => {
				const value = common(shapes.map((s) => s.constraints?.[axis] ?? "start"))
				return h.select.key(axis).attrs({ "aria-label": axis === "x" ? "Horizontal constraint" : "Vertical constraint", ...sx(styles.select) })
					.on("change", ({ value: v }) => on.constraint(axis, constraintValues.find((c) => c === v) ?? "start"))
					.children(
						value === null && h.option.attrs({ value: "" }).selected(true).disabled(true).children("Mixed"),
						constraintValues.map((c) => h.option.key(c).attrs({ value: c }).selected(value === c).children(constraintNames[axis][c])),
					)
			}))],
		}),
		// a frame's columns, rows or square grid; one frame at a time, as each keeps its own
		one !== null && (one.kind === "frame" || one.kind === "component") && GridList(h, {
			grids: one.grids ?? [],
			onAdd: on.addGrid,
			onRemove: on.removeGrid,
			onToggle: on.toggleGrid,
			onPattern: on.gridPattern,
			onField: on.gridField,
		}),
		InspectorSection(h, {
			key: "appearance",
			title: "Appearance",
			children: [InspectorRow(h, [
				num("opacity", "%", "Opacity", common(shapes.map((s) => Math.round((s.opacity ?? 1) * 100))), { min: 0, max: 100, unit: "%", precision: 0 }),
				num("radius", "◜", "Corner radius", common(shapes.map((s) => s.radius ?? 0)), { min: 0 }),
			])],
		}),
		PaintList(h, {
			id: "fills",
			title: texts.length === shapes.length ? "Text color" : "Fill",
			paints: paints("fills"),
			open: options.openPaint?.startsWith("fills:") === true ? options.openPaint.slice(6) : null,
			swatches: options.swatches,
			tokens: options.tokens,
			onAdd: on.addPaint("fills"),
			onRemove: (id) => on.removePaint("fills", id),
			onToggle: (id, v) => on.togglePaint("fills", id, v),
			onOpen: (id) => on.openPaint(id === null ? null : `fills:${id}`),
			onColor: (id, c, live) => on.colorPaint("fills", id, c, live),
			onToken: (id, t, c) => on.tokenPaint("fills", id, t, c),
			onOpacity: (id, o, live) => on.fadePaint("fills", id, o, live),
			onPaint: (id, p, live) => on.replacePaint("fills", id, p, live),
			stop: options.paintStop,
			onStop: on.pickStop,
		}),
		PaintList(h, {
			id: "strokes",
			title: "Stroke",
			paints: paints("strokes"),
			open: options.openPaint?.startsWith("strokes:") === true ? options.openPaint.slice(8) : null,
			swatches: options.swatches,
			tokens: options.tokens,
			onAdd: on.addPaint("strokes"),
			onRemove: (id) => on.removePaint("strokes", id),
			onToggle: (id, v) => on.togglePaint("strokes", id, v),
			onOpen: (id) => on.openPaint(id === null ? null : `strokes:${id}`),
			onColor: (id, c, live) => on.colorPaint("strokes", id, c, live),
			onToken: (id, t, c) => on.tokenPaint("strokes", id, t, c),
			onOpacity: (id, o, live) => on.fadePaint("strokes", id, o, live),
			footer: (paints("strokes") ?? []).length > 0 ? InspectorRow(h, [num("strokeWidth", "≡", "Stroke weight", common(shapes.map((s) => s.strokeWidth ?? 1)), { min: 0 }), h.span()]) : undefined,
		}),
		EffectList(h, {
			effects: one?.effects ?? (common(shapes.map((s) => s.effects ?? [])) ?? []),
			onAdd: on.addEffect,
			onRemove: on.removeEffect,
			onToggle: on.toggleEffect,
			onKind: on.effectKind,
			onField: on.effectField,
		}),
		bindings(h, options, frames.length === shapes.length && anyLayout, texts.length === shapes.length),
		texts.length > 0 && InspectorSection(h, {
			key: "type",
			title: "Text",
			children: [TypeControls(h, {
				key: "type",
				value: { family: typeValue("family"), size: typeValue("size"), weight: typeValue("weight"), lineHeight: typeValue("lineHeight"), letterSpacing: typeValue("letterSpacing"), align: typeValue("align") },
				onFamily: on.family,
				onNumber: on.type,
				onShift: on.typeShift,
				onAlign: on.textAlign,
			})],
		}),
	]
}

const bindNames: Record<BindField, string> = { radius: "Corner radius", strokeWidth: "Stroke weight", gap: "Gap", padding: "Padding", text: "Text style" }

/**
 * Which token drives each field the selection has: corner radius and stroke weight, an auto layout's
 * gap and padding, a text layer's style. Picking one sets the field from it; editing the field lets it go.
 */
const bindings = <M>(h: Html.H<M>, options: Parameters<typeof DesignInspector<M>>[1], layout: boolean, text: boolean) => {
	const { shapes, on } = options
	const numbers = options.numberTokens ?? []
	const styles_ = options.textTokens ?? []
	const fields: ReadonlyArray<BindField> = [
		...(numbers.length > 0 ? ["radius" as const] : []),
		...(numbers.length > 0 && shapes.every((s) => (s.strokes ?? []).length > 0) ? ["strokeWidth" as const] : []),
		...(numbers.length > 0 && layout ? ["gap" as const, "padding" as const] : []),
		...(styles_.length > 0 && text ? ["text" as const] : []),
	]
	if (fields.length === 0 || shapes.length === 0) return null
	return InspectorSection(h, {
		key: "bindings",
		title: "Tokens",
		children: fields.map((field) => {
			const current = common(shapes.map((s) => s.bindings?.[field] ?? null))
			const mixed = current === null && shapes.some((s) => s.bindings?.[field] !== undefined)
			const choices = field === "text" ? styles_.map((t) => [t.name, `${t.name} · ${t.size}/${t.lineHeight}`] as const) : numbers.map((t) => [t.name, `${t.name} · ${t.value}`] as const)
			return h.label.key(field).attrs(sx(styles.bindRow)).children(
				h.span.attrs(sx(styles.bindLabel)).children(bindNames[field]),
				h.select.attrs({ "aria-label": `${bindNames[field]} token`, ...sx(styles.select) })
					.on("change", ({ value }) => on.bind(field, value === "" ? null : value))
					.children(
						mixed && h.option.attrs({ value: "", disabled: "" }).selected(true).children("Mixed"),
						h.option.attrs({ value: "" }).selected(!mixed && current === null).children("None"),
						choices.map(([name, label]) => h.option.key(name).attrs({ value: name }).selected(current === name).children(label)),
					),
			)
		}),
	})
}
