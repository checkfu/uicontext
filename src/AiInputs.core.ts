import { Command, Component, Subscription, UiSchema } from "effect/ui"
import { Effect, Layer, Schema, Stream } from "effect"
import { admit, AI_INPUTS_MAX, AiInput, aiInputAccept, type AiInputProblem, VOICE_NOTE_MAX_SECONDS } from "./domain/AiInput.ts"
import { PickedFile, PickFailure, PickFiles, type SampleFile, sampleFiles } from "./FilePicker.core.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// AI Inputs: the pictures, PDFs and voice notes a person hands the AI with what they write. Choose
// them, drop or paste them (in a browser), or record a voice note; each shows as a chip until the ask
// is sent, and the page holds the list. Files the AI can't take are refused with why
// (src/domain/AiInput.ts says which). The hosts draw it: ./AiInputs.ts and ./native/AiInputs.ts.
//
// Recording goes through `RecordVoiceNote` and `StopVoiceNote`, so the microphone stays out of the
// view. A browser records with its own microphone (`browserVoiceSource`); a phone app gives its
// recorder with `voiceNotesLayer`, and the docs and tests use `sampleVoiceNotes()`.

/** A file handed over, before it's taken: the kind is worked out from its type. */
export const AiInputFile = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	type: Schema.String,
	size: Schema.Number,
	uri: Schema.String,
	seconds: Schema.optional(Schema.Number),
})
export type AiInputFile = typeof AiInputFile.Type

export const VoiceNoteFailure = /* @__PURE__ */ Schema.Literals(["denied", "unavailable", "empty"])
export type VoiceNoteFailure = typeof VoiceNoteFailure.Type
export class VoiceNoteFailed extends Schema.TaggedError<VoiceNoteFailed>()("VoiceNoteFailed", { reason: VoiceNoteFailure }) {}

/** Records until `StopVoiceNote`, or the longest a note may be; answers the note. */
export class RecordVoiceNote extends Command.Service<RecordVoiceNote>()("uicontext/RecordVoiceNote", {
	args: {},
	success: AiInputFile,
	error: VoiceNoteFailed,
	mode: "switch",
}) {}

/** Ends the recording in progress; its note arrives through `RecordVoiceNote`. */
export class StopVoiceNote extends Command.Service<StopVoiceNote>()("uicontext/StopVoiceNote", { args: {} }) {}

/** A recorder: starts, then stops with what it heard (null when nothing was). */
export interface VoiceSource {
	/** "denied" when the person said no to the microphone; throws when there's none */
	readonly start: () => Promise<void | "denied">
	readonly stop: () => Promise<{ readonly uri: string; readonly type: string; readonly size: number; readonly name?: string } | null>
}

/** The two commands over a recorder. A note that runs to the limit stops on its own. */
export const voiceNotesLayer = (source: VoiceSource, limit = VOICE_NOTE_MAX_SECONDS): Layer.Layer<RecordVoiceNote | StopVoiceNote> =>
	Layer.unwrap(Effect.sync(() => {
		let made = 0
		let stop: (() => void) | null = null
		// Stop pressed before the microphone opened: the note ends as soon as it does
		let early = false
		const record = RecordVoiceNote.toLayer(() => Effect.callback<AiInputFile, VoiceNoteFailed>((resume) => {
			let over = false
			const started = Date.now()
			const end = (): void => {
				if (over) return
				over = true
				stop = null
				early = false
				clearTimeout(timer)
				source.stop().then(
					(note) => resume(note === null || note.size < 1
						? Effect.fail(new VoiceNoteFailed({ reason: "empty" }))
						: Effect.succeed({ id: `voice-${++made}`, name: note.name ?? `Voice note ${made}`, type: note.type, size: note.size, uri: note.uri, seconds: Math.round((Date.now() - started) / 1000) })),
					() => resume(Effect.fail(new VoiceNoteFailed({ reason: "empty" }))),
				)
			}
			const timer = setTimeout(end, limit * 1000)
			source.start().then(
				(answer) => {
					if (answer === "denied") {
						over = true
						early = false
						clearTimeout(timer)
						resume(Effect.fail(new VoiceNoteFailed({ reason: "denied" })))
					} else if (early) end()
					else stop = end
				},
				() => {
					over = true
					clearTimeout(timer)
					resume(Effect.fail(new VoiceNoteFailed({ reason: "unavailable" })))
				},
			)
			// leaving the page mid-note lets the microphone go
			return Effect.sync(() => {
				if (over) return
				over = true
				clearTimeout(timer)
				void source.stop().catch(() => undefined)
			})
		}))
		const halt = StopVoiceNote.toLayer(() => Effect.sync(() => {
			if (stop === null) early = true
			else stop()
		}))
		return Layer.mergeAll(record, halt)
	}))

