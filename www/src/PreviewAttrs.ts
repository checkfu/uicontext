import * as stylex from "@stylexjs/stylex"
import { safeArea } from "../../src/safeArea.stylex.ts"
import { sx } from "../../src/Sx.ts"

// The preview bundles load before hydration. Hydration removes the server-only attribute
// after adopting the preview nodes, so early clicks and typing cannot be lost.
export const prerenderedPreviewAttrs = { inert: import.meta.env.SSR ? "" : undefined }

// An app shown in a box on the page isn't at the screen's edges, so it leaves no room for a notch
// (AppShell's `insetFree`, without loading the shell with every page).
export const insetFree = stylex.createTheme(safeArea, { top: "0px", right: "0px", bottom: "0px", left: "0px" })

/** The class of a box that shows an app, with the theme that zeroes the app's safe-area insets. */
export const insetFreeClass = (base: string) => `${base} ${sx(insetFree).class ?? ""}`.trim()
