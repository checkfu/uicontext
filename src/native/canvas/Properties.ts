import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { GridPattern } from "../../canvas/LayoutGrid.ts"
import { fieldChanges, fieldValue, fillChanges, gridChanges, gridPatternOf, type PropertyField } from "../../canvas/Properties.ts"
import { type CanvasChange, indexScene, type Shape } from "../../canvas/Scene.ts"
import { labels } from "../../locale/labels.ts"
import { propertiesLabels } from "../../locale/en/properties.ts"
import { a11yState } from "../AccessibilityState.ts"
import { NumberInput } from "../NumberInput.ts"
import { themed, themeOf } from "../Theme.ts"

const { t } = labels(propertiesLabels)

// The selected layers' properties on a phone or a tablet, to edit: position, size, turn, opacity,
// corner radius, auto-layout gap, stroke weight, fill, and a frame's layout grid. Numbers read and write as the browser's
// inspector does (../../canvas/Properties.ts): X and Y from the parent's corner, opacity in percent.
// Each change is one edit; typing into a field merges into one.
//
//   Properties(h, { shapes, selection, palette,
//     onChange: (changes, group) => Msg.Answered({ event: CanvasViewportEvents.RequestedChange({ changes, group }) }) })

export interface PropertiesOptions<M> {
	readonly shapes: ReadonlyArray<Shape>
	readonly selection: ReadonlyArray<string>
	/** the edit to apply; `group` names the field, so a burst of typing is one undo step */
	readonly onChange: (changes: ReadonlyArray<CanvasChange>, group: string) => M
	/** the fills offered as swatches; none hides the row */
	readonly palette?: ReadonlyArray<string> | undefined
	/** show the numbers without fields to change them */
	readonly readOnly?: boolean | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	grid: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	cell: { flexGrow: 1, flexBasis: "40%" },
	swatches: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	swatch: { width: 44, height: 44, borderRadius: t.corner.pill, borderWidth: t.stroke.hairline, borderColor: t.color.lineStrong },
	on: { borderWidth: 3, borderColor: t.color.info },
	empty: { ...t.type.body, color: t.color.faint },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	chip: { minHeight: t.density.chip + t.space.lg, paddingHorizontal: t.space.md, justifyContent: "center", borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	chipOn: { borderColor: t.color.info, backgroundColor: t.color.selected },
	chipText: { ...t.type.meta, color: t.color.fg },
} as const))

const gridChoices: ReadonlyArray<readonly [GridPattern | null, "properties.none" | "properties.columns" | "properties.rows" | "properties.grid"]> = [
	[null, "properties.none"], ["columns", "properties.columns"], ["rows", "properties.rows"], ["grid", "properties.grid"],
]

const sections: ReadonlyArray<{ readonly title: "properties.position" | "properties.size" | "properties.appearance" | "properties.autoLayout" | "properties.layoutGrid"; readonly fields: ReadonlyArray<readonly [PropertyField, keyof typeof propertiesLabels]> }> = [
	{ title: "properties.position", fields: [["x", "properties.x"], ["y", "properties.y"], ["rotation", "properties.rotation"]] },
	{ title: "properties.size", fields: [["w", "properties.width"], ["h", "properties.height"]] },
	{ title: "properties.appearance", fields: [["opacity", "properties.opacity"], ["radius", "properties.radius"], ["strokeWidth", "properties.stroke"]] },
	{ title: "properties.autoLayout", fields: [["gap", "properties.gap"], ["padTop", "properties.padTop"], ["padRight", "properties.padRight"], ["padBottom", "properties.padBottom"], ["padLeft", "properties.padLeft"]] },
	{ title: "properties.layoutGrid", fields: [["gridCount", "properties.gridCount"], ["gridGutter", "properties.gridGutter"], ["gridMargin", "properties.gridMargin"], ["gridSize", "properties.gridSize"]] },
]

const limits: Partial<Record<PropertyField, { readonly min?: number; readonly max?: number; readonly suffix?: string }>> = {
	w: { min: 1 }, h: { min: 1 }, opacity: { min: 0, max: 100, suffix: "%" }, radius: { min: 0 }, gap: { min: 0 }, padTop: { min: 0 }, padRight: { min: 0 }, padBottom: { min: 0 }, padLeft: { min: 0 }, strokeWidth: { min: 0 }, gridCount: { min: 1, max: 100 }, gridGutter: { min: 0 }, gridMargin: { min: 0 }, gridSize: { min: 1 }, rotation: { min: -180, max: 180, suffix: "°" },
}

