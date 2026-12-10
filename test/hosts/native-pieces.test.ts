import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { ButtonOptions as WebButtonOptions } from "../../src/Button.ts"
import type { FieldOptions as WebFieldOptions } from "../../src/FormControls.ts"
import { Button, type ButtonOptions } from "../../src/native/Button.ts"
import { Sheet, type SheetOptions } from "../../src/native/Sheet.ts"
import { Switch, type SwitchOptions } from "../../src/native/Switch.ts"
import { TextField, type TextFieldOptions } from "../../src/native/TextField.ts"
import { themeFor, type ThemeProviderProps, themeSource } from "../../src/native/Theme.ts"
import type { AppThemeOptions } from "../../src/AppTheme.ts"
import type { SheetOptions as WebSheetOptions } from "../../src/Sheet.ts"
import type { SwitchOptions as WebSwitchOptions } from "../../src/Switch.ts"
import type { TurnFooterOptions as WebTurnFooterOptions } from "../../src/TurnFooter.ts"
import type { TurnFooterOptions } from "../../src/native/TurnFooter.ts"
import type { Terminal as WebTerminal } from "../../src/Shell.ts"
import type { TerminalOptions } from "../../src/native/Terminal.ts"
import { role, styleOf, type Accepts, parity } from "./native.ts"

// The native pilot pieces, drawn on the test host: what each says to a screen reader, what a press
// sends, and that the theme's scheme reaches them. The browser's own tests cover the same pieces there.

// ---- Parity with the browser's options -----------------------------------------------------------
//
// A native piece takes every option its browser twin does, under the same name and type, except the
// ones that only mean something in a browser. A new browser option fails here until native takes it
// or this list says why it can't.


// `type` and `style` are a form's and StyleX's; the browser's button takes its words as children, the native one as `label`
parity<Accepts<Omit<ButtonOptions<never>, "label">, Omit<WebButtonOptions, "type" | "style">>>(true)
// a form submits `name`, `value` and `required`; `field` and `style` are the browser's FormField and StyleX; `size` waits for a small native switch
parity<Accepts<SwitchOptions<never>, Omit<WebSwitchOptions<never>, "name" | "value" | "required" | "field" | "style" | "size">>>(true)
// a phone has no `<label for>`, ids or layouts beside the control; the label names the input instead,
// and the field is its own input, where the browser's wraps one that holds the value
parity<Accepts<Omit<TextFieldOptions<never>, "value" | "onChange">, Omit<WebFieldOptions, "id" | "layout" | "group" | "labelStyle" | "style" | "status" | "reserveError">>>(true)
// a phone opens its own sheet from a press, needs no direction for a swipe, and has no keyboard map or StyleX
parity<Accepts<Omit<SheetOptions<never>, "children">, Omit<WebSheetOptions<never, [], []>, "trigger" | "direction" | "onKeyDown" | "style" | "children" | "footer">>>(true)
// the theme a phone lays over its language is the object the browser's createAppTheme takes
parity<Accepts<NonNullable<ThemeProviderProps["theme"]>, AppThemeOptions>>(true)

// the same options on both
parity<Accepts<TurnFooterOptions<never>, WebTurnFooterOptions<never>>>(true)
parity<Accepts<TerminalOptions, Parameters<typeof WebTerminal>[1]>>(true)

// ---- A screen that holds every pilot piece ---------------------------------------------------------

const Message = UiSchema.TaggedEnum({
	ClickedSave: {},
	ToggledDigest: { checked: Schema.Boolean },
	ChangedEmail: { value: Schema.String },
	ChangedSheet: { open: Schema.Boolean },
})
type Message = typeof Message.Type

const Screen = Native.component({
	name: "Screen",
	props: Schema.Struct({ disabled: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ saved: Schema.Number, digest: Schema.Boolean, email: Schema.String, sheet: Schema.Boolean }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ saved: 0, digest: false, email: "", sheet: false }),
	update: {
		ClickedSave: ($) => $.evolve({ saved: (n) => n + 1 }),
		ToggledDigest: ($, { checked }) => $.evolve({ digest: checked }),
		ChangedEmail: ($, { value }) => $.evolve({ email: value }),
		ChangedSheet: ($, { open }) => $.evolve({ sheet: open }),
	},
	view: (h, model) =>
		h.view.children(
			h.text.children(`Saved ${model.saved}`),
			Button(h, { label: "Save", tone: "accent", onPress: Message.ClickedSave(), ...(h.props.disabled === true ? { disabled: true } : {}) }),
			Switch(h, { checked: model.digest, label: "Weekly digest", description: "Every Monday", onToggle: (checked) => Message.ToggledDigest({ checked }) }),
			TextField(h, {
				label: "Email",
				value: model.email,
				required: true,
				keyboard: "email-address",
				onChange: (value) => Message.ChangedEmail({ value }),
				...(model.email.includes("@") || model.email === "" ? {} : { error: "Enter an email address." }),
			}),
			Button(h, { label: "Filters", onPress: Message.ChangedSheet({ open: true }) }),
			Sheet(h, {
				open: model.sheet,
				title: "Filters",
				description: "Narrow the list.",
				onOpenChange: (open) => Message.ChangedSheet({ open }),
				children: [h.text.children("Status")],
				footer: [Button(h, { label: "Apply", tone: "accent", onPress: Message.ChangedSheet({ open: false }) })],
			}),
		),
})

