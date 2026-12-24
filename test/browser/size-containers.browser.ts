import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { AuditLog } from "../../src/Audit.ts"
import { DescriptionList } from "../../src/DescriptionList.ts"
import { FlowDiagram } from "../../src/FlowDiagram.ts"
import { type Goal, goalHealth, goalProgress, GoalTree } from "../../src/GoalTree.ts"
import { Masonry } from "../../src/Masonry.ts"
import { paceOf, TeamPace } from "../../src/TeamPace.ts"
import { find, mount } from "./harness.ts"

// Components that measure themselves with container queries take no width from their content, so in
// a centring flex row they collapsed to a sliver. They fill the row instead.

let dispose = async () => {}
afterEach(() => dispose())

const centred = (root: HTMLElement) => {
	root.style.setProperty("display", "flex")
	root.style.setProperty("justify-content", "center")
}

it("an empty audit log fills a centring row", async () => {
	const mounted = mount(AuditLog, { label: "Audit log", entries: [], emptyTitle: "Nothing recorded yet" }, { width: 800 })
	dispose = mounted.dispose
	centred(mounted.root)
	const log = await find(mounted.root, "section, [aria-label='Audit log']")
	expect(log.getBoundingClientRect().width).toBeGreaterThan(700)
})

it("an empty workflow board fills a centring row", async () => {
	const mounted = mount(FlowDiagram, { id: "new", label: "Untitled workflow", steps: [], can: ["add"] }, { width: 800 })
	dispose = mounted.dispose
	centred(mounted.root)
	await find(mounted.root, "button")
	const trigger = [...mounted.root.querySelectorAll("button")].find((b) => b.textContent === "Choose a trigger")!
	// the label sits on one line, not "igg" in a sliver
	expect(trigger.getBoundingClientRect().height).toBeLessThan(48)
	expect((mounted.root.firstElementChild as HTMLElement).getBoundingClientRect().width).toBeGreaterThan(700)
})

const goal: Goal = { id: "a", name: "Reach every neighborhood", parent: null, records: [] }
const Pieces = Html.component({ name: "Pieces", model: Schema.Null, message: Schema.Never }).make({
	init: () => null,
	update: {},
	view: (h) => h.div.children(
		[
			TeamPace(h, { pace: paceOf([{ id: "a", state: "started", size: 2, startedAt: "2026-12-08T09:00:00Z" }], "2026-12-10T17:00:00Z"), sizeLabel: "Hours", countLabel: "Repairs" }),
			GoalTree(h, { label: "Goals", goals: [{ id: goal.id, name: goal.name, depth: 0, rollUp: goalHealth(goal, () => undefined, [goal]), progress: goalProgress(goal, () => ({ done: 1, total: 2 }), [goal]) }] }),
			DescriptionList(h, { items: [{ term: "Plan", value: "Team" }], boxed: true }),
			Masonry(h, { label: "Photos", items: [{ key: "a", ratio: 1 }], item: (item) => h.span.children(item.key) }),
		].map((piece, i) => h.div.key(String(i)).attrs({ "data-row": String(i), style: "display: grid; justify-items: center" }).children(piece)),
	),
})

it("a pace, goals, a list of facts and a wall of photos each fill a centring grid", async () => {
	const mounted = mount(Pieces, {}, { width: 800 })
	dispose = mounted.dispose
	await find(mounted.root, "[data-row]")
	const widths = [...mounted.root.querySelectorAll("[data-row]")].map((row) => Math.round(row.firstElementChild!.getBoundingClientRect().width))
	expect(widths).toEqual([800, 800, 800, 800])
})
