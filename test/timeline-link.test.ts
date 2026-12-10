import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { Item, Property } from "../src/Property.ts"
import { canLink, linkTargetAt, stepLinkTarget } from "../src/Timeline.core.ts"
import { Timeline, TimelineEvents, TimelineMessage, type TimelineProps } from "../src/Timeline.ts"

// A new dependency drawn from a bar's dot onto the bar it blocks, or picked with L and the arrows.

const fields: ReadonlyArray<Property> = [
	{ key: "start", label: "Start", kind: "date" },
	{ key: "target", label: "Target", kind: "date" },
]
const item = (n: number, start: string | null, target: string | null): Item => ({ id: `p${n}`, title: `Project ${n}`, values: { start, target } })
const rows = [item(1, "2026-12-01", "2026-12-10"), item(2, "2026-12-14", "2026-12-20"), item(3, null, null), item(4, "2026-12-21", "2026-12-28")]
const props = (extra: Partial<TimelineProps> = {}): TimelineProps => ({
	label: "Projects",
	records: rows,
	fields,
	view: { start: "start", end: "target" },
	from: "2026-11-30",
	to: "2027-01-31",
	linkable: true,
	dependencies: [{ from: "p2", to: "p4" }],
	...extra,
})
const key = (k: string) => TimelineMessage.PressedKey({ key: k, shift: false, alt: false })
const ROW = 36

describe("new dependencies", () => {
	it("links two rows once, in one direction, and finds the row a drag lands on", () => {
		const p = props()
		expect(canLink(p, "p1", "p2")).toBe(true)
		expect(canLink(p, "p4", "p2")).toBe(false)
		expect(canLink(p, "p1", "p1")).toBe(false)
		const dated = (i: Item) => i.values["start"] !== null
		expect(linkTargetAt(p, rows, "p1", ROW + 10, ROW, dated)).toBe("p2")
		// two rows down is the undated one; three is p4
		expect(linkTargetAt(p, rows, "p1", 2 * ROW, ROW, dated)).toBeNull()
		expect(linkTargetAt(p, rows, "p1", 3 * ROW - 12, ROW, dated)).toBe("p4")
		expect(linkTargetAt(p, rows, "p1", -ROW, ROW, dated)).toBeNull()
		// the arrows skip what can't be blocked
		expect(stepLinkTarget(p, rows, "p2", null, 1, dated)).toBeNull()
		expect(stepLinkTarget(p, rows, "p1", "p2", 1, dated)).toBe("p4")
		expect(stepLinkTarget(p, rows, "p4", null, -1, dated)).toBe("p1")
	})

	it("drags a dependency from a bar's dot onto the bar it blocks", () => {
		const s = Story.start(Timeline, props())
		s.send(TimelineMessage.PressedLink({ item: "p1", x: 300, y: 100 }))
		s.send(TimelineMessage.MovedLink({ x: 380, y: 100 + ROW + 4 }))
		expect(s.model.link?.target).toBe("p2")
		s.send(TimelineMessage.ReleasedLink()).emitted(TimelineEvents.RequestedDependency({ from: "p1", to: "p2" }))
		expect(s.model.link).toBeNull()
		expect(s.model.said).toBe("Project 1 now blocks Project 2")
		// let go over nothing it can block, or cancelled, asks for nothing
		s.send(TimelineMessage.PressedLink({ item: "p1", x: 300, y: 100 }))
		s.send(TimelineMessage.MovedLink({ x: 300, y: 100 + 2 * ROW }))
		expect(s.model.link?.target).toBeNull()
		s.send(TimelineMessage.ReleasedLink())
		expect(s.current.emitted).toEqual([])
	})

	it("picks the blocked bar with L, the arrows and Enter; Escape lets go", () => {
		const s = Story.start(Timeline, props())
		s.send(TimelineMessage.FocusedBar({ item: "p1" }))
		s.send(key("l"))
		expect(s.model.link?.target).toBe("p2")
		expect(s.model.said).toContain("Project 1 blocks Project 2")
		s.send(key("ArrowDown"))
		expect(s.model.link?.target).toBe("p4")
		s.send(key("Escape"))
		expect(s.model.link).toBeNull()
		s.send(key("l"))
		s.send(key("Enter")).emitted(TimelineEvents.RequestedDependency({ from: "p1", to: "p2" }))
		// focus stays on the bar it came from
		expect(s.model.focus).toBe("p1")
	})

	it("offers the dot only when linkable and editable", async () => {
		const html = (p: TimelineProps) => Effect.runPromise(HtmlServer.renderToHtml(Timeline, p)).then((r) => r.html)
		expect((await html(props())).match(/data-link="/gu)).toHaveLength(3)
		expect(await html(props({ linkable: false }))).not.toContain("data-link=")
		expect(await html(props({ readOnly: "Archived" }))).not.toContain("data-link=")
		const s = Story.start(Timeline, props({ linkable: false }))
		s.send(TimelineMessage.FocusedBar({ item: "p1" }))
		s.send(key("l"))
		expect(s.model.link ?? null).toBeNull()
	})
})
