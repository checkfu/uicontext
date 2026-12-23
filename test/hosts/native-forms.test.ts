import * as Native from "@effect/ui-native/Native"
import { UiSchema, type View } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Effect, Redacted } from "effect"
import { Play, TestHost } from "effect/ui/testing"
import type { CheckboxOptions as WebCheckboxOptions } from "../../src/Checkbox.ts"
import type { CheckboxGroupOptions as WebCheckboxGroupOptions } from "../../src/CheckboxGroup.ts"
import { Button } from "../../src/native/Button.ts"
import { Checkbox, type CheckboxOptions } from "../../src/native/Checkbox.ts"
import { CheckboxGroup, type CheckboxGroupOptions } from "../../src/native/CheckboxGroup.ts"
import { NumberInput, type NumberInputOptions, parsed, stepped } from "../../src/native/NumberInput.ts"
import { OneTimeCode, type OneTimeCodeOptions } from "../../src/native/OneTimeCode.ts"
import type { NumberInputOptions as WebNumberInputOptions } from "../../src/NumberInput.ts"
import type { OneTimeCodeOptions as WebOneTimeCodeOptions } from "../../src/OneTimeCode.ts"
import { RadioGroup, type RadioGroupOptions } from "../../src/native/RadioGroup.ts"
import { SegmentedControl, type SegmentedControlOptions } from "../../src/native/SegmentedControl.ts"
import { DatePicker } from "../../src/native/DatePicker.ts"
import { DatePeriod } from "../../src/dates/Periods.ts"
import { DateRangePicker } from "../../src/native/DateRangePicker.ts"
import { Slider, type SliderOptions } from "../../src/native/Slider.ts"
import { TimePicker } from "../../src/native/TimePicker.ts"
import { TagInput } from "../../src/native/TagInput.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import { LocaleKey, LocaleValue } from "../../src/locale/key.ts"
import type { SliderOptions as WebSliderOptions } from "../../src/Slider.ts"
import { Toggle, type ToggleOptions } from "../../src/native/Toggle.ts"
import { ToggleGroup, type ToggleGroupOptions } from "../../src/native/ToggleGroup.ts"
import type { RadioGroupOptions as WebRadioGroupOptions } from "../../src/RadioGroup.ts"
import type { SegmentedControlOptions as WebSegmentedControlOptions } from "../../src/SegmentedControl.ts"
import type { ToggleOptions as WebToggleOptions } from "../../src/Toggle.ts"
import type { ToggleGroupOptions as WebToggleGroupOptions } from "../../src/ToggleGroup.ts"
import { role, run, styleOf, type Accepts, parity } from "./native.ts"

// The form controls on a phone: what each says to a screen reader, what a press sends back, and
// that the browser's options reach them. The browser's own tests cover the same pieces there.


