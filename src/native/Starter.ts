import { SafeArea } from "@effect/ui-native/kit/SafeArea"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Button } from "./Button.ts"
import { LayoutProvider, layoutSource } from "./Layout.ts"
import { Sheet } from "./Sheet.ts"
import { Switch } from "./Switch.ts"
import { TextField } from "./TextField.ts"
import { ThemeProvider, themed, themeOf, themeSource } from "./Theme.ts"

// A first screen to start from: the theme and the layout around it, a field, a setting and a sheet.
// index.js mounts it; replace it with the app's own root, kept in the providers so every piece reads
// one theme and knows whether it's on a phone or a tablet.

const Message = UiSchema.TaggedEnum({
	ChangedName: { value: Schema.String },
	ToggledDigest: { checked: Schema.Boolean },
	ChangedSheet: { open: Schema.Boolean },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	// a form keeps a readable width on a tablet
	body: { gap: t.space.xl, padding: t.space.xl, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	title: { ...t.type.pageTitle, color: t.color.fg },
	card: { gap: t.space.lg, padding: t.space.xl, borderRadius: t.corner.card, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	actions: { flexDirection: "row", gap: t.space.md, justifyContent: "flex-end" },
	text: { ...t.type.body, color: t.color.muted },
} as const))

const Screen = Native.component({
	name: "Screen",
	model: Schema.Struct({ name: Schema.String, digest: Schema.Boolean, sheet: Schema.Boolean }),
	message: Message,
	reads: { theme: themeSource, layout: layoutSource },
}).make({
	init: () => ({ name: "", digest: true, sheet: false }),
	update: {
		ChangedName: ($, { value }) => $.evolve({ name: value }),
		ToggledDigest: ($, { checked }) => $.evolve({ digest: checked }),
		ChangedSheet: ($, { open }) => $.evolve({ sheet: open }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		return SafeArea(h).style(s.screen).children(
			h.scroll.contentContainerStyle(s.body).keyboardShouldPersistTaps("handled").children(
				h.text.style(s.title).prop("role", "heading").children("Settings"),
				h.view.style(s.card).children(
					TextField(h, { label: "Name", value: model.name, placeholder: "Ada Lovelace", autoCapitalize: "words", onChange: (value) => Message.ChangedName({ value }) }),
					Switch(h, { checked: model.digest, label: "Weekly digest", description: "A summary every Monday", onToggle: (checked) => Message.ToggledDigest({ checked }) }),
				),
				h.view.style(s.actions).children(
					Button(h, { label: "Details", onPress: Message.ChangedSheet({ open: true }) }),
					Button(h, { label: "Save", tone: "accent", onPress: Message.ChangedSheet({ open: false }) }),
				),
			),
			Sheet(h, {
				open: model.sheet,
				title: "Details",
				description: "On a phone sheets come up from the bottom; on a tablet they open in the middle.",
				onOpenChange: (open) => Message.ChangedSheet({ open }),
				children: [h.text.style(s.text).children(model.name === "" ? "No name yet." : `Signed in as ${model.name}.`)],
				footer: [Button(h, { label: "Done", tone: "accent", onPress: Message.ChangedSheet({ open: false }) })],
			}),
		)
	},
})

export const Starter = Native.component({ name: "Starter", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => Screen(h, {}) }) }),
})
