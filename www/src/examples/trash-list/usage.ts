import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { TrashList, type TrashEntry } from "../../../../src/TrashList.ts"

const Message = UiSchema.TaggedEnum({ Restored: { id: Schema.String }, Opened: { id: Schema.String } })

// deleted records keep their `at`; `keepDays: null` turns the same list into an archive
export const Deleted = (h: Html.H<typeof Message.Type>, entries: ReadonlyArray<TrashEntry>, now: string) =>
	TrashList(h, { label: "Deleted", entries, now, onRestore: (id) => Message.Restored({ id }) })

export const Archived = (h: Html.H<typeof Message.Type>, entries: ReadonlyArray<TrashEntry>, now: string) =>
	TrashList(h, { label: "Archived", entries, now, keepDays: null, restoreLabel: "Unarchive", onRestore: (id) => Message.Restored({ id }), onOpen: (id) => Message.Opened({ id }) })