// `style` is StyleX's; the browser's toggle takes its words as children, the native one as `label`
parity<Accepts<Omit<ToggleOptions<never>, "label">, Omit<WebToggleOptions, "style">>>(true)
parity<Accepts<ToggleGroupOptions<never>, Omit<WebToggleGroupOptions<never>, "style">>>(true)
// a form submits `name`; `field` and `style` are the browser's FormField and StyleX
parity<Accepts<SegmentedControlOptions<never>, Omit<WebSegmentedControlOptions<never>, "name" | "field" | "style">>>(true)
// `id` ties the browser's descriptions to their options; a phone reads each option's description as its hint
parity<Accepts<RadioGroupOptions<never>, Omit<WebRadioGroupOptions<never>, "id" | "name" | "field" | "style">>>(true)
parity<Accepts<CheckboxOptions<never>, Omit<WebCheckboxOptions<never>, "name" | "value" | "field" | "style">>>(true)
parity<Accepts<CheckboxGroupOptions<never>, Omit<WebCheckboxGroupOptions<never>, "id" | "name" | "style">>>(true)
// `scrub` drags the label, which a phone scrolls instead; a long press on − or + takes the large step
parity<Accepts<NumberInputOptions<never>, Omit<WebNumberInputOptions<never>, "name" | "style" | "scrub">>>(true)
parity<Accepts<OneTimeCodeOptions<never>, Omit<WebOneTimeCodeOptions<never>, "name" | "style">>>(true)
parity<Accepts<SliderOptions<never, number>, Omit<WebSliderOptions<never, number>, "name" | "style">>>(true)
parity<Accepts<SliderOptions<never, readonly [number, number]>, Omit<WebSliderOptions<never, readonly [number, number]>, "name" | "style">>>(true)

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
	props: Schema.Struct({ busy: Schema.optional(Schema.Boolean), readOnly: Schema.optional(Schema.Boolean), full: Schema.optional(Schema.Boolean) }),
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
				testID: "view",
				value: model.view,
				fullWidth: h.props.full === true,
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

	it("SegmentedControl: radios in one group, the picked one raised, counts read with their label", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Form, {})
				yield* play.expect(role("radiogroup", { name: "View" })).toExist()
				yield* play.expect(holding("view-list", "accessibilityState", { checked: true })).toExist()
				yield* play.expect(holding("view-list", "backgroundColor", light.color.panel)).toExist()
				yield* play.fire(role("radio", { name: "Board 3" }), "press", tap)
				yield* play.expect(Locator.text("view board;")).toExist()
				yield* play.expect(holding("view-chart", "accessibilityState", { checked: false, disabled: true })).toExist()
			}),
		).then(() =>
			run(
				Effect.gen(function* () {
					const locked = yield* Play.make(Form, { readOnly: true })
					// read-only: a press has nothing to send
					const pressed = yield* Effect.exit(locked.fire(role("radio", { name: "Board 3" }), "press", tap))
					expect(String(pressed)).toMatch(/nothing handles/u)
				}),
			),
		))

	it("SegmentedControl: segments sharing a phone's width keep a small inset, so their words fit", () =>
		run(
			Effect.gen(function* () {
				const fit = yield* Play.make(Form, {})
				expect(styleOf(fit.root.get(Locator.testId("view-list"))).paddingHorizontal).toBe(light.space.lg)
				const full = yield* Play.make(Form, { full: true })
				expect(styleOf(full.root.get(Locator.testId("view-list"))).paddingHorizontal).toBe(light.space.xs)
				// and at a large text size their words grow only so far
				const label = Locator.elements(full.root.get(Locator.testId("view-list"))).find((n) => n.tag === "text")!
				expect(styleOf(label).maxFontSizeMultiplier).toBeLessThanOrEqual(1.3)
			}),
		))

	it("SegmentedControl: once measured, a panel slides to the pick by transform", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Form, {})
				const lay = (value: string, x: number) => play.fire(Locator.testId(`view-${value}`), "layout", { layout: { x, y: 2, width: 80, height: 40 } })
				yield* lay("list", 3)
				yield* lay("board", 83)
				yield* lay("chart", 163)
				type Layer = { readonly value: unknown; readonly transition?: { readonly config?: unknown } }
				const panelAt = (dx: number, sliding: boolean) =>
					Locator.make(`panel at ${dx}`, (root) =>
						Locator.elements(root).filter((n) => {
							const layer = (n.props?.animation as { readonly transform?: Layer } | undefined)?.transform
							return JSON.stringify(layer?.value) === JSON.stringify([{ translateX: dx }, { scaleX: 1 }]) && (layer?.transition?.config !== undefined) === sliding
						}),
					)
				yield* play.fire(panelAt(0, false), "layout", { layout: { x: 3, y: 2, width: 80, height: 40 } })
				// the panel draws the pick now, and the segment doesn't
				yield* play.expect(holding("view-list", "backgroundColor", undefined)).toExist()
				yield* play.fire(role("radio", { name: "Board 3" }), "press", tap)
				yield* play.expect(panelAt(80, true)).toExist()
			}),
		))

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
		s.shared(themeSource.provider, { name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
		expect(styleOf(s.get(role("button", { name: "Bold" }))).backgroundColor).toBe(dark.color.selected)
	})
})

// ---- Checkboxes, codes and numbers --------------------------------------------------------------

