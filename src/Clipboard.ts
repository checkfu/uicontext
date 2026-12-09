import { Command } from "effect/ui"
import { Context, Effect, Layer, Schema } from "effect"

// The clipboard copy actions write to, with no view. Nothing needs wiring: the browser's is the
// default, and Native pieces that copy provide the phone's (./native/Clipboard.ts). An app or a
// test swaps it with `clipboardLayer`.

export interface ClipboardShape {
	/** Puts text on the clipboard; fails when the platform refuses. */
	readonly write: (text: string) => Effect.Effect<void, ClipboardUnavailable>
}

export class ClipboardUnavailable extends Schema.TaggedError<ClipboardUnavailable>()("ClipboardUnavailable", { cause: Schema.Unknown }) {}

const writeWith = (write: (text: string) => Promise<unknown> | unknown): ClipboardShape => ({
	write: (text) => Effect.tryPromise({ try: async () => { await write(text) }, catch: (cause) => new ClipboardUnavailable({ cause }) }),
})

/** The browser's clipboard, which wants a press or key still being handled. */
export const browserClipboard: ClipboardShape = /* @__PURE__ */ writeWith((text) => {
	if (typeof navigator === "undefined" || navigator.clipboard === undefined) throw new Error("No clipboard")
	return navigator.clipboard.writeText(text)
})

/** The clipboard below: the browser's unless a component above provides another. */
export const Clipboard: Context.Reference<ClipboardShape> = /* @__PURE__ */ Context.Reference<ClipboardShape>("uicontext/Clipboard", {
	defaultValue: () => browserClipboard,
})

/** A clipboard from a function that writes text, such as a test's fake or a clipboard module's. */
export const clipboardLayer = (write: (text: string) => Promise<unknown> | unknown): Layer.Layer<never> =>
	Layer.succeed(Clipboard, writeWith(write)) as Layer.Layer<never>

/** Writes text to the clipboard, succeeding with whether it took. Map it to a message with `Command.map`. */
export const CopyText = /* @__PURE__ */ Command.make(
	"uicontext/CopyText",
	{ args: { text: Schema.String }, mode: "switch" },
	({ text }) =>
		Effect.gen(function* () {
			const clipboard = yield* Clipboard
			return yield* clipboard.write(text)
		}).pipe(Effect.match({ onSuccess: () => true, onFailure: () => false })),
)
