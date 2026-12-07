import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { Outcome } from "../../../../src/domain/Outcome.ts"
import { type RecordLink, RecordLinks } from "../../../../src/RecordLinks.ts"

const Message = UiSchema.TaggedEnum({
	Attached: { request: Schema.String, url: Schema.String, title: Schema.String },
	Detached: { request: Schema.String, link: Schema.String },
})

// your app stores the links and answers each request through `outcome`
export const IssueLinks = (h: Html.H<typeof Message.Type>, links: ReadonlyArray<RecordLink>, outcome: Outcome | null) =>
	RecordLinks(h, {
		props: { id: "ENG-42", links, can: ["attach", "detach"], outcome },
		onEmit: {
			RequestedAttach: ({ request, url, title }) => Message.Attached({ request, url, title }),
			RequestedDetach: ({ request, link }) => Message.Detached({ request, link }),
			RequestedOpen: () => undefined,
		},
	})
