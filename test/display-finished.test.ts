import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { layoutOf as boardLayout } from "../src/Board.core.ts"
import { completedByRecency, type Completion, withinCompleted } from "../src/domain/Completion.ts"
import { type Item, type Property, viewOf } from "../src/domain/Record.ts"
import { ViewToolbar, ViewToolbarEvents, ViewToolbarMessage } from "../src/Filter.ts"
import { layoutOf as listLayout } from "../src/RecordList.core.ts"
import { withDisplay } from "../src/ViewToolbar.core.ts"

// Display's choices for finished records and empty groups: which finished records show, the latest
// finished first, and groups with no records.

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "review", label: "In Review" }, { value: "done", label: "Done" }] },
	{ key: "finishedAt", label: "Finished", kind: "date" },
]
const completion: Completion = { key: "status", values: ["done"], at: "finishedAt" }
const issue = (id: string, title: string, status: string, finishedAt: string | null = null): Item => ({ id, title, values: { status, finishedAt } })
const records = [
	issue("a", "Rotate the signing key", "todo"),
	issue("b", "Retry the webhook", "done", "2026-12-09"),
	issue("c", "Trim the export", "done", "2026-11-20"),
	issue("d", "Fix the badge contrast", "done", "2026-12-04"),
	issue("e", "Draft the notes", "done"),
]
const today = "2026-12-10"
const ids = (items: ReadonlyArray<Item>) => items.map((i) => i.id)

describe("finished records", () => {
	it("keep to the view's window; unfinished ones always show", () => {
		expect(ids(withinCompleted(records, {}, completion, today))).toEqual(["a", "b", "c", "d", "e"])
		expect(ids(withinCompleted(records, { completed: "day" }, completion, today))).toEqual(["a", "b"])
		expect(ids(withinCompleted(records, { completed: "week" }, completion, today))).toEqual(["a", "b", "d"])
		expect(ids(withinCompleted(records, { completed: "month" }, completion, today))).toEqual(["a", "b", "c", "d"])
		expect(ids(withinCompleted(records, { completed: "none" }, completion, today))).toEqual(["a"])
		expect(ids(withinCompleted(records, { completed: "none" }, undefined, today))).toHaveLength(5)
	})

	it("come latest first among themselves, leaving the others in place", () => {
		expect(ids(completedByRecency(records, { completedByRecency: true }, completion))).toEqual(["a", "b", "d", "c", "e"])
		expect(ids(completedByRecency(records, {}, completion))).toEqual(["a", "b", "c", "d", "e"])
	})

	it("leave a list before its filter, so they never count as hidden by it", () => {
		const view = viewOf({ completed: "week", filter: { match: "all", conditions: [{ key: "status", op: "is", value: ["done"] }] } }, "list")
		const layout = listLayout({ label: "Issues", records, fields, view, completion, today }, [])
		expect(layout.rows).toEqual(["b", "d"])
		expect(layout.hidden).toBe(1)
	})
})

describe("empty groups", () => {
	it("show in a list only when the view asks", () => {
		const groups = (emptyGroups?: boolean) =>
			listLayout({ label: "Issues", records, fields, view: viewOf({ groupBy: "status", ...(emptyGroups === undefined ? {} : { emptyGroups }) }, "list") }, []).entries.flatMap((e) =>
				e._tag === "Group" ? [e.group.label] : [],
			)
		expect(groups()).toEqual(["Todo", "Done"])
		expect(groups(true)).toEqual(["Todo", "In Review", "Done"])
	})

	it("show on a board unless the view hides them", () => {
		const columns = (emptyGroups?: boolean) =>
			boardLayout({ pending: [], placed: [] }, { label: "Issues", records, fields, view: viewOf({ groupBy: "status", ...(emptyGroups === undefined ? {} : { emptyGroups }) }, "board") }).columns.map((c) => c.group.label)
		expect(columns()).toEqual(["Todo", "In Review", "Done"])
		expect(columns(false)).toEqual(["Todo", "Done"])
	})

	it("a choice equal to the layout's default leaves no key, so the view still reads as unchanged", () => {
		expect(withDisplay(viewOf({}, "board"), { emptyGroups: true })).toEqual(viewOf({}, "board"))
		expect(withDisplay(viewOf({}, "list"), { emptyGroups: true }).emptyGroups).toBe(true)
		expect(withDisplay(viewOf({ completed: "week" }, "list"), { completed: "all" })).toEqual(viewOf({}, "list"))
	})
})

describe("the Display panel", () => {
	it("asks for the window, the order and empty groups", () => {
		const view = viewOf({ groupBy: "status" }, "list")
		const s = Story.start(ViewToolbar, { label: "Issues", fields, view, completion, display: true })
		s.send(ViewToolbarMessage.PickedFinished({ window: "week" }))
		s.emitted(ViewToolbarEvents.RequestedView({ view: { ...view, completed: "week" } }))
		s.send(ViewToolbarMessage.ToggledLatestFinishedFirst({ on: true }))
		s.emitted(ViewToolbarEvents.RequestedView({ view: { ...view, completedByRecency: true } }))
		s.send(ViewToolbarMessage.ToggledEmptyGroups({ on: true }))
		s.emitted(ViewToolbarEvents.RequestedView({ view: { ...view, emptyGroups: true } }))
	})
})
