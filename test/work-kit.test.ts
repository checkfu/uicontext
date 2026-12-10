import { Story } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { columnLetter, type DeliverableContent, deliverableDetail, DeliverableViewer, DeliverableViewerEvents, DeliverableViewerMessage } from "../src/Deliverable.ts"
import { PermissionRequest } from "../src/PermissionSheet.ts"
import { pluginMenuEntries } from "../src/PluginMenu.ts"
import { formatWorked, RunSummary } from "../src/RunSummary.ts"
import { nextRun, ScheduleForm, ScheduleFormEvents, ScheduleFormMessage, scheduleSentence } from "../src/ScheduledTasks.ts"
import { WorkRail } from "../src/WorkRail.ts"
import { serverHtml } from "./kit-harness.ts"

// The Work kit: the deliverable viewer pages and asks, schedules read as sentences and find their
// next run, a run folds into "Worked for", the + menu lists connectors and commands, and the rail
// and permission request say what they hold.

const deck: DeliverableContent = { _tag: "Slides", slides: [{ cover: true, title: "Q3" }, { title: "Revenue" }, { title: "Forecast" }] }
const sheet: DeliverableContent = { _tag: "Sheet", sheets: [
	{ name: "Summary", columns: [{ label: "Item" }], rows: [["A"]] },
	{ name: "Detail", columns: [{ label: "Item" }], rows: [["B"]] },
] }

describe("K-DELIVERABLE", () => {
	it("opens on the page asked for, pages within the file, and asks the app to download, expand and close", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(DeliverableViewer, { id: "d", name: "Q3.pptx", content: deck, initialPage: 9 })
			expect(s.model.page).toBe(2)
			s.send(DeliverableViewerMessage.ClickedNext())
			expect(s.model.page).toBe(2)
			s.send(DeliverableViewerMessage.PressedPageKey({ key: "Home" }))
			expect(s.model.page).toBe(0)
			s.send(DeliverableViewerMessage.PressedPageKey({ key: "ArrowRight" }))
			s.send(DeliverableViewerMessage.ClickedPrevious())
			s.send(DeliverableViewerMessage.ClickedPrevious())
			expect(s.model.page).toBe(0)
			s.send(DeliverableViewerMessage.PickedPage({ page: 1 }))
			expect(s.model.page).toBe(1)
			s.send(DeliverableViewerMessage.PickedZoom({ zoom: "150" }))
			expect(s.model.zoom).toBe("150")
			s.send(DeliverableViewerMessage.ClickedDownload()).emitted(DeliverableViewerEvents.RequestedDownload({ id: "d" }))
			s.send(DeliverableViewerMessage.ClickedExpand()).emitted(DeliverableViewerEvents.RequestedExpand({ id: "d", expanded: true }))
			s.send(DeliverableViewerMessage.ClickedClose()).emitted(DeliverableViewerEvents.RequestedClose({ id: "d" }))
		}))))

	it("switches only to sheets the file has", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(DeliverableViewer, { id: "s", name: "Recon.xlsx", content: sheet })
			s.send(DeliverableViewerMessage.PickedSheet({ sheet: 1 }))
			expect(s.model.sheet).toBe(1)
			s.send(DeliverableViewerMessage.PickedSheet({ sheet: 5 }))
			expect(s.model.sheet).toBe(1)
		}))))

	it("names columns as a spreadsheet does, and counts in words", () => {
		expect([0, 25, 26, 27, 701].map(columnLetter)).toEqual(["A", "Z", "AA", "AB", "ZZ"])
		expect(deliverableDetail(deck, "en-US")).toBe("3 slides")
		expect(deliverableDetail(sheet, "en-US")).toBe("2 sheets")
	})
})

