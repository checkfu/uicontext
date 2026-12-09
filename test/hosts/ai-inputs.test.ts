import { Story } from "effect/ui/testing"
import { Component } from "effect/ui"
import { Effect, Fiber } from "effect"
import { describe, expect, it } from "vitest"
import { AiInputsMessage, RecordVoiceNote, sampleVoiceNotes, StopVoiceNote, VoiceNoteFailed, voiceNotesLayer } from "../../src/AiInputs.core.ts"
import { admit, type AiInput, clockOf, kindOfType, problemOf } from "../../src/domain/AiInput.ts"
import { PickFailed, PickFiles } from "../../src/FilePicker.core.ts"
import { AiInputs } from "../../src/native/AiInputs.ts"
import { run } from "./native.ts"

// AI inputs: pictures, PDFs and voice notes handed to the AI with an ask. The rules refuse what the
// AI can't take, the recorder answers a note when stopped, and the chips' list belongs to the page.

const file = (name: string, type: string, size = 1000) => ({ id: name, name, type, size, uri: `blob:${name}` })

describe("AI inputs: what the AI takes", () => {
	it("knows a file's kind by its type, or by its name when the system gave none", () => {
		expect(kindOfType("image/png")).toBe("image")
		expect(kindOfType("audio/webm;codecs=opus")).toBe("audio")
		expect(kindOfType("", "Spec.PDF")).toBe("document")
		expect(kindOfType("text/csv", "a.csv")).toBeNull()
	})

	it("refuses the wrong type, an empty file, one too large, and any past four", () => {
		expect(problemOf(file("a.csv", "text/csv"))).toBe("type")
		expect(problemOf(file("note.webm", "audio/webm"), false)).toBe("type")
		expect(problemOf(file("a.png", "image/png", 0))).toBe("empty")
		expect(problemOf(file("a.png", "image/png", 6 * 1024 * 1024))).toBe("size")
		expect(problemOf(file("a.pdf", "application/pdf", 6 * 1024 * 1024))).toBeNull()
		const { taken, refused } = admit([file("1.png", "image/png"), file("2.png", "image/png"), file("x.zip", "application/zip"), file("3.png", "image/png")], 2)
		expect(taken.map((f) => [f.name, f.kind])).toEqual([["1.png", "image"], ["2.png", "image"]])
		expect(refused).toEqual([{ name: "x.zip", problem: "type" }, { name: "3.png", problem: "count" }])
	})

	it("reads a voice note's length as a clock", () => {
		expect(clockOf(7)).toBe("0:07")
		expect(clockOf(135.4)).toBe("2:15")
	})
})

describe("AI inputs: the recorder", () => {
	const record = (layer: ReturnType<typeof sampleVoiceNotes>) => Effect.runPromise(Effect.gen(function* () {
		const start = yield* RecordVoiceNote
		const stop = yield* StopVoiceNote
		const fiber = yield* Effect.forkChild(Effect.result(start({})))
		yield* Effect.yieldNow
		yield* stop({})
		return yield* Fiber.join(fiber)
	}).pipe(Effect.provide(layer)) as unknown as Effect.Effect<{ readonly _tag: string; readonly success?: unknown; readonly failure?: unknown }>)

	it("answers the note once stopped", async () => {
		const result = await record(sampleVoiceNotes())
		expect(result._tag).toBe("Success")
		expect(result.success).toMatchObject({ name: "Voice note 1.wav", type: "audio/wav" })
	})

	it("says when the microphone was refused, and when nothing was heard", async () => {
		const denied = await record(voiceNotesLayer({ start: () => Promise.resolve("denied"), stop: () => Promise.resolve(null) }))
		expect(denied.failure).toMatchObject({ reason: "denied" })
		const silent = await record(voiceNotesLayer({ start: () => Promise.resolve(), stop: () => Promise.resolve(null) }))
		expect(silent.failure).toMatchObject({ reason: "empty" })
	})
})

