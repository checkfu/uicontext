import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { aiInputsWith, sampleVoiceNotes } from "../../../../src/AiInputs.ts"
import type { AiInput } from "../../../../src/domain/AiInput.ts"
import { sx } from "../../../../src/Sx.ts"

// four held (so Attach is full), a long unbroken name and a long note, in a column as narrow as a phone's
const styles = stylex.create({ column: { inlineSize: 300 } })

const Message = UiSchema.TaggedEnum({ Detached: { id: Schema.String } })
const Inputs = aiInputsWith(sampleVoiceNotes())

const pixel = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'%3E%3Crect width='4' height='3' fill='%23c0583c'/%3E%3C/svg%3E"
const held: ReadonlyArray<AiInput> = [
	{ id: "a", name: "Screenshot 2026-12-09 at 14.32.07 checkout-error-expired-card-modal.png", type: "image/png", kind: "image", size: 4_800_000, uri: pixel },
	{ id: "b", name: "Quarterly-customer-feedback-export-final-v12.pdf", type: "application/pdf", kind: "document", size: 9_900_000, uri: "" },
	{ id: "c", name: "Voice note 14.33.webm", type: "audio/webm", kind: "audio", size: 2_400_000, uri: "", seconds: 287 },
	{ id: "d", name: "IMG_2047.jpg", type: "image/jpeg", kind: "image", size: 320_000, uri: pixel },
]

export const AiInputsWorstCase = (h: Html.H<typeof Message.Type>) =>
	h.div.attrs(sx(styles.column)).children(Inputs(h, { key: "full", props: { inputs: held }, onEmit: { Added: () => undefined, Removed: ({ id }) => Message.Detached({ id }) } }))

export const example = { title: "Worst case" }