const light = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })
const dark = themeFor({ name: "default", scheme: "dark", reduceMotion: false, fonts: {} })

describe("native pieces", () => {
	it("Button: a named button whose press sends its message, sunk and inert when disabled", () => {
		const s = Scene.start(Screen, {})
		const save = role("button", { name: "Save" })
		s.expect(save).toExist()
		expect(styleOf(s.get(save)).backgroundColor).toBe(light.color.accent)
		expect(styleOf(s.get(save)).minHeight ?? styleOf(s.get(save)).height).toBeGreaterThanOrEqual(44)
		s.fire(save, "press", { x: 0, y: 0 })
		s.expect(Locator.text("Saved 1")).toExist()

		const off = Scene.start(Screen, { disabled: true })
		expect(styleOf(off.get(save)).accessibilityState).toEqual({ disabled: true })
		expect(styleOf(off.get(save)).opacity).toBe(0.5)
	})

	it("Switch: one stop named by its label, which flips the value", () => {
		const s = Scene.start(Screen, {})
		const digest = role("switch", { name: "Weekly digest" })
		expect(styleOf(s.get(digest)).accessibilityHint).toBe("Every Monday")
		s.fire(digest, "change", { checked: true })
		expect(styleOf(s.get(digest)).value).toBe(true)
	})

	it("Switch on iOS: off is the platform's light track with a white thumb, in light and dark", () => {
		for (const scheme of ["light", "dark"] as const) {
			const s = Scene.start(Screen, {})
			s.shared(themeSource.provider, { name: "default", scheme, reduceMotion: false, fonts: {} })
			const off = styleOf(s.get(role("switch", { name: "Weekly digest" })))
			const track = scheme === "dark" ? "#39393d" : "#e9e9ea"
			expect(off).toMatchObject({ thumbColor: "#ffffff", iosBackgroundColor: track, trackColor: { false: track } })
		}
	})

	it("TextField: the label names the input, and an error marks it and is read with it", () => {
		const s = Scene.start(Screen, {})
		const email = Locator.tag("input")
		expect(styleOf(s.get(email)).accessibilityLabel).toBe("Email, required")
		s.fire(email, "input", { value: "ada" })
		expect(styleOf(s.get(email)).value).toBe("ada")
		s.expect(Locator.text("Enter an email address.")).toExist()
		expect(styleOf(s.get(email)).borderColor).toBe(light.color.danger)
		expect(styleOf(s.get(email)).accessibilityHint).toBe("Enter an email address.")
	})

	it("Sheet: opens over the screen, and its close button and Back ask to close", () => {
		const s = Scene.start(Screen, {})
		s.expect(Locator.tag("modal")).toBeAbsent()
		s.fire(role("button", { name: "Filters" }), "press", { x: 0, y: 0 })
		s.expect(Locator.tag("modal")).toExist().expect(Locator.text("Narrow the list.")).toExist()
		s.fire(role("button", { name: "Close" }), "press", { x: 0, y: 0 })
		s.expect(Locator.tag("modal")).toBeAbsent()
		s.fire(role("button", { name: "Filters" }), "press", { x: 0, y: 0 })
		s.fire(Locator.tag("modal"), "requestClose", {})
		s.expect(Locator.tag("modal")).toBeAbsent()
	})

	it("draws in the scheme the theme provider shares", () => {
		const s = Scene.start(Screen, {})
		s.shared(themeSource.provider, { name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
		const save = role("button", { name: "Save" })
		expect(styleOf(s.get(save)).backgroundColor).toBe(dark.color.accent)
		expect(dark.color.accent).not.toBe(light.color.accent)
	})

	it("resolves every language in both schemes to plain native values", () => {
		const midnight = themeFor({ name: "midnight", scheme: "dark", reduceMotion: true, fonts: { mono: "JetBrains Mono" } })
		expect(midnight.name).toBe("midnight")
		expect(midnight.density.control).toBeGreaterThanOrEqual(44)
		expect(midnight.motion.move).toBe(0)
		expect(midnight.type.code.fontFamily).toBe("JetBrains Mono")
		expect(midnight.type.body.fontFamily).toBeUndefined()
		expect(themeFor({ name: "nope", scheme: "light", reduceMotion: false, fonts: {} }).name).toBe("default")
		// code is monospaced without an app font too, in the platform's own
		expect(themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} }).type.code.fontFamily).toBe("Menlo")
		// made once per value, so styles made from it are too
		expect(themeFor({ name: "midnight", scheme: "dark", reduceMotion: true, fonts: { mono: "JetBrains Mono" } })).toBe(midnight)
	})
})
