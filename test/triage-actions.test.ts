import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { IsoDateTime } from "../src/dates/DateMath.ts"
import { TriageActions } from "../src/TriageActions.ts"
import { snoozedDay, triageActions, TriagePanel } from "../src/TriageActions.core.ts"
import { run } from "./kit-harness.ts"

describe("triage actions", () => {
	it("offers Snooze only with now, and Mark as duplicate unless turned off", () => {
		expect(triageActions({ subject: "LAB-1" })).toEqual(["accept", "decline", "duplicate"])
		expect(triageActions({ subject: "LAB-1", now: "2026-12-09T22:10", noDuplicate: true })).toEqual(["accept", "decline", "snooze"])
		expect(snoozedDay("2026-12-14T09:00", "en-US")).toBe("Dec 14")
	})
})

const Message = UiSchema.TaggedEnum({ Opened: { panel: Schema.NullOr(TriagePanel) }, Said: { text: Schema.String } })

const Host = Html.component({
	name: "TriageHost",
	model: Schema.Struct({ open: Schema.NullOr(TriagePanel), said: Schema.Array(Schema.String), until: Schema.NullOr(IsoDateTime) }),
	message: Message,
}).make({
	init: () => ({ open: null, said: [], until: null }),
	update: { Opened: ($, { panel }) => $.evolve({ open: panel }), Said: ($, { text }) => $.evolve({ said: [...$.model.said, text] }) },
	view: (h, model) =>
		h.div.children(
			TriageActions(h, {
				key: "t",
				props: { subject: "LAB-148", open: model.open, now: "2026-12-09T22:10", locale: "en-US", shortcuts: false },
				onEmit: {
					RequestedPanel: ({ panel }) => Message.Opened({ panel }),
					Accepted: ({ note, subscribe }) => Message.Said({ text: `accepted:${note}:${subscribe}` }),
					Declined: ({ note }) => Message.Said({ text: `declined:${note}` }),
					RequestedDuplicate: () => Message.Said({ text: "duplicate" }),
					Snoozed: ({ until }) => Message.Said({ text: `snoozed:${until}` }),
					Unsnoozed: () => Message.Said({ text: "unsnoozed" }),
				},
			}),
			h.output.children(model.said.join("|")),
		),
})

describe("TriageActions", () => {
	it("opens a window per decision and hands back the comment, the duplicate request and the snooze", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, {})
				yield* TestHost.settle
				const said = () => Locator.textOf(root.get(Locator.tag("output")))
				const button = (name: string) => root.get(Locator.and(Locator.tag("button"), Locator.attr("aria-label", name)))
				Locator.fire(button("Accept"), "click")
				yield* TestHost.settle
				expect(root.text()).toContain("Accept LAB-148")
				Locator.fire(root.get(Locator.attr("aria-label", "Add a comment")), "input", { value: "  Repro on staging  " })
				yield* TestHost.settle
				Locator.fire(root.get(Locator.tag("form")), "submit")
				yield* TestHost.settle
				expect(said()).toBe("accepted:Repro on staging:true")
				Locator.fire(button("Mark as duplicate"), "click")
				yield* TestHost.settle
				expect(said()).toContain("|duplicate")
				Locator.fire(button("Snooze"), "click")
				yield* TestHost.settle
				Locator.fire(root.all(Locator.tag("button")).find((b) => Locator.textOf(b).startsWith("Next week"))!, "click")
				yield* TestHost.settle
				expect(said()).toContain("|snoozed:2026-12-14T09:00")
			}),
		))
})
