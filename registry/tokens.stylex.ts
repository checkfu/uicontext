// SPDX-License-Identifier: MIT
import * as stylex from "@stylexjs/stylex"

export const color = stylex.defineVars({
  foreground: "light-dark(#242424, #efefef)",
  primary: "light-dark(#282828, #ededed)",
  onPrimary: "light-dark(#ffffff, #232323)",
  primaryHover: "light-dark(#424242, #d5d5d5)",
  surface: "light-dark(#ffffff, #252525)",
  surfaceHover: "light-dark(#f1f1f1, #353535)",
  border: "light-dark(#8c8c8c, #777777)",
  focus: "light-dark(#1862aa, #8dc3ff)",
  danger: "light-dark(#9b2534, #ffbdc5)",
  dangerSurface: "light-dark(#ffeff1, #4c1e25)",
  dangerHover: "light-dark(#ffe1e6, #602730)",
})

export const radius = stylex.defineVars({ control: "0.5rem" })

export const motion = stylex.defineVars({
  fast: {
    default: "120ms",
    "@media (prefers-reduced-motion: reduce)": "0ms",
  },
})
