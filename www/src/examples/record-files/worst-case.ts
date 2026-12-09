import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { refused } from "../../../../src/domain/Outcome.ts"
import { type RecordFile, RecordFiles } from "../../../../src/RecordFiles.ts"
import { sx } from "../../../../src/Sx.ts"

// long unbroken names, a long recording, a file with no picture yet, in a column as narrow as a phone's
const styles = stylex.create({ column: { inlineSize: 300 } })

const picture = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'%3E%3Crect width='4' height='3' fill='%23c0583c'/%3E%3C/svg%3E"
const files: ReadonlyArray<RecordFile> = [
	{ id: "a", name: "Screenshot 2026-12-09 at 14.32.07 checkout-error-expired-card-modal.png", type: "image/png", size: 4_800_000, uri: picture },
	{ id: "b", name: "Quarterly-customer-feedback-export-final-v12-approved-by-legal.xlsx", type: "", size: 24_900_000, uri: "" },
	{ id: "c", name: "Voice note 14.33.webm", type: "audio/webm", size: 2_400_000, uri: "", seconds: 3_587 },
	{ id: "d", name: "IMG_2047.heic", type: "image/heic", size: 0, uri: "" },
]

export const RecordFilesWorstCase = (h: Html.H<never>) =>
	h.div.attrs(sx(styles.column)).children(RecordFiles(h, {
		key: "worst",
		props: { id: "ENG-42", files, can: ["add", "remove"], outcome: refused("x", "Storage is full for this workspace.") },
		onEmit: { RequestedAdd: () => undefined, RequestedRemove: () => undefined },
	}))

export const example = { title: "Worst case" }
