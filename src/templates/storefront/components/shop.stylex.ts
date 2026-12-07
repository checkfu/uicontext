import * as stylex from "@stylexjs/stylex"

/** The gallery's main picture: the zoom lens answers a hover on it. */
export const galleryMarker = stylex.defineMarker()

/** Where the pointer is over the gallery's main picture, as percentages, and how far the lens zooms. @internal */
export const zoomVars = stylex.defineVars({ x: "50%", y: "50%", scale: "1" })
