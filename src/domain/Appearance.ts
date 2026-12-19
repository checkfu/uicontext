import { Schema } from "effect"

// How a workspace looks, with no host: the theme everyone sees, light or dark, and density, which
// an owner or admin sets; and each person's own light or dark and density on their device, which
// win on their screen. `resolveAppearance` gives what a screen should show. The browser applies it
// with `appearanceAttrs` (../Appearance.ts), a phone with `appearanceTheme` (../native/Appearance.ts).

/** The kit's design languages: "default" is the token set's own. */
export const AppearanceTheme = /* @__PURE__ */ Schema.Literals(["default", "midnight", "ink", "slate", "paper", "parchment", "carbon", "glass", "sunburst", "roomy", "dense"])
export type AppearanceTheme = typeof AppearanceTheme.Type

export const AppearanceScheme = /* @__PURE__ */ Schema.Literals(["system", "light", "dark"])
export type AppearanceScheme = typeof AppearanceScheme.Type

export const AppearanceDensity = /* @__PURE__ */ Schema.Literals(["comfortable", "compact"])
export type AppearanceDensity = typeof AppearanceDensity.Type

/** The workspace's look: everyone sees it unless they pick their own. */
export const WorkspaceAppearance = /* @__PURE__ */ Schema.Struct({
	theme: AppearanceTheme,
	/** "system" follows each device */
	scheme: AppearanceScheme,
	density: AppearanceDensity,
})
export type WorkspaceAppearance = typeof WorkspaceAppearance.Type

/** One person's picks on one device; "workspace" keeps the workspace's. */
export const PersonalAppearance = /* @__PURE__ */ Schema.Struct({
	scheme: Schema.Literals(["workspace", "system", "light", "dark"]),
	density: Schema.Literals(["workspace", "comfortable", "compact"]),
})
export type PersonalAppearance = typeof PersonalAppearance.Type

export const defaultAppearance: WorkspaceAppearance = { theme: "default", scheme: "system", density: "comfortable" }
export const defaultPersonal: PersonalAppearance = { scheme: "workspace", density: "workspace" }

/** What one screen shows: the workspace's look with the person's picks over it. */
export interface ResolvedAppearance {
	readonly theme: AppearanceTheme
	readonly scheme: AppearanceScheme
	readonly density: AppearanceDensity
}

export const resolveAppearance = (workspace: WorkspaceAppearance, personal: PersonalAppearance = defaultPersonal): ResolvedAppearance => ({
	theme: workspace.theme,
	scheme: personal.scheme === "workspace" ? workspace.scheme : personal.scheme,
	density: personal.density === "workspace" ? workspace.density : personal.density,
})

/** Each theme's name and a few words on it, in the order a picker lists them. */
export const appearanceThemes: ReadonlyArray<{ readonly value: AppearanceTheme; readonly label: string; readonly description: string }> = [
	{ value: "default", label: "Default", description: "Plain and neutral." },
	{ value: "roomy", label: "Roomy", description: "More air, rounder." },
	{ value: "dense", label: "Dense", description: "Less air, more rows." },
	{ value: "paper", label: "Paper", description: "Warm, for reading and writing." },
	{ value: "slate", label: "Slate", description: "Cool, for dense lists." },
	{ value: "parchment", label: "Parchment", description: "Soft, with a serif." },
	{ value: "sunburst", label: "Sunburst", description: "Bright and bold." },
	{ value: "glass", label: "Glass", description: "Translucent panels." },
	{ value: "midnight", label: "Midnight", description: "Dark and quiet." },
	{ value: "ink", label: "Ink", description: "High contrast." },
	{ value: "carbon", label: "Carbon", description: "Neutral, for builders." },
]

export const schemeChoices: ReadonlyArray<{ readonly value: AppearanceScheme; readonly label: string }> = [
	{ value: "system", label: "System" },
	{ value: "light", label: "Light" },
	{ value: "dark", label: "Dark" },
]

export const densityChoices: ReadonlyArray<{ readonly value: AppearanceDensity; readonly label: string }> = [
	{ value: "comfortable", label: "Comfortable" },
	{ value: "compact", label: "Compact" },
]
