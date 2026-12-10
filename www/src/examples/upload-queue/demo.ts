import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../src/Button.ts"
import { uploadStatus } from "../../../../src/domain/Upload.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space } from "../../../../src/tokens.stylex.ts"
import { Dropzone } from "../../../../src/upload/Dropzone.ts"
import { UploadQueue } from "../../../../src/upload/UploadQueue.ts"
import { AddUploads, ChangeUpload, ClearDoneUploads, simulatedTransport, uploadsLayer, WatchUploads } from "../../../../src/upload/Uploads.ts"
import { errorScreenshot, fileFromDataUrl, sampleFile } from "../_shared/uploads.ts"
import { only } from "../../../../src/Emit.ts"

export const example = {
	title: "A ticket's attachments",
	description: "The network capture drops at 60% the first time. Retry sends it again; Send waits until every file is up.",
	order: 1,
	uses: "button dropzone",
}

const styles = stylex.create({
	reply: {
		display: "grid",
		gap: space.lg,
		inlineSize: "min(100%, 36rem)",
		padding: space.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.modal,
		backgroundColor: color.panel,
	},
	subject: { margin: 0, fontSize: font.base, fontWeight: 600 },
	body: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	foot: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	status: { margin: 0, color: color.muted, fontSize: font.sm },
})

const Message = UiSchema.TaggedEnum({
	PickedAttachments: { files: Schema.Array(Schema.instanceOf(File)) },
	RequestedAttachmentChange: { id: Schema.String, action: Schema.Literals(["pause", "resume", "cancel", "retry", "remove"]) },
	RequestedClearAttachments: {},
	ClickedSend: {},
})

const TicketReplyNoDeps = Html.component({
	name: "TicketReply",
	model: Schema.Struct({ sent: Schema.Boolean }),
	message: Message,
	queries: { attachments: { query: WatchUploads, args: () => ({}) } },
}).make({
	init: () => ({ sent: false }),
	update: {
		PickedAttachments: ($, { files }) => $.run(AddUploads.make({ files })),
		RequestedAttachmentChange: ($, { id, action }) => $.run(ChangeUpload.make({ id, action })),
		RequestedClearAttachments: ($) => $.run(ClearDoneUploads.make()),
		ClickedSend: ($) => $.evolve({ sent: true }),
	},
	view: (h, model) => {
		const files = AsyncResult.getOrElse(h.queries.attachments, () => [])
		const waiting = files.filter((f) => uploadStatus(f) !== "done").length
		const failed = files.some((f) => uploadStatus(f) === "failed")
		return h.div.attrs(sx(styles.reply)).children(
			h.h3.attrs(sx(styles.subject)).children("Re: Export fails on files over 2 GB"),
			h.p.attrs(sx(styles.body)).children("Thanks, Dana. I've attached the server log and a capture of the failing request so engineering can reproduce it."),
			UploadQueue(h, {
				props: { label: "Attachments", files, pausable: true },
				onEmit: {
					RequestedPause: ({ id }) => Message.RequestedAttachmentChange({ id, action: "pause" }),
					RequestedResume: ({ id }) => Message.RequestedAttachmentChange({ id, action: "resume" }),
					RequestedCancel: ({ id }) => Message.RequestedAttachmentChange({ id, action: "cancel" }),
					RequestedRetry: ({ id }) => Message.RequestedAttachmentChange({ id, action: "retry" }),
					RequestedRemove: ({ id }) => Message.RequestedAttachmentChange({ id, action: "remove" }),
					RequestedClearDone: () => Message.RequestedClearAttachments(),
				},
			}),
			Dropzone(h, {
				props: { label: "Attach files", size: "sm", accept: { maxSize: 25 * 1024 * 1024 } },
				onEmit: only({ RequestedPick: ({ files }) => Message.PickedAttachments({ files }) }),
			}),
			h.div.attrs(sx(styles.foot)).children(
				h.p.attrs({ role: "status", ...sx(styles.status) }).children(
					model.sent ? "Reply sent." : failed ? "Retry or remove the failed file to send." : waiting > 0 ? "Sending waits for the uploads." : "",
				),
				Button(h, { tone: "primary" }).disabled(model.sent || waiting > 0).on("click", Message.ClickedSend()).children("Send reply"),
			),
		)
	},
})

const log = sampleFile("export-worker-2026-12-01.log", 420_000, "text/plain")
const capture = sampleFile("export-request.har", 6_300_000, "application/json")
const screenshot = fileFromDataUrl(errorScreenshot, "Export error.svg")

// the capture drops partway the first time it's sent, then goes through
export const TicketReply = TicketReplyNoDeps.pipe(Component.provide(uploadsLayer(
	simulatedTransport({
		bytesPerSecond: 1_200_000,
		fail: (file, attempt) => (file === capture && attempt === 1 ? { at: 0.6, reason: "The connection dropped. Try again." } : undefined),
	}),
	{
		idPrefix: "attachment",
		initial: [
			{ id: "attachment-log", name: log.name, size: log.size, type: log.type, loaded: 0, file: log },
			{ id: "attachment-capture", name: capture.name, size: capture.size, type: capture.type, loaded: 0, file: capture },
			{ id: "attachment-shot", name: screenshot.name, size: screenshot.size, type: screenshot.type, loaded: 0, file: screenshot },
		],
	},
)))
