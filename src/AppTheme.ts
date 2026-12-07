import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { contrastRatio } from "./contrast.ts"
import { type ColorPair, colorValues, tintValues } from "./tokenValues.ts"
import { tint } from "./tints.stylex.ts"
import { choice, color, family, font, priority, status } from "./tokens.stylex.ts"

// An app's own theme from a few choices: its accent, and any token it wants to change. The result
// sets the same variables a StyleX theme does, as custom properties on one element, so it nests and
// overrides like the themes in themes.stylex.ts and works with a color chosen at runtime.
//
//   const theme = createAppTheme({ accent: { light: "#0b6bcb", dark: "#5aa9ff" } })
//   h.div.attrs(themeAttrs(theme, sx(styles.root))).children(...)

/** A color for both schemes, or one value for both. */
export type ColorValue = string | ColorPair

type Tokens<G> = G extends { readonly __tokens: infer T } ? keyof T & string : never

export type ColorToken = Tokens<typeof color>
export type StatusToken = Tokens<typeof status>
export type PriorityToken = Tokens<typeof priority>
export type ChoiceToken = Tokens<typeof choice>
export type FontToken = Tokens<typeof font>

export type Scheme = "system" | "light" | "dark"

export interface AppThemeOptions {
	/** buttons, links, selection and the focus ring */
	readonly accent: ColorValue
	/** text on the accent; picked for contrast when left out */
	readonly accentFg?: ColorValue
	/** the focus ring; the accent when left out */
	readonly focusRing?: ColorValue
	/**
	 * which of light and dark to show: "system" (default) leaves it to the page, which follows the
	 * device or the person's pick (see `schemeScript` and `ChangeScheme`)
	 */
	readonly scheme?: Scheme
	/** any other color token: surfaces, text, lines, tones */
	readonly color?: Partial<Record<Exclude<ColorToken, "accent" | "accentFg" | "focusRing">, ColorValue>>
	readonly status?: Partial<Record<StatusToken, ColorValue>>
	readonly priority?: Partial<Record<PriorityToken, ColorValue>>
	readonly choice?: Partial<Record<ChoiceToken, ColorValue>>
	readonly font?: Partial<Record<FontToken, string>>
}

export interface AppTheme {
	readonly scheme: Scheme
	/** each token's custom property and its value */
	readonly vars: Readonly<Record<string, string>>
	/** the inline style that applies the theme: the variables and the color scheme */
	readonly style: string
	/** contrast the theme misses, in words: empty when the accent and its text pass WCAG AA */
	readonly issues: ReadonlyArray<string>
}

const pairOf = (value: ColorValue): ColorPair => (typeof value === "string" ? { light: value, dark: value } : value)

const cssOf = (value: ColorValue) => {
	const { light, dark } = pairOf(value)
	return light === dark ? light : `light-dark(${light}, ${dark})`
}

/** The custom property behind a StyleX variable: `var(--x1a2b)` is `--x1a2b`. */
const propertyOf = (variable: string) => /var\((--[^,)\s]+)/u.exec(variable)?.[1] ?? variable

const HEX = /^#[0-9a-f]{6}$/iu

export { contrastRatio }

const LIGHT_TEXT = "#ffffff"
const DARK_TEXT = colorValues.fg.light

/** The text color that reads best on `background`: white or near-black. */
export const textOn = (background: string): string =>
	contrastRatio(LIGHT_TEXT, background) >= contrastRatio(DARK_TEXT, background) ? LIGHT_TEXT : DARK_TEXT

const surfaces = ["app", "panel", "raised", "overlay", "hover", "selected"] as const

