import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { AiDraft, AiDraftEvents, type AiDraftProps } from "../src/AiDraft.ts"
import { AiDraftMessage } from "../src/AiDraft.core.ts"

// An AI draft changes nothing until the person confirms: it goes where they picked, as they edited it,
// with what goes with that place; an empty box or a draft still being written goes nowhere.

const props = (extra: Partial<AiDraftProps> = {}): AiDraftProps => ({
	id: "d1",
	title: "Draft a spec",
	status: "draft",
	text: "## Goal\nExport invoices.",
	destinations: [{ id: "comment", label: "Post as a comment" }, { id: "update", label: "Post as an update" }],
	choice: { label: "Health", options: [{ id: "onTrack", label: "On track" }, { id: "atRisk", label: "At risk" }], with: ["update"] },
	...extra,
})

describe("AI draft", () => {
	it("puts the draft at the first place, as the AI wrote it", () => {
		const s = Story.start(AiDraft, props())
		s.send(AiDraftMessage.PressedConfirm()).emitted(AiDraftEvents.RequestedConfirm({ id: "d1", destination: "comment", text: "## Goal\nExport invoices.", edited: false, choice: null }))
	})

	it("carries the person's edits, the place they picked and what goes with it", () => {
		const s = Story.start(AiDraft, props())
		s.send(AiDraftMessage.EditedText({ value: "Ship the export." }))
		s.send(AiDraftMessage.PickedDestination({ value: "update" }))
		s.send(AiDraftMessage.PickedChoice({ value: "atRisk" }))
		s.send(AiDraftMessage.PressedConfirm()).emitted(AiDraftEvents.RequestedConfirm({ id: "d1", destination: "update", text: "Ship the export.", edited: true, choice: "atRisk" }))
	})

	it("sends nothing for an empty box, and says why", () => {
		const s = Story.start(AiDraft, props())
		s.send(AiDraftMessage.EditedText({ value: "   " }))
		s.send(AiDraftMessage.PressedConfirm())
		expect(s.current.emitted).toEqual([])
		expect(s.model.empty).toBe(true)
	})

	it("stops a run while it writes, and can't confirm it until it's a draft", () => {
		const s = Story.start(AiDraft, props({ status: "writing", text: "## Go" }))
		s.send(AiDraftMessage.PressedConfirm())
		s.send(AiDraftMessage.EditedText({ value: "mine" }))
		expect(s.current.emitted).toEqual([])
		s.send(AiDraftMessage.PressedStop()).emitted(AiDraftEvents.RequestedStop({ id: "d1" }))
	})

	it("takes a thumb once it's written, and takes it back on a second press", () => {
		const s = Story.start(AiDraft, props({ rating: null }))
		s.send(AiDraftMessage.PressedRate({ rating: "down" })).emitted(AiDraftEvents.RequestedRate({ id: "d1", rating: "down" }))
		const rated = Story.start(AiDraft, props({ rating: "up" }))
		rated.send(AiDraftMessage.PressedRate({ rating: "up" })).emitted(AiDraftEvents.RequestedRate({ id: "d1", rating: null }))
	})

	it("shows no thumbs while writing, or when the app keeps none", () => {
		const writing = Story.start(AiDraft, props({ status: "writing", rating: null }))
		writing.send(AiDraftMessage.PressedRate({ rating: "up" }))
		expect(writing.current.emitted).toEqual([])
		const none = Story.start(AiDraft, props())
		none.send(AiDraftMessage.PressedRate({ rating: "up" }))
		expect(none.current.emitted).toEqual([])
	})
})