describe("K-SCHEDULED-TASKS", () => {
	it("says a schedule as a sentence", () => {
		expect(scheduleSentence({ repeat: "weekly", day: 5, time: "09:00" })).toBe("Every Friday at 9:00 AM")
		expect(scheduleSentence({ repeat: "weekdays", time: "07:30" })).toBe("Every weekday at 7:30 AM")
		expect(scheduleSentence({ repeat: "monthly", day: 22, time: "13:15" })).toBe("On the 22nd of every month at 1:15 PM")
		expect(scheduleSentence({ repeat: "once", date: "2026-12-08", time: "08:00" })).toBe("Once, Dec 8 at 8:00 AM")
	})

	it("finds the next run in the reader's time zone, and none for a date that's passed", () => {
		// Wednesday Dec 2, 2026, 10:00 in New York
		const now = "2026-12-02T15:00:00.000Z"
		expect(nextRun({ repeat: "weekly", day: 5, time: "09:00" }, now, "America/New_York")).toBe("2026-12-04T14:00:00.000Z")
		expect(nextRun({ repeat: "daily", time: "09:00" }, now, "America/New_York")).toBe("2026-12-03T14:00:00.000Z")
		expect(nextRun({ repeat: "weekdays", time: "11:00" }, now, "America/New_York")).toBe("2026-12-02T16:00:00.000Z")
		expect(nextRun({ repeat: "monthly", day: 1, time: "09:00" }, now, "America/New_York")).toBe("2027-01-01T14:00:00.000Z")
		expect(nextRun({ repeat: "once", date: "2026-11-30", time: "09:00" }, now, "America/New_York")).toBeUndefined()
	})

	it("hands over a draft only when it has a name and what to do", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ScheduleForm, { initial: { title: "Pipeline review" } })
			s.send(ScheduleFormMessage.SubmittedForm())
			expect(s.model.tried).toBe(true)
			s.send(ScheduleFormMessage.UpdatedInstruction({ value: "Refresh the sheet" }))
			s.send(ScheduleFormMessage.PickedRepeat({ value: "monthly" }))
			s.send(ScheduleFormMessage.PickedDay({ value: "31" }))
			s.send(ScheduleFormMessage.SubmittedForm()).emitted(ScheduleFormEvents.RequestedSubmit({
				draft: { title: "Pipeline review", instruction: "Refresh the sheet", schedule: { repeat: "monthly", time: "09:00", day: 28 } },
			}))
		}))))
})

describe("K-RUN-SUMMARY", () => {
	it("says how long a run took, short", () => {
		expect([0, 45, 60, 150, 3600, 3720].map(formatWorked)).toEqual(["0s", "45s", "1m", "2m 30s", "1h", "1h 2m"])
	})

	it("folds once done, and opens while working", async () => {
		const receipts = [{ id: "1", kind: "browser" as const, text: "Opened the pricing page", actions: ["Click"] }]
		const done = await serverHtml((h) => RunSummary(h, { seconds: 150, running: false, receipts }))
		expect(done).toContain("Worked for 2m 30s")
		expect(done).not.toMatch(/<details[^>]* open/u)
		const working = await serverHtml((h) => RunSummary(h, { seconds: 42, running: true, receipts, current: "Reading" }))
		expect(working).toContain("Working · 42s")
		expect(working).toMatch(/<details[^>]* open/u)
	})
})

describe("K-PLUGIN-MENU and the rest", () => {
	it("lists connectors to tick and each plugin's commands", () => {
		const entries = pluginMenuEntries({
			plugins: [{ id: "sales", name: "Sales", commands: [{ name: "call-prep", description: "Prep a call" }] }],
			connectors: [{ id: "mail", name: "Mail", included: false }, { id: "crm", name: "CRM", included: false, disconnected: true }],
		})
		expect(entries.map((e) => e._tag)).toEqual(["Submenu", "Submenu"])
		expect(entries[0]).toMatchObject({ entries: [{ _tag: "Checkbox", value: "connector:mail", checked: false }, { disabled: true, description: "Not connected" }] })
		expect(entries[1]).toMatchObject({ entries: [{ _tag: "Label", label: "Sales" }, { value: "command:sales:call-prep", label: "/call-prep", description: "Prep a call" }] })
	})

	it("counts progress in the rail and says a request's answer as a receipt", async () => {
		const rail = await serverHtml((h) => WorkRail(h, {
			progress: [{ id: "1", label: "Read", status: "done" }, { id: "2", label: "Write", status: "in-progress" }],
			outputs: [], context: { connectors: [] }, open: ["progress"], onToggle: () => undefined as never,
		}))
		expect(rail).toContain("1 of 2")
		expect(rail).toContain("Files the task makes show here.")
		const answered = await serverHtml((h) => PermissionRequest(h, {
			agent: "Work", state: "allowed", onAllow: undefined as never, onDeny: undefined as never,
			apps: [{ id: "a", name: "Mail", mark: { letter: "M", tone: "red" }, scope: "full" }, { id: "b", name: "Calendar", mark: { letter: "C", tone: "blue" }, scope: "view" }],
		}))
		expect(answered).toContain("Mail and Calendar")
	})
})
