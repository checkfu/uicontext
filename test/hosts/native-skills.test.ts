import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { SkillLibraryEvents, type SkillLibraryProps } from "../../src/Skills.core.ts"
import { SkillLibrary } from "../../src/native/Skills.ts"
import { role, run } from "./native.ts"

// Skills on a phone: the browser's core (../../src/Skills.core.ts), switched and confirmed by touch.

const press = { x: 0, y: 0 }

const props: SkillLibraryProps = {
	id: "wren",
	label: "Skills",
	skills: [
		{ id: "menus", name: "Check café menus", description: "Every Monday, read the menus and list what changed.", enabled: true, usage: "Used 4 times this week" },
		{ id: "receipts", name: "File receipts", description: "Sort receipts by month.", enabled: false },
		{ id: "draft-1", name: "Book a table", description: "Book for the team on Fridays.", draft: true, enabled: false },
	],
	can: ["enable", "accept", "delete", "edit"],
}

describe("skills on native", () => {
	it("switches a skill, accepts a draft and deletes after asking", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(SkillLibrary, props)
			yield* play.fire(role("switch", { name: "Use File receipts" }), "change", { checked: true })
			expect(play.root.emitted).toEqual([SkillLibraryEvents.RequestedEnable({ id: "wren", skill: "receipts", on: true })])
			yield* play.fire(role("button", { name: "Accept Book a table" }), "press", press)
			expect(play.root.emitted.at(-1)).toEqual(SkillLibraryEvents.RequestedAccept({ id: "wren", skill: "draft-1" }))
			yield* play.fire(role("button", { name: "Delete Check café menus" }), "press", press)
			yield* play.expect(Locator.text("Delete “Check café menus”?")).toExist()
			expect(play.root.emitted).toHaveLength(2)
			yield* play.fire(role("button", { name: "Delete" }), "press", press)
			expect(play.root.emitted.at(-1)).toEqual(SkillLibraryEvents.RequestedDelete({ id: "wren", skill: "menus" }))
		})))

	it("edits a skill in place and says what's missing", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(SkillLibrary, props)
			yield* play.fire(role("button", { name: "Edit File receipts" }), "press", press)
			yield* play.fire(Locator.testId("skill-description"), "input", { value: "" })
			yield* play.fire(role("button", { name: "Save" }), "press", press)
			yield* play.expect(Locator.text("Add a description to save.")).toExist()
			yield* play.fire(Locator.testId("skill-description"), "input", { value: "Sort receipts by month and total them." })
			yield* play.fire(role("button", { name: "Save" }), "press", press)
			expect(play.root.emitted).toEqual([SkillLibraryEvents.RequestedSave({ id: "wren", skill: "receipts", name: "File receipts", description: "Sort receipts by month and total them.", body: "" })])
		})))

	it("searches, and shows a refusal", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(SkillLibrary, { ...props, outcome: { _tag: "Refused", request: "enable:menus", reason: "Wren is busy." } })
			yield* play.expect(Locator.text("Wren is busy.")).toExist()
			yield* play.fire(Locator.testId("skills-wren-search"), "input", { value: "zzz" })
			yield* play.expect(Locator.text("No skills match “zzz”.")).toExist()
		})))
})
