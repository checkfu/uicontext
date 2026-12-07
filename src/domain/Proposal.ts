import { Schema } from "effect"
import { Glyph } from "./Glyph.ts"

// What an assistant proposes, with no host: a value for a field, or a before and after. Each host
// draws it its own way.

export const SuggestValue = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	glyph: Schema.optional(Glyph),
})
export type SuggestValue = typeof SuggestValue.Type

/** What a change applies to, shown as a link back to it: "Step 3 · Send email". */
export const ChangeTarget = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String })

/** A change the assistant proposes: a before and after, or a value for one field. */
export const ProposedChange = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what it does, as a sentence: "Skip test submissions" */
	title: Schema.String,
	target: ChangeTarget,
	/** proposed: waiting for a person; accepted: applied (Undo takes it back); undone: taken back; dismissed: turned down */
	status: Schema.Literals(["proposed", "accepted", "undone", "dismissed"]),
	change: Schema.Union([
		Schema.TaggedStruct("Diff", { before: Schema.String, after: Schema.String, kind: Schema.optional(Schema.Literals(["code", "text"])) }),
		Schema.TaggedStruct("Suggestion", { field: Schema.String, value: SuggestValue, reason: Schema.optional(Schema.String) }),
	]),
})
export type ProposedChange = typeof ProposedChange.Type
