import { chart, series } from "../../../src/charts/chart.stylex.ts"
import type { ThemeValues } from "../../../src/themeValues.ts"
import { tint as tintVars } from "../../../src/tints.stylex.ts"
import { tintValues } from "../../../src/tokenValues.ts"
import {
	choice, color, corner, density, elevation, family, font, icon, leading, motion, priority, signal, space, state, status, stroke, tracking, typography,
	weight,
} from "../../../src/tokens.stylex.ts"
import { lift as defaultLift, type Pair, type RoleGroups, roles, roleValues, semantic, themes, type Typography, typeRoles } from "../../../tokens/source.ts"
import { contrast, fromOklch, reachContrast, textOn, toOklch } from "./color.ts"
import { type ColorToken, curves, fonts, grays, type Mode, type StatusKey, StatusKey as StatusKeys, type ThemeSpec } from "./spec.ts"

// Every token value from a ThemeSpec: the neutrals bent toward a gray family, lines pushed from or
// pulled toward their surface, the accent and status colors made to read in both modes, then the
// type, spacing, corner and elevation scales. Pure, and cheap enough to run on every slider step.

type Mutable<T> = { -readonly [K in keyof T]: T[K] }
type Colors<G> = { [K in keyof G]: Pair }
type Values<G> = { [K in keyof G]: string }

export interface Tokens {
	readonly color: Colors<typeof semantic.color>
	readonly status: Colors<typeof semantic.status>
	readonly priority: Colors<typeof semantic.priority>
	readonly choice: Colors<typeof semantic.choice>
	readonly font: Values<typeof semantic.font>
	readonly space: Values<typeof semantic.space>
	readonly chart: Colors<typeof chartDefaults>
	readonly series: { readonly color: Pair }
	readonly signal: RoleGroups["signal"]
	readonly family: RoleGroups["family"]
	readonly typography: Typography
	readonly weight: RoleGroups["weight"]
	readonly stroke: RoleGroups["stroke"]
	readonly corner: RoleGroups["corner"]
	readonly elevation: RoleGroups["elevation"]
	readonly density: RoleGroups["density"]
	readonly icon: RoleGroups["icon"]
	readonly state: RoleGroups["state"]
	readonly leading: RoleGroups["leading"]
	readonly tracking: RoleGroups["tracking"]
	readonly motion: RoleGroups["motion"]
}

/** The groups a design language adds, in the order the token file defines them. */
export const roleGroupNames = ["signal", "family", "typography", "weight", "leading", "tracking", "stroke", "corner", "elevation", "density", "icon", "state", "motion"] as const

const p = (light: string, dark: string): Pair => ({ light, dark })

/** The chart palette as src/charts/chart.stylex.ts ships it: eight series slots and a five-step ramp. */
export const chartDefaults = {
	// the default accent: the shipped first slot reads `color.accent`
	s1: p("#7a2248", "#dd90ae"),
	s2: p("#f47230", "#e76624"),
	s3: p("#00b894", "#00a888"),
	s4: p("#f2a600", "#d28e05"),
	s5: p("#257de0", "#338ced"),
	s6: p("#008a17", "#0aac23"),
	s7: p("#6a4ce2", "#9887ef"),
	s8: p("#ec4647", "#eb6263"),
	q1: p("#b6d5f8", "#0f4a96"),
	q2: p("#84b9f3", "#1b64be"),
	q3: p("#519ced", "#257de0"),
	q4: p("#2370cd", "#519ced"),
	q5: p("#0e3d7e", "#9dc8f7"),
} as const

/** Hues to fall back on when the accent crowds out default slots: cyan, slate and brown. */
const spareSlots = [p("#0796b4", "#22b6d4"), p("#64748b", "#94a3b8"), p("#9c6b3c", "#b8865a")]

const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

/**
 * The chart palette for a colored accent: the accent leads, the default slots follow minus any whose
 * hue sits too near it, each moved only as far as it takes to reach 3:1 on the page and on panels in
 * both modes, and the magnitude ramp takes the accent's hue. A gray accent keeps the default palette.
 */