const ChoiceMessage = UiSchema.TaggedEnum({
	ToggledRemember: { checked: Schema.Boolean },
	ChangedTopics: { topics: Schema.Array(Schema.String) },
	ChangedCode: { code: Schema.String },
	EnteredCode: { code: Schema.String },
	ChangedSeats: { seats: Schema.NullOr(Schema.Number) },
	SavedSeats: { seats: Schema.NullOr(Schema.Number) },
})

const Choices = Native.component({
	name: "Choices",
	props: Schema.Struct({ showErrors: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({
		remember: Schema.Boolean,
		topics: Schema.Array(Schema.String),
		code: Schema.String,
		entered: Schema.Boolean,
		seats: Schema.NullOr(Schema.Number),
		saved: Schema.NullOr(Schema.Number),
	}),
	message: ChoiceMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ remember: false, topics: ["news"], code: "", entered: false, seats: 2, saved: null }),
	update: {
		ToggledRemember: ($, { checked }) => $.evolve({ remember: () => checked }),
		ChangedTopics: ($, { topics }) => $.evolve({ topics: () => topics }),
		ChangedCode: ($, { code }) => $.evolve({ code: () => code }),
		// the code itself comes by onChange, the last digit's too
		EnteredCode: ($) => $.evolve({ entered: () => true }),
		ChangedSeats: ($, { seats }) => $.evolve({ seats: () => seats }),
		SavedSeats: ($, { seats }) => $.evolve({ saved: () => seats }),
	},
	view: (h, model) =>
		h.view.children(
			Checkbox(h, { label: "Remember me", checked: model.remember, onToggle: (checked) => ChoiceMessage.ToggledRemember({ checked }) }),
			CheckboxGroup(h, {
				legend: "Email me about",
				all: "Everything",
				value: model.topics,
				min: 1,
				max: 2,
				...(h.props.showErrors === true ? { showErrors: true } : {}),
				options: [{ value: "news", label: "News" }, { value: "tips", label: "Tips", description: "Once a week" }, { value: "sales", label: "Sales" }],
				onChange: (topics) => ChoiceMessage.ChangedTopics({ topics }),
			}),
			OneTimeCode(h, {
				label: "Verification code",
				value: Redacted.make(model.code),
				hint: "We sent it to your phone",
				testID: "code",
				onChange: (code) => ChoiceMessage.ChangedCode({ code: Redacted.value(code) }),
				onComplete: (code) => ChoiceMessage.EnteredCode({ code: Redacted.value(code) }),
			}),
			NumberInput(h, {
				label: "Seats",
				value: model.seats,
				min: 1,
				max: 3,
				testID: "seats",
				onChange: (seats) => ChoiceMessage.ChangedSeats({ seats }),
				onCommit: (seats) => ChoiceMessage.SavedSeats({ seats }),
			}),
			h.text.children(`topics ${model.topics.join(",")};`),
			h.text.children(`code ${model.code} ${model.entered ? "entered" : "open"};`),
		),
})

/** The element with this test id, holding this value or state. */
const holding = (testID: string, key: "value" | "accessibilityState" | "accessibilityLabel" | "accessibilityHint" | "backgroundColor", want: unknown) =>
	Locator.make(`${testID} ${key}=${JSON.stringify(want)}`, (root) =>
		Locator.elements(root).filter((node) => node.props?.testID === testID && JSON.stringify(node.props?.[key]) === JSON.stringify(want)),
	)

