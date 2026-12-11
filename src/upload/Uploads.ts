import { Command, Query } from "effect/ui"
import { Cause, Clock, Context, Duration, Effect, Fiber, Layer, Queue, Schema, Stream, SubscriptionRef } from "effect"
import { type UploadItem, UploadItem as UploadItemSchema } from "../domain/Upload.ts"

// Uploads: the transfer behind an Upload Queue, as a service, so pages never touch the network.
// It keeps every file's place in line, sends a few at a time, reports bytes sent and the rate, and
// pauses, resumes, cancels, retries and removes on request. What actually moves the bytes is a
// `Transport`: `xhrTransport` posts each file to a URL with real progress; `simulatedTransport`
// stands in for a server in demos and tests. Write your own for chunked or resumable protocols:
// `send` streams the bytes sent so far, starting from `from`, and fails with the sentence to show.
//
//   const UploadsLive = uploadsLayer(xhrTransport({ url: "/api/files" }))
//   export const Page = PageNoDeps.pipe(Component.provide(UploadsLive))
//
// A page reads the list with the `WatchUploads` query, hands new files over with `AddUploads`, and
// turns the queue's requests into `ChangeUpload`.

/** Why a transfer stopped: the sentence the queue shows under the file. */
export class UploadFailed extends Schema.TaggedError<UploadFailed>()("UploadFailed", { reason: Schema.String }) {}

export interface Transport {
	/** sends `file` from byte `from`, emitting the bytes sent so far; interrupting it stops the transfer */
	readonly send: (file: File, from: number) => Stream.Stream<number, UploadFailed>
	/** a stopped transfer can go on from where it stopped, so the queue offers Pause */
	readonly resumable: boolean
}

export type UploadAction = "pause" | "resume" | "cancel" | "retry" | "remove"

export class Uploads extends Context.Service<Uploads, {
	/** every file, in the order added, live */
	readonly items: Stream.Stream<ReadonlyArray<UploadItem>>
	/**
	 * adds files to the end of the line, and gives their ids: `ids` when given, one per file (a
	 * composer's own file ids), else new ones. A file added under an id already on the list starts over.
	 */
	readonly add: (files: ReadonlyArray<File>, ids?: ReadonlyArray<string>) => Effect.Effect<ReadonlyArray<string>>
	readonly change: (id: string, action: UploadAction) => Effect.Effect<void>
	/** takes every finished file off the list */
	readonly clearDone: Effect.Effect<void>
	readonly resumable: boolean
}>()("uicontext/Uploads") {}

export interface UploadsOptions {
	/** how many files go at once; 3 by default */
	readonly concurrency?: number | undefined
	/** files already on the list when the page opens: earlier uploads, or a failed one to retry */
	readonly initial?: ReadonlyArray<UploadItem> | undefined
	/** the prefix of the ids new files get; "upload" by default */
	readonly idPrefix?: string | undefined
}

