import * as stylex from "@stylexjs/stylex"
import { stroke } from "./tokens.stylex.ts"

/**
 * Room for a focus ring inside a box that scrolls or cuts what overflows it, which would cut the
 * ring too: as wide as the ring and its gap, and given back outside, so nothing moves. Put it first.
 * It's apart from Sx, which every piece loads, so a button doesn't carry the tokens it reads.
 *
 *   h.div.attrs(sx(ringRoom, styles.scroller)).children(tabs)
 */
export const ringRoom = stylex.create({
	all: { padding: `calc(${stroke.focus} + ${stroke.focusGap})`, margin: `calc(-1 * (${stroke.focus} + ${stroke.focusGap}))` },
}).all
