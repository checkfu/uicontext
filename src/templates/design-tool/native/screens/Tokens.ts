import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { Shape } from "../../../../canvas/Scene.ts"
import { a11yState } from "../../../../native/AccessibilityState.ts"
import { Button } from "../../../../native/Button.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { type BindField, bindableFields, bindNames, boundTo, colorIn, type FileTokens, numberTokensFor, shownTheme, themesOf, type TokenMode } from "../../domain/Design.ts"
import { type OverrideField, overrideNames, overridesOf, sourceOf } from "../../components/instances.ts"

// The file's tokens and instances on a phone or a tablet: the token list with its light and dark
// values, the fields of a selection a token can drive, and an instance's overrides to reset. Each is
// a view over the same domain the browser's inspector uses.

const styles = themed((t) => ({
	section: { gap: t.space.sm, paddingBottom: t.space.lg },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row },
	name: { ...t.type.body, color: t.color.fg, flex: 1, minWidth: 0 },
	value: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	swatch: { width: 24, height: 24, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.lineStrong },
	sample: { width: 32, color: t.color.fg },
	label: { ...t.type.meta, color: t.color.muted },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	chip: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	chipOn: { borderColor: t.color.info, backgroundColor: t.color.selected },
	chipText: { ...t.type.meta, color: t.color.fg },
	dot: { width: 14, height: 14, borderRadius: t.corner.pill, borderWidth: t.stroke.hairline, borderColor: t.color.lineStrong },
	actions: { flexDirection: "row", gap: t.space.sm },
} as const))

/** The file's tokens to read: colors in light, dark and the theme on show, numbers and text styles, and which theme the canvas shows. */
export const TokenList = <M>(h: Native.H<M>, options: { readonly tokens: FileTokens; readonly mode: TokenMode; readonly onMode: (mode: TokenMode) => M }) => {
	const t = themeOf(h)
	const s = styles(t)
	const { tokens } = options
	const mode = shownTheme(tokens, options.mode)
	const themes = themesOf(tokens)
	const shown = themes.find((x) => x.id === mode)!
	const section = (key: string, title: string, rows: ReadonlyArray<Native.NoTextInput<M, never>>) =>
		rows.length === 0 ? null : h.view.key(key).style(s.section).children(h.text.style(s.heading).prop("role", "heading").children(title), ...rows)
	return h.view.children(
		h.view.style(s.section).children(themes.length <= 3
			? SegmentedControl(h, { key: "mode", label: "Theme", fullWidth: true, value: mode, options: themes.map((x) => ({ value: x.id, label: x.name })), onChange: (v) => options.onMode(v) })
			: h.scroll.horizontal(true).prop("showsHorizontalScrollIndicator", false).prop("role", "radiogroup").prop("accessibilityLabel", "Theme").contentContainerStyle(s.actions).children(
				...themes.map((x) => chip(h, s, { key: `theme-${x.id}`, label: x.name, on: x.id === mode, onPress: options.onMode(x.id) })),
			)),
		section("colors", "Colors", tokens.colors.map((c) => h.view.key(c.name).style(s.row).prop("accessible", true).prop("accessibilityLabel", `${c.name}, ${shown.name} ${colorIn(c, mode)}`).children(
			// the color in the theme shown, the one the value beside it names
			h.view.style({ ...s.swatch, backgroundColor: colorIn(c, mode) }),
			h.text.style(s.name).prop("numberOfLines", 1).children(c.name),
			h.text.style(s.value).children(colorIn(c, mode).toUpperCase()),
		))),
		section("numbers", "Numbers", tokens.numbers.map((n) => h.view.key(n.name).style(s.row).children(
			h.text.style(s.name).prop("numberOfLines", 1).children(n.name),
			h.text.style(s.value).children(String(n.value)),
		))),
		section("text", "Text styles", tokens.text.map((x) => h.view.key(x.name).style(s.row).children(
			h.text.style({ ...s.sample, fontSize: Math.min(x.size, 28), fontWeight: String(x.weight) as "400" }).prop("importantForAccessibility", "no").children("Ag"),
			h.text.style(s.name).prop("numberOfLines", 1).children(x.name),
			h.text.style(s.value).children(`${x.size}/${x.lineHeight} · ${x.weight}`),
		))),
	)
}

