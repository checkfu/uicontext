import { Html, HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { Item, Property } from "../src/domain/Record.ts"
import { layoutOf } from "../src/RecordList.core.ts"
import { RecordList, RecordListEvents, RecordListMessage, type RecordListProps } from "../src/RecordList.ts"

// A list the filter thins out: each group says how many it has in all, and a line under the rows
// says how many are hidden, with Clear filters.

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] },
	{ key: "team", label: "Team", kind: "select", options: [{ value: "web", label: "Web" }, { value: "api", label: "API" }] },
]
const record = (id: string, title: string, status: string, team: string): Item => ({ id, title, values: { status, team } })
const records = [
	record("a", "Rotate the signing key", "todo", "api"),
	record("b", "Retry the webhook", "todo", "web"),
	record("c", "Trim the export", "done", "web"),
	record("d", "Cache the avatars", "todo", "web"),
]
const filtered = { groupBy: "status", filter: { match: "all" as const, conditions: [{ key: "team", op: "is" as const, value: ["web"] }] } }
const props = (extra: Partial<RecordListProps> = {}): RecordListProps => ({ label: "Issues", records, fields, view: filtered, noun: { one: "issue", other: "issues" }, ...extra })

const render = (p: RecordListProps) =>
	Effect.runPromise(
		HtmlServer.renderToHtml(
			Html.component({ name: "Filtered", model: Schema.Struct({}), message: Schema.Never }).make({
				init: () => ({}),
				update: ($) => $.model,
				view: (h) => RecordList(h, { props: p, onEmit: () => undefined }),
			}),
			{},
		),
	).then(({ html }) => html)

describe("a filtered record list", () => {
	it("counts each group in all while the filter hides some, and what it hides", () => {
		const layout = layoutOf(props(), [])
		expect(layout.hidden).toBe(1)
		const groups = layout.entries.flatMap((e) => (e._tag === "Group" ? [[e.group.label, e.group.items.length, e.total]] : []))
		// Todo shows 2 of its 3; Done shows all it has, so it carries no total
		expect(groups).toEqual([["Todo", 2, 3], ["Done", 1, undefined]])
		const sub = layoutOf(props({ view: { ...filtered, subGroupBy: "team", filter: { match: "all", conditions: [{ key: "title", op: "contains", value: "the w" }] } } }), [])
		expect(sub.entries.flatMap((e) => (e._tag === "Group" ? [[e.group.label, e.group.items.length, e.total]] : []))).toEqual([["Todo", 1, 3], ["Web", 1, 2]])
		expect(layoutOf(props({ view: { groupBy: "status" } }), []).hidden).toBe(0)
	})

	it("clears the filter and keeps the rest of the view", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.ClickedClearFilters())
		s.emitted(RecordListEvents.RequestedView({ view: { layout: "list", filter: { match: "all", conditions: [] }, sort: [], groupBy: "status", hidden: [] } }))
	})

	it("draws the counts, the line under the rows, and a filtered-out state", async () => {
		const html = await render(props())
		expect(html).toContain('aria-label="2 of 3"')
		expect(html).toContain("2 / 3")
		expect(html).toContain("1 issue hidden by filters")
		expect(html).toContain("Clear filters")
		const none = await render(props({ view: { filter: { match: "all", conditions: [{ key: "team", op: "is", value: ["mobile"] }] } } }))
		expect(none).toContain("Nothing matches these filters")
		expect(none).toContain("4 issues hidden by filters")
	})
})
