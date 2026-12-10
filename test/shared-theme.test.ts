import * as Native from "@effect/ui-native/Native"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { createAppTheme, defineTheme } from "../src/AppTheme.ts"
import { chart } from "../src/charts/chart.stylex.ts"
import { Switch } from "../src/native/Switch.ts"
import { lineOf, themeFor, ThemeProvider, themeSource, trackOf } from "../src/native/Theme.ts"
import { run } from "./hosts/native.ts"
import { tint } from "../src/tints.stylex.ts"
import { color, density, leading, motion, tracking, typography } from "../src/tokens.stylex.ts"

const property = (variable: string) => /var\((--[^,)\s]+)/u.exec(variable)?.[1] ?? variable

// one object, both hosts
const brand = defineTheme({
	accent: { light: "#0f766e", dark: "#5eead4" },
	density: { control: "24px", listRow: "40px" },
	corner: { control: "10px" },
	typography: { bodySize: "14px" },
	motion: { base: "200ms", move: "300ms", easeOut: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
})

const native = (scheme: "light" | "dark") => themeFor({ name: "default", scheme, reduceMotion: false, fonts: {}, custom: brand })

describe("one theme for the browser and Native", () => {
	it("re-tints both from the accent alone: focus ring, brand, text on it, pressed step", () => {
		const web = createAppTheme(brand).vars
		expect(web[property(color.accent)]).toBe("light-dark(#0f766e, #5eead4)")
		expect(web[property(color.focusRing)]).toBe("light-dark(#0f766e, #5eead4)")
		expect(web[property(color.brand)]).toBe("light-dark(#0f766e, #5eead4)")
		expect(web[property(color.accentFg)]).toBe("light-dark(#ffffff, #18181b)")
		// the washes and the first chart series read this accent, not the page's
		expect(web[property(tint.accentWash)]).toContain(color.accent)
		expect(web[property(chart.s1)]).toBe(color.accent)

		const light = native("light")
		const dark = native("dark")
		expect([light.color.accent, dark.color.accent]).toEqual(["#0f766e", "#5eead4"])
		expect([light.color.focusRing, light.color.brand, light.signal.accent]).toEqual(["#0f766e", "#0f766e", "#0f766e"])
		expect([light.color.accentFg, dark.color.accentFg]).toEqual(["#ffffff", "#18181b"])
		expect(light.color.accentDeep).not.toBe(light.color.accent)
	})

	it("changes the feel on both, and keeps a finger's 44 and less motion", () => {
		const web = createAppTheme(brand).vars
		expect(web[property(density.listRow)]).toBe("40px")
		expect(web[property(density.control)]).toMatch(/^max\(24px, var\(--/u)
		expect(web[property(motion.move)]).toMatch(/^calc\(300ms \* var\(--/u)
		expect(web[property(motion.base)]).toBe("200ms")
		expect(web[property(typography.bodySize)]).toBe("14px")

		const t = native("light")
		expect(t.density.listRow).toBe(40)
		expect(t.density.control).toBe(44)
		expect(t.corner.control).toBe(10)
		expect(t.type.body.fontSize).toBe(14)
		expect(t.motion.base).toBe(200)
		expect(t.motion.easeOut).toEqual([0.2, 0.8, 0.2, 1])
		const still = themeFor({ name: "default", scheme: "light", reduceMotion: true, fonts: {}, custom: brand })
		expect(still.motion.move).toBe(0)
	})

	it("sets line height and letter-spacing by role on both", () => {
		const own = defineTheme({ leading: { body: "1.7" }, tracking: { title: "-0.03em" } })
		const web = createAppTheme(own).vars
		expect(web[property(leading.body)]).toBe("1.7")
		expect(web[property(tracking.title)]).toBe("-0.03em")

		const t = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {}, custom: own })
		expect(lineOf(t, "body", 20)).toBe(34)
		expect(trackOf(t, "title", 20)).toBe(-0.6)
		// what the theme leaves alone stays the language's
		const plain = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })
		expect(t.leading.prose).toBe(plain.leading.prose)
		expect(lineOf(plain, "body", 13)).toBe(20)
		const roomy = themeFor({ name: "roomy", scheme: "light", reduceMotion: false, fonts: {} })
		expect(roomy.leading.body).toBeGreaterThan(plain.leading.body)
	})

	it("lays the theme over a language, and leaves the language alone without one", () => {
		const roomy = themeFor({ name: "roomy", scheme: "light", reduceMotion: false, fonts: {}, custom: { accent: "#1d4ed8" } })
		const plain = themeFor({ name: "roomy", scheme: "light", reduceMotion: false, fonts: {} })
		expect(roomy.color.accent).toBe("#1d4ed8")
		expect(roomy.density.listRow).toBe(plain.density.listRow)
		expect(plain.color.accent).not.toBe("#1d4ed8")
	})
})

describe("a theme on Native, as an app draws it", () => {
	it("reaches the pieces of the screens inside ThemeProvider", () =>
		run(Effect.gen(function* () {
			// a screen reads the nearest provider, as an app's screens do
			const Screen = Native.component({ name: "Screen", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never, reads: { theme: themeSource } }).make({
				init: () => ({}),
				update: ($) => $.model,
				view: (h) => Switch(h, { checked: true, label: "Notify", onToggle: () => undefined as never }),
			})
			const Phone = Native.component({ name: "Phone", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never }).make({
				init: () => ({}),
				update: ($) => $.model,
				view: (h) => ThemeProvider(h, { props: { scheme: "light", theme: brand }, view: () => Screen(h, { props: {} }) }),
			})
			const play = yield* Play.make(Phone, {})
			const find = (n: Locator.Node): Locator.Node | undefined => (n.tag === "switch" ? n : (n.children ?? []).map(find).find((x) => x !== undefined))
			const track = find(play.root.container as Locator.Node)?.props?.["trackColor"] as { readonly true?: string } | undefined
			expect(track?.true).toBe("#0f766e")
		})))
})
