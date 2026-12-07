import * as stylex from "@stylexjs/stylex"
import { color } from "./tokens.stylex.ts"

/**
 * The Calendar's days. Set them with `stylex.createTheme(calendarVars, { … })` on an element around the calendar. Unset, each reads the theme's token where it is drawn.
 * @styling
 */
export const calendarVars = stylex.defineVars({
	/** a day's height on a wide calendar; a narrow one shows dots and ignores it */
	dayHeight: "112px",
	/** a day's background in the month shown; `color.panel` by default */
	dayBackground: "initial",
	/** the lines between days; `color.line` by default */
	line: "initial",
})