const chip = <M>(h: Native.H<M>, s: ReturnType<typeof styles>, options: { readonly key: string; readonly label: string; readonly on: boolean; readonly onPress: M; readonly color?: string }) =>
	Pressable(h, { onPress: options.onPress })
		.key(options.key)
		.style({ ...s.chip, ...(options.on ? s.chipOn : {}) })
		.prop("role", "radio")
		.prop("accessibilityLabel", options.label)
		.prop("accessibilityState", a11yState({ checked: options.on }))
		.prop("testID", `token-${options.key}`)
		.children(
			options.color !== undefined && h.view.style({ ...s.dot, backgroundColor: options.color }),
			h.text.style(s.chipText).children(options.label),
		)

/**
 * The tokens a selection can take: a color token for its fill, and one for each field a number or
 * text token can drive. A pick sets the field from the token; None lets it go.
 */
export const TokenBindings = <M>(h: Native.H<M>, options: {
	readonly shapes: ReadonlyArray<Shape>
	readonly tokens: FileTokens
	readonly mode: TokenMode
	readonly onBind: (field: BindField, token: string | null) => M
	readonly onFill: (token: string) => M
}) => {
	const s = styles(themeOf(h))
	const { shapes, tokens } = options
	if (shapes.length === 0) return null
	const fill = shapes.map((x) => (x.fills ?? []).at(-1)?.token ?? null)
	const fillToken = fill.every((f) => f === fill[0]) ? fill[0] : null
	const fields = bindableFields(shapes, tokens)
	const group = (key: string, title: string, chips: ReadonlyArray<Native.NoTextInput<M, never>>) =>
		h.view.key(key).style(s.section).children(
			h.text.style(s.label).children(title),
			h.view.style(s.chips).prop("role", "radiogroup").prop("accessibilityLabel", `${title} token`).children(...chips),
		)
	if (tokens.colors.length === 0 && fields.length === 0) return null
	return h.view.children(
		h.text.style(s.heading).prop("role", "heading").children("Tokens"),
		tokens.colors.length > 0 && group("fill", shapes.every((x) => x.kind === "text") ? "Text color" : "Fill",
			tokens.colors.map((c) => chip(h, s, { key: c.name, label: c.name, on: fillToken === c.name, color: colorIn(c, options.mode), onPress: options.onFill(c.name) }))),
		...fields.map((field) => {
			const { token, mixed } = boundTo(shapes, field)
			const choices = field === "text" ? tokens.text.map((x) => [x.name, `${x.name} · ${x.size}`] as const) : numberTokensFor(field, tokens.numbers).map((x) => [x.name, `${x.name} · ${x.value}`] as const)
			return group(field, bindNames[field], [
				chip(h, s, { key: `${field}-none`, label: mixed ? "Mixed" : "None", on: token === null, onPress: options.onBind(field, null) }),
				...choices.map(([name, label]) => chip(h, s, { key: `${field}-${name}`, label, on: token === name, onPress: options.onBind(field, name) })),
			])
		}),
	)
}

/**
 * An instance's link to its main: the main's name, Reset and Detach, and each field its layers
 * changed from the main, to put back.
 */
export const InstanceSection = <M>(h: Native.H<M>, options: {
	/** every layer in the file, mains included */
	readonly all: ReadonlyArray<Shape>
	readonly shapes: ReadonlyArray<Shape>
	readonly onReset: M
	readonly onDetach: M
	readonly onResetField: (field: OverrideField) => M
}) => {
	const s = styles(themeOf(h))
	const instance = options.shapes.length === 1 && options.shapes[0]!.kind === "instance" ? options.shapes[0]! : null
	const overrides = [...new Set(options.shapes.flatMap((x) => overridesOf(options.all, x)))]
	if (instance === null && overrides.length === 0) return null
	const main = instance === null ? undefined : sourceOf(options.all, instance)
	return h.view.style(s.section).children(
		h.text.style(s.heading).prop("role", "heading").children("Instance"),
		instance !== null && h.view.style(s.row).children(
			h.text.style(s.name).prop("numberOfLines", 1).children(main === undefined ? "Main component is gone" : `Of ${main.name}`),
			h.view.style(s.actions).children(
				Button(h, { label: "Reset", size: "sm", emphasis: "ghost", disabled: main === undefined, onPress: options.onReset, testID: "instance-reset" }),
				Button(h, { label: "Detach", size: "sm", emphasis: "ghost", onPress: options.onDetach, testID: "instance-detach" }),
			),
		),
		...overrides.map((field) => h.view.key(field).style(s.row).children(
			h.text.style(s.name).children(`${overrideNames[field]} changed`),
			Button(h, { label: "Reset", size: "sm", emphasis: "ghost", onPress: options.onResetField(field), testID: `reset-${field}` }),
		)),
	)
}
