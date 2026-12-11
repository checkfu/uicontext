import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { Shape } from "../../canvas/Scene.ts"
import { alignIconPaths, type TextFormatAction, textFamilies, textFormatOf, textSwatches } from "../../canvas/TextFormat.ts"
import { labels } from "../../locale/labels.ts"
import { viewportLabels } from "../../locale/en/viewport.ts"
import { a11yState } from "../AccessibilityState.ts"
import { PathIcon } from "../Icon.ts"
import { type Theme, themed, themeOf, pressFeedback } from "../Theme.ts"

const { t } = labels(viewportLabels)

// The text bar on a phone or a tablet: the browser's controls (../../canvas/TextFormat.ts) as a row
// that scrolls sideways over the canvas while text is typed. A press keeps the keyboard up.

export interface TextBarOptions<M> {
	readonly shape: Shape
	/** a press starts: keep the text open through it */
	readonly onPress?: M | undefined
	readonly onFormat: (action: TextFormatAction) => M
}

const styles = themed((t) => ({
	bar: { flexGrow: 0, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.xxs, paddingHorizontal: t.space.sm, paddingVertical: t.space.xxs },
	key: { minWidth: 40, height: 40, paddingHorizontal: t.space.xs, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	on: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	label: { ...t.type.body, color: t.color.fg },
	size: { ...t.type.body, minWidth: 28, textAlign: "center", color: t.color.fg, fontVariant: ["tabular-nums"] },
	sep: { width: t.stroke.hairline, height: 24, marginHorizontal: t.space.xs, backgroundColor: t.color.line },
	swatch: { width: 20, height: 20, borderRadius: t.corner.pill, borderWidth: t.stroke.hairline, borderColor: t.color.lineStrong },
	swatchOn: { borderWidth: 2, borderColor: t.color.fg },
} as const))

const families = (theme: Theme): Record<(typeof textFamilies)[number]["value"], Native.TextStyle> => ({
	Inter: {},
	Georgia: { fontFamily: theme.os === "android" ? "serif" : "Georgia" },
	monospace: { fontFamily: theme.monospace },
})

export const TextBar = <M>(h: Native.H<M>, options: TextBarOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const now = textFormatOf(options.shape)
	const key = (id: string, label: string, on: boolean | null, action: TextFormatAction, content: Native.NoTextInput<M>) =>
		Pressable(h, { onPress: options.onFormat(action), ...(options.onPress !== undefined && { onPressIn: options.onPress }), props: { ...pressFeedback(s.pressed) } })
			.key(id)
			.style({ ...s.key, ...(on === true ? s.on : {}) })
			.prop("role", "button")
			.prop("accessibilityLabel", label)
			.prop("accessibilityState", a11yState({ selected: on === true }))
			.prop("testID", `text-bar-${id}`)
			.children(content)
	const glyph = (text: string, style: Native.TextStyle = {}) => h.text.style({ ...s.label, ...style }).children(text)
	return h.scroll
		.horizontal(true)
		.style(s.bar)
		.contentContainerStyle(s.row)
		.prop("showsHorizontalScrollIndicator", false)
		.keyboardShouldPersistTaps("always")
		.prop("role", "toolbar")
		.prop("accessibilityLabel", t(h, "viewport.textFormat"))
		.prop("testID", "text-bar")
		.children(
			...textFamilies.map((f) => key(`family-${f.value}`, t(h, `viewport.font.${f.value}`), now.family === f.value, { _tag: "Family", family: f.value }, glyph(t(h, `viewport.font.${f.value}`), families(theme)[f.value]))),
			h.view.style(s.sep),
			key("smaller", t(h, "viewport.smaller"), null, { _tag: "Size", by: -1 }, glyph("−")),
			h.text.style(s.size).prop("accessibilityLabel", t(h, "viewport.fontSize")).children(String(Math.round(now.size))),
			key("larger", t(h, "viewport.larger"), null, { _tag: "Size", by: 1 }, glyph("+")),
			h.view.style(s.sep),
			key("bold", t(h, "viewport.bold"), now.bold, { _tag: "Bold" }, glyph("B", { fontWeight: theme.weight.bold })),
			key("italic", t(h, "viewport.italic"), now.italic, { _tag: "Italic" }, glyph("I", { fontStyle: "italic", fontFamily: theme.os === "android" ? "serif" : "Georgia" })),
			key("underline", t(h, "viewport.underline"), now.underline, { _tag: "Underline" }, glyph("U", { textDecorationLine: "underline" })),
			h.view.style(s.sep),
			...(["left", "center", "right"] as const).map((align) =>
				key(`align-${align}`, t(h, `viewport.align.${align}`), now.align === align, { _tag: "Align", align }, PathIcon(h, alignIconPaths[align], 18))),
			h.view.style(s.sep),
			...textSwatches.map((c) => {
				const on = now.color?.toLowerCase() === c.value.toLowerCase()
				return key(`color-${c.name}`, t(h, `viewport.color.${c.name}`), on, { _tag: "Color", color: c.value }, h.view.style({ ...s.swatch, ...(on ? s.swatchOn : {}), backgroundColor: c.value }))
			}),
		)
}
