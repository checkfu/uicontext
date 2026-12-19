import { Story } from "effect/ui/testing"
import { Effect, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { amountOf, ThemeSignature } from "../src/ThemeSignature.ts"
import { type Pair, roles, roleValues, semantic, templateThemes, themeAliases, themeNames, themes, typeRoles } from "../tokens/source.ts"

// The ten design languages: every theme fills every role, its ink reads, and its motion stays quick.

const channel = (v: number) => {
	const s = v / 255
	return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const luminance = (hex: string) => {
	const n = Number.parseInt(hex.slice(1), 16)
	return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}
const ratio = (a: string, b: string) => {
	const [hi, lo] = [luminance(a), luminance(b)].toSorted((x, y) => y - x) as [number, number]
	return (hi + 0.05) / (lo + 0.05)
}
const ms = (value: string) => Number.parseFloat(value) * (value.endsWith("ms") ? 1 : 1000)

describe("design languages", () => {
	it("ship ten themes, and the first themes' names still resolve", () => {
		expect(themeNames).toEqual(["midnight", "ink", "slate", "paper", "parchment", "carbon", "glass", "sunburst", "roomy", "dense"])
		for (const target of Object.values(themeAliases)) expect(themeNames).toContain(target)
		for (const target of Object.values(templateThemes)) expect(themeNames).toContain(target)
	})

	for (const name of themeNames) {
		describe(name, () => {
			const values = roleValues(name)
			const colors = themes[name].color

			it("defines every role in every group", () => {
				for (const [group, defaults] of Object.entries(roles)) {
					const own = (themes[name] as unknown as Record<string, Record<string, unknown> | undefined>)[group]
					const merged = values[group as keyof typeof values] as Record<string, unknown>
					for (const key of Object.keys(defaults)) expect(merged[key], `${name}.${group}.${key}`).toBeDefined()
					// a theme that sets a group sets all of it, so a reader never mixes two languages; motion's
					// shared scale (enter, exit, press) stays the default's
					if (own !== undefined && group !== "signal" && group !== "family" && group !== "motion") {
						expect(Object.keys(own).toSorted(), `${name}.${group}`).toEqual(Object.keys(defaults).toSorted())
					}
				}
				for (const role of typeRoles) {
					const r = values.typography[role]
					expect([r.family, r.size, r.weight, r.lineHeight, r.tracking].every((v) => typeof v === "string" && v !== ""), `${name}.${role}`).toBe(true)
				}
			})

			for (const mode of ["light", "dark"] as const) {
				it(`reads in ${mode} (WCAG AA)`, () => {
					const s = colors as unknown as Record<string, Pair>
					const pairs = [
						["fg", "app"],
						["fg", "panel"],
						["fg", "sidebar"],
						["fg", "overlay"],
						["muted", "app"],
						["muted", "panel"],
						["accentFg", "accent"],
					] as const
					const failures = pairs
						.map(([fg, bg]) => [fg, bg, ratio(s[fg]![mode], s[bg]![mode])] as const)
						.filter(([, , r]) => r < 4.5)
						.map(([fg, bg, r]) => `${fg} on ${bg}: ${r.toFixed(2)}`)
					const focus = ratio(s["focusRing"]![mode], s["panel"]![mode])
					if (focus < 3) failures.push(`focus on card: ${focus.toFixed(2)}`)
					expect(failures).toEqual([])
				})
			}

			it("keeps motion under 300ms, except drawers", () => {
				const { fast: hover, menu, modal, drawer, easeOut: curve } = values.motion
				for (const [kind, value] of [["hover", hover], ["menu", menu], ["modal", modal]] as const) {
					expect(ms(value), `${name} ${kind}`).toBeLessThan(300)
				}
				expect(ms(drawer)).toBeLessThanOrEqual(500)
				expect(curve).toMatch(/^cubic-bezier\(/u)
				// ease-out: the curve starts fast, never slow
				const [x1, y1] = curve.slice(13, -1).split(",").map(Number) as [number, number]
				expect(y1 / x1, `${name} curve starts fast`).toBeGreaterThan(1)
			})
		})
	}
})

describe("the dense language", () => {
	const own = themes.dense
	const values = roleValues("dense")
	const scale = { ...semantic.font, ...own.font }
	const sizes = Object.values(scale).map(Number.parseFloat)

	it("is the default a step smaller where a record reads, and no smaller where text is already the smallest", () => {
		// the page's text comes down a step and meets the UI's own, so a title reads one size on every surface
		expect(scale.base).toBe("13px")
		expect(scale.base).toBe(scale.sm)
		// the smallest text stays put, and reading text keeps its size
		expect(Number.parseFloat(scale.xs)).toBeGreaterThanOrEqual(Number.parseFloat(semantic.font.xs))
		expect(scale.prose).toBe(semantic.font.prose)
		// the ladder still climbs from its smallest to its largest
		expect(sizes).toEqual(sizes.toSorted((a, b) => a - b))
	})

	it("shortens rows and controls to match, and keeps a chip a target", () => {
		for (const key of ["control", "field", "menuRow", "navRow", "row", "listRow", "header"] as const) {
			expect(Number.parseFloat(values.density[key]), key).toBeLessThan(Number.parseFloat(roles.density[key]))
		}
		expect(values.density.chip).toBe(roles.density.chip)
	})

	it("changes a record's size, not its look", () => {
		expect(own.color).toBe(semantic.color)
		expect(own.scheme).toBe("system")
	})
})

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

describe("signature pieces", () => {
	it("reads a typed amount, or nothing while it isn't one", () => {
		expect(amountOf("$1,250.505")).toBe(1250.51)
		expect(amountOf(" 40 ")).toBe(40)
		expect(amountOf("")).toBeNull()
		expect(amountOf("12abc")).toBeNull()
		expect(amountOf("-5")).toBeNull()
	})

	it("filters the command menu, wraps the arrow keys and runs the pick", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(ThemeSignature, { signature: "command-menu" })
			s.send({ _tag: "PressedKey", key: "ArrowUp" })
			expect(s.model.active).toBe(4)
			s.send({ _tag: "UpdatedQuery", query: "open" })
			expect(s.model.active).toBe(0)
			s.send({ _tag: "PressedKey", key: "Enter" })
			expect(s.model.picked).toBe(0)
		})))

	it("pays out only an amount within the balance, and sends only a real reply", () =>
		scoped(Effect.gen(function* () {
			const card = yield* Story.make(ThemeSignature, { signature: "balance-card" })
			card.send({ _tag: "UpdatedDraft", draft: "99,999" })
			card.send({ _tag: "ClickedPrimary" })
			expect(card.model.done).toBe(false)
			card.send({ _tag: "UpdatedDraft", draft: "1,200" })
			card.send({ _tag: "ClickedPrimary" })
			expect(card.model.done).toBe(true)

			const composer = yield* Story.make(ThemeSignature, { signature: "chat-composer" })
			composer.send({ _tag: "ClickedPrimary" })
			expect(composer.model.sent).toBe("")
			composer.send({ _tag: "UpdatedDraft", draft: "  Move the table up.  " })
			composer.send({ _tag: "ClickedPrimary" })
			expect(composer.model).toMatchObject({ sent: "Move the table up.", draft: "" })
		})))

	it("starts the query panel with a query to run", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(ThemeSignature, { signature: "query-panel" })
			expect(s.model.draft).toMatch(/^select /u)
			s.send({ _tag: "ClickedPrimary" })
			expect(s.model.done).toBe(true)
		})))
})
