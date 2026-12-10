import { Component } from "effect/ui"
import { Story } from "effect/ui/testing"
import { Effect, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { markedSection, RevealSection, sectionAt } from "../src/PageOutline.core.ts"
import { PageOutline, PageOutlineEvents, PageOutlineMessage, type PageOutlineProps } from "../src/PageOutline.ts"

// Page Outline: which section is being read as the page scrolls, and a jump to a picked one.

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

const props: PageOutlineProps = {
	label: "Sections",
	sections: [{ id: "plan", label: "Plan" }, { id: "risks", label: "Risks", level: 2 }, { id: "notes", label: "Notes" }],
}

describe("sectionAt", () => {
	const tops = [{ id: "plan", top: -400 }, { id: "risks", top: 80 }, { id: "notes", top: 700 }]
	it("picks the last section whose top passed the line, or the first before any has", () => {
		expect(sectionAt(tops, 120)).toBe("risks")
		expect(sectionAt(tops, 60)).toBe("plan")
		expect(sectionAt([{ id: "plan", top: 300 }, { id: "notes", top: 900 }], 120)).toBe("plan")
		expect(sectionAt([], 120)).toBeNull()
	})
	it("at the end of the page, takes the last section that started on screen", () => {
		expect(sectionAt(tops, 120, { bottom: 800 })).toBe("notes")
		expect(sectionAt(tops, 120, { bottom: 600 })).toBe("risks")
	})
})

describe("PageOutline", () => {
	it("follows the scroll, and a pick jumps and emits RequestedSection", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(PageOutline, props)
				expect(markedSection(props, s.model.current)).toBe("plan")
				s.send(PageOutlineMessage.ScrolledTo({ id: "risks" }))
				expect(s.model.current).toBe("risks")
				// a section the outline doesn't list is ignored
				s.send(PageOutlineMessage.ScrolledTo({ id: "elsewhere" }))
				expect(s.model.current).toBe("risks")
				s.send(PageOutlineMessage.PickedSection({ id: "notes" }))
				expect(s.model.current).toBe("notes")
				expect(s.pending.map((p) => p.command.args)).toEqual([{ id: "notes" }])
				s.emitted(PageOutlineEvents.RequestedSection({ id: "notes" }))
				s.resolve(RevealSection, Component.noop)
			}),
		))
})
