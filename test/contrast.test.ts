import { describe, expect, it } from "vitest"
import { type Pair, semantic, themes, tintLevels, tintRoles } from "../tokens/source.ts"

// WCAG 2.2 AA for the token set: every text color reaches 4.5:1 on every surface it can sit on, in
// light and dark, in every theme; text on the accent too; the focus ring reaches 3:1.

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

const texts = [
	"fg",
	"muted",
	"faint",
	"accent",
	"danger",
	"warning",
	"caution",
	"info",
	"success",
	"done",
	"agent",
	"brand",
] as const
const surfaces = ["app", "panel", "raised", "overlay", "hover", "selected"] as const
const all = [["neutral", {}], ...Object.entries(themes).map(([name, t]) => [name, t.color] as const)] as const

describe("token contrast (WCAG AA)", () => {
	for (const [name, overrides] of all) {
		const color: ReadonlyMap<string, Pair> = new Map(Object.entries({ ...semantic.color, ...overrides }))
		for (const mode of ["light", "dark"] as const) {
			it(`${name}, ${mode}`, () => {
				const failures: Array<string> = []
				for (const t of texts) {
					for (const s of surfaces) {
						const r = ratio(color.get(t)![mode], color.get(s)![mode])
						if (r < 4.5) failures.push(`${t} on ${s}: ${r.toFixed(2)}`)
					}
				}
				const onAccent = ratio(color.get("accentFg")![mode], color.get("accent")![mode])
				if (onAccent < 4.5) failures.push(`accentFg on accent: ${onAccent.toFixed(2)}`)
				const onBrand = ratio(color.get("brandFg")![mode], color.get("brand")![mode])
				if (onBrand < 4.5) failures.push(`brandFg on brand: ${onBrand.toFixed(2)}`)
				for (const s of surfaces) {
					const r = ratio(color.get("focusRing")![mode], color.get(s)![mode])
					if (r < 3) failures.push(`focusRing on ${s}: ${r.toFixed(2)}`)
					const line = ratio(color.get("controlLine")![mode], color.get(s)![mode])
					if (line < 3) failures.push(`controlLine on ${s}: ${line.toFixed(2)}`)
				}
				expect(failures).toEqual([])
			})
		}
	}
})

// A role's text sits on its own tints: a danger label on a danger chip, an agent's name on its
// highlight. Tints are the role mixed over the surface behind (tints.stylex.ts), so the role's text
// reaches 4.5:1 on its wash, soft and strong tints over every surface, in light and dark.
const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
const toHex = (c: ReadonlyArray<number>) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`
const over = (top: string, under: string, percent: number) => {
	const [a, b] = [rgb(top), rgb(under)]
	return toHex(a.map((v, i) => (v * percent + b[i]! * (100 - percent)) / 100))
}
const textLevels = ["wash", "soft", "strong"] as const

describe("role text on its tints (WCAG AA)", () => {
	for (const [name, overrides] of all) {
		const color: ReadonlyMap<string, Pair> = new Map(Object.entries({ ...semantic.color, ...overrides }))
		for (const mode of ["light", "dark"] as const) {
			it(`${name}, ${mode}`, () => {
				const failures: Array<string> = []
				for (const [role, levels] of Object.entries(tintRoles)) {
					// the focus ring only rings, and fg's tints are neutral fills under fg text checked above
					if (role === "focusRing" || role === "fg") continue
					const text = color.get(role)![mode]
					for (const level of textLevels.filter((l) => levels.includes(l))) {
						for (const s of ["app", "panel", "raised", "overlay"] as const) {
							const r = ratio(text, over(text, color.get(s)![mode], tintLevels[level]))
							if (r < 4.5) failures.push(`${role} on ${role}${level} over ${s}: ${r.toFixed(2)}`)
						}
					}
				}
				expect(failures).toEqual([])
			})
		}
	}
})

// The status, priority and choice palettes color labels as well as glyphs, so each one reaches 4.5:1
// on every surface of every theme, in light and dark.
describe("status, priority and choice contrast (WCAG AA)", () => {
	const palettes = { status: semantic.status, priority: semantic.priority, choice: semantic.choice } as const
	for (const [name, overrides] of all) {
		const color: ReadonlyMap<string, Pair> = new Map(Object.entries({ ...semantic.color, ...overrides }))
		for (const mode of ["light", "dark"] as const) {
			it(`${name}, ${mode}`, () => {
				const failures: Array<string> = []
				for (const [group, palette] of Object.entries(palettes)) {
					for (const [key, value] of Object.entries(palette as Record<string, Pair>)) {
						for (const s of surfaces) {
							const r = ratio(value[mode], color.get(s)![mode])
							if (r < 4.5) failures.push(`${group}.${key} on ${s}: ${r.toFixed(2)}`)
						}
					}
				}
				expect(failures).toEqual([])
			})
		}
	}

	it("names a color for every select choice", async () => {
		const { OptionTone } = await import("../src/domain/Record.ts")
		expect(Object.keys(semantic.choice).toSorted()).toEqual([...OptionTone.literals].toSorted())
	})
})