describe("AI inputs: the chips", () => {
	const held: ReadonlyArray<AiInput> = [{ id: "a", name: "Crash.png", type: "image/png", kind: "image", size: 2048, uri: "blob:a" }]

	it("Story: takes what fits and says why the rest can't go", () =>
		run(Effect.gen(function* () {
			const s = yield* Story.make(AiInputs, { inputs: held })
			s.send(AiInputsMessage.Received({ files: [file("Spec.pdf", "application/pdf"), file("data.csv", "text/csv")] }))
			expect(s.current.emitted.map((e) => e._tag === "Added" && e.inputs.map((i) => i.kind))).toEqual([["document"]])
			expect(s.model.trouble).toEqual({ why: "type", names: ["data.csv"] })
			s.emitted(s.current.emitted[0]!)
			s.send(AiInputsMessage.PressedDismiss())
			expect(s.model.trouble).toBeNull()
			s.send(AiInputsMessage.PressedRemove({ id: "a" }))
			expect(s.current.emitted.map((e) => e._tag)).toEqual(["Removed"])
			s.emitted(s.current.emitted[0]!)
		})))

	it("Story: records a voice note until Stop, then adds it", () =>
		run(Effect.gen(function* () {
			const s = yield* Story.make(AiInputs, { inputs: [] })
			s.send(AiInputsMessage.PressedRecord())
			expect(s.model.recording).toBe("recording")
			s.send(AiInputsMessage.PressedStop())
			expect(s.model.recording).toBe("stopping")
			s.resolve(StopVoiceNote, Component.noop)
			s.resolve(RecordVoiceNote, { ...file("Voice note 1.webm", "audio/webm", 4000), seconds: 9 })
			expect(s.model.recording).toBe("idle")
			const added = s.current.emitted.find((e) => e._tag === "Added")
			expect(added?._tag === "Added" && added.inputs[0]).toMatchObject({ kind: "audio", seconds: 9 })
			s.emitted(added!)
		})))

	it("Story: counts the seconds while a note records, and only then", () =>
		run(Effect.gen(function* () {
			const s = yield* Story.make(AiInputs, { inputs: [] })
			expect(s.current.subscriptions().some((k) => k.includes("voice-note-clock"))).toBe(false)
			s.send(AiInputsMessage.PressedRecord())
			expect(s.current.subscriptions().some((k) => k.includes("voice-note-clock"))).toBe(true)
			const clock = s.current.subscriptions().find((k) => k.includes("voice-note-clock"))!
			s.subscription(clock, AiInputsMessage.Ticked()).subscription(clock, AiInputsMessage.Ticked())
			expect(clockOf(s.model.heard)).toBe("0:02")
			s.send(AiInputsMessage.PressedStop())
			expect(s.current.subscriptions().some((k) => k.includes("voice-note-clock"))).toBe(false)
			s.resolve(StopVoiceNote, Component.noop)
			s.resolve(RecordVoiceNote, { ...file("Voice note 1.webm", "audio/webm", 4000), seconds: 2 })
			s.emitted(s.current.emitted.find((e) => e._tag === "Added")!)
			s.send(AiInputsMessage.PressedRecord())
			expect(s.model.heard).toBe(0)
			s.fail(RecordVoiceNote, new VoiceNoteFailed({ reason: "empty" }))
		})))

	it("Story: a phone's pick of photos is taken; a refused library is said", () =>
		run(Effect.gen(function* () {
			const s = yield* Story.make(AiInputs, { inputs: [] })
			s.send(AiInputsMessage.PressedPick({ from: "photos" })).resolve(PickFiles, [{ id: "p1", name: "IMG_1.png", type: "image/png", size: 900, uri: "file:///1.png" }])
			expect(s.current.emitted.map((e) => e._tag)).toEqual(["Added"])
			s.emitted(s.current.emitted[0]!)
			s.send(AiInputsMessage.PressedPick({ from: "photos" })).fail(PickFiles, new PickFailed({ reason: "denied" }))
			expect(s.model.trouble).toEqual({ why: "pick", names: [] })
		})))
})
