import { transformSync } from "@babel/core"
import stylexPlugin from "@stylexjs/babel-plugin"
import { Option } from "effect"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { color } from "../src/tokens.stylex.ts"
import { contrast, toOklch } from "../www/src/theme-editor/color.ts"
import { roleValues, semantic, themes } from "../tokens/source.ts"
import { chartDefaults, contrastReport, customProperties, deriveTokens, ownGrays, themeValuesOf, withGray } from "../www/src/theme-editor/derive.ts"
import { changedGroups, cssVariables, registryItem, sharedFile, sourceEntry, styleXFile } from "../www/src/theme-editor/exports.ts"
import { createAppTheme } from "../src/AppTheme.ts"
import { themeFor } from "../src/native/Theme.ts"
import { density } from "../src/tokens.stylex.ts"
import { languageOf, languagePresets } from "../www/src/theme-editor/languages.ts"
import { decodeSpec, defaultSpec, encodeSpec, presets, type ThemeSpec, withOverride } from "../www/src/theme-editor/spec.ts"

const property = (variable: string) => /var\((--[^,)\s]+)/u.exec(variable)?.[1] ?? variable

/** Compiles a theme file as an app's build would, beside the installed tokens. */
const compile = (source: string) =>
	transformSync(source, {
		filename: join(import.meta.dirname, "../src/theme.stylex.ts"),
		babelrc: false,
		configFile: false,
		parserOpts: { plugins: ["typescript"] },
		plugins: [[stylexPlugin, { dev: false, unstable_moduleResolution: { type: "commonJS", rootDir: join(import.meta.dirname, "..") } }]],
	})