export const Properties = <M>(h: Native.H<M>, options: PropertiesOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const index = indexScene(options.shapes)
	const layers = options.selection.flatMap((id) => index.byId.get(id) ?? [])
	if (layers.length === 0) return h.text.style(s.empty).children(t(h, "properties.nothingSelected"))
	const ids = layers.map((l) => l.id)
	// one value when every layer agrees, else an empty field ("mixed")
	const valueOf = (field: PropertyField): number | null | undefined => {
		const values = layers.map((l) => fieldValue(index, l, field))
		if (values.every((v) => v === null)) return undefined
		const first = values.find((v) => v !== null)!
		return values.every((v) => v === first) ? Math.round(first * 10) / 10 : null
	}
	const set = (field: PropertyField, value: number | null) =>
		options.onChange(value === null ? [] : fieldChanges(options.shapes, ids, field, () => value), field)
	const frames = options.readOnly !== true && layers.every((l) => l.kind === "frame" || l.kind === "component")
	const current = layers.map(gridPatternOf)
	const gridPatterns = () => h.view.style(s.chips).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "properties.layoutGrid")).children(...gridChoices.map(([pattern, label]) => {
		const on = current.every((c) => c === pattern)
		return Pressable(h, { onPress: options.onChange(gridChanges(options.shapes, ids, pattern), "grid") })
			.key(pattern ?? "none")
			.style({ ...s.chip, ...(on ? s.chipOn : {}) })
			.prop("role", "radio")
			.prop("accessibilityLabel", t(h, label))
			.prop("accessibilityState", a11yState({ checked: on }))
			.prop("testID", `grid-${pattern ?? "none"}`)
			.children(h.text.style(s.chipText).children(t(h, label)))
	}))
	const fill = (layers[0]!.fills ?? []).filter((f) => f.visible !== false).at(-1)?.color?.toUpperCase()
	return h.view.style(s.root).children(
		...sections.flatMap((section) => {
			const fields = section.fields.flatMap(([field, label]) => {
				const value = valueOf(field)
				return value === undefined ? [] : [h.view.key(field).style(s.cell).children(NumberInput(h, {
					key: `${ids.join(",")}:${field}`,
					label: t(h, label),
					value,
					buttons: false,
					readOnly: options.readOnly === true,
					...(limits[field]?.min === undefined ? {} : { min: limits[field].min }),
					...(limits[field]?.max === undefined ? {} : { max: limits[field].max }),
					...(limits[field]?.suffix === undefined ? {} : { suffix: limits[field].suffix }),
					format: { maximumFractionDigits: 1, useGrouping: false },
					onChange: (v) => set(field, v),
					onCommit: (v) => set(field, v),
					testID: `property-${field}`,
				}))]
			})
			// a frame always shows its grid's pattern, to add one
			const pattern = section.title === "properties.layoutGrid" && frames ? gridPatterns() : null
			return fields.length === 0 && pattern === null ? [] : [h.view.key(section.title).style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children(t(h, section.title)),
				pattern,
				fields.length > 0 && h.view.style(s.grid).children(...fields),
			)]
		}),
		options.palette !== undefined && options.palette.length > 0 && options.readOnly !== true && h.view.key("fill").style(s.section).children(
			h.text.style(s.heading).prop("role", "heading").children(t(h, "properties.fill")),
			h.view.style(s.swatches).children(...[...new Set(options.palette.map((c) => c.toUpperCase()))].map((color) => {
				const on = fill === color
				return Pressable(h, { onPress: options.onChange(fillChanges(options.shapes, ids, color), "fill") })
					.key(color)
					.style({ ...s.swatch, backgroundColor: color, ...(on ? s.on : {}) })
					.prop("role", "button")
					.prop("accessibilityLabel", t(h, "properties.fillColor", { color }))
					.prop("accessibilityState", a11yState({ selected: on }))
					.prop("testID", `fill-${color}`)
			})),
		),
	)
}
