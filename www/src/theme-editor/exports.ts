import type { ThemeValues } from "../../../src/themeValues.ts"
import { type Pair, roleValues, semantic, tints, touchRoles, touchTarget, typeRoles } from "../../../tokens/source.ts"
import { chartDefaults, cssValues, flatTypography, roleGroupNames, type Tokens } from "./derive.ts"
import { fonts, type ThemeSpec } from "./spec.ts"

// What the editor hands over: a StyleX theme file for an app, the same values as a tokens/source.ts
// theme, and a registry item the CLI installs. Only the groups the theme changes are written, and
// each one whole, because a StyleX theme replaces every variable of its group.

type Group = keyof Tokens
const groups: ReadonlyArray<Group> = ["color", "status", "priority", "choice", "font", "space", "chart", "series", ...roleGroupNames]
const chartGroups: ReadonlyArray<Group> = ["chart", "series"]

const lit = (s: string) => JSON.stringify(s)
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1)

const defaults = cssValues({
	color: semantic.color,
	status: semantic.status,
	priority: semantic.priority,
	choice: semantic.choice,
	font: semantic.font,
	space: semantic.space,
	chart: chartDefaults,
	series: { color: chartDefaults.s1 },
	...roleValues("default"),
} as Tokens)

/** The groups whose values differ from the token set's. */
export const changedGroups = (tokens: Tokens): ReadonlyArray<Group> => {
	const values = cssValues(tokens)
	const changed = groups.filter((g) => Object.entries(values[g]).some(([k, v]) => defaults[g][k] !== v))
	// font.sans and font.mono read the families: a theme that sets them sets the scale beside them
	return changed.includes("family") && !changed.includes("font") ? groups.filter((g) => g === "font" || changed.includes(g)) : changed
}

export const themeFileName = "theme.stylex.ts"
export const themeTarget = `~/src/ui/uicontext/components/${themeFileName}`

/** Whether a role grows to the touch target on a coarse pointer. */
const isTouchRole = (group: string, key: string) =>
	(touchRoles as Readonly<Record<string, ReadonlyArray<string>>>)[group]?.includes(key) === true

/** A StyleX file of `createTheme` calls, one per changed group, and the list to apply them all. */
export const styleXFile = (spec: ThemeSpec, tokens: Tokens, link: string): string => {
	const values = cssValues(tokens)
	const changed = changedGroups(tokens)
	const href = fonts[spec.font].href
	if (changed.length === 0 && href === null)
		return [
			"// The default UiContext theme: the installed tokens already look like this, so there's nothing to override.",
			"// Change a color, the type or the shape in the editor to get a theme here:",
			`//   ${link}`,
			"",
			"/** Empty until the theme changes something; `sx(...theme)` still works. */",
			"export const theme = [] as const",
			"",
		].join("\n")
	const tinted = changed.includes("color")
	const lines = [
		"// A UiContext theme. Open it in the editor:",
		`//   ${link}`,
		"//",
		"// Apply it to the element your app renders into, and everything inside follows:",
		"//   h.div.attrs(sx(...theme)).children(...)",
		"// Colors switch with the element's color-scheme, so light and dark both come from here.",
		...(href === null ? [] : ["//", `// ${fonts[spec.font].label} loads from a stylesheet. Add it to index.html's <head>:`, `//   <link rel="stylesheet" href="${href}">`]),
		`import * as stylex from "@stylexjs/stylex"`,
		...(changed.some((g) => !chartGroups.includes(g)) ? [`import { ${[...new Set([...changed.filter((g) => !chartGroups.includes(g)), ...(changed.includes("font") ? ["family" as const] : [])])].join(", ")} } from "./tokens.stylex.ts"`] : []),
		// the chart palette lives with the charts: drop it if the app has none
		...(changed.some((g) => chartGroups.includes(g)) ? [`import { chart, series } from "./charts/chart.stylex.ts"`] : []),
		...(tinted ? [`import { tint } from "./tints.stylex.ts"`] : []),
		"",
		...changed.flatMap((g) => [
			`export const theme${capital(g)} = stylex.createTheme(${g}, {`,
			// the stacks are the family group's; the scale keeps their first names
			...(g === "font" ? ["\tsans: family.sans,", "\tmono: family.mono,"] : []),
			...Object.entries(values[g]).map(([k, v]) =>
				isTouchRole(g, k) ? `\t${k}: { default: ${lit(v)}, "@media (pointer: coarse)": ${lit(`max(${v}, ${touchTarget})`)} },` : `\t${k}: ${lit(v)},`),
			"})",
			"",
		]),
		// the tints mix the color roles: set beside the colors, they read this theme's
		...(tinted
			? [
				"export const themeTint = stylex.createTheme(tint, {",
				...Object.entries(tints).map(([name, { role, percent }]) => `\t${name}: \`color-mix(in srgb, \${color.${role}} ${percent}%, transparent)\`,`),
				"})",
				"",
			]
			: []),
		"/** Every group the theme sets, for `sx(...theme)` or `stylex.props(...theme)`. */",
		`export const theme = [${[...changed, ...(tinted ? ["tint" as const] : [])].map((g) => `theme${capital(g)}`).join(", ")}] as const`,
		"",
	]
	return lines.join("\n")
}

