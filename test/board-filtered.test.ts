import { Html, HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Board, BoardEvents, BoardMessage, type BoardProps } from "../src/Board.ts"
import { layoutOf } from "../src/Board.core.ts"
import type { Item, Property } from "../src/domain/Record.ts"

// A board the filter thins out: each column says how many cards it has in all, and a line under
// the columns says how many are hidden, with Clear filters.

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] },
	{ key: "team", label: "Team", kind: "select", options: [{ value: "web", label: "Web" }, { value: "api", label: "API" }] },
]
const card = (id: string, title: string, status: string, team: string): Item => ({ id, title, values: { status, team } })
const records = [card("a", "Rotate the signing key", "todo", "api"), card("b", "Retry the webhook", "todo", "web"), card("c", "Trim the export", "done", "web")]
const props = (extra: Partial<BoardProps> = {}): BoardProps => ({
	label: "Issues",
	records,
	fields,
	view: { groupBy: "status", filter: { match: "all", conditions: [{ key: "team", op: "is", value: ["web"] }] } },
	noun: { one: "issue", other: "issues" },
	...extra,
})

describe("a filtered board", () => {
	it("counts each column in all while the filter hides some, and what it hides", () => {
		const layout = layoutOf({ pending: [], placed: [] }, props())
		expect(layout.hidden).toBe(1)
		expect(layout.columns.map((c) => [c.group.label, c.items.length, c.total])).toEqual([["Todo", 1, 2], ["Done", 1, undefined]])
	})

	it("clears the filter and keeps the rest of the view", () => {
		const s = Story.start(Board, props())
		s.send(BoardMessage.ClickedClearFilters())
		s.emitted(BoardEvents.RequestedView({ view: { layout: "board", filter: { match: "all", conditions: [] }, sort: [], groupBy: "status", hidden: [] } }))
	})

	it("draws the counts and the line under the columns", async () => {
		const { html } = await Effect.runPromise(
			HtmlServer.renderToHtml(
				Html.component({ name: "Filtered", model: Schema.Struct({}), message: Schema.Never }).make({
					init: () => ({}),
					update: ($) => $.model,
					view: (h) => Board(h, { props: props(), onEmit: () => undefined }),
				}),
				{},
			),
		)
		expect(html).toContain("1 / 2")
		expect(html).toContain('aria-label="1 of 2 cards"')
		expect(html).toContain("1 issue hidden by filters")
		expect(html).toContain("Clear filters")
	})
})
