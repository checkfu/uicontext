import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { arrangeWorkspaces, defaultWorkspaceDisplay, displayEntries, displayPicked, dueToArchive, foldWorking, statusGroupName, WorkspaceListEvents } from "../src/WorkspaceList.core.ts"
import { WorkspaceList as WebWorkspaceList } from "../src/WorkspaceList.ts"
import { WorkspaceList } from "../src/native/WorkspaceList.ts"
import { workspaceListLabels } from "../src/locale/en/workspaceList.ts"
import { sampleNow, sampleWorkspaces } from "../www/src/examples/_shared/workspaces.ts"
import { ssr, textOf } from "./kit-harness.ts"
import { role, run } from "./hosts/native.ts"

// A Workspace List arranged as the person chose: grouped, ordered, working agents folded, finished ones archived, rows marked done.

const say = (key: keyof typeof workspaceListLabels): string => workspaceListLabels[key]
const names = { statusName: statusGroupName, allName: "Workspaces" }
const press = { x: 0, y: 0 }

describe("workspace list", () => {
	it("groups by repository, by status in the order a person deals with them, or not at all", () => {
		const repo = arrangeWorkspaces(sampleWorkspaces, defaultWorkspaceDisplay, names)
		expect(repo.map((g) => g.name)).toEqual(["fieldwork/web", "fieldwork/api"])
		expect(repo[0]?.workspaces.map((w) => w.id)).toEqual(["dark-mode", "onboarding", "invoices", "date-picker"])
		const status = arrangeWorkspaces(sampleWorkspaces, { grouping: "status", ordering: "activity" }, names)
		expect(status.map((g) => g.name)).toEqual(["Needs you", "Checks failed", "Conflicts", "Ready to merge", "Checks running", "Working", "Setting up", "Idle", "Merged"])
		expect(status.every((g) => g.readOnly === true)).toBe(true)
		const all = arrangeWorkspaces(sampleWorkspaces, { grouping: "none", ordering: "title" }, { ...names, collapsed: new Set(["all"]) })
		expect(all).toHaveLength(1)
		expect(all[0]?.collapsed).toBe(true)
		expect(all[0]?.workspaces[0]?.title).toBe("Dark mode for settings")
		expect(Object.keys(all[0]?.workspaces[0] ?? {})).not.toContain("activeAt")
	})

	it("folds working agents but keeps the open one and unread ones", () => {
		const rows = arrangeWorkspaces(sampleWorkspaces, defaultWorkspaceDisplay, names)[0]!.workspaces
		expect(foldWorking(rows, undefined)).toMatchObject({ folded: 2 })
		expect(foldWorking(rows, "dark-mode").rows.map((r) => r.id)).toEqual(["dark-mode", "invoices", "date-picker"])
	})

	it("archives only finished workspaces left alone past the delay", () => {
		expect(dueToArchive(sampleWorkspaces, null, sampleNow)).toEqual([])
		expect(dueToArchive(sampleWorkspaces, 1, sampleNow)).toEqual(["date-picker"])
		expect(dueToArchive(sampleWorkspaces, 24, sampleNow)).toEqual([])
		expect(dueToArchive([{ id: "x", status: "idle", done: true, activeAt: "2026-12-10T10:00:00Z" }], 1, sampleNow)).toEqual(["x"])
	})

	it("offers the display in one menu, and a pick changes only what it names", () => {
		const entries = displayEntries(defaultWorkspaceDisplay, say)
		expect(entries.filter((e) => e._tag === "Radio").map((e) => e._tag === "Radio" && e.group)).toEqual(["grouping", "ordering"])
		expect(entries.filter((e) => e._tag === "Checkbox").map((e) => e._tag === "Checkbox" && e.label)).toEqual(["Fold working agents", "What it’s doing", "Branch", "Change size", "Last active", "Owner"])
		expect(displayPicked(defaultWorkspaceDisplay, { _tag: "RequestedPickRadio", group: "grouping", value: "status" })?.grouping).toBe("status")
		expect(displayPicked(defaultWorkspaceDisplay, { _tag: "RequestedPickRadio", group: "grouping", value: "repository" })).toBeUndefined()
		expect(displayPicked(defaultWorkspaceDisplay, { _tag: "RequestedPickRadio", group: "archiveAfter", value: "72" })?.archiveAfter).toBe(72)
		expect(displayPicked(defaultWorkspaceDisplay, { _tag: "RequestedPickRadio", group: "archiveAfter", value: "5" })).toBeUndefined()
		expect(displayPicked(defaultWorkspaceDisplay, { _tag: "RequestedToggle", value: "foldWorking", checked: true })?.foldWorking).toBe(true)
		expect(displayPicked(defaultWorkspaceDisplay, { _tag: "RequestedToggle", value: "fact:branch", checked: false })?.facts).toEqual(["activity", "change", "age", "owner"])
	})

	it("draws a done button per row in the browser, and the folded agents as one row", async () => {
		const groups = arrangeWorkspaces(sampleWorkspaces, defaultWorkspaceDisplay, names)
		const html = await ssr(WebWorkspaceList, { label: "Workspaces", groups, current: "audit", can: ["done", "archive"], display: { ...defaultWorkspaceDisplay, foldWorking: true } })
		expect(html).toContain("aria-label=\"Mark Retry webhook deliveries done\"")
		expect(html).toContain("aria-label=\"Archive Retry webhook deliveries\"")
		expect(textOf(html)).toContain("2 agents working")
		expect(textOf(html)).not.toContain("Dark mode for settings")
	})

	it("says a workspace that changed a moment ago is \"now\", not \"now ago\"", async () => {
		const groups = arrangeWorkspaces(sampleWorkspaces, defaultWorkspaceDisplay, names).map((group) => ({
			...group,
			workspaces: group.workspaces.map((row, index) => ({ ...row, age: index === 0 ? "now" : "2h" })),
		}))
		const html = await ssr(WebWorkspaceList, { label: "Workspaces", groups, current: "audit", can: ["done", "archive"], display: defaultWorkspaceDisplay })
		const words = textOf(html)
		expect(words).not.toContain("now ago")
		expect(words).toContain("now")
		expect(words).toContain("2h ago")
	})

	it("marks done with a tap on a phone, archives from a long press, and opens folded agents", () =>
		run(Effect.gen(function* () {
			const groups = arrangeWorkspaces(sampleWorkspaces, defaultWorkspaceDisplay, names)
			const play = yield* Play.make(WorkspaceList, { label: "Workspaces", groups, current: "audit", can: ["done", "archive"], display: { ...defaultWorkspaceDisplay, foldWorking: true } })
			yield* play.fire(role("button", { name: "Mark Retry webhook deliveries done" }), "press", press)
			expect(play.root.emitted.at(-1)).toEqual(WorkspaceListEvents.RequestedDone({ workspace: "webhooks" }))
			yield* play.fire(Locator.testId("workspace-config"), "longPress", press)
			yield* play.fire(role("menuitem", { name: "Archive" }), "press", press)
			expect(play.root.emitted.at(-1)).toEqual(WorkspaceListEvents.RequestedArchive({ workspace: "config" }))
			yield* play.expect(Locator.testId("workspace-dark-mode")).toBeAbsent()
			yield* play.fire(Locator.testId("workspace-working-web"), "press", press)
			yield* play.expect(Locator.testId("workspace-dark-mode")).toExist()
			yield* play.fire(Locator.testId("workspace-dark-mode"), "press", press)
			expect(play.root.emitted.at(-1)).toEqual(WorkspaceListEvents.RequestedOpen({ workspace: "dark-mode", href: "#workspace-dark-mode" }))
		})))

	it("names its rows with the list's own noun, on both hosts", () =>
		run(Effect.gen(function* () {
			const groups = [{ id: "web", name: "fieldwork/web", workspaces: [] }]
			const html = yield* Effect.promise(() => ssr(WebWorkspaceList, { label: "Sessions", groups, noun: "session" }))
			expect(textOf(html)).toContain("New session")
			expect(textOf(html)).toContain("No sessions yet")
			expect(textOf(yield* Effect.promise(() => ssr(WebWorkspaceList, { label: "Workspaces", groups })))).toContain("New workspace")
			const play = yield* Play.make(WorkspaceList, { label: "People", groups, noun: "person", nouns: "people" })
			yield* play.expect(Locator.text("New person")).toExist()
			yield* play.expect(Locator.text("No people yet")).toExist()
		})))

	it("picks rows in the browser while `selected` is set: each row is a checkbox, with no hover actions", async () => {
		const groups = arrangeWorkspaces(sampleWorkspaces, defaultWorkspaceDisplay, names)
		const html = await ssr(WebWorkspaceList, { label: "Workspaces", groups, can: ["done", "archive"], selected: ["webhooks"] })
		expect(html).toMatch(/role="checkbox" aria-checked="true"[^>]*>[\s\S]*?Retry webhook deliveries/u)
		expect(html).toContain('aria-checked="false"')
		expect(html).not.toContain("aria-label=\"Mark Retry webhook deliveries done\"")
		expect(html).not.toContain('href="#workspace-webhooks"')
	})

	it("starts picking from Select on a phone's long press, then a tap picks and unpicks", () =>
		run(Effect.gen(function* () {
			const groups = arrangeWorkspaces(sampleWorkspaces, defaultWorkspaceDisplay, names)
			const plain = yield* Play.make(WorkspaceList, { label: "Workspaces", groups, can: ["select", "done", "archive"] })
			yield* plain.fire(Locator.testId("workspace-config"), "longPress", press)
			yield* plain.fire(role("menuitem", { name: "Select" }), "press", press)
			expect(plain.root.emitted.at(-1)).toEqual(WorkspaceListEvents.RequestedPick({ workspace: "config", picked: true }))
			const picking = yield* Play.make(WorkspaceList, { label: "Workspaces", groups, can: ["select", "done", "archive"], selected: ["config"] })
			yield* picking.expect(role("button", { name: "Mark Retry webhook deliveries done" })).toBeAbsent()
			yield* picking.fire(Locator.testId("workspace-config"), "press", press)
			expect(picking.root.emitted.at(-1)).toEqual(WorkspaceListEvents.RequestedPick({ workspace: "config", picked: false }))
			yield* picking.fire(Locator.testId("workspace-webhooks"), "press", press)
			expect(picking.root.emitted.at(-1)).toEqual(WorkspaceListEvents.RequestedPick({ workspace: "webhooks", picked: true }))
		})))
})