describe("native checkboxes, codes and numbers", () => {
	it("Checkbox: one stop named by its label; a press asks to tick it", () => {
		const s = Scene.start(Choices, {})
		const remember = role("checkbox", { name: "Remember me" })
		expect(styleOf(s.get(remember)).accessibilityState).toEqual({ checked: false })
		s.fire(remember, "press", tap)
		expect(styleOf(s.get(remember)).accessibilityState).toEqual({ checked: true })
	})

	it("CheckboxGroup: All shows mixed, ticks every choice, and max holds the rest", () => {
		const s = Scene.start(Choices, {})
		s.expect(role("group", { name: "Email me about" })).toExist()
		const all = role("checkbox", { name: "Everything · 1 of 3" })
		expect(styleOf(s.get(all)).accessibilityState).toEqual({ checked: "mixed" })
		expect(styleOf(s.get(role("checkbox", { name: "Tips" }))).accessibilityHint).toBe("Once a week")
		s.fire(role("checkbox", { name: "Tips" }), "press", tap)
		s.expect(Locator.text("topics news,tips;")).toExist().expect(Locator.text("That's 2, the most you can choose.")).toExist()
		expect(styleOf(s.get(role("checkbox", { name: "Sales" }))).accessibilityState).toEqual({ checked: false, disabled: true })
		s.fire(role("checkbox", { name: "News" }), "press", tap)
		s.fire(role("checkbox", { name: "Tips" }), "press", tap)
		s.expect(Locator.text("topics ;")).toExist()

		const shown = Scene.start(Choices, { showErrors: true })
		shown.fire(role("checkbox", { name: "News" }), "press", tap)
		shown.expect(Locator.text("Choose at least 1.")).toExist()
	})

	it("OneTimeCode: one input over the boxes keeps only digits; a full code changes, then completes", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Choices, {})
				const input = Locator.testId("code")
				yield* play.expect(holding("code", "accessibilityLabel", "Verification code")).toExist()
				yield* play.expect(holding("code", "accessibilityHint", "We sent it to your phone")).toExist()
				yield* play.fire(input, "input", { value: "12a" })
				yield* play.expect(Locator.text("code 12 open;")).toExist()
				yield* play.expect(Locator.text("2", { exact: false })).toExist()
				yield* play.fire(input, "input", { value: "123 4567" })
				yield* play.expect(Locator.text("code 123456 entered;")).toExist()
			}),
		))

	it("NumberInput: steps hold to the range, typing keeps its text until the field is left", () =>
		Effect.gen(function* () {
					const play = yield* Play.make(Choices, {})
					yield* play.fire(role("button", { name: "Increase Seats" }), "press", tap)
					expect(play.root.model()?.seats).toBe(3)
					expect(play.root.model()?.saved).toBe(3)
					// at the top of the range + can't be pressed
					yield* play.expect(Locator.make("Increase Seats, disabled", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Increase Seats" && (n.props?.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true))).toExist()
					// at the top of the range + can't be pressed
					yield* play.expect(Locator.make("Increase Seats, disabled", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Increase Seats" && (n.props?.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true))).toExist()
					const field = Locator.testId("seats")
					yield* play.fire(field, "input", { value: "1." })
					expect(play.root.model()?.seats).toBe(1)
					yield* play.expect(holding("seats", "value", "1.")).toExist()
					yield* play.fire(field, "blur", {})
					yield* play.expect(holding("seats", "value", "1")).toExist()
					expect(play.root.model()?.saved).toBe(1)
		}).pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise))

	it("parses and steps numbers in a locale", () => {
		expect(parsed("1.234,5", "de-DE")).toBe(1234.5)
		expect(parsed("1,234.5", "en-US")).toBe(1234.5)
		expect(parsed("−3", "en-US")).toBe(-3)
		expect(parsed("15", "en-US", { style: "percent" })).toBe(0.15)
		expect(parsed("", "en-US")).toBeNull()
		expect(stepped(0.1, 0.2)).toBe(0.3)
		expect(stepped(null, 1, 5)).toBe(5)
		expect(stepped(9, 5, 0, 10)).toBe(10)
	})
})

// ---- Sliders and tags ---------------------------------------------------------------------------

const MoreMessage = UiSchema.TaggedEnum({
	MovedVolume: { volume: Schema.Number },
	SavedVolume: { volume: Schema.Number },
	MovedPrice: { low: Schema.Number, high: Schema.Number },
	ChangedLabels: { tags: Schema.Array(Schema.String) },
})

const More = Native.component({
	name: "More",
	model: Schema.Struct({ volume: Schema.Number, saved: Schema.NullOr(Schema.Number), price: Schema.Tuple([Schema.Number, Schema.Number]), labels: Schema.Array(Schema.String) }),
	message: MoreMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ volume: 40, saved: null, price: [20, 60] as const, labels: ["design"] }),
	update: {
		MovedVolume: ($, { volume }) => $.evolve({ volume: () => volume }),
		SavedVolume: ($, { volume }) => $.evolve({ saved: () => volume }),
		MovedPrice: ($, { low, high }) => $.evolve({ price: () => [low, high] as const }),
		ChangedLabels: ($, { tags }) => $.evolve({ labels: () => tags }),
	},
	view: (h, model) =>
		h.view.children(
			Slider(h, {
				key: "volume",
				label: "Volume",
				value: model.volume,
				step: 10,
				format: (n) => `${n}%`,
				testID: "volume",
				onMove: (volume) => MoreMessage.MovedVolume({ volume }),
				onCommit: (volume) => MoreMessage.SavedVolume({ volume }),
			}),
			Slider(h, {
				key: "price",
				label: "Price",
				value: model.price,
				minStepsBetween: 10,
				marks: [{ value: 0, label: "$0" }, { value: 100, label: "$100" }],
				onMove: ([low, high]) => MoreMessage.MovedPrice({ low, high }),
			}),
			TagInput(h, {
				props: { label: "Labels", tags: model.labels, suggestions: ["design", "docs", "api"], max: 3 },
				onEmit: { RequestedChange: ({ tags }) => MoreMessage.ChangedLabels({ tags }) },
			}),
		),
})

