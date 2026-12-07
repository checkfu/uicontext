import * as stylex from "@stylexjs/stylex"
import { color } from "./tokens.stylex.ts"

/**
 * The Gallery's card colors. Set them with `stylex.createTheme(galleryVars, { … })` on an element around the gallery. Unset, each reads the theme's token where it is drawn.
 * @styling
 */
export const galleryVars = stylex.defineVars({
	/** a card's background; `color.overlay` by default */
	cardBackground: "initial",
	/** the box behind a cover, and behind a card's initial when it has none; `color.raised` by default */
	coverBackground: "initial",
})
