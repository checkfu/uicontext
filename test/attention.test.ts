import { describe, expect, it } from "vitest"
import { attentionCount, noticesBetween, titleWithCount, type Watched } from "../src/domain/Attention.ts"
import { notificationsSentence, notificationsWanted } from "../src/Notifications.ts"

const w = (id: string, state: Watched["state"], extra: Partial<Watched> = {}): Watched => ({ id, title: `Task ${id}`, state, ...extra })

describe("attention", () => {
	it("tells of what started waiting, failed, or finished working; not of new things, stops, or the one on screen", () => {
		const before = [w("a", "working"), w("b", "working"), w("c", "done"), w("d", "working"), w("e", "working"), w("f", "working")]
		const after = [w("a", "waiting", { waitingOn: "Run a migration" }), w("b", "done"), w("c", "failed"), w("d", "idle"), w("e", "done"), w("f", "working"), w("g", "waiting")]
		expect(noticesBetween(before, after, ["e"])).toEqual([
			{ id: "a", kind: "waiting", title: "Task a", body: "Needs your answer: Run a migration" },
			{ id: "b", kind: "done", title: "Task b", body: "Finished." },
			{ id: "c", kind: "failed", title: "Task c", body: "Failed." },
		])
		expect(noticesBetween(after, after)).toEqual([])
	})

	it("counts what waits or is unseen, for the tab title", () => {
		expect(attentionCount([w("a", "waiting"), w("b", "done", { unread: true }), w("c", "done"), w("d", "working")])).toBe(2)
		expect(titleWithCount("Agent studio", 0)).toBe("Agent studio")
		expect(titleWithCount("Agent studio", 3)).toBe("(3) Agent studio")
		expect(titleWithCount("Agent studio", 140)).toBe("(99+) Agent studio")
	})
})

describe("notifications in this browser", () => {
	it("keeps the person's choice to turn them off, and says plainly where they stand", () => {
		const store = new Map<string, string>()
		const previous = globalThis.localStorage
		Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } })
		try {
			expect(notificationsWanted()).toBe(true)
			store.set("uicontext.notifications.off", "1")
			expect(notificationsWanted()).toBe(false)
		} finally {
			Object.defineProperty(globalThis, "localStorage", { configurable: true, value: previous })
		}
		expect(notificationsSentence("denied", true)).toBe("Notifications are blocked for this site. Allow them in the browser’s site settings, then come back.")
		expect(notificationsSentence("granted", false)).toBe("Off in this browser. The count in the tab title still tells you.")
		expect(notificationsSentence("granted", true)).toMatch(/^On\./u)
	})
})
