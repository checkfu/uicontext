// The device captures: what they are and what they are called, for the site and for the scripts
// that make them (scripts/device-captures).
import { repository } from "./pages.ts"

/** The link scheme that opens the capture app at a template: `uicapture://email`. */
export const scheme = "uicapture"
export const bundleId = "com.uicontext.captures"

export type Os = "ios" | "android"
export type Scheme = "light" | "dark"

/** A capture's file name, the same in the release and on the site. */
export const shotName = (template: string, os: Os, look: Scheme) => `${template}-${os}-${look}.webp`

/** Where the published captures are served from: the release the workflow keeps up to date. */
export const shotsBase = `${repository}/releases/download/device-captures`

/** Whether the release holds captures yet: the Real device view shows only once it does. */
export const shotsReady = true
