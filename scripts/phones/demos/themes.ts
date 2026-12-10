import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Button } from "../../../src/native/Button.ts"
import { SegmentedControl } from "../../../src/native/SegmentedControl.ts"
import { Switch } from "../../../src/native/Switch.ts"
import { defineTheme, themed, themeOf, ThemeProvider, type ThemeProviderProps, themeSource } from "../../../src/native/Theme.ts"
import { padded } from "../demo.ts"

// One theme object, as the browser's createAppTheme takes it: an accent, or an accent and a feel.
const teal = defineTheme({ accent: { light: "#0f766e", dark: "#5eead4" } })
const roomyTeal = defineTheme({
	accent: { light: "#0f766e", dark: "#5eead4" },
	corner: { control: "14px", card: "20px" },
	space: { md: "12px", lg: "16px", xl: "24px" },
	typography: { bodySize: "15px", bodyLineHeight: "22px", controlSize: "15px", cardTitleSize: "17px" },
})

const styles = themed((t) => ({
	stack: { gap: t.space.xl },
	card: { gap: t.space.lg, padding: t.space.xl, borderRadius: t.corner.card, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	title: { ...t.type.cardTitle, color: t.color.fg },
	body: { ...t.type.body, color: t.color.muted },
	row: { flexDirection: "row", gap: t.space.md },
} as const))

const Message = UiSchema.TaggedEnum({ Toggled: { on: Schema.Boolean } })

// a screen reads the nearest provider, as an app's screens do
const Card = Native.component({ name: "ThemedCard", props: Schema.Struct({}), model: Schema.Struct({ on: Schema.Boolean }), message: Message, reads: { theme: themeSource } }).make({
	init: () => ({ on: true }),
	update: { Toggled: ($, { on }) => $.evolve({ on }) },
	view: (h, model) => {
		const s = styles(themeOf(h))
		return h.view.style(s.card).children(
			h.text.style(s.title).children("Release notes"),
			h.text.style(s.body).children("The same theme object as the web app."),
			Switch(h, { checked: model.on, label: "Notify followers", onToggle: (on) => Message.Toggled({ on }) }),
			h.view.style(s.row).children(
				Button(h, { label: "Publish", tone: "accent", onPress: Message.Toggled({ on: model.on }) }),
				Button(h, { label: "Preview", emphasis: "outline", onPress: Message.Toggled({ on: model.on }) }),
			),
		)
	},
})

// a provider is drawn by a component, as an app's root draws it; each theme its own, so a pick starts the card afresh
const preview = (name: string, props: ThemeProviderProps) => Native.component({ name, model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { props, view: () => Card(h, { props: {} }) }),
})
const previews = { default: preview("DefaultThemePreview", {}), teal: preview("TealThemePreview", { theme: teal }), roomy: preview("RoomyThemePreview", { theme: roomyTeal }) }
type Pick = keyof typeof previews

export default padded((h, s) => {
	const pick = s.get("theme", "teal") as Pick
	return h.view.style(styles(themeOf(h)).stack).children(
		SegmentedControl(h, {
			label: "Theme",
			value: pick,
			options: [{ value: "default", label: "Default" }, { value: "teal", label: "Teal" }, { value: "roomy", label: "Teal, roomy" }],
			onChange: s.set("theme"),
		}),
		previews[pick](h, {}),
	)
})
