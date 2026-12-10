import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { acceptsSave, inConflict, SaveConflict, type SaveState } from "../../../../src/SaveConflict.ts"

const Message = UiSchema.TaggedEnum({ KeptMine: {}, TookTheirs: {} })

// above the editor: keep `SaveState` in the Model, run `stepSave` on each edit, pause and answer
export const Conflict = (h: Html.H<typeof Message.Type>, save: SaveState, doc: { readonly version: number; readonly savedBy: string }) =>
	inConflict(save, doc.version) && SaveConflict(h, { who: doc.savedBy, onKeepMine: Message.KeptMine(), onTakeTheirs: Message.TookTheirs() })

// in the store: refuse a save that started from an older version than the one it holds
export const canSave = (stored: { readonly version: number }, base: number | undefined) => acceptsSave(stored.version, base)