// a quarter second of silence, as a WAV file
const silence = `data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=`

/** A recorder for tests, demos and the docs: each note is short and silent, named in turn. */
export const sampleVoiceNotes = (): Layer.Layer<RecordVoiceNote | StopVoiceNote> => {
	let n = 0
	return voiceNotesLayer({
		start: () => Promise.resolve(),
		stop: () => Promise.resolve({ uri: silence, type: "audio/wav", size: 48_000, name: `Voice note ${++n}.wav` }),
	})
}

/** The sample photo library as the AI sees it: its photos are drawn, but read as the JPEGs they're named. */
export const sampleAiFiles: ReadonlyArray<SampleFile> = sampleFiles.map((f) => (f.type === "image/svg+xml" ? { ...f, type: "image/jpeg" } : f))

// ---- the component ---------------------------------------------------------------------------------

export const AiInputsProps = /* @__PURE__ */ Schema.Struct({
	/** what's held so far: the page's list */
	inputs: Schema.Array(AiInput),
	/** offers a voice note; true by default */
	audio: Schema.optional(Schema.Boolean),
	/** while the ask is on its way */
	disabled: Schema.optional(Schema.Boolean),
})
export type AiInputsProps = typeof AiInputsProps.Type

/** What went wrong last, said under the chips until the next try. */
export const AiInputsTrouble = /* @__PURE__ */ Schema.Struct({
	why: Schema.Literals(["type", "empty", "size", "count", "denied", "unavailable", "silent", "pick"]),
	/** the files it's about */
	names: Schema.Array(Schema.String),
})
export type AiInputsTrouble = typeof AiInputsTrouble.Type

export const AiInputsModel = /* @__PURE__ */ Schema.Struct({
	recording: Schema.Literals(["idle", "recording", "stopping"]),
	/** seconds into the voice note being recorded, counted while it records */
	heard: Schema.Number,
	picking: Schema.Boolean,
	/** files are being dragged over the page */
	over: Schema.Boolean,
	trouble: Schema.NullOr(AiInputsTrouble),
})
export type AiInputsModel = typeof AiInputsModel.Type

export const AiInputsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** chosen, dropped or pasted in a browser */
	Received: { files: Schema.Array(AiInputFile) },
	MovedDrag: { over: Schema.Boolean },
	/** a phone's Add: photos or files */
	PressedPick: { from: Schema.Literals(["photos", "files"]) },
	Picked: { files: Schema.Array(PickedFile) },
	FailedPick: { reason: PickFailure },
	PressedRecord: {},
	PressedStop: {},
	/** a second of recording went by */
	Ticked: {},
	Recorded: { file: AiInputFile },
	FailedRecording: { reason: VoiceNoteFailure },
	PressedRemove: { id: Schema.String },
	PressedDismiss: {},
})
export type AiInputsMessage = typeof AiInputsMessage.Type

export const AiInputsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** taken: the page adds them to its list */
	Added: { inputs: Schema.Array(AiInput) },
	Removed: { id: Schema.String },
})