describe("theme editor", () => {
	it("derives the token set itself from the default choices", () => {
		const tokens = deriveTokens(defaultSpec)
		expect(changedGroups(tokens)).toEqual([])
		expect(customProperties(tokens)[property(color.accent)]).toBe("light-dark(#7a2248, #dd90ae)")
	})

	it("round-trips every preset through its share code", () => {
		for (const { spec } of presets) expect(Option.getOrThrow(decodeSpec(encodeSpec(spec)))).toEqual(spec)
	})

	it("refuses broken and unknown share codes", () => {
		const code = encodeSpec(defaultSpec)
		expect(Option.isNone(decodeSpec(""))).toBe(true)
		expect(Option.isNone(decodeSpec(code.replace(/^2-/u, "9-")))).toBe(true)
		expect(Option.isNone(decodeSpec(code.replace("-13-", "-99-")))).toBe(true)
		expect(Option.isNone(decodeSpec(code.replace("7a2248", "zz")))).toBe(true)
		expect(Option.isNone(decodeSpec(`${code}-extra`))).toBe(true)
	})

	it("ships presets that pass every contrast check in both modes", () => {
		for (const { id, spec } of presets) {
			const failing = contrastReport(deriveTokens(spec)).filter((r) => !r.pass).map((r) => `${id}: ${r.check.label} (${r.mode}) ${r.ratio.toFixed(2)}`)
			expect(failing).toEqual([])
		}
	})

	it("flags a pale accent and fixes it with the nearest color that passes", () => {
		const spec: ThemeSpec = { ...defaultSpec, accent: "#facc15", accentDark: null }
		const report = contrastReport(deriveTokens(spec))
		const link = report.find((r) => r.check.id === "accent-panel" && r.mode === "light")!
		expect(link.pass).toBe(false)
		expect(link.fix).not.toBeNull()
		const fixed = withOverride(spec, link.fix!.token, link.fix!.mode, link.fix!.value)
		const after = contrastReport(deriveTokens(fixed)).find((r) => r.check.id === "accent-panel" && r.mode === "light")!
		expect(after.pass).toBe(true)
		expect(after.ratio).toBeLessThan(5.5)
	})

	it("keeps the brand's hue when it lightens the accent for dark mode", () => {
		const tokens = deriveTokens({ ...defaultSpec, accent: "#2557d6", accentDark: null })
		expect(tokens.color.accent.light).toBe("#2557d6")
		expect(contrast(tokens.color.accent.dark, tokens.color.panel.dark)).toBeGreaterThanOrEqual(4.5)
	})

	it("writes theme files the StyleX compiler accepts, with only the groups that change", () => {
		for (const { spec } of presets) {
			const file = styleXFile(spec, deriveTokens(spec), "https://uicontext.com/themes")
			expect(() => compile(file)).not.toThrow()
		}
		// the compiler does check: a value it can't read statically fails
		expect(() => compile(`import * as stylex from "@stylexjs/stylex"\nimport { color } from "./tokens.stylex.ts"\nconst x = globalThis.v\nexport const t = stylex.createTheme(color, { accent: x })\n`)).toThrow()
		const sharp = styleXFile(presets.find((p) => p.id === "sharp")!.spec, deriveTokens(presets.find((p) => p.id === "sharp")!.spec), "")
		expect(sharp).toContain("export const themeCorner = stylex.createTheme(corner, {")
		expect(sharp).toContain('\tcontrol: "0px",')
		expect(sharp).toContain("export const theme = [themeColor, ")
		const neutral = styleXFile(defaultSpec, deriveTokens(defaultSpec), "")
		expect(neutral).toContain("export const theme = [] as const")
		expect(neutral).toContain("nothing to override")
		expect(neutral).not.toContain("import")
	})

	it("mirrors the chart palette chart.stylex.ts ships", () => {
		const source = readFileSync(join(import.meta.dirname, "../src/charts/chart.stylex.ts"), "utf8")
		// the first slot reads the theme's accent, which is the default accent here
		expect(source).toContain("s1: color.accent,")
		expect(chartDefaults.s1).toEqual(deriveTokens(defaultSpec).color.accent)
		for (const [key, { light, dark }] of Object.entries(chartDefaults)) if (key !== "s1") expect(source).toContain(`${key}: "light-dark(${light}, ${dark})"`)
	})

	it("leads the charts with the accent, and keeps the other series apart and visible in both modes", () => {
		expect(deriveTokens(defaultSpec).chart).toEqual(chartDefaults)
		for (const id of ["warm", "violet", "cool", "forest", "rounded", "sharp"]) {
			const tokens = deriveTokens(presets.find((p) => p.id === id)!.spec)
			const slots = (["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"] as const).map((k) => tokens.chart[k])
			expect(slots[0]).toEqual(tokens.color.accent)
			expect(tokens.series.color).toEqual(tokens.color.accent)
			for (const mode of ["light", "dark"] as const) {
				for (const slot of slots) {
					for (const surface of [tokens.color.app[mode], tokens.color.panel[mode]]) expect(contrast(slot[mode], surface)).toBeGreaterThanOrEqual(3)
				}
			}
			// no later series shares the accent's hue
			const hue = toOklch(tokens.color.accent.light).h
			for (const slot of slots.slice(1)) {
				const gap = Math.abs(toOklch(slot.light).h - hue)
				expect(Math.min(gap, 360 - gap)).toBeGreaterThanOrEqual(20)
			}
		}
	})

	it("writes a token source entry and a registry item that carries the file", () => {
		const spec = presets.find((p) => p.id === "warm")!.spec
		const tokens = deriveTokens(spec)
		expect(sourceEntry(tokens)).toMatch(/accent: pair\("#b4492a", "#[0-9a-f]{6}"\)/u)
		const item = JSON.parse(registryItem("// file")) as { files: ReadonlyArray<{ target: string; content: string }> }
		expect(item.files[0]).toMatchObject({ target: "~/src/ui/uicontext/components/theme.stylex.ts", content: "// file" })
	})
})

describe("theme editor: one theme for the web and Native", () => {
	it("exports an object both hosts draw the same", () => {
		const spec = { ...presets.find((p) => p.id === "warm")!.spec, language: "roomy" as const }
		const tokens = deriveTokens(spec)
		const file = sharedFile(spec, tokens, "")
		const literal = file.slice(file.indexOf("defineTheme(") + "defineTheme(".length, file.lastIndexOf(")"))
		const theme = new Function(`return ${literal}`)() as Parameters<typeof createAppTheme>[0]
		const web = createAppTheme(theme).vars
		expect(web[property(color.accent)]).toBe(customProperties(tokens)[property(color.accent)])
		expect(web[property(density.header)]).toBe(tokens.density.header)
		const native = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {}, custom: theme })
		expect(native.color.accent).toBe(tokens.color.accent.light)
		expect(native.density.header).toBe(Number.parseFloat(tokens.density.header))
		expect(native.corner.card).toBe(Number.parseFloat(tokens.corner.card))
	})

	it("writes nothing for the default theme", () => {
		expect(sharedFile(defaultSpec, deriveTokens(defaultSpec), "")).toContain("export const theme = defineTheme({})")
	})
})

