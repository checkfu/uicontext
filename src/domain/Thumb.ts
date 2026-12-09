import { Schema } from "effect"

// A thumb on something the AI made: helpful or not. A thumb is the person's own, can be changed or
// taken back, and never changes what the AI did; it only tells the people tuning the AI what helped.

export const Thumb = /* @__PURE__ */ Schema.Literals(["up", "down"])
export type Thumb = typeof Thumb.Type

/** The thumb after pressing one: pressing the one given takes it back. */
export const pressThumb = (current: Thumb | null | undefined, pressed: Thumb): Thumb | null => (current === pressed ? null : pressed)