// ---- one theme for the browser and Native ------------------------------------------------------------

export const sharedFileName = "theme.ts"
export const sharedTarget = `~/src/ui/uicontext/components/${sharedFileName}`

const colorGroups = ["color", "status", "priority", "choice", "signal", "elevation"] as const
const valueGroups = ["font", "family", "typography", "weight", "leading", "tracking", "space", "stroke", "corner", "density", "icon", "state", "motion"] as const

const colorLit = (v: Pair) => (v.light === v.dark ? lit(v.light) : `{ light: ${lit(v.light)}, dark: ${lit(v.dark)} }`)
const key = (k: string) => (/^[a-zA-Z_]\w*$/u.test(k) ? k : lit(k))

/** Each value the theme changes, by group, as `defineTheme` takes it: the accent on its own line. */
export const sharedValues = (tokens: Tokens): ReadonlyArray<readonly [group: string, entries: ReadonlyArray<readonly [string, string]>]> => {
	const values = cssValues(tokens)
	const out: Array<readonly [string, ReadonlyArray<readonly [string, string]>]> = []
	const accent = tokens.color.accent
	if (defaults.color["accent"] !== values.color["accent"]) out.push(["accent", [["", colorLit(accent)]]])
	for (const g of colorGroups) {
		const raw = tokens[g] as Readonly<Record<string, Pair | string>>
		const entries = Object.entries(raw).flatMap(([k, v]) => {
			if (g === "color" && k === "accent") return []
			if (defaults[g][k] === values[g][k]) return []
			return [[k, typeof v === "string" ? lit(v) : colorLit(v)] as const]
		})
		if (entries.length > 0) out.push([g, entries])
	}
	for (const g of valueGroups) {
		const entries = Object.entries(values[g]).filter(([k, v]) => defaults[g][k] !== v && !k.startsWith("spring")).map(([k, v]) => [k, lit(v)] as const)
		if (entries.length > 0) out.push([g, entries])
	}
	return out
}

/**
 * The theme as one object both hosts take: `createAppTheme(theme)` in the browser, `ThemeProvider`'s
 * `theme` on Native. Only what differs from the default language is written.
 */
export const sharedFile = (spec: ThemeSpec, tokens: Tokens, link: string): string => {
	const href = fonts[spec.font].href
	const body = sharedValues(tokens).flatMap(([group, entries]) =>
		group === "accent" ? [`\taccent: ${entries[0]![1]},`] : [`\t${group}: {`, ...entries.map(([k, v]) => `\t\t${key(k)}: ${v},`), "\t},"])
	return [
		"// A UiContext theme for the browser and Native. Open it in the editor:",
		`//   ${link}`,
		"//",
		"// Web, on the element your app renders into (AppTheme.ts):",
		"//   h.div.attrs(themeAttrs(createAppTheme(theme))).children(app)",
		"// Native, around your screens (native/Theme.ts):",
		"//   ThemeProvider(h, { props: { theme }, view: (t) => ... })",
		"// Colors switch with light and dark on both.",
		...(href === null ? [] : ["//", `// ${fonts[spec.font].label} loads from a stylesheet on the web: add it to index.html's <head>.`, `//   <link rel="stylesheet" href="${href}">`, "// On Native, load the font and pass its family as ThemeProvider's `fonts`."]),
		`import { defineTheme } from "./theme/custom.ts"`,
		"",
		body.length === 0 ? "export const theme = defineTheme({})" : ["export const theme = defineTheme({", ...body, "})"].join("\n"),
		"",
	].join("\n")
}

/** A registry item that writes the shared theme file beside the installed tokens. */
export const sharedRegistryItem = (file: string): string =>
	JSON.stringify(
		{
			$schema: "https://ui.shadcn.com/schema/registry-item.json",
			name: "uicontext-theme",
			type: "registry:item",
			title: "UiContext theme",
			description: "A theme made in the UiContext theme editor, for the browser and Native.",
			files: [{ path: sharedFileName, type: "registry:file", target: sharedTarget, content: file }],
		},
		null,
		"\t",
	) + "\n"

const pairLine = (k: string, v: Pair) => `\t\t\t${k}: pair(${lit(v.light)}, ${lit(v.dark)}),`