const chartPalette = (accent: Pair, surfaces: (mode: Mode) => ReadonlyArray<string>): Colors<typeof chartDefaults> => {
	const brand = toOklch(accent.light)
	// a gray accent, or the default's own, keeps the shipped series
	if (brand.c < 0.03 || (accent.light === semantic.color.accent.light && accent.dark === semantic.color.accent.dark)) return chartDefaults
	const others = [chartDefaults.s2, chartDefaults.s3, chartDefaults.s4, chartDefaults.s5, chartDefaults.s6, chartDefaults.s7, chartDefaults.s8, chartDefaults.s1, ...spareSlots]
		.filter((slot) => hueGap(toOklch(slot.light).h, brand.h) >= 28)
		.slice(0, 7)
		.map((slot) => mapPair(slot, (hex, mode) => reachContrast(hex, surfaces(mode), 3) ?? hex))
	const ramp = (l: number) => fromOklch({ l, c: Math.min(brand.c, 0.16) * (1 - Math.abs(l - 0.6) * 0.8), h: brand.h })
	const light = [0.88, 0.78, 0.66, 0.54, 0.38] as const
	const dark = [0.36, 0.46, 0.58, 0.7, 0.84] as const
	const [s2, s3, s4, s5, s6, s7, s8] = others as unknown as [Pair, Pair, Pair, Pair, Pair, Pair, Pair]
	return {
		s1: accent, s2, s3, s4, s5, s6, s7, s8,
		q1: p(ramp(light[0]), ramp(dark[0])),
		q2: p(ramp(light[1]), ramp(dark[1])),
		q3: p(ramp(light[2]), ramp(dark[2])),
		q4: p(ramp(light[3]), ramp(dark[3])),
		q5: p(ramp(light[4]), ramp(dark[4])),
	}
}

const modes: ReadonlyArray<Mode> = ["light", "dark"]
const mapPair = (pair: Pair, f: (hex: string, mode: Mode) => string): Pair => ({ light: f(pair.light, "light"), dark: f(pair.dark, "dark") })

/** The default neutral, leaned toward a gray family; zinc is the token set's own, unchanged. */
const tint = (hex: string, family: ThemeSpec["gray"]) => {
	if (family === "zinc") return hex
	const { l } = toOklch(hex)
	const { hue, chroma } = grays[family]
	// white stays white and black stays black: the lean fades out at both ends
	const taper = Math.min(1, (1 - l) / 0.06, l / 0.06)
	// dark surfaces carry less of it, or a warm gray reads as brown
	return fromOklch({ l, c: chroma * Math.max(0, taper) * (0.45 + 0.55 * l), h: hue })
}

/** `line`'s lightness, moved from or toward `surface` by `k` (1 keeps it). */
const strengthen = (line: string, surface: string, k: number) => {
	const a = toOklch(line)
	const s = toOklch(surface)
	return fromOklch({ ...a, l: s.l + (a.l - s.l) * k })
}

const grayTokens = ["app", "panel", "raised", "overlay", "hover", "selected", "pressed", "line", "lineStrong", "controlLine", "fg", "muted", "faint", "neutral", "focusRing"] as const

/** The language's own neutrals: set by hand, not from a gray family. */
export const ownGrays = (spec: ThemeSpec): string | null =>
	spec.language !== "default" && spec.overrides.some((o) => (grayTokens as ReadonlyArray<string>).includes(o.token)) ? themes[spec.language].label : null

/** Picks a gray family. A language sets its neutrals by hand, so those give way to the family. */
export const withGray = (spec: ThemeSpec, gray: ThemeSpec["gray"]): ThemeSpec => ({
	...spec,
	gray,
	overrides: spec.overrides.filter((o) => !(grayTokens as ReadonlyArray<string>).includes(o.token)),
})

/** Dark mode's accent from light mode's: a gray inverts, a color lightens until it reads on dark surfaces. */
export const autoDarkAccent = (accent: string, surfaces: ReadonlyArray<string>) => {
	const o = toOklch(accent)
	if (o.c < 0.03) return fromOklch({ ...o, l: Math.min(0.985, Math.max(0.6, 1.2 - o.l)) })
	const start = fromOklch({ ...o, l: Math.max(o.l, 0.62) })
	return reachContrast(start, surfaces, 4.8) ?? start
}

