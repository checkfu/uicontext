import { Command } from "effect/ui"
import { Effect, Schema, Stream } from "effect"
import type { EditorUpload } from "../../../Editor.core.ts"

// Files people add to a page: each goes to the workspace's storage a step at a time, and its card
// shows how far it got. The sample keeps a file where it already is (its local preview, which lasts
// as long as the page is open) and paces the sending as a network would; an app sends it to its own
// storage and answers with that address.

/** A file on its way to storage, by its block. */
export const PageUpload = /* @__PURE__ */ Schema.Struct({
	block: Schema.String,
	name: Schema.String,
	size: Schema.Number,
	type: Schema.String,
	/** where the file can be read from while it uploads */
	preview: Schema.String,
	/** bytes sent so far */
	loaded: Schema.Number,
	/** counts tries: each Retry sends it again from the start */
	attempt: Schema.Number,
	/** why it stopped */
	failed: Schema.optional(Schema.String),
})
export type PageUpload = typeof PageUpload.Type

/** why a file stopped, when the person stopped it or left while it was on its way */
export const CANCELED = "Canceled"
export const STOPPED = "Stopped"

/** A file the editor added: on its way at once. */
export const addUpload = (uploads: ReadonlyArray<PageUpload>, file: Omit<PageUpload, "loaded" | "attempt" | "failed">): ReadonlyArray<PageUpload> => [
	...uploads.filter((u) => u.block !== file.block),
	{ ...file, loaded: 0, attempt: 0 },
]

/** Changes one file's upload; the others stay as they are. */
export const changeUpload = (uploads: ReadonlyArray<PageUpload>, block: string, change: (u: PageUpload) => PageUpload | null): ReadonlyArray<PageUpload> =>
	uploads.flatMap((u) => {
		if (u.block !== block) return [u]
		const next = change(u)
		return next === null ? [] : [next]
	})

/** Retry: from the start, as a new try. */
export const retryUpload = (u: PageUpload): PageUpload => {
	const { failed: _, ...rest } = u
	return { ...rest, loaded: 0, attempt: u.attempt + 1 }
}

/**
 * Canceled: it stops, and stays known as canceled, so undo brings its card back with Retry. Its
 * preview is kept for that Retry.
 */
export const cancelUpload = (u: PageUpload): PageUpload => ({ ...u, failed: CANCELED })

/** What the editor shows on each file's card. */
export const editorUploads = (uploads: ReadonlyArray<PageUpload>): ReadonlyArray<EditorUpload> | undefined =>
	uploads.length === 0 ? undefined : uploads.map((u) => ({ block: u.block, loaded: u.loaded, size: u.size, ...(u.failed === undefined ? {} : { failed: u.failed }) }))

/** One step of sending a file: how far it got, where it's kept, or why it stopped. */
export const SendStep = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Sent", { loaded: Schema.Number }),
	Schema.TaggedStruct("Stored", { href: Schema.String }),
	Schema.TaggedStruct("Failed", { reason: Schema.String }),
])
export type SendStep = typeof SendStep.Type

/** The sample's pace: about 25 MB a second, and never under a second or over six. */
const PER_SECOND = 25 * 1024 * 1024
const STEP_MS = 120

const offline = () => (globalThis as { navigator?: { onLine?: boolean } }).navigator?.onLine === false

/**
 * Sends a file and says how far it got after each step, then where it's kept. Offline, it stops
 * with why. Interrupting the stream stops the sending.
 */
export const sendFile = (upload: Pick<PageUpload, "size" | "preview">): Stream.Stream<SendStep> => {
	const seconds = Math.min(6, Math.max(1, upload.size / PER_SECOND))
	const steps = Math.max(1, Math.round((seconds * 1000) / STEP_MS))
	return Stream.range(1, steps).pipe(
		Stream.mapEffect((step) =>
			Effect.sleep(`${STEP_MS} millis`).pipe(
				Effect.map(() => (offline() || step === steps ? null : ({ _tag: "Sent", loaded: Math.round((upload.size * step) / steps) } as const))),
			)),
		Stream.takeUntil((step) => step === null),
		Stream.map((step): SendStep => step ?? (offline() ? { _tag: "Failed", reason: "You're offline" } : { _tag: "Stored", href: upload.preview })),
	)
}

/**
 * Sends a page's file, step by step. A new send of the same block (Retry) cuts the one going;
 * `Command.interrupt(SendFile, { block })` stops it (Cancel).
 */
export class SendFile extends Command.Service<SendFile>()("doc-workspace/SendFile", {
	args: { block: Schema.String, size: Schema.Number, preview: Schema.String },
	success: SendStep,
	stream: true,
	mode: "switch",
	group: ["block"],
}) {
	/** the sample's storage */
	static readonly layer = this.toLayer(({ size, preview }) => sendFile({ size, preview }))
}
