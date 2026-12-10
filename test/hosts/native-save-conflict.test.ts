import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, it } from "vitest"
import { inConflict, SaveState, savedState, stepSave } from "../../src/domain/SaveConflict.ts"
import type { SaveConflictOptions as WebSaveConflictOptions } from "../../src/SaveConflict.ts"
import { SaveConflict, type SaveConflictOptions } from "../../src/native/SaveConflict.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role } from "./native.ts"

// Save conflict on a phone: someone else saved a recipe while the person typed; they keep theirs
// or take the other.

parity<Accepts<SaveConflictOptions<never>, WebSaveConflictOptions<never>>>(true)

const Message = UiSchema.TaggedEnum({ KeptMine: {}, TookTheirs: {} })

const Harness = Native.component({
	name: "SaveConflictHarness",
	props: Schema.Struct({}),
	model: Schema.Struct({ version: Schema.Number, save: SaveState, saved: Schema.Array(Schema.Number) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	// the person started typing at version 2; Priya's save made it 3
	init: () => ({ version: 3, save: { ...savedState, base: 2, unsaved: true }, saved: [] }),
	update: {
		KeptMine: ($) => {
			const next = stepSave($.model.save, { _tag: "KeptMine", version: $.model.version })
			return $.evolve({ save: next.state, version: (v) => v + 1, saved: (s) => [...s, next.save ?? -1] })
		},
		TookTheirs: ($) => $.evolve({ save: stepSave($.model.save, { _tag: "TookTheirs" }).state }),
	},
	view: (h, model) => h.view.children(
		inConflict(model.save, model.version) && SaveConflict(h, { who: "Priya", when: "a minute ago", onKeepMine: Message.KeptMine(), onTakeTheirs: Message.TookTheirs() }),
		h.text.children(`saved ${model.saved.join(",")}`),
	),
})

const press = { x: 0, y: 0 }

const conflicted = () => Scene.start(Harness, {})

describe("native save conflict", () => {
	it("says who saved first and that nothing typed is lost", () => {
		const s = conflicted()
		s.expect(Locator.text("Priya saved this a minute ago, while you were editing. What you wrote is still here, unsaved.")).toExist()
		s.expect(role("button", { name: "Save mine over theirs" })).toExist()
	})

	it("saves mine against the newest version", () => {
		const s = conflicted()
		s.fire(Locator.testId("save-conflict-mine"), "press", press)
		s.expect(Locator.text("saved 3")).toExist()
		s.expect(Locator.testId("save-conflict")).toBeAbsent()
	})

	it("takes theirs", () => {
		const s = conflicted()
		s.fire(Locator.testId("save-conflict-theirs"), "press", press)
		s.expect(Locator.testId("save-conflict")).toBeAbsent()
		s.expect(Locator.text("saved 3")).toBeAbsent()
	})
})