/** Eleven steps of the accent's hue, from a tint to a shade. */
export const accentScale = (accent: string): ReadonlyArray<{ readonly step: number; readonly hex: string }> => {
	const o = toOklch(accent)
	const lightness = [0.97, 0.93, 0.87, 0.79, 0.7, 0.61, 0.52, 0.44, 0.37, 0.3, 0.22]
	return [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((step, i) => {
		const l = lightness[i]!
		// the ends hold less color: a pastel and a near-black, not a neon and a mud
		const c = o.c * (1 - Math.abs(l - 0.6) * 0.7)
		return { step, hex: fromOklch({ l, c, h: o.h }) }
	})
}

const mirrors: Readonly<Record<StatusKey, ReadonlyArray<readonly ["status" | "priority" | "choice", string]>>> = {
	danger: [["status", "blocked"], ["priority", "urgent"], ["choice", "red"]],
	warning: [["status", "triage"], ["priority", "high"], ["choice", "orange"]],
	caution: [["status", "progress"], ["priority", "medium"], ["choice", "yellow"]],
	info: [["status", "review"], ["priority", "low"], ["choice", "blue"]],
	success: [["choice", "green"]],
}

const fontSizes = ["xxs", "xs", "meta", "sm", "base", "prose", "lg", "xl", "xxl"] as const
const px = (n: number) => `${Math.round(n)}px`

const scaleShadow = (value: string, k: number) =>
	value.replace(/\/ ([\d.]+)\)/gu, (_, a: string) => `/ ${Math.round(Math.min(1, Number(a) * k) * 1000) / 1000})`)

const samePair = (a: Pair, b: Pair) => a.light === b.light && a.dark === b.dark
const pxOf = (value: string) => Number.parseFloat(value)
const rgbOf = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(" ")

