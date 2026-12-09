import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Thumb, Thumbs } from "../../../../src/Thumbs.ts"

const Message = UiSchema.TaggedEnum({ Rated: { id: Schema.String, rating: Schema.NullOr(Thumb) } })

// the page holds the thumb and saves it; a thumb never changes what the AI did
export const RateDraft = (h: Html.H<typeof Message.Type>, id: string, rating: Thumb | null) =>
	Thumbs(h, { rating, label: "Rate this draft", onRate: (next) => Message.Rated({ id, rating: next }) })
