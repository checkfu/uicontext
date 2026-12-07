import * as stylex from "@stylexjs/stylex"
import { color } from "../../src/tokens.stylex.ts"

// The docs site's own vars and markers.

/** Reading text: a step softer than the foreground, for paragraphs and lists. */
export const tone = stylex.defineVars({ text: `color-mix(in srgb, ${color.fg} 80%, ${color.panel})` })

/** The code blocks' syntax colors, light and dark. */
export const syntax = stylex.defineVars({
	keyword: "light-dark(#7c3aed, #c4b5fd)",
	string: "light-dark(#15803d, #86efac)",
	number: "light-dark(#c2410c, #fdba74)",
	type: "light-dark(#0e7490, #67e8f9)",
	function: "light-dark(#1d4ed8, #93c5fd)",
	property: "light-dark(#27272a, #e4e4e7)",
	comment: "light-dark(#6b6b74, #8f8f99)",
	punctuation: "light-dark(#71717a, #a1a1aa)",
})

/** An example's stage, so a picture of an overlay can step aside while the real one is open on it. */
export const stageMarker = stylex.defineMarker()

/** A catalog card: its screenshot and arrow answer a hover anywhere on it. */
export const catalogCard = stylex.defineMarker()
