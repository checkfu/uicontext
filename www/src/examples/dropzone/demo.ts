import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, tracking } from "../../../../src/tokens.stylex.ts"
import { Dropzone } from "../../../../src/upload/Dropzone.ts"
import { UploadQueue } from "../../../../src/upload/UploadQueue.ts"
import { AddUploads, ChangeUpload, ClearDoneUploads, simulatedTransport, uploadsLayer, WatchUploads } from "../../../../src/upload/Uploads.ts"
import { fileFromDataUrl, receiptImage } from "../_shared/uploads.ts"
import { only } from "../../../../src/Emit.ts"

export const example = {
	title: "Attach receipts to an expense",
	description:
		"Drop photos or PDFs anywhere on the page, paste a screenshot, or choose them. Each one uploads with its progress; pause, cancel or remove it. A TIFF or a 40 MB scan is turned away with the reason.",
	order: 1,
	uses: "upload-queue",
}

const styles = stylex.create({
	card: {
		display: "grid",
		gap: space.xl,
		inlineSize: "min(100%, 34rem)",
		padding: space.xl,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.modal,
		backgroundColor: color.panel,
	},
	head: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.lg, flexWrap: "wrap" },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: tracking.title },
	meta: { margin: 0, color: color.muted, fontSize: font.sm },
	amount: { fontSize: font.lg, fontWeight: 600, fontVariantNumeric: "tabular-nums" },
})

const Message = UiSchema.TaggedEnum({
	PickedReceipts: { files: Schema.Array(Schema.instanceOf(File)) },
	RequestedReceiptChange: { id: Schema.String, action: Schema.Literals(["pause", "resume", "cancel", "retry", "remove"]) },
	RequestedClearReceipts: {},
})

const ExpenseReceiptsNoDeps = Html.component({
	name: "ExpenseReceipts",
	model: Schema.Struct({}),
	message: Message,
	queries: { receipts: { query: WatchUploads, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PickedReceipts: ($, { files }) => $.run(AddUploads.make({ files })),
		RequestedReceiptChange: ($, { id, action }) => $.run(ChangeUpload.make({ id, action })),
		RequestedClearReceipts: ($) => $.run(ClearDoneUploads.make()),
	},
	view: (h) => {
		const receipts = AsyncResult.getOrElse(h.queries.receipts, () => [])
		return h.div.attrs(sx(styles.card)).children(
			h.div.attrs(sx(styles.head)).children(
				h.div.children(
					h.h3.attrs(sx(styles.title)).children("Team offsite dinner"),
					h.p.attrs(sx(styles.meta)).children("Harbor Café · November 21"),
				),
				h.span.attrs(sx(styles.amount)).children("$412.80"),
			),
			Dropzone(h, {
				props: {
					label: "Upload receipts",
					accept: { types: ["image/png", "image/jpeg", "image/heic", ".pdf"], typeLabel: "JPG, PNG, HEIC or PDF", typeNoun: "a receipt we can read", maxSize: 10 * 1024 * 1024, maxFiles: 10 },
					count: receipts.length,
					page: true,
				},
				onEmit: only({
					RequestedPick: ({ files }) => Message.PickedReceipts({ files }),
				}),
			}),
			receipts.length > 0 &&
				UploadQueue(h, {
					props: { label: "Receipts", files: receipts, pausable: true },
					onEmit: {
						RequestedPause: ({ id }) => Message.RequestedReceiptChange({ id, action: "pause" }),
						RequestedResume: ({ id }) => Message.RequestedReceiptChange({ id, action: "resume" }),
						RequestedCancel: ({ id }) => Message.RequestedReceiptChange({ id, action: "cancel" }),
						RequestedRetry: ({ id }) => Message.RequestedReceiptChange({ id, action: "retry" }),
						RequestedRemove: ({ id }) => Message.RequestedReceiptChange({ id, action: "remove" }),
						RequestedClearDone: () => Message.RequestedClearReceipts(),
					},
				}),
		)
	},
})

// stands in for your file storage: about 1.5 MB a second
const receipt = fileFromDataUrl(receiptImage, "harbor-cafe-receipt.svg")
export const ExpenseReceipts = ExpenseReceiptsNoDeps.pipe(Component.provide(uploadsLayer(simulatedTransport({ bytesPerSecond: 1_500_000 }), {
	idPrefix: "receipt",
	initial: [{ id: "receipt-0", name: "Harbor Café receipt.jpg", size: 1_840_000, type: "image/svg+xml", loaded: 1_840_000, outcome: { _tag: "Accepted", request: "receipt-0" }, file: receipt }],
})))
