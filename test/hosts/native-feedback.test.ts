import * as Native from "@effect/ui-native/Native"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { BadgeOptions as WebBadgeOptions } from "../../src/Badge.ts"
import type { CountBadgeOptions as WebCountBadgeOptions } from "../../src/CountBadge.ts"
import { Badge, type BadgeOptions } from "../../src/native/Badge.ts"
import { CountBadge, type CountBadgeOptions, CountOverlay } from "../../src/native/CountBadge.ts"
import { Separator, type SeparatorOptions } from "../../src/native/Separator.ts"
import { StatusBadge, type StatusBadgeOptions } from "../../src/native/StatusBadge.ts"
import { mix, themeFor, themeSource } from "../../src/native/Theme.ts"
import type { SeparatorOptions as WebSeparatorOptions } from "../../src/Separator.ts"
import type { StatusBadge as WebStatusBadge } from "../../src/StatusBadge.ts"
import { role, styleOf } from "./native.ts"

// Feedback and display pieces on a phone: what each says to a screen reader and that it draws in the
// theme's colors. The browser's own tests cover the same pieces there.

// ---- Parity with the browser's options -----------------------------------------------------------

type Covers<Native, Web> = { readonly [K in keyof Web]-?: K extends keyof Native ? (Web[K] extends Native[K] ? true : K) : K }[keyof Web]
const parity = <T extends true>(_: T) => _

// `style` is StyleX's; the browser's badge takes its words as children, the native one as `label`
parity<Covers<BadgeOptions, Omit<WebBadgeOptions, "style">>>(true)
parity<Covers<StatusBadgeOptions, Parameters<typeof WebStatusBadge>[1]>>(true)
parity<Covers<SeparatorOptions, Omit<WebSeparatorOptions, "style">>>(true)
parity<Covers<CountBadgeOptions, Omit<WebCountBadgeOptions, "style">>>(true)

// ---- A screen that draws one piece -----------------------------------------------------------------

const draws = {
	badge: (h: Native.H<never>) => Badge(h, { label: "Paid", tone: "success", dot: true, testID: "badge" }),
	solid: (h: Native.H<never>) => Badge(h, { label: "Beta", emphasis: "solid", testID: "badge" }),
	status: (h: Native.H<never>) => StatusBadge(h, { label: "Running", tone: "success", testID: "status" }),
	line: (h: Native.H<never>) => Separator(h, { testID: "line" }),
	or: (h: Native.H<never>) => Separator(h, { label: "New", tone: "accent", testID: "line" }),
	count: (h: Native.H<never>) => CountBadge(h, { count: 120, noun: "notification", testID: "count" }),
	zero: (h: Native.H<never>) => CountBadge(h, { count: 0, testID: "count" }),
	dot: (h: Native.H<never>) => CountOverlay(h, { dot: true, label: "New activity", testID: "count" }, h.text.children("Bell")),
} as const

const Harness = Native.component({
	name: "Harness",
	props: Schema.Struct({ draw: Schema.Literals(Object.keys(draws) as [keyof typeof draws]) }),
	model: Schema.Null,
	reads: { theme: themeSource },
}).make({ init: () => null, view: (h) => h.view.children(draws[h.props.draw](h as Native.H<never>)) })

const light = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })
const dark = themeFor({ name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
const goDark = (s: ReturnType<typeof Scene.start>) => s.shared(themeSource.owner, { name: "default", scheme: "dark", reduceMotion: false, fonts: {} })

describe("native feedback pieces", () => {
	it("Badge: one stop that reads its words, washed in its tone", () => {
		const s = Scene.start(Harness, { draw: "badge" })
		const badge = s.get(Locator.testId("badge"))
		expect(styleOf(badge).accessibilityLabel).toBe("Paid")
		expect(styleOf(badge).backgroundColor).toBe(mix(light.color.success, light.color.panel, 0.1))
		s.expect(Locator.text("Paid")).toExist()
		goDark(s)
		expect(styleOf(s.get(Locator.testId("badge"))).backgroundColor).toBe(mix(dark.color.success, dark.color.panel, 0.1))

		const solid = Scene.start(Harness, { draw: "solid" })
		expect(styleOf(solid.get(Locator.testId("badge"))).backgroundColor).toBe(light.color.fg)
	})

	it("StatusBadge: a neutral pill whose dot carries the tone", () => {
		const s = Scene.start(Harness, { draw: "status" })
		const pill = s.get(Locator.testId("status"))
		expect(styleOf(pill).accessibilityLabel).toBe("Running")
		expect(styleOf(pill).borderColor).toBe(light.color.line)
		s.expect(Locator.text("Running")).toExist()
	})

	it("Separator: a bare line is skipped by a screen reader; words on it are read", () => {
		const s = Scene.start(Harness, { draw: "line" })
		expect(styleOf(s.get(Locator.testId("line"))).importantForAccessibility).toBe("no")
		const words = Scene.start(Harness, { draw: "or" })
		const line = words.get(role("separator", { name: "New" }))
		expect(styleOf(line).accessible).toBe(true)
		words.expect(Locator.text("New")).toExist()
	})

	it("CountBadge: shows 99+ and says more than 99; nothing at 0; a dot says what it means", () => {
		const s = Scene.start(Harness, { draw: "count" })
		s.expect(Locator.text("99+")).toExist()
		expect(styleOf(s.get(Locator.testId("count"))).accessibilityLabel).toBe("More than 99 notifications")
		expect(styleOf(s.get(Locator.testId("count"))).backgroundColor).toBe(light.color.accent)
		Scene.start(Harness, { draw: "zero" }).expect(Locator.testId("count")).toBeAbsent()
		const dot = Scene.start(Harness, { draw: "dot" })
		expect(styleOf(dot.get(Locator.testId("count"))).accessibilityLabel).toBe("New activity")
		expect(styleOf(dot.get(Locator.testId("count"))).position).toBe("absolute")
	})
})
