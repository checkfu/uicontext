// SPDX-License-Identifier: MIT
import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { StyleXStyles } from "@stylexjs/stylex"
import { color, motion, radius } from "./tokens.stylex.ts"

const styles = stylex.create({
  base: {
    boxSizing: "border-box",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.375rem",
    flexShrink: 0,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "transparent",
    borderRadius: radius.control,
    fontFamily: "inherit",
    fontSize: "0.875rem",
    fontWeight: 500,
    lineHeight: 1.25,
    textDecoration: "none",
    cursor: { default: "pointer", ":disabled": "not-allowed" },
    opacity: { default: 1, ":disabled": 0.5 },
    outline: { default: null, ":focus-visible": `2px solid ${color.focus}` },
    outlineOffset: 2,
    transitionProperty: "background-color, color",
    transitionDuration: motion.fast,
  },
  default: {
    minBlockSize: "2rem",
    paddingBlock: "0.25rem",
    paddingInline: "0.625rem",
  },
  sm: {
    minBlockSize: "1.75rem",
    paddingBlock: "0.1875rem",
    paddingInline: "0.625rem",
    fontSize: "0.8125rem",
  },
  icon: { minBlockSize: "2rem", minInlineSize: "2rem", padding: 0 },
  "icon-sm": { minBlockSize: "1.75rem", minInlineSize: "1.75rem", padding: 0 },
  "icon-xs": { minBlockSize: "1.5rem", minInlineSize: "1.5rem", padding: 0 },
})

const variants = stylex.create({
  default: {
    backgroundColor: { default: color.primary, ":hover:not(:disabled)": color.primaryHover },
    color: color.onPrimary,
  },
  outline: {
    backgroundColor: { default: color.surface, ":hover:not(:disabled)": color.surfaceHover },
    borderColor: color.border,
    color: color.foreground,
  },
  ghost: {
    backgroundColor: { default: "transparent", ":hover:not(:disabled)": color.surfaceHover },
    color: color.foreground,
  },
  destructive: {
    backgroundColor: { default: color.dangerSurface, ":hover:not(:disabled)": color.dangerHover },
    color: color.danger,
  },
})

export interface ButtonOptions {
  readonly variant?: keyof typeof variants
  readonly size?: Exclude<keyof typeof styles, "base">
  readonly style?: StyleXStyles
}

const buttonAttrs = ({ variant = "default", size = "default", style }: ButtonOptions) =>
  stylex.attrs(styles.base, styles[size], variants[variant], style)

/** Add an accessible name when the button only contains an icon. */
export const Button = <M>(
  h: Pick<Html.H<M>, "button">,
  { type = "button", ...options }: ButtonOptions & { readonly type?: "button" | "submit" | "reset" } = {},
) => h.button.attrs({ type, ...buttonAttrs(options) })

/** A native link with the same appearance as Button. */
export const ButtonLink = <M>(h: Pick<Html.H<M>, "a">, href: string, options: ButtonOptions = {}) =>
  h.a.attrs({ href, ...buttonAttrs(options) })
