import { Schema } from "effect"

// Where an agent's proposed plan stands, with no host: waiting for the person, approved, or sent back
// with a note for a new one.

export const PlanState = /* @__PURE__ */ Schema.Literals(["proposed", "approved", "revised"])
export type PlanState = typeof PlanState.Type