// shares a right-to-left locale with what it draws
const rightToLeft: LocaleValue = { locale: "ar", direction: "rtl", labels: {} }

const RightToLeftLocale = Native.component({
	// a shared key names its owner: this stands in for the app's locale provider
	name: "Locale",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: Schema.Never,
	shares: { key: LocaleKey, value: () => rightToLeft, schema: LocaleValue },
}).make({ init: () => ({}), update: ($) => $.model, parts: () => rightToLeft })

const RightToLeft = Native.component({
	name: "RightToLeft",
	model: Schema.Struct({ volume: Schema.Number }),
	message: MoreMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ volume: 40 }),
	update: ($, message) => (message._tag === "MovedVolume" ? $.set({ volume: message.volume }) : $.model),
	view: (h, model) =>
		RightToLeftLocale(h, {
			props: {},
			view: () => Slider(h, { label: "Volume", value: model.volume, step: 10, testID: "volume", onMove: (volume) => MoreMessage.MovedVolume({ volume }) }),
		}) as View.Content<typeof MoreMessage.Type>,
})

const gesture = (dx: number) => ({ x0: 0, y0: 0, moveX: dx, moveY: 0, dx, dy: 0, vx: 0, vy: 0, numberActiveTouches: 1 })

describe("native sliders and tags", () => {
	it("Slider: a drag moves by steps across the track's width, and letting go commits", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(More, {})
				const thumb = Locator.testId("volume-0")
				yield* play.expect(role("slider", { name: "Volume" })).toExist()
				yield* play.fire(Locator.testId("volume-track"), "layout", { layout: { x: 0, y: 0, width: 200, height: 44 } })
				yield* play.fire(thumb, "panStart", gesture(0))
				yield* play.fire(thumb, "pan", gesture(52))
				expect(play.root.model()?.volume).toBe(70)
				yield* play.fire(thumb, "panEnd", gesture(52))
				expect(play.root.model()?.saved).toBe(70)
				// a screen reader's swipe steps it
				yield* play.fire(thumb, "accessibilityAction", { actionName: "decrement" })
				expect(play.root.model()?.volume).toBe(60)
			}),
		))

	it("Slider: a tap on the track jumps there and commits; a drag follows the reading direction", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(More, {})
				yield* play.fire(Locator.testId("volume-at-80"), "press", tap)
				expect(play.root.model()?.volume).toBe(80)
				expect(play.root.model()?.saved).toBe(80)
			}),
		))

	it("Slider: right to left, a drag to the left raises it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(RightToLeft, {})
				const thumb = Locator.testId("volume-0")
				yield* play.fire(Locator.testId("volume-track"), "layout", { layout: { x: 0, y: 0, width: 200, height: 44 } })
				yield* play.fire(thumb, "panStart", gesture(0))
				yield* play.fire(thumb, "pan", gesture(-52))
				expect(play.root.model()?.volume).toBe(70)
			}),
		))

	it("Slider: a range names its thumbs and keeps them apart", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(More, {})
				yield* play.expect(role("slider", { name: "Price, minimum" })).toExist()
				yield* play.expect(Locator.text("$100")).toExist()
				for (let i = 0; i < 40; i++) yield* play.fire(role("slider", { name: "Price, minimum" }), "accessibilityAction", { actionName: "increment" })
				expect(play.root.model()?.price).toEqual([50, 60])
			}),
		))

	it("TagInput: return and commas add, suggestions add on a press, chips remove, and the rules hold", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(More, {})
				const input = Locator.make("tag field", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Add Labels"))
				yield* play.expect(role("list", { name: "Labels" })).toExist()
				yield* play.fire(input, "input", { value: "do" })
				yield* play.fire(role("button", { name: "docs" }), "press", tap)
				expect(play.root.model()?.labels).toEqual(["design", "docs"])
				yield* play.fire(input, "input", { value: "design," })
				yield* play.expect(Locator.text("“design” is already added.")).toExist()
				yield* play.fire(input, "input", { value: "api, ux" })
				expect(play.root.model()?.labels).toEqual(["design", "docs", "api"])
				yield* play.fire(role("button", { name: "Remove docs" }), "press", tap)
				expect(play.root.model()?.labels).toEqual(["design", "api"])
				yield* play.fire(input, "submit", { value: "ux" })
				expect(play.root.model()?.labels).toEqual(["design", "api", "ux"])
			}),
		))
})