/** An elevation recipe, from the ink it casts in each mode. */
const elevationRecipe = (style: Exclude<ThemeSpec["elevation"], "auto">, ink: Pair): Pick<RoleGroups["elevation"], "control" | "card" | "raised" | "menu" | "modal" | "blur" | "opacity"> => {
	const both = (f: (rgb: string, mode: Mode) => string): Pair => ({ light: f(rgbOf(ink.light), "light"), dark: f(rgbOf(ink.dark), "dark") })
	const ring = (mode: Mode, a: number) => (mode === "light" ? `rgb(0 0 0 / ${a})` : `rgb(255 255 255 / ${a})`)
	const drop = (mode: Mode, a: number) => `rgb(0 0 0 / ${mode === "light" ? a : Math.min(0.8, a * 4)})`
	switch (style) {
		case "soft":
			return { control: defaultLift.sm, card: defaultLift.md, raised: defaultLift.md, menu: defaultLift.lg, modal: both((_, m) => `0 0 0 1px ${ring(m, 0.06)}, 0 16px 32px -8px ${drop(m, 0.12)}, 0 32px 64px -16px ${drop(m, 0.18)}`), blur: "0px", opacity: "1" }
		case "ring":
			return {
				control: both(() => "0 0 0 0 rgb(0 0 0 / 0)"),
				card: both((_, m) => `0 0 0 1px ${ring(m, m === "light" ? 0.08 : 0.14)}`),
				raised: both((_, m) => `0 0 0 1px ${ring(m, m === "light" ? 0.08 : 0.15)}, 0 4px 12px ${drop(m, 0.06)}`),
				menu: both((_, m) => `0 0 0 1px ${ring(m, m === "light" ? 0.08 : 0.16)}, 0 8px 24px ${drop(m, 0.08)}`),
				modal: both((_, m) => `0 0 0 1px ${ring(m, m === "light" ? 0.08 : 0.18)}, 0 24px 64px ${drop(m, 0.14)}`),
				blur: "0px",
				opacity: "1",
			}
		case "flat":
			return {
				control: both(() => "0 0 0 0 rgb(0 0 0 / 0)"),
				card: both((_, m) => `0 0 0 1px ${ring(m, m === "light" ? 0.08 : 0.07)}`),
				raised: both((_, m) => `0 0 0 1px ${ring(m, m === "light" ? 0.1 : 0.09)}, 0 2px 6px ${drop(m, 0.05)}`),
				menu: both((_, m) => `0 0 0 1px ${ring(m, m === "light" ? 0.1 : 0.09)}, 0 4px 12px ${drop(m, 0.06)}`),
				modal: both((_, m) => `0 0 0 1px ${ring(m, 0.1)}, 0 8px 24px ${drop(m, 0.08)}`),
				blur: "0px",
				opacity: "1",
			}
		case "hard":
			return {
				control: both((rgb) => `2px 2px 0 0 rgb(${rgb} / 1)`),
				card: both((rgb) => `0 0 0 2px rgb(${rgb} / 1), 2px 2px 0 2px rgb(${rgb} / 1)`),
				raised: both((rgb) => `0 0 0 2px rgb(${rgb} / 1), 3px 3px 0 2px rgb(${rgb} / 1)`),
				menu: both((rgb) => `0 0 0 2px rgb(${rgb} / 1), 4px 4px 0 2px rgb(${rgb} / 1)`),
				modal: both((rgb) => `0 0 0 2px rgb(${rgb} / 1), 6px 6px 0 2px rgb(${rgb} / 1)`),
				blur: "0px",
				opacity: "1",
			}
		case "glass":
			return {
				control: both((_, m) => `0 1px 2px ${drop(m, 0.06)}`),
				card: both((_, m) => `0 0 0 1px rgb(255 255 255 / ${m === "light" ? 0.6 : 0.1}), 0 1px 3px ${drop(m, 0.08)}`),
				raised: both((_, m) => `0 0 0 1px rgb(255 255 255 / ${m === "light" ? 0.65 : 0.11}), 0 4px 14px ${drop(m, 0.12)}`),
				menu: both((_, m) => `0 0 0 1px rgb(255 255 255 / ${m === "light" ? 0.7 : 0.12}), 0 10px 30px ${drop(m, 0.16)}`),
				modal: both((_, m) => `0 0 0 1px rgb(255 255 255 / ${m === "light" ? 0.8 : 0.14}), 0 24px 60px ${drop(m, 0.25)}`),
				blur: "40px",
				opacity: "0.74",
			}
	}
}

/**
 * The design language's roles under the person's choices. A signal keeps the language's own value
 * while its color matches the language's; once the person changes that color, the role follows it.
 */