describe("theme editor: design languages", () => {
	it("opens a link from before design languages, with the default roles", () => {
		const old = "1-slate-2557d6--system-14-100-100-8-100-100--"
		const spec = Option.getOrThrow(decodeSpec(old))
		expect(spec).toEqual({ ...defaultSpec, gray: "slate", accent: "#2557d6", accentDark: null, font: "system", baseSize: 14 })
	})

	it("refuses a role field out of range", () => {
		const code = encodeSpec(defaultSpec)
		expect(Option.isNone(decodeSpec(code.replace("-36-244-", "-90-244-")))).toBe(true)
		expect(Option.isNone(decodeSpec(code.replace("-default-", "-nope-")))).toBe(true)
	})

	for (const { id, spec } of languagePresets) {
		it(`${id}: reproduces the shipped theme, round-trips and passes contrast`, () => {
			expect(languageOf(spec)).toBe(id)
			expect(Option.getOrThrow(decodeSpec(encodeSpec(spec)))).toEqual(spec)
			const tokens = deriveTokens(spec)
			const shipped = roleValues(id === "default" ? "default" : id)
			expect(tokens.color).toEqual(id === "default" ? semantic.color : themes[id].color)
			for (const group of ["signal", "typography", "weight", "stroke", "corner", "elevation", "density", "icon", "motion"] as const) {
				expect(tokens[group], `${id}.${group}`).toEqual(shipped[group])
			}
			const failing = contrastReport(tokens).filter((r) => !r.pass).map((r) => `${r.check.label} (${r.mode}) ${r.ratio.toFixed(2)}`)
			expect(failing).toEqual([])
		})
	}

	it("lets a gray family replace a language's own neutrals", () => {
		const parchment = languagePresets.find((p) => p.id === "parchment")!.spec
		const slate = deriveTokens(withGray(parchment, "slate")).color
		expect(slate.app).toEqual(deriveTokens({ ...withGray(parchment, "slate"), overrides: [] }).color.app)
		expect(slate.app).not.toEqual(deriveTokens(parchment).color.app)
		expect(withGray(parchment, "slate").accent).toBe(parchment.accent)
		expect(ownGrays(parchment)).toBe("Parchment")
		expect(ownGrays(withGray(parchment, "slate"))).toBeNull()
	})

	it("moves the roles with the person's choices", () => {
		const midnight = languagePresets.find((p) => p.id === "midnight")!.spec
		const tokens = deriveTokens({ ...midnight, radius: 12, row: 44, speed: 50, curve: "spring", elevation: "hard", serif: "headings", hairline: 20 })
		// the radius is the control's; the other corners keep their proportions to it
		expect(tokens.corner.control).toBe("12px")
		expect(tokens.corner.card).toBe("16px")
		expect(tokens.corner.modal).toBe("24px")
		expect(tokens.density).toMatchObject({ row: "44px", control: "38px" })
		expect(tokens.motion).toMatchObject({ easeOut: "cubic-bezier(0.3, 1.3, 0.5, 1)", menu: "75ms", modal: "125ms" })
		expect(tokens.elevation.menu.light).toMatch(/^0 0 0 2px rgb\(\d+ \d+ \d+ \/ 1\), 4px 4px 0 2px/u)
		expect(tokens.typography.pageTitle.family).toBe("serif")
		expect(tokens.typography.body.family).toBe("sans")
		expect(tokens.stroke).toEqual({ hairline: "2px", control: "2px", focus: "2px", focusGap: "2px" })
		// a new accent replaces the language's own
		expect(deriveTokens({ ...midnight, accent: "#0f766e", overrides: midnight.overrides.filter((o) => o.token !== "accent") }).color.accent.light).toBe("#0f766e")
	})

	it("exports a language's roles as CSS variables, and its StyleX file compiles", () => {
		const spec = languagePresets.find((p) => p.id === "sunburst")!.spec
		const tokens = deriveTokens(spec)
		const css = cssVariables(themeValuesOf(tokens, spec, "Sunburst"))
		expect(css).toContain("--signal-accent: light-dark(#ffd21f, #ffd21f);")
		expect(css).toContain("--type-page-title-size: 26px;")
		expect(css).toContain("--elevation-card: 0 0 0 2px light-dark(rgb(20 20 20 / 1), rgb(245 236 208 / 1))")
		const file = styleXFile(spec, tokens, "")
		expect(file).toContain("export const themeTypography = stylex.createTheme(typography, {")
		expect(() => compile(file)).not.toThrow()
	})
})
