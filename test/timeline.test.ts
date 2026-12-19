import { HtmlServer } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { Item, Property } from "../src/Property.ts"
import { Timeline, TimelineEvents, TimelineMessage, type TimelineProps } from "../src/Timeline.ts"
import { run } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// K-TIMELINE: moves by key and by drag as date requests, a locked bar, and the server render.

const properties: ReadonlyArray<Property> = [
	{ key: "start", label: "Start", kind: "date" },
	{ key: "target", label: "Target", kind: "date" },
]

const item = (n: number, start: string | null, target: string | null, extra: Partial<Item> = {}): Item => ({
	id: `p${n}`,
	title: `Project ${n}`,
	values: { start, target },
	...extra,
})

const props = (extra: Partial<TimelineProps> = {}): TimelineProps => ({
	label: "Projects",
	records: [
		item(1, "2026-12-01", "2026-12-10"),
		item(2, "2026-12-05", "2026-12-20", { locked: "Only the owner can move this" }),
		item(3, null, null),
	],
	fields: properties,
	view: { start: "start", end: "target" },
	from: "2026-11-30",
	to: "2027-01-31",
	scale: "week",
	...extra,
})

const key = (k: string, extra: Partial<{ shift: boolean; alt: boolean }> = {}) =>
	TimelineMessage.PressedKey({ key: k, shift: false, alt: false, ...extra })

describe("Timeline reads its dates from the view", () => {
	it("runs bars between view.start and view.end, whatever order the fields come in", async () => {
		const swapped = props({
			fields: [{ key: "target", label: "Target", kind: "date" }, ...properties.filter((p) => p.key !== "target")],
		})
		const s = Story.start(Timeline, swapped)
		s.send(TimelineMessage.FocusedBar({ item: "p1" }))
		s.send(key("ArrowRight", { alt: true }))
		s.emitted(
			TimelineEvents.RequestedEdit({ request: s.model.pending[0]!.request, item: "p1", key: "target", value: "2026-12-11" }),
		)
		// without a view, the first two date fields
		const { view: _view, ...bare } = props()
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Timeline, bare))
		expect(html).toContain('aria-label="Project 1: Dec 1 to Dec 10"')
		// view.end on another field moves the bar's end
		const late = props({
			fields: [...properties, { key: "shipped", label: "Shipped", kind: "date" }],
			records: [item(1, "2026-12-01", "2026-12-10", { values: { start: "2026-12-01", target: "2026-12-10", shipped: "2026-12-24" } })],
			view: { start: "start", end: "shipped" },
		})
		const shipped = await Effect.runPromise(HtmlServer.renderToHtml(Timeline, late))
		expect(shipped.html).toContain('aria-label="Project 1: Dec 1 to Dec 24"')
	})

	it("shows only the rows the view's filter lets through, in its order, and labels bars with their fields", async () => {
		const owner: Property = {
			key: "owner",
			label: "Owner",
			kind: "person",
			options: [{ value: "ada", label: "Ada Lovelace", glyph: { _tag: "Person", id: "ada", name: "Ada Lovelace", agent: false } }],
		}
		const filtered = props({
			fields: [...properties, owner],
			records: [
				item(1, "2026-12-01", "2026-12-10", { values: { start: "2026-12-01", target: "2026-12-10", owner: "ada" } }),
				item(2, "2026-12-05", "2026-12-20"),
				item(3, null, null),
			],
			view: {
				start: "start",
				end: "target",
				filter: { conditions: [{ key: "start", op: "isNotEmpty", value: null }], match: "all" },
				sort: [{ key: "start", direction: "desc" }],
			},
			bar: ["owner"],
		})
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Timeline, filtered))
		expect(html).toContain('aria-rowcount="3"')
		expect(html).not.toContain("Project 3")
		expect(html.indexOf("Project 2")).toBeLessThan(html.indexOf("Project 1"))
		expect(html).toContain('aria-label="Project 1: Dec 1 to Dec 10. Owner: Ada Lovelace"')
	})
})

