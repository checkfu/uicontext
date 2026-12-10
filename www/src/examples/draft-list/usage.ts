import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type Draft, draftHeading, draftPreview, DraftList } from "../../../../src/DraftList.ts"

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Discarded: { id: Schema.String } })

// the list lives in your Model or service; closing a form with words in it runs `changeDrafts` with Keep
export const Drafts = (h: Html.H<typeof Message.Type>, drafts: ReadonlyArray<Draft>) =>
	DraftList(h, {
		label: "Drafts",
		drafts: drafts.map((d) => ({ id: d.id, heading: draftHeading(d), preview: draftPreview(d) })),
		onOpen: (id) => Message.Opened({ id }),
		onDiscard: (id) => Message.Discarded({ id }),
	})