// ---- Dates and times ----------------------------------------------------------------------------

const WhenMessage = UiSchema.TaggedEnum({
	PickedDue: { value: Schema.NullOr(Schema.String) },
	PickedStart: { value: Schema.NullOr(Schema.String) },
})

const When = Native.component({
	name: "When",
	model: Schema.Struct({ due: Schema.NullOr(Schema.String), start: Schema.NullOr(Schema.String) }),
	message: WhenMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ due: null, start: "09:00" }),
	update: {
		PickedDue: ($, { value }) => $.evolve({ due: () => value }),
		PickedStart: ($, { value }) => $.evolve({ start: () => value }),
	},
	view: (h, model) =>
		h.view.children(
			DatePicker(h, {
				props: { label: "Due date", value: model.due, today: "2026-12-07", locale: "en-US", min: "2026-12-03", unavailable: { weekdays: [0] } },
				onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => WhenMessage.PickedDue({ value }) },
			}),
			TimePicker(h, {
				props: { label: "Start", value: model.start, locale: "en-US", step: 60, min: "08:00", max: "18:00" },
				onEmit: { RequestedChange: ({ value }) => WhenMessage.PickedStart({ value }) },
			}),
			TimePicker(h, {
				key: "end",
				props: { label: "End", value: "12:00", locale: "en-US", step: 15 },
				onEmit: { RequestedChange: ({ value }) => WhenMessage.PickedStart({ value }) },
			}),
		),
})

const TargetMessage = UiSchema.TaggedEnum({ Picked: { value: Schema.NullOr(Schema.String), period: Schema.optional(DatePeriod) } })

const Target = Native.component({
	name: "Target",
	model: Schema.Struct({ target: Schema.NullOr(Schema.String), period: DatePeriod }),
	message: TargetMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ target: "2027-03-31", period: "quarter" as const }),
	update: { Picked: ($, { value, period }) => $.evolve({ target: () => value, period: () => period ?? "day" }) },
	view: (h, model) =>
		DatePicker(h, {
			props: {
				label: "Target date",
				value: model.target,
				period: model.period,
				periods: ["day", "month", "quarter", "half", "year"],
				presets: [{ label: "End of this week", words: "end of week" }],
				today: "2026-12-07",
				locale: "en-US",
			},
			onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value, period }) => TargetMessage.Picked({ value, ...(period === undefined ? {} : { period }) }) },
		}),
})

const ChipMessage = UiSchema.TaggedEnum({ Picked: { value: Schema.NullOr(Schema.String) } })

