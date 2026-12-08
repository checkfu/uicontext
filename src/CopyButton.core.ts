import { Command, Component, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// A button that puts text on the clipboard and says so for a moment, with no view: the browser draws
// it in src/CopyButton.ts and a phone in src/native/CopyButton.ts. Each host brings its clipboard.

export const CopyButtonMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedCopy: {},
	CompletedCopy: { attempt: Schema.Number, copied: Schema.Boolean },
	CompletedFeedbackDelay: { attempt: Schema.Number },
})

/** Writes the text; a host supplies it with `clipboardLayer`. */
export class WriteClipboard extends Command.Service<WriteClipboard>()("uicontext/WriteClipboard", {
	args: { value: Schema.String, attempt: Schema.Number },
	success: CopyButtonMessage,
	mode: "switch",
}) {}

/**
 * The clipboard a copy button writes to, from a function that writes text: the browser's
 * `navigator.clipboard.writeText`, or a phone's clipboard module. A rejection shows the button's
 * "Couldn't copy" line.
 */
export const clipboardLayer = (write: (text: string) => Promise<unknown>) =>
	WriteClipboard.toLayer(({ value, attempt }) =>
		Effect.tryPromise({ try: () => write(value), catch: () => "ClipboardUnavailable" as const }).pipe(
			Effect.match({
				onSuccess: () => CopyButtonMessage.CompletedCopy({ attempt, copied: true }),
				onFailure: () => CopyButtonMessage.CompletedCopy({ attempt, copied: false }),
			}),
		))

const WaitForFeedback = /* @__PURE__ */ Command.make(
	"uicontext/WaitForCopyFeedback",
	{ args: { attempt: Schema.Number }, mode: "switch" },
	({ attempt }) => Effect.sleep(1600).pipe(Effect.as(CopyButtonMessage.CompletedFeedbackDelay({ attempt }))),
)

export const CopyButtonProps = /* @__PURE__ */ Schema.Struct({
	/** The text that goes on the clipboard. */
	value: Schema.String,
	/** The button's visible text, such as "Copy". */
	label: Schema.String,
	/** A fuller name for assistive technology when several copy buttons share a label: "Copy API key". */
	accessibleName: Schema.optionalKey(Schema.String),
	/** "ghost" for a quiet button among other facts, such as a turn's footer; "outline" by default */
	emphasis: Schema.optionalKey(Schema.Literals(["outline", "ghost"])),
})

const CopyButtonDefinition = /* @__PURE__ */ Component.define({
	name: "CopyButton",
	props: CopyButtonProps,
	model: Schema.Struct({ attempt: Schema.Number, feedback: Schema.Literals(["idle", "copied", "failed"]) }),
	message: CopyButtonMessage,
	reads: { locale: localeSource, theme: themeSource },
	restore: false,
})

/**
 * Copies on a press, says "Copied" for a moment, or says it couldn't. Only the latest press counts,
 * so a quick second press restarts the moment. Hosts finish it with `Html.component(CopyButtonLogic)`
 * or `Native.component(CopyButtonLogic)`, and provide a `clipboardLayer`.
 */
export const CopyButtonLogic = /* @__PURE__ */ CopyButtonDefinition.logic({
	init: () => ({ attempt: 0, feedback: "idle" as const }),
	update: ($, message) =>
		CopyButtonMessage.match(message, {
			ClickedCopy: () => {
				const attempt = $.model.attempt + 1
				return $.evolve({ attempt, feedback: "idle" }).run(WriteClipboard.make({ value: $.props.value, attempt }))
			},
			CompletedCopy: ({ attempt, copied }) =>
				attempt !== $.model.attempt ? $.model
					: copied ? $.evolve({ feedback: "copied" }).run(WaitForFeedback.make({ attempt }))
						: $.evolve({ feedback: "failed" }),
			CompletedFeedbackDelay: ({ attempt }) => attempt === $.model.attempt ? $.evolve({ feedback: "idle" }) : $.model,
		}),
})
