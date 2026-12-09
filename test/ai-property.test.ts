import { describe, expect, it } from "vitest"
import { aiActionOf, aiColumnActions, aiDraftFor, aiDraftMissing, aiInputChoices, aiReadsLabel, draftReads, freeAiName, withAiInputs, aiFillLabel, aiInputs, aiPropertyOf, editedAiDraft, newAiKey, readsInput, staleAfter, withoutAi } from "../src/domain/AiProperty.ts"
import { Property } from "../src/domain/Record.ts"
import { Schema } from "effect"

// AI properties: what the model reads for a record, which edits make a cell stale, and the column
// menu that sets one up, runs it, pauses it or stops it.

const status: Property = { key: "status", label: "Status", kind: "select", options: [{ value: "doing", label: "Doing" }] }
const notes: Property = { key: "notes", label: "Notes", kind: "text" }
const summary: Property = { key: "summary", label: "Summary", kind: "text", ai: { preset: "summary" } }
const spanish: Property = { key: "es", label: "Spanish", kind: "text", ai: { preset: "translate", prompt: "Spanish", inputs: ["title"], paused: true } }
const fields = [status, notes, summary, spanish]

describe("AI properties", () => {
	it("keeps an older property's schema: `ai` is optional and decodes when present", () => {
		expect(Schema.decodeUnknownSync(Property)({ key: "notes", label: "Notes", kind: "text" })).toEqual(notes)
		expect(Schema.decodeUnknownSync(Property)(spanish)).toEqual(spanish)
	})

	it("reads the title and the typed properties, never itself or another AI property", () => {
		const item = { id: "t1", title: "Launch post", values: { status: "doing", notes: "", summary: "old", es: "x" } }
		expect(aiInputs(item, summary, fields)).toBe("Title: Launch post\nStatus: Doing")
		expect(staleAfter(fields, "status").map((p) => p.key)).toEqual(["summary"])
		expect(staleAfter(fields, "title").map((p) => p.key)).toEqual(["summary", "es"])
		expect(readsInput(summary, "es", fields)).toBe(false)
	})

	it("offers fills on typed text and AI columns, and run, pause, resume and stop on AI columns", () => {
		const actions = aiColumnActions(fields)
		const on = (key: string) => actions.filter((a) => a.columns?.includes(key)).map((a) => a.id)
		expect(on("status")).toEqual([])
		expect(on("notes")).toEqual(["ai.fill.summary", "ai.fill.keywords", "ai.fill.translate", "ai.fill.custom"])
		expect(on("summary")).toContain("ai.pause")
		expect(on("es")).toContain("ai.resume")
		expect(on("es")).not.toContain("ai.pause")
		expect(aiActionOf("ai.fill.translate")).toEqual({ _tag: "Fill", preset: "translate" })
		expect(aiActionOf("ai.fill.nope")).toBeUndefined()
		expect(aiActionOf("ai.resume")).toEqual({ _tag: "Pause", paused: false })
	})

	it("sets one up from a draft that needs a name and the words its preset asks for", () => {
		const draft = aiDraftFor(null, "translate")
		expect(aiDraftMissing(draft)).toBe("Add the language")
		expect(aiDraftMissing({ ...draft, name: "" })).toBe("Name it")
		const made = aiPropertyOf({ ...draft, prompt: " French " }, undefined, "ai-5")
		expect(made).toEqual({ key: "ai-5", kind: "text", label: "Translation", ai: { preset: "translate", prompt: "French" } })
		expect(aiFillLabel(made.ai!)).toBe("AI translation · French")
		expect(aiPropertyOf(aiDraftFor(notes, "summary"), notes, "x")).toEqual({ ...notes, ai: { preset: "summary" } })
		expect(withoutAi(summary)).toEqual({ key: "summary", label: "Summary", kind: "text" })
	})
})

describe("editing an AI property's draft", () => {
	it("keeps a new property's name on its preset until someone types one", () => {
		const fresh = aiDraftFor(null, "summary")
		const translated = editedAiDraft(fresh, { preset: "translate" })
		expect(translated.name).toBe(aiDraftFor(null, "translate").name)
		const named = editedAiDraft(translated, { name: "French" })
		expect(editedAiDraft(named, { preset: "keywords", prompt: "x" })).toEqual({ key: null, name: "French", preset: "keywords", prompt: "x", inputs: null })
	})

	it("keeps an existing property's name", () => {
		const draft = aiDraftFor({ key: "notes", label: "Notes", kind: "text" }, "summary")
		expect(editedAiDraft(draft, { preset: "keywords" }).name).toBe("Notes")
	})

	it("finds a key no property has", () => {
		expect(newAiKey([{ key: "ai-1" }, { key: "ai-3" }])).toBe("ai-2")
		expect(newAiKey([])).toBe("ai-1")
	})

	it("reads the columns picked, and goes back to reading everything when all are picked", () => {
		const fields: ReadonlyArray<Property> = [
			{ key: "status", label: "Status", kind: "text" },
			{ key: "owner", label: "Owner", kind: "text" },
			{ key: "ai-1", label: "Summary", kind: "text", ai: { preset: "summary" } },
		]
		const draft = aiDraftFor(null, "summary")
		expect(aiInputChoices(draft, fields).map((c) => c.key)).toEqual(["title", "status", "owner"])
		expect(draftReads(draft, fields)).toEqual(["title", "status", "owner"])
		const picked = withAiInputs(draft, ["owner", "title"], fields)
		expect(picked.inputs).toEqual(["title", "owner"])
		const made = aiPropertyOf(picked, undefined, "ai-2")
		expect(made.ai?.inputs).toEqual(["title", "owner"])
		expect(readsInput(made, "status", fields)).toBe(false)
		expect(aiReadsLabel(made, fields)).toBe("Reads Title and Owner.")
		expect(aiDraftFor(made, "summary").inputs).toEqual(["title", "owner"])
		expect(withAiInputs(picked, ["title", "status", "owner"], fields).inputs).toBeNull()
		expect(aiDraftMissing(withAiInputs(draft, [], fields))).toBe("Pick what it reads")
	})

	it("names a new property apart from the columns there, and keeps following its preset", () => {
		const fields = [{ label: "Summary" }, { label: "summary 2" }, { label: "Keywords" }]
		expect(freeAiName("summary", fields)).toBe("Summary 3")
		expect(freeAiName("translate", fields)).toBe("Translation")
		const draft = aiDraftFor(null, "summary", fields)
		expect(draft.name).toBe("Summary 3")
		expect(editedAiDraft(draft, { preset: "keywords" }, fields).name).toBe("Keywords 2")
		expect(editedAiDraft(editedAiDraft(draft, { name: "Gist" }, fields), { preset: "keywords" }, fields).name).toBe("Gist")
	})
})