const deriveRoles = (spec: ThemeSpec, c: Colors<typeof semantic.color>, sans: string, mono: string): Omit<Tokens, "color" | "status" | "priority" | "choice" | "font" | "space" | "chart" | "series"> => {
	const base = roleValues(spec.language)
	const own: Colors<typeof semantic.color> = spec.language === "default" ? semantic.color : themes[spec.language].color
	const sig = (key: keyof RoleGroups["signal"], token: ColorToken = key as ColorToken): Pair => (samePair(c[token], own[token]) ? base.signal[key] : c[token])

	// type: the language's scale, moved to the body size and contrast chosen, with the serif where asked
	const body = pxOf(base.typography.body.size)
	const t = spec.scale / 100
	const resize = (size: number) => (size === body ? spec.baseSize : Math.round(spec.baseSize * (size / body) ** t))
	const serifRoles: ReadonlyArray<(typeof typeRoles)[number]> = spec.serif === "headings" ? ["display", "pageTitle", "section"] : spec.serif === "prose" ? ["display", "pageTitle", "section", "body"] : []
	const typographyOut = Object.fromEntries(typeRoles.map((name) => {
		const r = base.typography[name]
		const size = pxOf(r.size)
		const next = resize(size)
		const lineHeight = r.lineHeight.endsWith("px") ? `${next === size ? pxOf(r.lineHeight) : Math.round(pxOf(r.lineHeight) * (next / size))}px` : r.lineHeight
		const fam = spec.serif === "auto" ? r.family : serifRoles.includes(name) ? "serif" : r.family === "serif" ? "sans" : r.family
		return [name, { ...r, family: fam, size: `${next}px`, lineHeight }]
	})) as unknown as Typography

	const k = spec.radius / pxOf(base.corner.control)
	const round = (value: string) => `${Math.round(pxOf(value) * k)}px`
	const lifted = spec.elevation === "auto" ? base.elevation : elevationRecipe(spec.elevation, c.fg)
	const shadowK = spec.shadow / 100
	const speed = (value: string) => `${Math.round(pxOf(value) * spec.speed / 100)}ms`
	const gap = pxOf(base.density.row) - pxOf(base.density.control)
	return {
		signal: { accent: sig("accent"), onAccent: sig("onAccent", "accentFg"), success: sig("success"), warning: sig("warning"), danger: sig("danger"), info: sig("info") },
		family: { sans, mono, serif: base.family.serif },
		typography: typographyOut,
		weight: base.weight,
		stroke: { hairline: `${spec.hairline / 10}px`, control: spec.hairline >= 15 ? "2px" : base.stroke.control === "2px" ? "1px" : base.stroke.control, focus: base.stroke.focus, focusGap: base.stroke.focusGap },
		corner: { tag: round(base.corner.tag), control: round(base.corner.control), card: round(base.corner.card), popover: round(base.corner.popover), modal: round(base.corner.modal), pill: base.corner.pill },
		elevation: {
			control: mapPair(lifted.control, (v) => scaleShadow(v, shadowK)),
			card: mapPair(lifted.card, (v) => scaleShadow(v, shadowK)),
			raised: mapPair(lifted.raised, (v) => scaleShadow(v, shadowK)),
			menu: mapPair(lifted.menu, (v) => scaleShadow(v, shadowK)),
			modal: mapPair(lifted.modal, (v) => scaleShadow(v, shadowK)),
			blur: lifted.blur,
			opacity: lifted.opacity,
		},
		density: {
			// the heights keep the language's steps around the row and the control
			...base.density,
			chip: `${pxOf(base.density.chip) + spec.row - pxOf(base.density.row)}px`,
			control: `${Math.max(24, spec.row - gap)}px`,
			field: `${pxOf(base.density.field) + spec.row - pxOf(base.density.row)}px`,
			menuRow: `${pxOf(base.density.menuRow) + spec.row - pxOf(base.density.row)}px`,
			navRow: `${pxOf(base.density.navRow) + spec.row - pxOf(base.density.row)}px`,
			row: `${spec.row}px`,
			listRow: `${pxOf(base.density.listRow) + spec.row - pxOf(base.density.row)}px`,
			sidebar: `${spec.sidebar}px`,
			content: `${spec.content}px`,
		},
		icon: { size: base.icon.size, stroke: `${spec.iconStroke / 100}px` },
		state: base.state,
		leading: base.leading,
		tracking: base.tracking,
		motion: {
			...base.motion,
			easeOut: spec.curve === "auto" ? base.motion.easeOut : curves[spec.curve].value,
			fast: speed(base.motion.fast),
			menu: speed(base.motion.menu),
			modal: speed(base.motion.modal),
			drawer: speed(base.motion.drawer),
		},
	}
}

