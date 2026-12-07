import { Schema } from "effect"

// The kinds of step a workflow is made of, for the flow diagram and for any host that lists a
// workflow's steps.

/** What a step is: the trigger, an app's action or search, or one of the product's own tools. */
export const FlowStepKind = /* @__PURE__ */ Schema.Literals([
	"trigger",
	"action",
	"search",
	"filter",
	"paths",
	"loop",
	"delay",
	"formatter",
	"code",
	"approval",
	"ai",
])
export type FlowStepKind = typeof FlowStepKind.Type