/** The upload service over `transport`, with Pause offered when the transport can resume. */
export const makeUploads = (transport: Transport, options: UploadsOptions = {}) =>
	Effect.gen(function* () {
		const scope = yield* Effect.scope
		const state = yield* SubscriptionRef.make<ReadonlyArray<UploadItem>>(options.initial ?? [])
		const running = new Map<string, Fiber.Fiber<void>>()
		const concurrency = Math.max(1, options.concurrency ?? 3)
		let next = 0

		const patch = (id: string, f: (item: UploadItem) => UploadItem) =>
			SubscriptionRef.update(state, (items) => items.map((item) => (item.id === id ? f(item) : item)))
		const find = (id: string) => Effect.map(SubscriptionRef.get(state), (items) => items.find((item) => item.id === id))

		/** starts queued files while there's room */
		const pump: Effect.Effect<void> = Effect.gen(function* () {
			const items = yield* SubscriptionRef.get(state)
			const room = concurrency - running.size
			if (room <= 0) return
			const waiting = items.filter((item) => item.outcome === undefined && item.paused !== true && !running.has(item.id) && item.file !== undefined)
			for (const item of waiting.slice(0, room)) yield* start(item)
		})

		const start = (item: UploadItem): Effect.Effect<void> =>
			Effect.gen(function* () {
				const file = item.file
				if (file === undefined) return
				const request = item.id
				yield* patch(item.id, (i) => ({ ...i, outcome: { _tag: "Pending", request }, paused: false, rate: undefined }))
				let lastAt = yield* Clock.currentTimeMillis
				let lastLoaded = item.loaded ?? 0
				let rate: number | undefined
				const transfer = transport.send(file, item.loaded ?? 0).pipe(
					Stream.runForEach((loaded) =>
						Effect.gen(function* () {
							const now = yield* Clock.currentTimeMillis
							const elapsed = (now - lastAt) / 1000
							// smoothed, so the time left doesn't jump with every packet
							if (elapsed >= 0.25) {
								const sample = (loaded - lastLoaded) / elapsed
								rate = rate === undefined ? sample : rate * 0.7 + sample * 0.3
								lastAt = now
								lastLoaded = loaded
							}
							yield* patch(item.id, (i) => ({ ...i, loaded: Math.min(i.size, loaded), rate }))
						})),
					Effect.matchEffect({
						onSuccess: () => patch(item.id, (i) => ({ ...i, loaded: i.size, rate: undefined, outcome: { _tag: "Accepted", request } })),
						onFailure: (error) => patch(item.id, (i) => ({ ...i, rate: undefined, outcome: { _tag: "Refused", request, reason: error.reason } })),
					}),
					Effect.ensuring(Effect.suspend(() => {
						running.delete(item.id)
						return pump
					})),
				)
				running.set(item.id, yield* Effect.forkIn(transfer, scope))
			})

		const stop = (id: string) =>
			Effect.gen(function* () {
				const fiber = running.get(id)
				running.delete(id)
				if (fiber !== undefined) yield* Fiber.interrupt(fiber)
			})

		const change = (id: string, action: UploadAction): Effect.Effect<void> =>
			Effect.gen(function* () {
				const item = yield* find(id)
				if (item === undefined) return
				switch (action) {
					case "pause":
						if (!transport.resumable || item.outcome?._tag === "Accepted" || item.outcome?._tag === "Refused") return
						yield* stop(id)
						yield* patch(id, (i) => ({ ...i, paused: true, rate: undefined }))
						break
					case "resume":
						// back in line, from where it stopped
						yield* patch(id, (i) => {
							const { outcome: _, ...rest } = i
							return { ...rest, paused: false }
						})
						break
					case "retry":
						yield* patch(id, (i) => {
							const { outcome: _, ...rest } = i
							return { ...rest, paused: false, loaded: transport.resumable ? (i.loaded ?? 0) : 0 }
						})
						break
					case "cancel":
					case "remove":
						yield* stop(id)
						yield* SubscriptionRef.update(state, (items) => items.filter((i) => i.id !== id))
						break
				}
				yield* pump
			})

		const add = (files: ReadonlyArray<File>, ids?: ReadonlyArray<string>) =>
			Effect.gen(function* () {
				const prefix = options.idPrefix ?? "upload"
				const added = files.map((file, i): UploadItem => ({ id: ids?.[i] ?? `${prefix}-${++next}`, name: file.name, size: file.size, type: file.type, loaded: 0, file }))
				const taken = new Set(added.map((item) => item.id))
				for (const id of taken) yield* stop(id)
				yield* SubscriptionRef.update(state, (items) => [...items.filter((item) => !taken.has(item.id)), ...added])
				yield* pump
				return added.map((item) => item.id)
			})

		// files on the list from the start that are still waiting go out now
		yield* pump
		yield* Effect.addFinalizer(() => Effect.forEach([...running.values()], Fiber.interrupt, { discard: true }))

		return Uploads.of({
			items: SubscriptionRef.changes(state),
			add,
			change,
			clearDone: SubscriptionRef.update(state, (items) => items.filter((i) => i.outcome?._tag !== "Accepted")),
			resumable: transport.resumable,
		})
	})

/** The live list of files, for an Upload Queue's `files`. */
export class WatchUploads extends Query.StreamService<WatchUploads>()("upload/WatchUploads", {
	success: Schema.Array(UploadItemSchema),
}) {
	static readonly layer = this.toLayer(Uploads.useSync((uploads) => () => uploads.items))
}

/** Hands files to the uploads service, from a Dropzone's or a File Field's `Picked`. */
export class AddUploads extends Command.Service<AddUploads>()("upload/AddUploads", {
	args: { files: Schema.Array(Schema.instanceOf(File)), ids: Schema.optional(Schema.Array(Schema.String)) },
}) {
	static readonly layer = this.toLayer(Uploads.useSync((uploads) => ({ files, ids }) => uploads.add(files, ids)))
}

/** Pauses, resumes, cancels, retries or removes one file, from an Upload Queue's requests. */
export class ChangeUpload extends Command.Service<ChangeUpload>()("upload/ChangeUpload", {
	args: { id: Schema.String, action: Schema.Literals(["pause", "resume", "cancel", "retry", "remove"]) },
}) {
	static readonly layer = this.toLayer(Uploads.useSync((uploads) => ({ id, action }) => uploads.change(id, action)))
}

