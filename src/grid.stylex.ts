import * as stylex from "@stylexjs/stylex"
import { color } from "./tokens.stylex.ts"

/**
 * The Data Grid's and the Tree Table's colors. Set them with `stylex.createTheme(gridVars, { … })` on an element around the table.
 * @styling
 */
export const gridVars = stylex.defineVars({
	/** the header row's background */
	headerBackground: color.panel,
	/** the header row's text */
	headerText: color.muted,
	/** the lines between rows and between columns */
	line: color.line,
})
