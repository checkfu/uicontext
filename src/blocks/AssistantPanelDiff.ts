import { Diff } from "../Diff.ts"
import { assistantPanelWith } from "./AssistantPanel.ts"

// The Assistant Panel with each multi-line change drawn as a diff, for an app that proposes edits to
// text or code. An app that only proposes values or actions uses AssistantPanel and skips the diff view.

export * from "./AssistantPanel.ts"

export const AssistantPanelWithDiff = /* @__PURE__ */ assistantPanelWith((h, change) =>
	Diff(h, { key: change.id, props: { id: change.id, before: change.before, after: change.after, kind: change.kind, context: 1, stale: change.stale } }))
