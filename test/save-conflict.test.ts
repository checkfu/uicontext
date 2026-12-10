import { describe, expect, it } from "vitest"
import { acceptsSave, changedSince, inConflict, savedState, stepSave } from "../src/domain/SaveConflict.ts"

describe("save conflict", () => {
	it("saves against the version the person started from, counting their own saves", () => {
		const edited = stepSave(savedState, { _tag: "Edited", version: 3 })
		expect(edited).toEqual({ state: { base: 3, unsaved: true, conflict: false }, save: null })
		const saved = stepSave(edited.state, { _tag: "Paused", version: 3 })
		expect(saved).toEqual({ state: { base: 4, unsaved: false, conflict: false }, save: 3 })
		// their own save made version 4: typing on doesn't conflict with it
		const again = stepSave(stepSave(saved.state, { _tag: "Edited", version: 4 }).state, { _tag: "Paused", version: 4 })
		expect(again.save).toBe(4)
	})

	it("waits when someone else saved first, and keeps what's typed", () => {
		const edited = stepSave(savedState, { _tag: "Edited", version: 3 }).state
		const paused = stepSave(edited, { _tag: "Paused", version: 4 })
		expect(paused).toEqual({ state: { base: 3, unsaved: true, conflict: true }, save: null })
		expect(inConflict(paused.state, 4)).toBe(true)
		// no saves while it waits
		expect(stepSave(paused.state, { _tag: "Paused", version: 4 }).save).toBeNull()
	})

	it("saves mine over theirs, or takes theirs", () => {
		const waiting = { base: 3, unsaved: true, conflict: true }
		expect(stepSave(waiting, { _tag: "KeptMine", version: 5 })).toEqual({ state: { base: 6, unsaved: false, conflict: false }, save: 5 })
		expect(stepSave(waiting, { _tag: "TookTheirs" })).toEqual({ state: savedState, save: null })
	})

	it("treats a refusal as a conflict and a failed save as no version", () => {
		const sent = { base: 4, unsaved: false, conflict: false }
		expect(stepSave(sent, { _tag: "Refused" }).state).toEqual({ base: 4, unsaved: true, conflict: true })
		expect(stepSave(sent, { _tag: "Failed" }).state).toEqual({ base: 3, unsaved: true, conflict: false })
	})

	it("lets the store refuse a save from an older version", () => {
		expect(acceptsSave(4, 4)).toBe(true)
		expect(acceptsSave(5, 4)).toBe(false)
		expect(acceptsSave(5)).toBe(true)
		expect(changedSince(5, null)).toBe(false)
		expect(inConflict(savedState, 9)).toBe(false)
	})
})