export const deriveTokens = (spec: ThemeSpec): Tokens => {
	const c: Mutable<Colors<typeof semantic.color>> = { ...semantic.color }
	for (const key of grayTokens) c[key] = mapPair(semantic.color[key], (hex) => tint(hex, spec.gray))
	// the sidebar keeps the language's own, or the default's in the chosen gray
	c.sidebar = spec.language === "default" ? mapPair(semantic.color.sidebar, (hex) => tint(hex, spec.gray)) : themes[spec.language].color.sidebar

	const k = spec.border / 100
	c.line = mapPair(c.line, (hex, mode) => strengthen(hex, c.panel[mode], k))
	c.lineStrong = mapPair(c.lineStrong, (hex, mode) => strengthen(hex, c.panel[mode], k))
	c.controlLine = mapPair(c.controlLine, (hex, mode) => strengthen(hex, c.panel[mode], 1 + (k - 1) * 0.6))

	const override = (token: ColorToken, mode: Mode) => spec.overrides.find((o) => o.token === token && o.mode === mode)?.value
	const surfaces = (mode: Mode) => [c.app[mode], c.panel[mode], c.raised[mode]]

	for (const key of StatusKeys.literals) {
		const base = spec.status[key]
		if (base === null) continue
		c[key] = { light: reachContrast(base, surfaces("light"), 4.6) ?? base, dark: reachContrast(base, surfaces("dark"), 4.6) ?? base }
	}

	const accent: Pair = {
		light: override("accent", "light") ?? spec.accent,
		dark: override("accent", "dark") ?? spec.accentDark ?? autoDarkAccent(spec.accent, surfaces("dark")),
	}
	c.accent = accent
	// the default accent keeps its own ink and pressed step; another one gets them worked out
	const own = accent.light === semantic.color.accent.light && accent.dark === semantic.color.accent.dark
	c.accentFg = own ? semantic.color.accentFg : mapPair(accent, (hex) => textOn(hex))
	// held down: a step toward black
	c.accentDeep = own ? semantic.color.accentDeep : mapPair(accent, (hex) => fromOklch({ ...toOklch(hex), l: toOklch(hex).l * 0.82 }))
	// a gray accent rings focus in the neutral ring; a colored one in itself
	if (toOklch(spec.accent).c >= 0.03) c.focusRing = accent

	for (const o of spec.overrides) c[o.token] = { ...c[o.token], [o.mode]: o.value }

	const group = <G extends Record<string, Pair>>(defaults: G, name: "status" | "priority" | "choice") => {
		const out = { ...defaults } as Record<string, Pair>
		for (const [key, value] of Object.entries(defaults)) {
			if (value.light === semantic.color.neutral.light || value.light === semantic.color.faint.light || value.light === "#4b4b55") {
				out[key] = mapPair(value, (hex) => tint(hex, spec.gray))
			}
		}
		for (const key of StatusKeys.literals) {
			if (spec.status[key] === null) continue
			for (const [g, token] of mirrors[key]) if (g === name) out[token] = c[key]
		}
		return out as Colors<G>
	}

	const t = spec.scale / 100
	const sizes = Object.fromEntries(
		fontSizes.map((size) => [size, px(spec.baseSize * (Number.parseFloat(semantic.font[size]) / Number.parseFloat(roles.typography.body.size)) ** t)]),
	) as Record<(typeof fontSizes)[number], string>

	const d = spec.density / 100
	const spaces = Object.fromEntries(
		Object.entries(semantic.space).map(([key, value]) => [key, key === "px" ? value : px(Math.max(1, Number.parseFloat(value) * d))]),
	) as Values<typeof semantic.space>

	const palette = chartPalette(c.accent, (mode) => [c.app[mode], c.panel[mode]])
	return {
		...deriveRoles(spec, c, fonts[spec.font].sans, fonts[spec.font].mono),
		chart: palette,
		series: { color: palette.s1 },
		color: c,
		status: group(semantic.status, "status"),
		priority: group(semantic.priority, "priority"),
		choice: group(semantic.choice, "choice"),
		font: sizes,
		space: spaces,
	}
}

// ---- CSS ---------------------------------------------------------------------------------------------

const lightDark = (pair: Pair) => `light-dark(${pair.light}, ${pair.dark})`

/** A paired shadow as one value: each layer's geometry, its color switching with the scheme. */
export const shadowCss = (pair: Pair) => {
	const split = (v: string) => v.split(/,\s*(?![^()]*\))/u).map((layer) => {
		const at = layer.indexOf("rgb(")
		return { geometry: layer.slice(0, at).trim(), rgb: layer.slice(at).trim() }
	})
	const dark = split(pair.dark)
	return split(pair.light).map((l, i) => `${l.geometry} light-dark(${l.rgb}, ${dark[i]?.rgb ?? l.rgb})`).join(", ")
}

