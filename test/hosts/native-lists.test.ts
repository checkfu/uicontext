import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play, Scene, TestHost } from "effect/ui/testing"
import { Effect, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import type { DescriptionListOptions as WebDescriptionListOptions } from "../../src/DescriptionList.ts"
import { DescriptionList, type DescriptionListOptions } from "../../src/native/DescriptionList.ts"
import { SettingList } from "../../src/native/SettingList.ts"
import { SettingsBody, SettingsSaveBar, type SettingsSaveBarOptions, SettingsSection } from "../../src/native/Settings.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import { type SettingItem, SettingListEvents } from "../../src/SettingList.core.ts"
import type { SettingsSaveBar as WebSettingsSaveBar } from "../../src/Settings.ts"
import { role, styleOf } from "./native.ts"

// Lists and records on a phone: what each says to a screen reader, and that a press asks the app
// for the same change the browser's would. The browser's own tests cover the same pieces there.

// ---- Parity with the browser's options -----------------------------------------------------------

type Covers<Native, Web> = { readonly [K in keyof Web]-?: K extends keyof Native ? (Web[K] extends Native[K] ? true : K) : K }[keyof Web]
const parity = <T extends true>(_: T) => _

// `style` is StyleX's; an item's value is a native child, not a DOM one
parity<Covers<Omit<DescriptionListOptions<never>, "items">, Omit<WebDescriptionListOptions<never>, "style" | "items">>>(true)
parity<Covers<SettingsSaveBarOptions<never>, Parameters<typeof WebSettingsSaveBar<never>>[1]>>(true)

// ---- A screen that draws one piece -----------------------------------------------------------------

const Message = UiSchema.TaggedEnum({ Copied: { text: Schema.String }, Saved: {}, Discarded: {} })
type Message = typeof Message.Type

const draws = {
	facts: (h: Native.H<Message>) =>
		DescriptionList(h, {
			label: "Order",
			testID: "facts",
			onCopy: (text) => Message.Copied({ text }),
			items: [
				{ term: "Order", value: "#10482", copy: "10482" },
				{ term: "Total", value: "$1,284.00", hint: "Paid by card" },
			],
		}),
	page: (h: Native.H<Message>) =>
		SettingsBody(h, {
			title: "Notifications",
			lead: "Choose what reaches you.",
			children: SettingsSection(h, { title: "Email", description: "Sent to ada@example.com", children: h.text.children("Rows") }),
		}),
	dirty: (h: Native.H<Message>) => SettingsSaveBar(h, { state: "dirty", changes: 3, onSave: Message.Saved(), onDiscard: Message.Discarded() }),
	failed: (h: Native.H<Message>) => SettingsSaveBar(h, { state: "failed", error: "The name is taken.", onSave: Message.Saved(), onDiscard: Message.Discarded() }),
	clean: (h: Native.H<Message>) => SettingsSaveBar(h, { state: "clean", onSave: Message.Saved(), onDiscard: Message.Discarded() }),
} as const

type Draw = keyof typeof draws

const Harness = Native.component({
	name: "Harness",
	props: Schema.Struct({ draw: Schema.String }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ heard: [] }),
	update: {
		Copied: ($, { text }) => $.evolve({ heard: (h) => [...h, `copied ${text}`] }),
		Saved: ($) => $.evolve({ heard: (h) => [...h, "saved"] }),
		Discarded: ($) => $.evolve({ heard: (h) => [...h, "discarded"] }),
	},
	view: (h, model) => h.view.children(h.text.prop("testID", "heard").children(model.heard.join(", ")), draws[h.props.draw as Draw](h)),
})

const start = (draw: Draw) => Scene.start(Harness, { draw })
const press = { x: 0, y: 0 }
const heard = (s: { get: (l: Locator.Locator) => Locator.Node }) => Locator.textOf(s.get(Locator.testId("heard")))
const light = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>) =>
	effect.pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise)

describe("native lists and records", () => {
	it("DescriptionList: each fact reads term then value; a copy value is selectable and has a Copy button", () => {
		const s = start("facts")
		expect(styleOf(s.get(Locator.testId("facts"))).accessibilityLabel).toBe("Order")
		s.expect(role("listitem", { name: "Total: $1,284.00, Paid by card" })).toExist()
		expect(styleOf(s.get(Locator.text("#10482"))).selectable).toBe(true)
		s.fire(role("button", { name: "Copy order" }), "press", press)
		expect(heard(s)).toBe("copied 10482")
		expect(styleOf(s.get(role("listitem", { name: "Total: $1,284.00, Paid by card" }))).borderColor).toBe(light.color.line)
	})

	it("Settings: a titled screen of sections, each heading named", () => {
		const s = start("page")
		s.expect(role("heading", { name: "Notifications" })).toExist()
		s.expect(role("heading", { name: "Email" })).toExist()
		s.expect(Locator.text("Sent to ada@example.com")).toExist()
	})

	it("SettingsSaveBar: says how many changed and offers Discard and Save; a refusal is an alert; clean shows nothing", () => {
		const s = start("dirty")
		s.expect(Locator.text("3 unsaved changes")).toExist()
		s.fire(role("button", { name: "Discard" }), "press", press)
		s.fire(role("button", { name: "Save changes" }), "press", press)
		expect(heard(s)).toBe("discarded, saved")
		const failed = start("failed")
		failed.expect(role("alert")).toExist().expect(role("button", { name: "Try again" })).toExist()
		start("clean").expect(role("region")).toBeAbsent()
	})

	const items: ReadonlyArray<SettingItem> = [
		{ id: "digest", label: "Weekly digest", description: "Every Monday", whenOff: "You'll miss the summary.", on: false },
		{ id: "lang", label: "Language", options: [{ value: "en", label: "English" }, { value: "de", label: "German" }], value: "en" },
		{ id: "sso", label: "Single sign-on", on: true, readOnly: "Only the Owner can change this." },
	]

	it("SettingList: a switch asks to turn on; a choice opens its options in a sheet and a pick asks and closes it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SettingList, { label: "Email", items })
				const digest = role("switch", { name: "Weekly digest" })
				yield* play.expect(digest).toExist()
				yield* play.fire(digest, "change", { checked: true })
				yield* play.fire(role("button", { name: "Language: English" }), "press", press)
				yield* play.expect(Locator.tag("modal")).toExist()
				yield* play.expect(role("radio", { name: "English" })).toExist()
				yield* play.fire(role("radio", { name: "German" }), "press", press)
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				// a read-only row can't change
				const sso = yield* Effect.exit(play.fire(role("switch", { name: "Single sign-on" }), "change", { checked: false }))
				expect(sso._tag).toBe("Failure")
				expect(play.root.emitted).toEqual([
					SettingListEvents.RequestedSwitch({ id: "digest", on: true }),
					SettingListEvents.RequestedChoice({ id: "lang", value: "de" }),
				])
			}),
		))

	it("SettingList: Back closes the options without asking", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SettingList, { label: "Email", items })
				yield* play.fire(role("button", { name: "Language: English" }), "press", press)
				yield* play.fire(Locator.tag("modal"), "requestClose", {})
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				expect(play.root.emitted).toEqual([])
			}),
		))
})
