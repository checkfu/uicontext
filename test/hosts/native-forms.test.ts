import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Button } from "../../src/native/Button.ts"
import { RadioGroup, type RadioGroupOptions } from "../../src/native/RadioGroup.ts"
import { SegmentedControl, type SegmentedControlOptions } from "../../src/native/SegmentedControl.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import { Toggle, type ToggleOptions } from "../../src/native/Toggle.ts"
import { ToggleGroup, type ToggleGroupOptions } from "../../src/native/ToggleGroup.ts"
import type { RadioGroupOptions as WebRadioGroupOptions } from "../../src/RadioGroup.ts"
import type { SegmentedControlOptions as WebSegmentedControlOptions } from "../../src/SegmentedControl.ts"
import type { ToggleOptions as WebToggleOptions } from "../../src/Toggle.ts"
import type { ToggleGroupOptions as WebToggleGroupOptions } from "../../src/ToggleGroup.ts"
import { role, styleOf } from "./native.ts"

// The form controls on a phone: what each says to a screen reader, what a press sends back, and
// that the browser's options reach them. The browser's own tests cover the same pieces there.

type Covers<Native, Web> = { readonly [K in keyof Web]-?: K extends keyof Native ? (Web[K] extends Native[K] ? true : K) : K }[keyof Web]
const parity = <T extends true>(_: T) => _

// `style` is StyleX's
parity<Covers<ToggleOptions<never>, Omit<WebToggleOptions, "style">>>(true)
parity<Covers<ToggleGroupOptions<never>, Omit<WebToggleGroupOptions<never>, "style">>>(true)
// a form submits `name`; `field` and `style` are the browser's FormField and StyleX
parity<Covers<SegmentedControlOptions<never>, Omit<WebSegmentedControlOptions<never>, "name" | "field" | "style">>>(true)
// `id` ties the browser's descriptions to their options; a phone reads each option's description as its hint
parity<Covers<RadioGroupOptions<never>, Omit<WebRadioGroupOptions<never>, "id" | "name" | "field" | "style">>>(true)

const Message = UiSchema.TaggedEnum({
	Saved: {},
	ToggledPin: {},
	ChangedMarks: { marks: Schema.Array(Schema.String) },
	ChangedView: { view: Schema.String },
	ChangedPlan: { plan: Schema.String },
})

const Model = Schema.Struct({ pinned: Schema.Boolean, marks: Schema.Array(Schema.String), view: Schema.String, plan: Schema.NullOr(Schema.String) })

const Form = Native.component({
	name: "Form",
	props: Schema.Struct({ busy: Schema.optional(Schema.Boolean), readOnly: Schema.optional(Schema.Boolean) }),
	model: Model,
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ pinned: false, marks: ["bold"], view: "list", plan: null }),
	update: {
		Saved: ($) => $.model,
		ToggledPin: ($) => $.evolve({ pinned: (on) => !on }),
		ChangedMarks: ($, { marks }) => $.evolve({ marks: () => marks }),
		ChangedView: ($, { view }) => $.evolve({ view: () => view }),
		ChangedPlan: ($, { plan }) => $.evolve({ plan: () => plan }),
	},
	view: (h, model) =>
		h.view.children(
			Button(h, { label: "Save", busyLabel: "Saving…", busy: h.props.busy === true, tone: "accent", onPress: Message.Saved() }),
			Toggle(h, { label: "Pin", pressed: model.pinned, onPress: Message.ToggledPin() }),
			ToggleGroup(h, {
				label: "Text style",
				multiple: true,
				value: model.marks,
				items: [{ value: "bold", label: "Bold" }, { value: "italic", label: "Italic" }, { value: "strike", label: "Strike", disabled: true }],
				onChange: (marks) => Message.ChangedMarks({ marks }),
			}),
			ToggleGroup(h, {
				key: "align",
				label: "Align",
				value: [],
				items: [{ value: "start", label: "Start" }, { value: "end", label: "End" }],
				onChange: (marks) => Message.ChangedMarks({ marks }),
			}),
			SegmentedControl(h, {
				label: "View",
				value: model.view,
				...(h.props.readOnly === true ? { readOnly: true } : {}),
				options: [{ value: "list", label: "List" }, { value: "board", label: "Board", count: 3 }, { value: "chart", label: "Chart", disabled: true }],
				onChange: (view) => Message.ChangedView({ view }),
			}),
			RadioGroup(h, {
				label: "Plan",
				required: true,
				value: model.plan,
				...(h.props.readOnly === true ? { readOnly: true } : {}),
				options: [{ value: "free", label: "Free" }, { value: "pro", label: "Pro", description: "$8 a month" }],
				onChange: (plan) => Message.ChangedPlan({ plan }),
			}),
			h.text.children(`marks ${model.marks.join(",")};`),
			h.text.children(`view ${model.view};`),
			h.text.children(`plan ${model.plan ?? "none"};`),
		),
})