// a chip of the caller's own opens the sheet
const DateChip = Native.component({
	name: "DateChip",
	model: Schema.Struct({ target: Schema.NullOr(Schema.String) }),
	message: ChipMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ target: "2026-12-10" }),
	update: { Picked: ($, { value }) => $.evolve({ target: () => value }) },
	view: (h, model) =>
		DatePicker(h, {
			props: { label: "Target", value: model.target, today: "2026-12-07", locale: "en-US", look: "trigger" },
			onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => ChipMessage.Picked({ value }) },
			slots: { trigger: h.text.children(model.target ?? "Target") },
		}),
})

describe("native date and time pickers", () => {
	it("DatePicker: the sheet's month picks a day, steps months, takes words, and holds the rules", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(When, {})
				yield* play.fire(role("button", { name: "Due date, No date" }), "press", tap)
				yield* play.expect(Locator.text("December 2026")).toExist()
				// before min, and Sundays, can't be picked
				yield* play.expect(Locator.make("Dec 2, disabled", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Wednesday, December 2, 2026" && (n.props?.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true))).toExist()
				yield* play.fire(role("button", { name: "Next month" }), "press", tap)
				yield* play.expect(Locator.text("January 2027")).toExist()
				yield* play.fire(role("button", { name: "Tuesday, January 5, 2027" }), "press", tap)
				expect(play.root.model()?.due).toBe("2027-01-05")
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				yield* play.fire(role("button", { name: "Due date, Jan 5, 2027" }), "press", tap)
				yield* play.expect(Locator.text("January 2027")).toExist()
				yield* play.fire(role("button", { name: "Previous month" }), "press", tap)
				yield* play.fire(role("button", { name: "Today" }), "press", tap)
				expect(play.root.model()?.due).toBe("2026-12-07")
				yield* play.fire(role("button", { name: "Due date, Dec 7, 2026" }), "press", tap)
				const words = Locator.make("words", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Type a date"))
				yield* play.fire(words, "input", { value: "dec 13" })
				yield* play.expect(Locator.text("Sundays aren't available.")).toExist()
				yield* play.fire(words, "input", { value: "dec 15" })
				yield* play.fire(words, "submit", { value: "dec 15" })
				expect(play.root.model()?.due).toBe("2026-12-15")
				yield* play.fire(role("button", { name: "Clear due date" }), "press", tap)
				expect(play.root.model()?.due).toBeNull()
			}),
		))

	it("DatePicker: with periods, the sheet picks a quarter, takes \"May 2027\", and has quick picks", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Target, {})
				yield* play.fire(role("button", { name: "Target date, Q1 2027" }), "press", tap)
				yield* play.expect(Locator.text("2027–2029")).toExist()
				yield* play.fire(role("button", { name: "Q3 2028" }), "press", tap)
				expect(play.root.model()).toEqual({ target: "2028-09-30", period: "quarter" })
				yield* play.fire(role("button", { name: "Target date, Q3 2028" }), "press", tap)
				yield* play.fire(role("tab", { name: "Half-year" }), "press", tap)
				yield* play.fire(role("button", { name: "H1 2029" }), "press", tap)
				expect(play.root.model()).toEqual({ target: "2029-06-30", period: "half" })
				yield* play.fire(role("button", { name: "Target date, H1 2029" }), "press", tap)
				const words = Locator.make("words", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Type a date"))
				yield* play.fire(words, "input", { value: "May 2027" })
				yield* play.expect(Locator.text("May 2027")).toExist()
				yield* play.fire(words, "submit", { value: "May 2027" })
				expect(play.root.model()).toEqual({ target: "2027-05-31", period: "month" })
				yield* play.fire(role("button", { name: "Target date, May 2027" }), "press", tap)
				yield* play.fire(role("button", { name: "End of this week" }), "press", tap)
				expect(play.root.model()).toEqual({ target: "2026-12-12", period: "day" })
			}),
		))

	it("DatePicker: with look \"trigger\", the caller's own view opens the sheet, and the sheet clears", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DateChip, {})
				yield* play.expect(Locator.text("2026-12-10")).toExist()
				yield* play.expect(Locator.text("Target date", { exact: false })).toBeAbsent()
				yield* play.fire(role("button", { name: "Target, Dec 10, 2026" }), "press", tap)
				yield* play.fire(role("button", { name: "Friday, December 18, 2026" }), "press", tap)
				expect(play.root.model()?.target).toBe("2026-12-18")
				yield* play.fire(role("button", { name: "Target, Dec 18, 2026" }), "press", tap)
				yield* play.fire(role("button", { name: "Clear" }), "press", tap)
				expect(play.root.model()?.target).toBeNull()
			}),
		))

	it("TimePicker: the sheet lists times in range on the reader's clock and ticks the picked one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(When, {})
				yield* play.fire(role("button", { name: "Start, 9:00 AM" }), "press", tap)
				yield* play.expect(role("button", { name: "7:00 AM" })).toBeAbsent()
				yield* play.expect(role("button", { name: "6:00 PM" })).toExist()
				yield* play.fire(role("button", { name: "2:00 PM" }), "press", tap)
				expect(play.root.model()?.start).toBe("14:00")
				yield* play.fire(role("button", { name: "Clear start" }), "press", tap)
				expect(play.root.model()?.start).toBeNull()
			}),
		))

	it("TimePicker: a long list draws only the rows around the pick", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(When, {})
				yield* play.fire(role("button", { name: "End, 12:00 PM" }), "press", tap)
				yield* play.expect(role("button", { name: "12:15 PM" })).toExist()
				// 96 times a day; midnight is far off screen
				yield* play.expect(role("button", { name: "12:00 AM" })).toBeAbsent()
			}),
		))
})