/** The theme as an entry of `themes` in tokens/source.ts, for a fork of the token set. */
export const sourceEntry = (tokens: Tokens, name = "brand"): string => {
	// the chart palette isn't part of tokens/source.ts
	const changed = changedGroups(tokens).filter((g) => !chartGroups.includes(g))
	const body = changed.flatMap((g) => {
		const values = tokens[g] as Readonly<Record<string, string | Pair | Readonly<Record<string, string>>>>
		return [
			`\t\t${g}: {`,
			...Object.entries(values).map(([k, v]) =>
				typeof v === "string" ? `\t\t\t${k}: ${lit(v)},`
					: "light" in v ? pairLine(k, v as Pair)
					: `\t\t\t${k}: { ${Object.entries(v).map(([key, value]) => `${key}: ${lit(value)}`).join(", ")} },`,
			),
			"\t\t},",
		]
	})
	return [
		"// tokens/source.ts: add to `themes`, then run `bun run tokens`.",
		"export const themes = {",
		`\t${name}: {`,
		'\t\tscheme: "system",',
		...body,
		"\t},",
		"} as const",
		"",
	].join("\n")
}

export const registryFileName = "uicontext-theme.json"

/** A registry item that writes the theme file beside the installed tokens. */
export const registryItem = (file: string): string =>
	JSON.stringify(
		{
			$schema: "https://ui.shadcn.com/schema/registry-item.json",
			name: "uicontext-theme",
			type: "registry:item",
			title: "UiContext theme",
			description: "A theme made in the UiContext theme editor.",
			files: [{ path: themeFileName, type: "registry:file", target: themeTarget, content: file }],
		},
		null,
		"\t",
	) + "\n"

export const installCommand = `npx shadcn@latest add https://uicontext.com/r/themes.json ./${registryFileName}`

// ---- a design language as CSS variables and JSON ----------------------------------------------------

const kebab = (s: string) => s.replace(/[A-Z]/gu, (c) => `-${c.toLowerCase()}`)
const lightDark = (pair: Pair) => `light-dark(${pair.light}, ${pair.dark})`
const pairedShadow = (pair: Pair) => {
	const split = (v: string) => v.split(/,\s*(?![^()]*\))/u).map((layer) => {
		const at = layer.indexOf("rgb(")
		return { geometry: layer.slice(0, at).trim(), rgb: layer.slice(at).trim() }
	})
	const dark = split(pair.dark)
	return split(pair.light).map((l, i) => `${l.geometry} light-dark(${l.rgb}, ${dark[i]?.rgb ?? l.rgb})`).join(", ")
}

/**
 * Every role of a language as plain CSS custom properties, named for what they are
 * (`--color-panel`, `--type-page-title-size`), for a stylesheet, a prototype or another framework.
 */
export const cssVariables = (values: ThemeValues, selector = ":root"): string => {
	const lines: Array<string> = []
	const group = (name: string, entries: Readonly<Record<string, string | Pair>>, shadow = false) => {
		lines.push(`\t/* ${name} */`)
		for (const [key, value] of Object.entries(entries)) {
			lines.push(`\t--${kebab(name)}-${kebab(key)}: ${typeof value === "string" ? value : shadow ? pairedShadow(value) : lightDark(value)};`)
		}
	}
	group("color", values.color)
	group("signal", values.signal)
	group("font", values.family)
	lines.push("\t/* type */")
	for (const [key, value] of Object.entries(flatTypography(values.typography, values.family))) lines.push(`\t--type-${kebab(key)}: ${value};`)
	group("weight", values.weight)
	group("leading", values.leading)
	group("tracking", values.tracking)
	group("stroke", values.stroke)
	group("corner", values.corner)
	group("elevation", values.elevation, true)
	group("density", values.density)
	group("icon", values.icon)
	group("state", values.state)
	group("motion", values.motion)
	const scheme = values.scheme === "system" ? "light dark" : values.scheme
	// a finger needs a bigger target than a mouse
	const touch = Object.entries(values.density).filter(([key]) => isTouchRole("density", key))
		.map(([key, value]) => `\t\t--density-${kebab(key)}: max(${value}, ${touchTarget});`)
	return [
		`/* ${values.label}: a UiContext design language. */`, `${selector} {`, `\tcolor-scheme: ${scheme};`, ...lines, "}",
		"@media (pointer: coarse) {", `\t${selector} {`, ...touch, "\t}", "}", "",
	].join("\n")
}

/** A language's roles as JSON, each type role whole: for a design tool or a build step. */
export const tokensJson = (values: ThemeValues): string =>
	JSON.stringify(
		{
			name: values.name,
			label: values.label,
			scheme: values.scheme,
			color: values.color,
			signal: values.signal,
			family: values.family,
			typography: Object.fromEntries(typeRoles.map((role) => [role, values.typography[role]])),
			weight: values.weight,
			leading: values.leading,
			tracking: values.tracking,
			stroke: values.stroke,
			corner: values.corner,
			elevation: values.elevation,
			density: values.density,
			icon: values.icon,
			state: values.state,
			motion: values.motion,
		},
		null,
		"\t",
	) + "\n"

/** How an app applies a language the registry ships. */
export const styleXUsage = (name: string) =>
	[
		`import { ${name}, ${name}Scheme } from "./ui/uicontext/components/themes.stylex.ts"`,
		"",
		`// every group ${name} sets, and the scheme it starts in`,
		`h.div.attrs(sx(...${name}, ${name}Scheme)).children(app)`,
		"",
	].join("\n")