const AiInputsDefinition = /* @__PURE__ */ Component.define({
	name: "AiInputs",
	props: AiInputsProps,
	model: AiInputsModel,
	message: AiInputsMessage,
	events: AiInputsEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: false,
})

const worst = (refused: ReadonlyArray<{ readonly name: string; readonly problem: AiInputProblem }>): AiInputsTrouble | null => {
	const first = refused[0]
	return first === undefined ? null : { why: first.problem, names: refused.filter((r) => r.problem === first.problem).map((r) => r.name) }
}

/** Whether another file fits. */
export const roomFor = (props: Pick<AiInputsProps, "inputs">) => props.inputs.length < AI_INPUTS_MAX

export const AiInputsLogic = /* @__PURE__ */ AiInputsDefinition.logic({
	init: () => ({ recording: "idle", heard: 0, picking: false, over: false, trouble: null }),
	update: ($, message) => {
		const audio = $.props.audio !== false
		const take = (files: ReadonlyArray<AiInputFile>, also: Partial<AiInputsModel> = {}) => {
			const { taken, refused } = admit(files, $.props.inputs.length, audio)
			const next = $.evolve({ ...also, over: false, picking: false, trouble: worst(refused) })
			return taken.length === 0 ? next : next.emit(AiInputsEvents.Added({ inputs: taken }))
		}
		switch (message._tag) {
			case "Received": return $.props.disabled === true ? $.evolve({ over: false }) : take(message.files)
			case "MovedDrag": return $.model.over === message.over ? $.model : $.evolve({ over: message.over })
			case "PressedPick": {
				if ($.model.picking || $.props.disabled === true) return $.model
				const accept = message.from === "photos" ? undefined : [...aiInputAccept(audio)]
				return $.evolve({ picking: true, trouble: null }).run(PickFiles.make({ from: message.from, multiple: true, ...(accept === undefined ? {} : { accept }) }).pipe(Command.match({
					onSuccess: (files) => AiInputsMessage.Picked({ files }),
					onFailure: ({ reason }) => AiInputsMessage.FailedPick({ reason }),
				})))
			}
			case "Picked": return take(message.files.map((f) => ({ id: f.id, name: f.name, type: f.type, size: f.size, uri: f.uri })))
			// a refused library or an app with no picker: the same sentence, the microphone's are its own
			case "FailedPick": return $.evolve({ picking: false, trouble: { why: "pick", names: [] } })
			case "PressedRecord": {
				if ($.model.recording !== "idle" || $.props.disabled === true || !audio) return $.model
				if (!roomFor($.props)) return $.evolve({ trouble: { why: "count", names: [] } })
				return $.evolve({ recording: "recording", heard: 0, trouble: null }).run(RecordVoiceNote.make({}).pipe(Command.match({
					onSuccess: (file) => AiInputsMessage.Recorded({ file }),
					onFailure: ({ reason }) => AiInputsMessage.FailedRecording({ reason }),
				})))
			}
			case "PressedStop": return $.model.recording !== "recording" ? $.model : $.evolve({ recording: "stopping" }).run(StopVoiceNote.make({}).pipe(Command.asNoop))
			case "Ticked": return $.model.recording === "recording" ? $.evolve({ heard: $.model.heard + 1 }) : $.model
			case "Recorded": return take([message.file], { recording: "idle" })
			case "FailedRecording": return $.evolve({ recording: "idle", trouble: { why: message.reason === "empty" ? "silent" : message.reason, names: [] } })
			case "PressedRemove": return $.evolve({ trouble: null }).emit(AiInputsEvents.Removed({ id: message.id }))
			case "PressedDismiss": return $.evolve({ trouble: null })
		}
	},
	// the note's clock counts only while the microphone is open
	subscriptions: ($) => [
		$.model.recording === "recording" && Subscription.make("voice-note-clock", null, () => Stream.tick("1 second").pipe(Stream.drop(1), Stream.map(() => AiInputsMessage.Ticked()))),
	],
})