const PeriodMessage = UiSchema.TaggedEnum({ PickedPeriod: { start: Schema.String, end: Schema.String, compare: Schema.Boolean } })

const Period = Native.component({
	name: "Period",
	model: Schema.Struct({ start: Schema.String, end: Schema.String, compare: Schema.Boolean }),
	message: PeriodMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ start: "2026-11-01", end: "2026-11-30", compare: false }),
	update: { PickedPeriod: ($, { start, end, compare }) => $.set({ start, end, compare }) },
	view: (h, model) =>
		DateRangePicker(h, {
			props: { label: "Period", value: { start: model.start, end: model.end }, today: "2026-12-07", locale: "en-US", offerCompare: true, compare: model.compare, max: "2026-12-07" },
			onEmit: { RequestedChange: ({ value, compare }) => PeriodMessage.PickedPeriod({ ...value, compare: compare !== null }) },
		}),
})

describe("native date range picker", () => {
	it("a preset applies at once; two taps and Apply pick a period, in either order, with the comparison", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Period, {})
				yield* play.fire(role("button", { name: "Period, Last month, Nov 1\u2009–\u200930, 2026" }), "press", tap)
				yield* play.fire(role("button", { name: "Last 7 days" }), "press", tap)
				expect(play.root.model()).toMatchObject({ start: "2026-12-01", end: "2026-12-07", compare: false })
				yield* play.expect(Locator.tag("modal")).toBeAbsent()

				yield* play.fire(role("button", { name: /^Period,/ }), "press", tap)
				// after max can't be picked
				yield* play.expect(Locator.make("Dec 8, disabled", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Tuesday, December 8, 2026" && (n.props?.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true))).toExist()
				yield* play.fire(role("button", { name: "Previous month" }), "press", tap)
				yield* play.fire(role("button", { name: "Friday, November 20, 2026" }), "press", tap)
				yield* play.expect(Locator.text("Pick the first day, then the last")).toExist()
				yield* play.fire(role("button", { name: "Tuesday, November 10, 2026" }), "press", tap)
				yield* play.expect(Locator.text("Nov 10\u2009–\u200920, 2026")).toExist()
				yield* play.fire(role("switch", { name: "Compare with the period before" }), "change", { checked: true })
				yield* play.fire(role("button", { name: "Apply" }), "press", tap)
				expect(play.root.model()).toMatchObject({ start: "2026-11-10", end: "2026-11-20", compare: true })
				yield* play.expect(role("button", { name: "Period, Nov 10\u2009–\u200920, 2026, vs Oct 30\u2009–\u2009Nov 9, 2026" })).toExist()
			}),
		))
})
