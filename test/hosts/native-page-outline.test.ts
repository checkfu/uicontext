import { Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { PageOutline, PageOutlineEvents, type PageOutlineProps } from "../../src/native/PageOutline.ts"
import { role, run } from "./native.ts"

// A page's outline on a phone: the browser's core (../../src/PageOutline.core.ts) as a menu of the
// sections behind one button; the screen scrolls on RequestedSection.

const press = { x: 0, y: 0 }

const props: PageOutlineProps = {
	label: "Jump to a section",
	sections: [{ id: "plan", label: "Plan" }, { id: "risks", label: "Risks", level: 2 }, { id: "notes", label: "Notes" }],
}

describe("page outline on native", () => {
	it("lists the sections behind its button and emits the picked one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(PageOutline, props)
				yield* play.fire(role("button", { name: "Jump to a section" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Risks" }), "press", press)
				expect(play.root.emitted).toEqual([PageOutlineEvents.RequestedSection({ id: "risks" })])
				// it opens again for the next jump
				yield* play.fire(role("button", { name: "Jump to a section" }), "press", press)
				yield* play.expect(role("menuitem", { name: "Notes" })).toExist()
			}),
		))
})