/** The type scale as its StyleX variables hold it: `pageTitleSize`, with each family as its stack. */
export const flatTypography = (typographyValues: Typography, families: RoleGroups["family"]): Readonly<Record<string, string>> =>
	Object.fromEntries(typeRoles.flatMap((name) => {
		const r = typographyValues[name]
		return [[`${name}Family`, families[r.family]], [`${name}Size`, r.size], [`${name}Weight`, r.weight], [`${name}LineHeight`, r.lineHeight], [`${name}Tracking`, r.tracking]]
	}))

/** Each group's values as CSS, in the form the StyleX variables take. */
export const cssValues = (tokens: Tokens): Readonly<Record<keyof Tokens, Readonly<Record<string, string>>>> => {
	const colors = (g: Record<string, Pair>) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, lightDark(v)]))
	const plain = (g: Readonly<Record<string, string | Pair>>) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, typeof v === "string" ? v : shadowCss(v)]))
	return {
		signal: colors(tokens.signal),
		family: tokens.family,
		typography: flatTypography(tokens.typography, tokens.family),
		weight: tokens.weight,
		stroke: tokens.stroke,
		corner: tokens.corner,
		elevation: plain(tokens.elevation),
		density: tokens.density,
		icon: tokens.icon,
		state: tokens.state,
		leading: tokens.leading,
		tracking: tokens.tracking,
		motion: tokens.motion,
		color: colors(tokens.color),
		status: colors(tokens.status),
		priority: colors(tokens.priority),
		choice: colors(tokens.choice),
		font: tokens.font,
		space: tokens.space,
		chart: colors(tokens.chart),
		series: colors(tokens.series),
	}
}

const variables = {
	color, status, priority, choice, font, space, chart, series, signal, family, typography, weight, leading, tracking, stroke, corner, elevation, density, icon, state, motion,
} as const

/** The tokens as a sheet reads them: every role, with a name and a summary. */
export const themeValuesOf = (tokens: Tokens, spec: ThemeSpec, label = "Your theme"): ThemeValues => {
	const base = spec.language === "default" ? null : themes[spec.language]
	return {
		name: "custom",
		label,
		summary: base === null ? "Your colors, type and shape over the default roles." : `Your colors, type and shape over ${base.label}’s roles.`,
		signature: base === null ? "command-menu" : base.signature,
		scheme: "system",
		color: tokens.color,
		signal: tokens.signal,
		family: tokens.family,
		typography: tokens.typography,
		weight: tokens.weight,
		leading: tokens.leading,
		tracking: tokens.tracking,
		stroke: tokens.stroke,
		corner: tokens.corner,
		elevation: tokens.elevation,
		density: tokens.density,
		icon: tokens.icon,
		state: tokens.state,
		motion: tokens.motion,
	}
}

/** The custom property behind a StyleX variable: `var(--x1a2b)` is `--x1a2b`. */
const propertyOf = (variable: unknown) => (typeof variable === "string" ? /var\((--[^,)\s]+)/u.exec(variable)?.[1] : undefined)

/** Every token as a custom property and its value, to set on the element the theme applies to. */
export const customProperties = (tokens: Tokens): Readonly<Record<string, string>> => {
	const out: Record<string, string> = {}
	for (const [name, values] of Object.entries(cssValues(tokens))) {
		const group = variables[name as keyof typeof variables] as unknown as Readonly<Record<string, unknown>>
		for (const [key, value] of Object.entries(values)) {
			const property = propertyOf(group[key])
			if (property !== undefined) out[property] = value
		}
	}
	// set beside the families and colors, so they read these rather than the page's
	for (const key of ["sans", "mono"] as const) {
		const property = propertyOf(variables.font[key])
		if (property !== undefined) out[property] = variables.family[key]
	}
	for (const [key, { role, percent }] of Object.entries(tintValues)) {
		const property = propertyOf(tintVars[key as keyof typeof tintValues])
		if (property !== undefined) out[property] = `color-mix(in srgb, ${variables.color[role]} ${percent}%, transparent)`
	}
	return out
}

