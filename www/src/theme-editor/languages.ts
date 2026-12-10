import { type ThemeName, themeNames } from "../../../src/themeValues.ts"
import { roleValues, semantic, themes } from "../../../tokens/source.ts"
import { deriveTokens } from "./derive.ts"
import { type ColorToken, defaultSpec, type Language, Mode, type Override, sameSpec, type ThemeSpec } from "./spec.ts"

// The nine design languages as editor choices: each one's roles, and its colors set by hand wherever
// the editor wouldn't derive them, so picking a language shows exactly the theme the registry ships.

const px = (value: string) => Math.round(Number.parseFloat(value))

const languageSpec = (name: ThemeName): ThemeSpec => {
	const theme = themes[name]
	const roles = roleValues(name)
	const spec: ThemeSpec = {
		...defaultSpec,
		language: name,
		accent: theme.color.accent.light,
		accentDark: theme.color.accent.dark,
		font: name === "sunburst" ? "grotesk" : "inter",
		baseSize: px(roles.typography.body.size),
		radius: px(roles.corner.control),
		row: px(roles.density.row),
		sidebar: px(roles.density.sidebar),
		content: px(roles.density.content),
		hairline: Math.round(Number.parseFloat(roles.stroke.hairline) * 10),
		iconStroke: Math.round(Number.parseFloat(roles.icon.stroke) * 100),
	}
	// every color the derivation lands elsewhere, set by hand
	const derived = deriveTokens(spec).color
	const overrides: Array<Override> = []
	for (const token of Object.keys(semantic.color) as ReadonlyArray<ColorToken>) {
		for (const mode of Mode.literals) {
			const value = theme.color[token][mode]
			if (derived[token][mode] !== value) overrides.push({ token, mode, value })
		}
	}
	return { ...spec, overrides }
}

export const languagePresets: ReadonlyArray<{ readonly id: Language; readonly label: string; readonly spec: ThemeSpec }> = [
	{ id: "default", label: "Default", spec: defaultSpec },
	...themeNames.map((name) => ({ id: name, label: themes[name].label, spec: languageSpec(name) })),
]

/** The language a spec is exactly, if it hasn't been changed since it was picked. */
export const languageOf = (spec: ThemeSpec): Language | undefined => languagePresets.find((p) => sameSpec(p.spec, spec))?.id
