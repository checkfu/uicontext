import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { IsoDateTime } from "../src/dates/DateMath.ts"
import { TriageActions } from "../src/TriageActions.ts"
import type { Property } from "../src/domain/Record.ts"
import { acceptValues, snoozedDay, triageActions, triageMenu, TriagePanel, triagePicked } from "../src/TriageActions.core.ts"
import { run } from "./kit-harness.ts"

describe("triage actions", () => {
	it("offers Snooze only with now, and Mark as duplicate unless turned off", () => {
		expect(triageActions({ subject: "LAB-1" })).toEqual(["accept", "decline", "duplicate"])
		expect(triageActions({ subject: "LAB-1", now: "2026-12-09T22:10", noDuplicate: true })).toEqual(["accept", "decline", "snooze"])
		expect(snoozedDay("2026-12-14T09:00", "en-US")).toBe("Dec 14")
	})

	it("starts each Accept chip where the app says, else on its first option or empty", () => {
		const fields: ReadonlyArray<Property> = [
			{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "backlog", label: "Backlog" }] },
			{ key: "owner", label: "Owner", kind: "person", empty: "No owner", options: [{ value: "ines", label: "Ines" }] },
			{ key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High" }] },
		]
		const props = { subject: "LAB-1", fields, values: { priority: null } }
		expect(acceptValues(props, { picked: {} })).toEqual({ status: "todo", owner: null, priority: null })
		expect(acceptValues(props, { picked: { status: "backlog", owner: "ines" } })).toEqual({ status: "backlog", owner: "ines", priority: null })
	})

	it("lists the decisions offered for a row's menu, and reads a pick back", () => {
		const entries = triageMenu({ subject: "LAB-1", now: "2026-12-09T22:10" }, (a) => a.toUpperCase())
		expect(entries.map((e) => (e._tag === "Item" ? `${e.label} ${e.shortcut}` : ""))).toEqual(["ACCEPT shift+1", "DECLINE shift+2", "DUPLICATE shift+3", "SNOOZE h"])
		expect(triageMenu({ subject: "LAB-1", noDuplicate: true, shortcuts: false }, String).map((e) => (e._tag === "Item" ? e.shortcut : "-"))).toEqual([undefined, undefined])
		expect(triagePicked("triage:duplicate")).toBe("duplicate")
		expect(triagePicked("rename")).toBeUndefined()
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
					MarkedDuplicate: ({ of }) => Message.Said({ text: `marked:${of}` }),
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

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "backlog", label: "Backlog" }] },
	{ key: "owner", label: "Owner", kind: "person", empty: "No owner", options: [{ value: "ines", label: "Ines" }] },
]

const Landing = Html.component({
	name: "TriageLanding",
	model: Schema.Struct({ open: Schema.NullOr(TriagePanel), said: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ open: null, said: [] }),
	update: { Opened: ($, { panel }) => $.evolve({ open: panel }), Said: ($, { text }) => $.evolve({ said: [...$.model.said, text] }) },
	view: (h, model) =>
		h.div.children(
			TriageActions(h, {
				key: "t",
				props: {
					subject: "LAB-151 CSV export misses the final line", meta: "From support", open: model.open, shortcuts: false, fields,
					duplicateOf: { id: "LAB-148", subject: "LAB-148 Export drops the last row", meta: "Reported by Ines" },
				},
				onEmit: {
					RequestedPanel: ({ panel }) => Message.Opened({ panel }),
					Accepted: ({ values }) => Message.Said({ text: `accepted:${values.status}:${values.owner}` }),
					Declined: () => Message.Said({ text: "declined" }),
					RequestedDuplicate: () => Message.Opened({ panel: "duplicate" }),
					MarkedDuplicate: ({ of }) => Message.Said({ text: `marked:${of}` }),
					Snoozed: () => Message.Said({ text: "snoozed" }),
					Unsnoozed: () => Message.Said({ text: "unsnoozed" }),
				},
			}),
			h.output.children(model.said.join("|")),
		),
})

describe("TriageActions where it lands", () => {
	it("sets fields from Accept's chips, and compares a duplicate with its original before marking it", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Landing, {})
				yield* TestHost.settle
				const said = () => Locator.textOf(root.get(Locator.tag("output")))
				const button = (name: string) => root.get(Locator.and(Locator.tag("button"), Locator.attr("aria-label", name)))
				Locator.fire(button("Accept"), "click")
				yield* TestHost.settle
				const group = root.get(Locator.attr("aria-label", "Where it lands"))
				expect(Locator.textOf(group)).toContain("Status: Todo")
				expect(Locator.textOf(group)).toContain("Owner: No owner")
				const chip = root.all(Locator.attr("aria-haspopup", "menu")).find((b) => Locator.textOf(b).includes("Status: Todo") || b.attrs?.["aria-label"]?.includes("Status: Todo"))
				expect(chip).toBeDefined()
				Locator.fire(chip!, "keydown", { key: "ArrowDown", shift: false, ctrl: false, meta: false, alt: false })
				yield* TestHost.settle
				const radios = root.all(Locator.attr("role", "menuitemradio"))
				expect(radios.map((r) => Locator.textOf(r))).toEqual(["Todo", "Backlog"])
				Locator.fire(radios[1]!, "click")
				yield* TestHost.settle
				// the Accept window's form, then the duplicate window's
				Locator.fire(root.all(Locator.tag("form"))[0]!, "submit")
				yield* TestHost.settle
				expect(said()).toBe("accepted:backlog:null")

				Locator.fire(button("Mark as duplicate"), "click")
				yield* TestHost.settle
				expect(root.text()).toContain("Mark LAB-151 CSV export misses the final line as a duplicate")
				expect(root.text()).toContain("Duplicate of")
				expect(root.text()).toContain("LAB-148 Export drops the last row")
				expect(root.text()).toContain("Reported by Ines")
				Locator.fire(root.all(Locator.tag("form"))[1]!, "submit")
				yield* TestHost.settle
				expect(said()).toBe("accepted:backlog:null|marked:LAB-148")
			}),
		))
})
