import { HtmlCommand, HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { Inbox, InboxEvents, type InboxItem, InboxMessage, type InboxProps, inboxRows, shownRows } from "../src/Inbox.ts"

// K-INBOX: views, keys, snooze and done, and the server-rendered rows.

const row = (n: number, extra: Partial<InboxItem> = {}): InboxItem => ({
	id: `n${n}`,
	title: `Task ${n}`,
	summary: `Change ${n}`,
	href: `/t/${n}`,
	at: "2026-11-29T10:00:00Z",
	read: false,
	...extra,
})

const items = [
	row(1, { needsYou: true }),
	row(2, { read: true }),
	row(3, { snoozedUntil: "2026-11-30T09:00:00Z" }),
	row(4, { read: true, needsYou: true, closed: "Answered since" }),
]

const props = (extra: Partial<InboxProps> = {}): InboxProps => ({
	label: "Inbox",
	items,
	now: "2026-11-29T12:00:00Z",
	snoozeChoices: [{ label: "Tomorrow", until: "2026-11-30T09:00:00Z" }],
	...extra,
})

describe("Inbox", () => {
	it("hides snoozed rows until they wake, and filters unread", () => {
		const ids = (view: "all" | "unread" | "snoozed", now?: string) =>
			inboxRows(items, view, now ?? "2026-11-29T12:00:00Z").map((i) => i.id)
		expect(ids("all")).toEqual(["n1", "n2", "n4"])
		expect(ids("unread")).toEqual(["n1"])
		expect(ids("snoozed")).toEqual(["n3"])
		expect(ids("all", "2026-11-30T10:00:00Z")).toEqual(["n1", "n2", "n3", "n4"])
	})

	it("orders rows oldest first or unread first, and moves on in that order", () => {
		const p = props({ arrange: true })
		const s = Story.start(Inbox, p)
		const shown = () => shownRows(p, s.model).map((i) => i.id)
		expect(shown()).toEqual(["n1", "n2", "n4"])
		s.send(InboxMessage.PickedOrder({ order: "oldest" }))
		expect(shown()).toEqual(["n4", "n2", "n1"])
		s.send(InboxMessage.ToggledUnreadFirst({ on: true }))
		expect(shown()).toEqual(["n1", "n4", "n2"])
		s.send(InboxMessage.FocusedItem({ item: "n1" }))
		s.send(InboxMessage.PressedKey({ key: "j" }))
		expect(s.model.focus).toBe("n4")
	})

	it("moves with j and k, toggles read with u, and marks done with e, moving on", () => {
		const s = Story.start(Inbox, props())
		s.send(InboxMessage.FocusedItem({ item: "n1" }))
		s.send(InboxMessage.PressedKey({ key: "j" }))
		expect(s.model.focus).toBe("n2")
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(InboxMessage.PressedKey({ key: "u" }))
		s.emitted(InboxEvents.RequestedRead({ items: ["n2"], read: false }))
		s.send(InboxMessage.PressedKey({ key: "e" }))
		s.emitted(InboxEvents.RequestedDone({ item: "n2" }))
		expect(s.model.focus).toBe("n4")
	})

	it("snoozes only until one of the app's choices, and wakes", () => {
		const s = Story.start(Inbox, props())
		s.send(InboxMessage.PressedKey({ key: "s" })).resolve(HtmlCommand.Focus, { found: true })
		expect(s.model.snoozing).toBe("n1")
		s.send(InboxMessage.ClickedSnooze({ item: "n1", until: "2027-01-01T00:00:00Z" }))
		expect(s.current.emitted).toEqual([])
		s.send(InboxMessage.ClickedSnooze({ item: "n1", until: "2026-11-30T09:00:00Z" }))
		s.emitted(InboxEvents.RequestedSnooze({ item: "n1", until: "2026-11-30T09:00:00Z" }))
		// the snoozed row leaves the list: focus goes to its neighbour
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(InboxMessage.ClickedUnsnooze({ item: "n3" }))
		s.emitted(InboxEvents.RequestedSnooze({ item: "n3", until: null }))
	})

	it("wakes a snoozed row with s, as its Wake button does", () => {
		const s = Story.start(Inbox, props())
		s.send(InboxMessage.PickedView({ view: "snoozed" }))
		s.send(InboxMessage.FocusedItem({ item: "n3" }))
		s.send(InboxMessage.PressedKey({ key: "s" }))
		s.emitted(InboxEvents.RequestedSnooze({ item: "n3", until: null }))
		expect(s.model.snoozing).toBeNull()
	})

	it("marks everything read at once", () => {
		const s = Story.start(Inbox, props())
		s.send(InboxMessage.ClickedMarkAllRead())
		s.emitted(InboxEvents.RequestedRead({ items: ["n1"], read: true }))
	})

	it("undoes the last change with z, even once the list is empty", () => {
		const s = Story.start(Inbox, props({ undo: { id: "change-7", text: "Done: Task 1" } }))
		s.send(InboxMessage.PressedKey({ key: "z" }))
		s.emitted(InboxEvents.RequestedUndo({ id: "change-7" }))
		s.send(InboxMessage.ClickedUndo())
		s.emitted(InboxEvents.RequestedUndo({ id: "change-7" }))
		const empty = Story.start(Inbox, props({ items: [], undo: { id: "change-8", text: "Done: Task 2" } }))
		empty.send(InboxMessage.PressedKey({ key: "z" }))
		empty.emitted(InboxEvents.RequestedUndo({ id: "change-8" }))
		const none = Story.start(Inbox, props())
		none.send(InboxMessage.PressedKey({ key: "z" }))
		expect(none.current.emitted).toEqual([])
	})

	it("hands focus on when a row leaves: to its neighbour, or to the empty state", () => {
		const s = Story.start(Inbox, props({ items: [row(1), row(2)] }))
		s.send(InboxMessage.FocusedItem({ item: "n2" }))
		s.send(InboxMessage.ClickedDone({ item: "n2" }))
		s.emitted(InboxEvents.RequestedDone({ item: "n2" }))
		expect(s.model.focus).toBe("n1")
		const last = Story.start(Inbox, props({ items: [row(1)] }))
		last.send(InboxMessage.PressedKey({ key: "e" }))
		last.emitted(InboxEvents.RequestedDone({ item: "n1" }))
		expect(last.model.focus).toBeNull()
	})

	it("closing the snooze choices without one keeps the row and its focus", () => {
		const s = Story.start(Inbox, props())
		s.send(InboxMessage.PressedKey({ key: "s" })).resolve(HtmlCommand.Focus, { found: true })
		expect(s.model.snoozing).toBe("n1")
		s.send(InboxMessage.ToggledSnooze({ item: "n1", open: false }))
		expect(s.model.snoozing).toBeNull()
		expect(s.current.emitted).toEqual([])
	})

	it("shows the undo bar with its key, and tells agents about it", async () => {
		const { html } = await Effect.runPromise(
			HtmlServer.renderToHtml(Inbox, props({ undo: { id: "c1", text: "Done: Task 1" } })),
		)
		expect(html).toContain("Done: Task 1")
		expect(html).toContain('aria-keyshortcuts="z"')
	})

	it("renders rows as links with their state in words, and one Tab stop", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Inbox, props()))
		expect(html).toContain('href="/t/1"')
		expect(html).toContain('aria-label="Task 1. Needs you. Change 1. Unread"')
		expect(html).toContain("Answered since")
		expect(html).not.toContain("Change 3")
		expect(html.match(/tabindex="0"/gu)?.length).toBe(1)
	})

	it("carries a short time for a narrow inbox, so the title keeps the width", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Inbox, props()))
		expect(html).toContain("2 hours ago")
		expect(html).toContain("2h ago")
	})

	it("lets summaries run to two lines", async () => {
		const one = (await Effect.runPromise(HtmlServer.renderToHtml(Inbox, props()))).html
		const two = (await Effect.runPromise(HtmlServer.renderToHtml(Inbox, props({ preview: "two-lines" })))).html
		expect(two).not.toBe(one)
	})
})