describe("Timeline", () => {
	it("moves a bar a week with Shift+Right: two date requests", () => {
		const s = Story.start(Timeline, props())
		s.send(TimelineMessage.FocusedBar({ item: "p1" }))
		s.send(key("ArrowRight", { shift: true }))
		const [a, b] = s.model.pending
		s.emitted(
			TimelineEvents.RequestedEdit({ request: a!.request, item: "p1", key: "start", value: "2026-12-08" }),
			TimelineEvents.RequestedEdit({ request: b!.request, item: "p1", key: "target", value: "2026-12-17" }),
		)
	})

	it("changes only the end with Alt, and never before the start", () => {
		const s = Story.start(Timeline, props())
		s.send(TimelineMessage.FocusedBar({ item: "p1" }))
		s.send(key("ArrowRight", { alt: true }))
		const request = s.model.pending[0]!.request
		s.emitted(TimelineEvents.RequestedEdit({ request, item: "p1", key: "target", value: "2026-12-11" }))
		const t = Story.start(Timeline, props())
		t.send(TimelineMessage.FocusedBar({ item: "p1" }))
		t.send(key("ArrowLeft", { alt: true, shift: true }))
		t.emitted(
			TimelineEvents.RequestedEdit({
				request: t.model.pending[0]!.request,
				item: "p1",
				key: "target",
				value: "2026-12-03",
			}),
		)
		t.send(key("ArrowLeft", { alt: true, shift: true }))
		t.emitted(
			TimelineEvents.RequestedEdit({
				request: t.model.pending.at(-1)!.request,
				item: "p1",
				key: "target",
				value: "2026-12-01",
			}),
		)
		t.send(key("ArrowLeft", { alt: true, shift: true }))
		expect(t.current.emitted).toEqual([])
	})

	it("drags a bar by whole days, and an edge changes one date", () => {
		const s = Story.start(Timeline, props())
		s.send(TimelineMessage.PressedBar({ item: "p1", mode: "move", x: 100 }))
		s.send(TimelineMessage.MovedPointer({ x: 100 + 14 * 3 }))
		expect(s.model.drag?.days).toBe(3)
		s.send(TimelineMessage.ReleasedPointer())
		expect(s.model.pending.map((e) => [e.key, e.value])).toEqual([
			["start", "2026-12-04"],
			["target", "2026-12-13"],
		])
		const e = Story.start(Timeline, props())
		e.send(TimelineMessage.PressedBar({ item: "p1", mode: "end", x: 0 }))
		e.send(TimelineMessage.MovedPointer({ x: 28 }))
		e.send(TimelineMessage.ReleasedPointer())
		expect(e.model.pending.map((p) => [p.key, p.value])).toEqual([["target", "2026-12-12"]])
	})

	it("won't move a locked bar, and checks an agent's dates", () => {
		const s = Story.start(Timeline, props())
		s.send(TimelineMessage.PressedBar({ item: "p2", mode: "move", x: 0 }))
		expect(s.model.drag).toBeNull()
		s.send(TimelineMessage.MovedBar({ item: "p2", start: "2026-12-06", end: "2026-12-21" }))
		expect(s.model.pending).toEqual([])
		s.send(TimelineMessage.MovedBar({ item: "p1", start: "2026-12-09", end: "2026-12-02" }))
		expect(s.model.pending).toEqual([])
	})

	it("renders rows, labelled bars, an undated row, and one Tab stop", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Timeline, props()))
		expect(html).toContain('role="grid"')
		expect(html).toContain('aria-label="Project 1: Dec 1 to Dec 10"')
		expect(html).toContain('aria-label="Project 3: no dates. Press an arrow key to schedule it"')
		// the grid is one stop; the scale radio group is the other
		expect(html.match(/tabindex="0"/gu)?.length).toBe(2)
	})

	it("places bars on the server", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Timeline, props()))
		expect(html).toMatch(/aria-label="Project 1: Dec 1 to Dec 10"[^>]*style="[^"]*\d+px[^"]*\d+px/u)
	})

	it("links an undated row title and keeps grid keyboard navigation", async () => {
		const entries = props({
			records: [
				item(1, "2026-12-01", "2026-12-10"),
				item(3, null, null, { href: "/projects/p3" }),
			],
		})
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Timeline, entries))
		expect(html).toMatch(/<a [^>]*href="\/projects\/p3"[^>]*tabindex="-1"[^>]*>Project 3<\/a>/u)
		expect(html).not.toMatch(/<a [^>]*>Project 1<\/a>/u)
		expect(html.match(/tabindex="0"/gu)).toHaveLength(2)

		const story = Story.start(Timeline, entries)
		story.send(TimelineMessage.FocusedBar({ item: "p3" }))
		story.send(key("Enter")).emitted(TimelineEvents.RequestedOpen({ item: "p3" }))
	})

	it("renders only the first rows of a long timeline, counting every row for assistive tech", async () => {
		const many = Array.from({ length: 2000 }, (_, i) => item(i + 1, "2026-12-01", "2026-12-10"))
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Timeline, props({ records: many })))
		expect(html).toContain('aria-rowcount="2001"')
		expect(html).toContain('aria-label="Project 1: Dec 1 to Dec 10"')
		expect(html).not.toContain("Project 1999")
		// the header is row 1, so the first project is row 2
		expect(html).toMatch(/role="row"[^>]*aria-rowindex="2"|aria-rowindex="2"[^>]*role="row"/u)
		expect(html.match(/role="row"/gu)!.length).toBeLessThan(60)
	})

	it("draws dependencies, red when the second starts before the first ends, and says so on the bar", async () => {
		const deps = props({
			records: [
				item(1, "2026-12-01", "2026-12-10"),
				item(2, "2026-12-14", "2026-12-20"),
				item(3, "2026-12-05", "2026-12-12"),
			],
			// 1 → 2 is kept (2 starts after 1 ends); 1 → 3 is violated (3 starts before 1 ends)
			dependencies: [
				{ from: "p1", to: "p2" },
				{ from: "p1", to: "p3" },
				{ from: "p1", to: "nope" },
			],
		})
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Timeline, deps))
		expect(html).toContain('aria-label="Project 2: Dec 14 to Dec 20, blocked by Project 1"')
		expect(html).toContain('aria-label="Project 3: Dec 5 to Dec 12, blocked by Project 1, which ends after this starts"')
		const groups = [...html.matchAll(/<path d="([^"]+)" class="([^"]+)"/gu)].map((m) => ({ d: m[1]!, cls: m[2]! }))
		// two lines, each a path and an arrowhead; the unknown item draws nothing
		expect(groups).toHaveLength(4)
		const [kept, , broken] = groups
		expect(kept!.cls).not.toBe(broken!.cls)
		// the kept line runs straight across; the broken one goes around the rows
		expect(kept!.d.split(" ").filter((part) => part.startsWith("V") || part.startsWith("H"))).toHaveLength(3)
		expect(broken!.d.split(" ").filter((part) => part.startsWith("V") || part.startsWith("H"))).toHaveLength(5)
		const none = await Effect.runPromise(HtmlServer.renderToHtml(Timeline, props()))
		expect(none).not.toContain("<svg")
	})

	it("tells agents which dependencies are broken, as a drag would leave them", () =>
		run(
			Effect.gen(function* () {
				const { snapshot } = yield* withAgent(
					Timeline,
					props({
						agentId: "tl",
						records: [item(1, "2026-12-01", "2026-12-10"), item(2, "2026-12-08", "2026-12-20")],
						dependencies: [{ from: "p1", to: "p2" }],
					}),
					{ allow: ["Timeline.*"] },
				)
				yield* TestHost.settle
				const state = (yield* snapshot("tl")).state
				expect(state.conflicts).toEqual([{ from: "p1", to: "p2" }])
			}),
		))
})
