import * as stylex from "@stylexjs/stylex"
import { color } from "./tokens.stylex.ts"

/**
 * Board's sizes and colors. Set them with `stylex.createTheme(boardVars, { … })` on an element around the board. Unset, each reads the theme's token where it is drawn.
 * @styling
 */
export const boardVars = stylex.defineVars({
	/** a column's width; on a narrow screen a column fills the board and this is ignored */
	columnWidth: "300px",
	/** a column's background; `color.raised` by default */
	columnBackground: "initial",
	/** a card's background; `color.overlay` by default */
	cardBackground: "initial",
})

/** A card's background as drawn, for the attention tint to mix with. @internal */
export const boardCard = stylex.defineVars({ background: color.overlay })
