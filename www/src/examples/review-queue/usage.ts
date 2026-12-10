import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type QueueItem, type QueueView, ReviewQueue } from "../../../../src/ReviewQueue.ts"

const Message = UiSchema.TaggedEnum({ Viewed: { view: Schema.Literals(["review", "created"]) }, Opened: { id: Schema.String } })

// the view and the open pull request are yours; `now` is the time the ages count to
export const Sidebar = (h: Html.H<typeof Message.Type>, items: ReadonlyArray<QueueItem>, view: QueueView, now: string) =>
	ReviewQueue(h, { items, me: "Rosa", view, now, onView: (v) => Message.Viewed({ view: v }), onOpen: (id) => Message.Opened({ id }) })
