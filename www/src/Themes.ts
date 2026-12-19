import { Schema } from "effect"
import type { Style } from "../../src/Sx.ts"
import * as themeStyles from "../../src/themes.stylex.ts"
import { themeNames } from "../../src/themeValues.ts"

/** The registry's themes a preview can be shown in; the default follows the page's appearance. */
export const PreviewTheme = Schema.Literals(["default", ...themeNames])
export type PreviewTheme = typeof PreviewTheme.Type

export const previewThemes: Readonly<Record<PreviewTheme, ReadonlyArray<Style>>> = {
	default: [],
	midnight: themeStyles.midnight,
	ink: themeStyles.ink,
	slate: themeStyles.slate,
	paper: themeStyles.paper,
	parchment: themeStyles.parchment,
	carbon: themeStyles.carbon,
	glass: themeStyles.glass,
	sunburst: themeStyles.sunburst,
	roomy: themeStyles.roomy,
	dense: themeStyles.dense,
}