/** Builds an app theme over the default tokens. */
export const createAppTheme = (options: AppThemeOptions): AppTheme => {
	const scheme = options.scheme ?? "system"
	const accent = pairOf(options.accent)
	const measurable = HEX.test(accent.light) && HEX.test(accent.dark)
	const accentFg: ColorValue =
		options.accentFg ?? (measurable ? { light: textOn(accent.light), dark: textOn(accent.dark) } : colorValues.accentFg)
	const colors: Record<string, ColorValue> = {
		...options.color,
		accent,
		accentFg,
		focusRing: options.focusRing ?? accent,
	}
	const vars: Record<string, string> = {}
	const write = (group: object, values: Readonly<Record<string, ColorValue | undefined>> | undefined) => {
		for (const [key, value] of Object.entries(values ?? {})) {
			const variable: unknown = (group as Readonly<Record<string, unknown>>)[key]
			if (value === undefined || typeof variable !== "string") continue
			vars[propertyOf(variable)] = cssOf(value)
		}
	}
	write(color, colors)
	write(status, options.status)
	write(priority, options.priority)
	write(choice, options.choice)
	write(font, options.font)
	// font.sans and font.mono are the family group's stacks under their first names: set both
	write(family, { sans: options.font?.sans, mono: options.font?.mono })
	// the tints mix the color roles: set beside them, they read this theme's roles, not the page's
	for (const [key, { role, percent }] of Object.entries(tintValues)) {
		vars[propertyOf(tint[key as keyof typeof tintValues])] = `color-mix(in srgb, ${color[role]} ${percent}%, transparent)`
	}

	const issues: Array<string> = []
	for (const mode of ["light", "dark"] as const) {
		const fg = pairOf(accentFg)[mode]
		if (HEX.test(fg) && HEX.test(accent[mode]) && contrastRatio(fg, accent[mode]) < 4.5) {
			issues.push(`accentFg on accent in ${mode}: ${contrastRatio(fg, accent[mode]).toFixed(2)}:1, needs 4.5:1`)
		}
		for (const surface of surfaces) {
			const background = pairOf(options.color?.[surface] ?? colorValues[surface])[mode]
			if (!HEX.test(background) || !HEX.test(accent[mode])) continue
			const ratio = contrastRatio(accent[mode], background)
			if (ratio < 4.5) issues.push(`accent on ${surface} in ${mode}: ${ratio.toFixed(2)}:1, needs 4.5:1`)
		}
	}

	// "system" sets no scheme of its own, so the page's (the device's, or the one the person picked) shows
	const style = [
		...Object.entries(vars).map(([name, value]) => `${name}: ${value}`),
		...(scheme === "system" ? [] : [`color-scheme: ${scheme}`]),
	].join("; ")
	return { scheme, vars, style, issues }
}

/**
 * Attributes for the element a theme applies to, with StyleX's own attributes merged in when the
 * element has styles of its own: `h.div.attrs(themeAttrs(theme, sx(styles.root)))`.
 */
export const themeAttrs = (
	theme: AppTheme,
	attrs: { readonly class?: string | undefined; readonly style?: string | undefined } = {},
): { readonly class: string | undefined; readonly style: string } => ({
	class: attrs.class,
	style: attrs.style === undefined || attrs.style === "" ? theme.style : `${theme.style}; ${attrs.style}`,
})

// --- the person's light or dark pick, without a flash ---------------------------------------------
//
// base.css follows the device, and `<html data-scheme="light|dark">` pins one. The pick is kept in
// localStorage; `schemeScript` goes in index.html's <head> and applies it before the first paint, so
// a server-rendered page never shows the wrong scheme first. `ChangeScheme` switches it later.

/** The localStorage key the pick is kept under. */
export const SCHEME_KEY = "uicontext-scheme"

export const SchemeChoice = /* @__PURE__ */ Schema.Literals(["system", "light", "dark"])
export type SchemeChoice = typeof SchemeChoice.Type

/**
 * A script for index.html's <head>, before any stylesheet: applies the saved pick before the page
 * paints. Inline it: `<script>${schemeScript}</script>`, or paste its text.
 */
export const schemeScript = `try{var s=localStorage.getItem("${SCHEME_KEY}");if(s==="light"||s==="dark")document.documentElement.dataset.scheme=s}catch(e){}`

/** The pick applied to the page now: "system" when nothing is pinned. Browser only. */
export const currentScheme = (): Scheme => {
	const pinned = typeof document === "undefined" ? undefined : document.documentElement.dataset["scheme"]
	return pinned === "light" || pinned === "dark" ? pinned : "system"
}

/**
 * Switches the page to `scheme` and keeps the pick. Colors change in one frame: transitions are held
 * for that frame (base.css), so controls don't fade between the two schemes.
 *
 *   PickedScheme: ($, { scheme }) => $.evolve({ scheme }).run(ChangeScheme.make({ scheme }).pipe(Command.asNoop))
 */
export const ChangeScheme = /* @__PURE__ */ Command.make("uicontext/ChangeScheme", { args: { scheme: SchemeChoice } }, ({ scheme }) =>
	Effect.sync(() => {
		const html = document.documentElement
		html.setAttribute("data-scheme-changing", "")
		if (scheme === "system") delete html.dataset["scheme"]
		else html.dataset["scheme"] = scheme
		try {
			if (scheme === "system") localStorage.removeItem(SCHEME_KEY)
			else localStorage.setItem(SCHEME_KEY, scheme)
		} catch {
			// private browsing: the pick still applies to this page
		}
		// two frames: one to paint the new colors with transitions held, one to let them go
		requestAnimationFrame(() => requestAnimationFrame(() => html.removeAttribute("data-scheme-changing")))
	}),
)