const light = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })
const dark = themeFor({ name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
const tap = { x: 0, y: 0 }

describe("native form controls", () => {
	it("Button: while busy it says the busy label, keeps both labels for its width, and can't be pressed", () => {
		const idle = Scene.start(Form, {})
		const save = idle.get(role("button", { name: "Save" }))
		expect(Locator.textOf(save)).toContain("Saving…")
		expect(styleOf(save).accessibilityState).toBeUndefined()

		const busy = Scene.start(Form, { busy: true })
		const saving = busy.get(role("button", { name: "Saving…" }))
		expect(styleOf(saving).accessibilityState).toEqual({ busy: true, disabled: true })
	})

	it("Toggle: reads as selected while on, and a press asks to flip it", () => {
		const s = Scene.start(Form, {})
		const pin = role("button", { name: "Pin" })
		expect(styleOf(s.get(pin)).accessibilityState).toEqual({ selected: false })
		s.fire(pin, "press", tap)
		expect(styleOf(s.get(pin)).accessibilityState).toEqual({ selected: true })
		expect(styleOf(s.get(pin)).backgroundColor).toBe(light.color.selected)
	})

	it("ToggleGroup: adds and removes with multiple, holds one without, and skips a disabled item", () => {
		const s = Scene.start(Form, {})
		s.expect(role("group", { name: "Text style" })).toExist()
		expect(styleOf(s.get(role("button", { name: "Bold" }))).accessibilityState).toEqual({ selected: true })
		s.fire(role("button", { name: "Italic" }), "press", tap)
		s.expect(Locator.text("marks bold,italic;")).toExist()
		s.fire(role("button", { name: "Bold" }), "press", tap)
		s.expect(Locator.text("marks italic;")).toExist()
		expect(styleOf(s.get(role("button", { name: "Strike" }))).accessibilityState).toEqual({ selected: false, disabled: true })
		s.fire(role("button", { name: "End" }), "press", tap)
		s.expect(Locator.text("marks end;")).toExist()
	})

	it("SegmentedControl: radios in one group, the picked one raised, counts read with their label", () => {
		const s = Scene.start(Form, {})
		s.expect(role("radiogroup", { name: "View" })).toExist()
		const list = s.get(role("radio", { name: "List" }))
		expect(styleOf(list).accessibilityState).toEqual({ checked: true })
		expect(styleOf(list).backgroundColor).toBe(light.color.panel)
		s.fire(role("radio", { name: "Board 3" }), "press", tap)
		s.expect(Locator.text("view board;")).toExist()
		expect(styleOf(s.get(role("radio", { name: "Chart" }))).accessibilityState).toEqual({ checked: false, disabled: true })

		const locked = Scene.start(Form, { readOnly: true })
		// read-only: a press has nothing to send
		expect(() => locked.fire(role("radio", { name: "Board 3" }), "press", tap)).toThrow(/nothing handles/u)
	})

	it("RadioGroup: rows named by their label, described by their description, required in the group's name", () => {
		const s = Scene.start(Form, {})
		s.expect(role("radiogroup", { name: "Plan, required" })).toExist()
		const pro = role("radio", { name: "Pro" })
		expect(styleOf(s.get(pro)).accessibilityHint).toBe("$8 a month")
		expect(styleOf(s.get(pro)).accessibilityState).toEqual({ checked: false })
		s.fire(pro, "press", tap)
		s.expect(Locator.text("plan pro;")).toExist()
		expect(styleOf(s.get(pro)).accessibilityState).toEqual({ checked: true })
	})

	it("draws in the scheme the theme provider shares", () => {
		const s = Scene.start(Form, {})
		s.shared(themeSource.owner, { name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
		expect(styleOf(s.get(role("radio", { name: "List" }))).backgroundColor).toBe(dark.color.panel)
	})
})
