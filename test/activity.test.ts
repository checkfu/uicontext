import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import {
	Activity,
	type ActivityEntry,
	ActivityEvents,
	ActivityMessage,
	entryText,
	groupEntries,
	timeText,
} from "../src/Activity.ts"
import type { Actor } from "../src/domain/Actor.ts"
import { run } from "./kit-harness.ts"
import { agentPage } from "./agent-harness.ts"

// K-ACTIVITY: grouping, wording, relative times, restore, and the server-rendered feed.

const ada: Actor = { id: "ada", name: "Ada", kind: "person" }
const agent: Actor = { id: "scout", name: "Scout", kind: "agent" }

const entries: ReadonlyArray<ActivityEntry> = [
	{ id: "a", actor: ada, action: "created the issue", at: "2026-11-29T10:00:00Z" },
	{ id: "b", actor: ada, action: "set the priority to", to: { label: "High" }, at: "2026-11-29T10:03:00Z" },
	{
		id: "c",
		actor: agent,
		onBehalfOf: ada,
		via: "team chat",
		action: "added the label",
		to: { label: "Bug" },
		at: "2026-11-29T10:04:00Z",
	},
	{ id: "d", actor: ada, action: "edited the description", restore: "Restore", at: "2026-11-29T10:05:00Z" },
]

describe("Activity", () => {
	it("groups one actor's changes a few minutes apart, but never across actors or restorable versions", () => {
		expect(groupEntries(entries).map((g) => g.map((e) => e.id))).toEqual([["a", "b"], ["c"], ["d"]])
	})

	it("words an agent's entry with the person it acted for", () => {
		expect(entryText(entries[2]!)).toBe("Scout for Ada via team chat added the label to Bug")
	})

	it("says how long ago", () => {
		expect(timeText("2026-11-29T10:00:00Z", "2026-11-29T12:00:00Z", "en")).toBe("2 hours ago")
		expect(timeText("2026-11-29T11:59:40Z", "2026-11-29T12:00:00Z", "en")).toBe("this minute")
	})

	it("asks to restore only an entry that can be restored", () => {
		const s = Story.start(Activity, { label: "Activity", entries })
		s.send(ActivityMessage.ClickedRestore({ entry: "a" }))
		expect(s.current.emitted).toEqual([])
		s.send(ActivityMessage.ClickedRestore({ entry: "d" }))
		s.emitted(ActivityEvents.RequestedRestore({ entry: "d" }))
		const off = Story.start(Activity, { label: "Activity", entries, restoreDisabled: "A generation is in progress" })
		off.send(ActivityMessage.ClickedRestore({ entry: "d" }))
		expect(off.current.emitted).toEqual([])
	})

	it("renders the newest entries with a way to show earlier ones", async () => {
		const many = Array.from({ length: 30 }, (_, i): ActivityEntry => ({
			id: `e${i}`,
			actor: i % 2 === 0 ? ada : agent,
			action: `step ${i}`,
			at: `2026-11-29T${String(i % 24).padStart(2, "0")}:00:00Z`,
		}))
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Activity, { label: "Activity", entries: many }))
		expect(html).toContain("Show 10 earlier")
		expect(html).toContain("step 29")
		expect(html).not.toContain("step 9<")
		expect(html).toContain('aria-label="Activity"')
	})

	// entries a device sent late, or an import added, come out of order across midnight
	it("draws each day once when entries come out of order", async () => {
		const mixed = ["2026-11-28T10:00:00Z", "2026-11-29T10:00:00Z", "2026-11-28T11:00:00Z"].map((at, i): ActivityEntry => ({ id: `m${i}`, actor: ada, action: `step ${i}`, at }))
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Activity, { label: "Activity", entries: mixed, timeZone: "UTC", locale: "en-US" }))
		expect(html.match(/<h3/gu)?.length).toBe(2)
		expect(html.indexOf("step 2")).toBeLessThan(html.indexOf("step 1"))
	})

	it("renders each newest-first revision with its actor, value, and provenance", async () => {
		const newest = [
			{ id: "new", actor: ada, action: "changed Status", to: { label: "Done" }, via: "Grid", at: "2026-11-29T10:03:00Z" },
			{ id: "prior", actor: ada, action: "changed Priority", to: { label: "High" }, via: "Grid", at: "2026-11-29T10:02:00Z" },
			{ id: "old", actor: ada, action: "created the record", at: "2026-11-29T10:00:00Z" },
		]
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Activity, {
			label: "Revision history", entries: newest, shown: 2, order: "newest-first", presentation: "compact",
		}))
		expect(html.match(/<li\b/gu)).toHaveLength(2)
		expect(html.match(/>Ada<\/span>/gu)).toHaveLength(2)
		expect(html.match(/via Grid/gu)).toHaveLength(2)
		expect(html).toMatch(/changed Status[\s\S]*Done[\s\S]*changed Priority[\s\S]*High[\s\S]*<\/ol>[\s\S]*Show 1 earlier/u)
		expect(html).not.toContain("created the record")
	})

	it("says in view why Restore is off, and each Restore names the reason", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Activity, {
			label: "Activity", entries, restoreDisabled: "A generation is in progress",
		}))
		const id = /<p id="([^"]+)"[^>]*>A generation is in progress<\/p>/u.exec(html)?.[1]
		expect(id).toBeDefined()
		const restore = /<button[^>]*>Restore[^<]*<\/button>/u.exec(html)?.[0] ?? ""
		expect(restore).toContain("disabled")
		expect(restore).toContain(`aria-describedby="${id}"`)
		expect(html).not.toContain('title="A generation is in progress"')
	})

	it("reports the newest fifteen entries in the supplied order to the agent", () => run(Effect.gen(function* () {
		const newest = Array.from({ length: 24 }, (_, i) => ({ id: `e${i}`, actor: ada, action: `revision ${i}`, at: "2026-11-29T10:00:00Z" }))
		const page = yield* agentPage(Activity, { label: "Revisions", entries: newest, order: "newest-first", presentation: "compact" }, ["Activity.*"])
		const snapshot = yield* page.snapshot()
		expect(snapshot.components[0].state.latest.map((entry: { id: string }) => entry.id)).toEqual(newest.slice(0, 15).map(({ id }) => id))
	})))
})
