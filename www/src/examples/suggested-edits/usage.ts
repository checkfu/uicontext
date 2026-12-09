import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type Block } from "../../../../src/Blocks.ts"
import { alignBlocks, blockChanges } from "../../../../src/domain/BlockChanges.ts"
import { SuggestedEdits } from "../../../../src/SuggestedEdits.ts"

const Message = UiSchema.TaggedEnum({
	AcceptedChange: { index: Schema.Number, force: Schema.Boolean },
	RejectedChange: { index: Schema.Number },
	SettledAll: { how: Schema.String },
})

// line the model's body up with the page, then list its changes; your app keeps each decision and
// takes an accepted change into the page with applyBlockChange
export const ReviewEdits = (h: Html.H<typeof Message.Type>, page: ReadonlyArray<Block>, proposed: ReadonlyArray<Block>) =>
	SuggestedEdits(h, {
		props: {
			id: "edits",
			by: { id: "scribe", name: "Scribe", kind: "agent" },
			summary: "Tightened the wording.",
			changes: blockChanges(page, alignBlocks(page, proposed)).map((change) => ({ change, decision: "pending" })),
		},
		onEmit: {
			RequestedAccept: ({ index, force }) => Message.AcceptedChange({ index, force }),
			RequestedReject: ({ index }) => Message.RejectedChange({ index }),
			RequestedSettle: ({ how }) => Message.SettledAll({ how }),
		},
	})