// ---- contrast ----------------------------------------------------------------------------------------

export interface Check {
	readonly id: string
	readonly label: string
	readonly fg: ColorToken
	readonly bg: ColorToken
	/** 4.5 for text, 3 for a control's edge or the focus ring */
	readonly need: number
}

export const checks: ReadonlyArray<Check> = [
	{ id: "fg-app", label: "Text on the page", fg: "fg", bg: "app", need: 4.5 },
	{ id: "fg-raised", label: "Text on raised surfaces", fg: "fg", bg: "raised", need: 4.5 },
	{ id: "muted-panel", label: "Secondary text", fg: "muted", bg: "panel", need: 4.5 },
	{ id: "muted-raised", label: "Secondary text on raised surfaces", fg: "muted", bg: "raised", need: 4.5 },
	{ id: "faint-panel", label: "Hints and placeholders", fg: "faint", bg: "panel", need: 4.5 },
	{ id: "accentFg-accent", label: "Text on accent buttons", fg: "accentFg", bg: "accent", need: 4.5 },
	{ id: "accent-panel", label: "Links and accent text", fg: "accent", bg: "panel", need: 4.5 },
	{ id: "focusRing-panel", label: "Focus ring", fg: "focusRing", bg: "panel", need: 3 },
	{ id: "controlLine-panel", label: "Input borders", fg: "controlLine", bg: "panel", need: 3 },
	{ id: "danger-panel", label: "Danger text", fg: "danger", bg: "panel", need: 4.5 },
	{ id: "warning-panel", label: "Warning text", fg: "warning", bg: "panel", need: 4.5 },
	{ id: "caution-panel", label: "Caution text", fg: "caution", bg: "panel", need: 4.5 },
	{ id: "info-panel", label: "Info text", fg: "info", bg: "panel", need: 4.5 },
	{ id: "success-panel", label: "Success text", fg: "success", bg: "panel", need: 4.5 },
]

export interface Fix {
	readonly token: ColorToken
	readonly mode: Mode
	readonly value: string
	/** the ratio the pair reaches with the fix */
	readonly ratio: number
}

export interface CheckResult {
	readonly check: Check
	readonly mode: Mode
	readonly fg: string
	readonly bg: string
	readonly ratio: number
	readonly pass: boolean
	/** the smallest change that passes, or null when none does */
	readonly fix: Fix | null
}

/** The nearest color for `token` in `mode` that passes every check it's the foreground of. */
const fixFor = (tokens: Tokens, check: Check, mode: Mode): Fix | null => {
	const c = tokens.color
	if (check.fg === "accentFg") {
		// first try the other text color; failing that, move the accent away from its text
		const flipped = textOn(c.accent[mode]) === c.accentFg[mode] ? null : textOn(c.accent[mode])
		if (flipped !== null && contrast(flipped, c.accent[mode]) >= check.need) {
			return { token: "accentFg", mode, value: flipped, ratio: contrast(flipped, c.accent[mode]) }
		}
		const value = reachContrast(c.accent[mode], [c.accentFg[mode]], check.need + 0.1)
		return value === null ? null : { token: "accent", mode, value, ratio: contrast(value, c.accentFg[mode]) }
	}
	const related = checks.filter((other) => other.fg === check.fg)
	const backgrounds = related.map((other) => c[other.bg][mode])
	const need = Math.max(...related.map((other) => other.need)) + 0.1
	const value = reachContrast(c[check.fg][mode], backgrounds, need)
	return value === null ? null : { token: check.fg, mode, value, ratio: contrast(value, c[check.bg][mode]) }
}

export const contrastReport = (tokens: Tokens): ReadonlyArray<CheckResult> =>
	modes.flatMap((mode) =>
		checks.map((check) => {
			const fg = tokens.color[check.fg][mode]
			const bg = tokens.color[check.bg][mode]
			const ratio = contrast(fg, bg)
			const pass = ratio >= check.need
			return { check, mode, fg, bg, ratio, pass, fix: pass ? null : fixFor(tokens, check, mode) }
		}),
	)
