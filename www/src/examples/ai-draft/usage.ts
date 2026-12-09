import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { AiDraft, type AiDraftStatus } from "../../../../src/AiDraft.ts"

const Message = UiSchema.TaggedEnum({
	Confirmed: { destination: Schema.String, text: Schema.String },
	Discarded: {},
	Stopped: {},
	Closed: {},
	Rated: { rating: Schema.NullOr(Schema.Literals(["up", "down"])) },
})

// your app runs the model and owns the page: pass the run's status and text, and change the page only
// on a confirm. Pass `rating` to show a thumb up and down once it's written
export const SpecDraft = (h: Html.H<typeof Message.Type>, run: { readonly id: string; readonly status: AiDraftStatus; readonly text: string; readonly rating: "up" | "down" | null }) =>
	AiDraft(h, {
		key: run.id,
		props: {
			...run,
			title: "Draft a spec",
			source: "From ENG-12",
			destinations: [{ id: "comment", label: "Post as a comment" }, { id: "description", label: "Replace the description" }],
		},
		onEmit: {
			RequestedConfirm: ({ destination, text }) => Message.Confirmed({ destination, text }),
			RequestedDiscard: () => Message.Discarded(),
			RequestedStop: () => Message.Stopped(),
			RequestedClose: () => Message.Closed(),
			RequestedRate: ({ rating }) => Message.Rated({ rating }),
		},
	})
