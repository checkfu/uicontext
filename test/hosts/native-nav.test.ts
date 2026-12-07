import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { PageHeader, type PageHeaderOptions } from "../../src/native/PageHeader.ts"
import { ScrollArea, type ScrollAreaOptions } from "../../src/native/ScrollArea.ts"
import { TabBar } from "../../src/native/TabBar.ts"
import { Tabs, type TabsOptions } from "../../src/native/Tabs.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import type { PageHeader as WebPageHeader } from "../../src/PageHeader.ts"
import type { ScrollAreaOptions as WebScrollAreaOptions } from "../../src/ScrollArea.ts"
import type { Tabs as WebTabs } from "../../src/Tabs.ts"
import { role, styleOf } from "./native.ts"

// Navigation and layout on a phone: tabs over their panels, a screen's header with its way back, and
// a box that scrolls. What each says to a screen reader, what a press sends, and that the browser's
// options reach them.

type Covers<Native, Web> = { readonly [K in keyof Web]-?: K extends keyof Native ? (Web[K] extends Native[K] ? true : K) : K }[keyof Web]
const parity = <T extends true>(_: T) => _

// the `*Style` options are StyleX's
parity<Covers<TabsOptions<never, string>, Omit<Parameters<typeof WebTabs<never, string, never>>[1], "style" | "toolbarStyle" | "listStyle" | "tabStyle" | "currentStyle" | "panelStyle">>>(true)
// StyleX is the browser's; the stack moves a screen reader to a screen that comes to the top, so there's no focus to ask for
parity<Covers<PageHeaderOptions<never>, Omit<Parameters<typeof WebPageHeader<never>>[1], "titleStyle" | "focus">>>(true)
// StyleX is the browser's; text on a phone sits in a text element, so children are views
parity<Covers<ScrollAreaOptions<never>, Omit<WebScrollAreaOptions<never, never>, "style">>>(true)

const Message = UiSchema.TaggedEnum({
	ChangedTab: { tab: Schema.String },
	PressedBack: {},
	PressedPlace: { id: Schema.String },
})

const Screen = Native.component({
	name: "Screen",
	props: Schema.Struct({ variant: Schema.optional(Schema.Literals(["segmented", "underline"])), shared: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ tab: Schema.String, backs: Schema.Number, place: Schema.String }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ tab: "open", backs: 0, place: "home" }),
	update: {
		ChangedTab: ($, { tab }) => $.evolve({ tab: () => tab }),
		PressedBack: ($) => $.evolve({ backs: (n) => n + 1 }),
		PressedPlace: ($, { id }) => $.evolve({ place: () => id }),
	},
	view: (h, model) =>
		h.view.children(
			PageHeader(h, {
				title: "Checkout redesign",
				description: "Owned by Design",
				back: { label: "Projects", onPress: Message.PressedBack() },
				metadata: h.text.children("12 issues"),
			}),
			Tabs(h, {
				label: "Views",
				value: model.tab,
				...(h.props.variant === undefined ? {} : { variant: h.props.variant }),
				...(h.props.shared === true ? { panelMode: "shared" as const } : {}),
				items: [
					{ value: "open", label: "Open", count: 4, keepMounted: true },
					{ value: "done", label: "Done" },
					{ value: "later", label: "Later", disabled: true },
				],
				onChange: (tab) => Message.ChangedTab({ tab }),
				panel: (tab) => h.text.children(`panel ${tab}`),
			}),
			ScrollArea(h, { label: "Members", children: h.text.children(`backs ${model.backs}`) }),
			TabBar(h, {
				current: model.place,
				onPress: (id) => Message.PressedPlace({ id }),
				items: [
					{ id: "home", label: "Home", icon: "chat" },
					{ id: "activity", label: "Activity", icon: "bell", count: 3, noun: "mention" },
					{ id: "you", label: "You", icon: "person", dot: true },
				],
			}),
		),
})

const light = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })
const dark = themeFor({ name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
const tap = { x: 0, y: 0 }

describe("native navigation and layout", () => {
	it("Tabs: a named tab list, the current tab selected and raised, counts read with their label", () => {
		const s = Scene.start(Screen, {})
		s.expect(role("tablist", { name: "Views" })).toExist()
		const open = s.get(role("tab", { name: "Open 4" }))
		expect(styleOf(open).accessibilityState).toEqual({ selected: true })
		expect(styleOf(open).backgroundColor).toBe(light.color.panel)
		expect(styleOf(s.get(role("tab", { name: "Later" }))).accessibilityState).toEqual({ selected: false, disabled: true })
		expect(() => s.fire(role("tab", { name: "Later" }), "press", tap)).toThrow(/nothing handles/u)
	})

	it("Tabs: a press picks, the new panel shows and a kept panel stays mounted but hidden", () => {
		const s = Scene.start(Screen, {})
		s.expect(role("tabpanel", { name: "Open" })).toExist()
		s.expect(role("tabpanel", { name: "Done" })).toBeAbsent()
		s.fire(role("tab", { name: "Done" }), "press", tap)
		s.expect(Locator.text("panel done")).toExist()
		expect(styleOf(s.get(role("tab", { name: "Done" }))).accessibilityState).toEqual({ selected: true })
		const kept = s.get(role("tabpanel", { name: "Open" }))
		expect(styleOf(kept).display).toBe("none")
		expect(styleOf(kept).accessibilityElementsHidden).toBe(true)
	})

	it("Tabs: one shared panel follows the pick; underline marks the current tab with a bar", () => {
		const shared = Scene.start(Screen, { shared: true })
		shared.fire(role("tab", { name: "Done" }), "press", tap)
		shared.expect(role("tabpanel")).toHaveCount(1)
		shared.expect(Locator.text("panel done")).toExist()

		const under = Scene.start(Screen, { variant: "underline" })
		expect(styleOf(under.get(role("tab", { name: "Open 4" }))).borderBottomColor).toBe(light.color.fg)
	})

	it("PageHeader: the title is a heading, and the back button names the screen under it", () => {
		const s = Scene.start(Screen, {})
		s.expect(role("heading", { name: "Checkout redesign" })).toExist()
		s.expect(Locator.text("Owned by Design")).toExist()
		s.expect(Locator.text("12 issues")).toExist()
		s.fire(role("button", { name: "Back to Projects" }), "press", tap)
		s.expect(Locator.text("backs 1")).toExist()
	})

	it("ScrollArea: a named region that keeps taps while the keyboard is up", () => {
		const s = Scene.start(Screen, {})
		const area = s.get(role("region", { name: "Members" }))
		expect(styleOf(area).keyboardShouldPersistTaps).toBe("handled")
		expect(styleOf(area).fadingEdgeLength).toBe(24)
	})

	it("TabBar: each place a tab, the current one selected, a count read with its noun", () => {
		const s = Scene.start(Screen, {})
		expect(styleOf(s.get(role("tab", { name: "Home" }))).accessibilityState).toEqual({ selected: true })
		const activity = role("tab", { name: "Activity, 3 mentions" })
		expect(styleOf(s.get(activity)).accessibilityState).toEqual({ selected: false })
		s.fire(activity, "press", tap)
		expect(styleOf(s.get(activity)).accessibilityState).toEqual({ selected: true })
		expect(styleOf(s.get(Locator.text("Activity"))).color).toBe(light.color.accent)
	})

	it("draws in the scheme the theme provider shares", () => {
		const s = Scene.start(Screen, {})
		s.shared(themeSource.owner, { name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
		expect(styleOf(s.get(role("tab", { name: "Open 4" }))).backgroundColor).toBe(dark.color.panel)
	})
})
