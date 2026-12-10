import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { SaveConflict } from "../../../../src/SaveConflict.ts"
import { sx } from "../../../../src/Sx.ts"

// a long name with no spaces and no time, in a column as narrow as a phone's
const styles = stylex.create({ column: { inlineSize: 300 } })

const Message = UiSchema.TaggedEnum({ KeptMine: {}, TookTheirs: {} })

export const SaveConflictWorstCase = (h: Html.H<typeof Message.Type>) =>
	h.div.attrs(sx(styles.column)).children(SaveConflict(h, {
		who: "Maximiliana-Bartholomea_Featherstonehaugh-Cholmondeley",
		onKeepMine: Message.KeptMine(),
		onTakeTheirs: Message.TookTheirs(),
	}))

export const example = { title: "Worst case" }