/** Takes the finished files off the list. */
export class ClearDoneUploads extends Command.Service<ClearDoneUploads>()("upload/ClearDoneUploads", {}) {
	static readonly layer = this.toLayer(Uploads.useSync((uploads) => () => uploads.clearDone))
}

/** Everything a page needs to upload over `transport`: the service, its query and its Commands. */
export const uploadsLayer = (transport: Transport, options: UploadsOptions = {}) =>
	Layer.mergeAll(WatchUploads.layer, AddUploads.layer, ChangeUpload.layer, ClearDoneUploads.layer).pipe(
		Layer.provideMerge(Layer.effect(Uploads, makeUploads(transport, options))),
	)

/**
 * A stand-in server: bytes arrive at `bytesPerSecond` in small steps. `fail` decides which files
 * fail, where (`at`, a fraction of the file) and why, given the file and which attempt this is (1
 * until it has failed once; pausing and resuming doesn't count); return undefined to let it
 * through. Resumable, so the queue offers Pause.
 */
export const simulatedTransport = (options: {
	readonly bytesPerSecond?: number | undefined
	readonly fail?: (file: File, attempt: number) => { readonly at: number; readonly reason: string } | undefined
	/** how often progress arrives; 120 ms by default */
	readonly tick?: Duration.Input | undefined
} = {}): Transport => {
	const failures = new WeakMap<File, number>()
	const tick = Duration.toMillis(options.tick ?? "120 millis")
	return {
		resumable: true,
		send: (file, from) => {
			const failure = options.fail?.(file, (failures.get(file) ?? 0) + 1)
			const perTick = Math.max(1, ((options.bytesPerSecond ?? 2_000_000) * tick) / 1000)
			return Stream.unfold(from, (sent) => {
				if (sent >= file.size && file.size > 0) return Effect.succeed(undefined)
				if (file.size === 0) return sent > 0 ? Effect.succeed(undefined) : Effect.succeed([0, 1] as const)
				const step = Math.min(file.size, sent + perTick)
				if (failure !== undefined && step >= failure.at * file.size) {
					failures.set(file, (failures.get(file) ?? 0) + 1)
					return Effect.fail(new UploadFailed({ reason: failure.reason }))
				}
				return Effect.sleep(Duration.millis(tick)).pipe(Effect.as([step, step] as const))
			})
		},
	}
}

/**
 * Posts each file to `url` as multipart form data under `field` ("file" by default), with the
 * browser's own upload progress. A response outside 200–299 fails with `reasonOf(status, body)`.
 * Not resumable: Pause isn't offered, and Retry starts the file over.
 */
export const xhrTransport = (options: {
	readonly url: string
	readonly field?: string | undefined
	readonly method?: "POST" | "PUT" | undefined
	readonly headers?: Readonly<Record<string, string>> | undefined
	readonly reasonOf?: ((status: number, body: string) => string) | undefined
}): Transport => ({
	resumable: false,
	send: (file) =>
		Stream.callback<number, UploadFailed>((queue) =>
			Effect.acquireRelease(
				Effect.sync(() => {
					const request = new XMLHttpRequest()
					request.open(options.method ?? "POST", options.url)
					for (const [name, value] of Object.entries(options.headers ?? {})) request.setRequestHeader(name, value)
					request.upload.addEventListener("progress", (event) => {
						Queue.offerUnsafe(queue, event.loaded)
					})
					request.addEventListener("load", () => {
						if (request.status >= 200 && request.status < 300) {
							Queue.offerUnsafe(queue, file.size)
							Queue.endUnsafe(queue)
						} else {
							const reason = options.reasonOf?.(request.status, request.responseText) ??
								(request.status === 413 ? `${file.name} is too large for the server.` : `The server turned ${file.name} away (${request.status}). Try again.`)
							Queue.failCauseUnsafe(queue, Cause.fail(new UploadFailed({ reason })))
						}
					})
					request.addEventListener("error", () => {
						Queue.failCauseUnsafe(queue, Cause.fail(new UploadFailed({ reason: "The connection dropped. Try again." })))
					})
					const body = new FormData()
					body.append(options.field ?? "file", file, file.name)
					request.send(body)
					return request
				}),
				(request) => Effect.sync(() => {
					if (request.readyState !== XMLHttpRequest.DONE) request.abort()
				}),
			),
		),
})
