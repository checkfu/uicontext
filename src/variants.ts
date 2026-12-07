import { Schema } from "effect"

// One variant vocabulary for every component, on every host: the same names and values everywhere.

/** How big: control height, padding and type step. */
export const Size = Schema.Literals(["sm", "md", "lg"])
export type Size = typeof Size.Type

/** What it means: the color role it takes. */
export const Tone = Schema.Literals(["neutral", "accent", "danger", "warning", "success", "info"])
export type Tone = typeof Tone.Type

/** How loud: filled, tinted, outlined, or bare. */
export const Emphasis = Schema.Literals(["solid", "soft", "outline", "ghost"])
export type Emphasis = typeof Emphasis.Type
