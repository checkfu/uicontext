import { Effect, Layer } from "effect"
import { automationText, draftAutomation, draftChoices, newDraft, pickedDraft } from "../../src/domain/Automation.ts"
import { trailOf } from "../../src/domain/PageTree.ts"
import { describe, expect, it } from "vitest"
import { unzipFiles, zipFiles } from "../../src/domain/Zip.ts"
import { attached, attachedFiles, chatOpening, attachEntries, detached, everywhere, historyEntries, MAX_ATTACHED, noFilters, openSources, pickedSource, scopeOfValue, scopeValue, sourcesLabel, toggledSource } from "../../src/templates/doc-workspace/domain/Brain.ts"
import { pageTemplates, templateBlocks } from "../../src/templates/doc-workspace/domain/Templates.ts"
import { verificationLabel, verificationState } from "../../src/templates/doc-workspace/components/VerifiedBadge.ts"
import { isQuestion } from "../../src/templates/doc-workspace/components/SearchModal.ts"
import { browsable, fieldsOf, importNote, inboxBadge, isNotice, me, unreadNotices, nameOf, outsidePages, pageTrail, people, shareCandidates, standingOf } from "../../src/templates/doc-workspace/domain/Doc.ts"
import { appConnector, applyAppChange, tokenKey, visibleApps } from "../../src/templates/doc-workspace/domain/Settings.ts"
import { databaseCsv } from "../../src/templates/doc-workspace/domain/Export.ts"
import { digestOn, hourLabel, ownLevel } from "../../src/templates/doc-workspace/domain/Notify.ts"
import { databaseHref, DocWorkspaceRoute, formHref, notificationsHref, settingsHref, pageHref } from "../../src/templates/doc-workspace/routes.ts"
import { Docs, DocsFixture } from "../../src/templates/doc-workspace/services/Docs.ts"
import { SampleLatency, sampleTimeAt } from "../../src/templates/shared/sample.ts"
import { DatabasePage } from "../../src/templates/doc-workspace/pages/databases/DatabasePage.ts"
import { DatabaseLoading, SANS } from "../../src/templates/doc-workspace/components/DatabaseLazy.ts"
import { defaultTheme } from "../../src/themeValues.ts"
import { collectionsSeed } from "../../src/templates/doc-workspace/services/seed.ts"
import type { Html } from "effect/ui/html"
import { DocWorkspaceApp } from "../../src/templates/doc-workspace/App.ts"
import { serverHtml, ssr, textOf } from "../kit-harness.ts"
import { Story } from "effect/ui/testing"
import { CanvasViewportEvents } from "../../src/canvas/Viewport.core.ts"
import { create } from "../../src/canvas/Scene.ts"
import { WhiteboardLogic, WhiteboardMessage } from "../../src/templates/doc-workspace/components/Whiteboard.core.ts"

// The company brain's sample service: what a backend must do for the template to work, checked
// against the in-memory implementation; the search and answers it gives; and the routes.

const shift = (iso: string, days: number) => new Date(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

const run = <A, E>(effect: Effect.Effect<A, E, Docs>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Docs.sample), Effect.provide(Layer.succeed(SampleLatency, 0))))

describe("company brain: sample Docs service", () => {
	it("adds members and invited emails to a page's sharing, and offers only who isn't on it", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const before = (yield* docs.page("p-spec")).sharing.entries
			const candidate = shareCandidates(before)[0]!
			expect(before.some((e) => e.id === candidate.id)).toBe(false)
			yield* docs.changeSharing({ add: { ids: [candidate.id, "new.hire@example.com"], role: "comment" } })
			const after = (yield* docs.page("p-spec")).sharing.entries
			expect(after.find((e) => e.id === candidate.id)).toMatchObject({ name: candidate.name, role: "comment" })
			expect(after.find((e) => e.id === "new.hire@example.com")).toMatchObject({ detail: "Invited", role: "comment" })
			expect(shareCandidates(after).some((c) => c.id === candidate.id)).toBe(false)
		})))

	it("takes a suggested change into the page, says when the page moved under one, and settles the rest", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const [suggestion] = (yield* docs.page("p-onboarding")).suggestions
			expect(suggestion!.changes.length).toBe(3)
			expect(yield* docs.decideChange({ page: "p-onboarding", suggestion: suggestion!.id, index: 0, how: "accept", force: false })).toBeNull()
			const after = yield* docs.page("p-onboarding")
			expect(after.page.blocks.some((b) => b.content.some((i) => i.text.startsWith("Your laptop arrives 2 working days")))).toBe(true)
			// someone edits the line the next change rewrites
			const target = suggestion!.changes[1]!.change.block
			yield* docs.editPage("p-onboarding", { blocks: after.page.blocks.map((b) => (b.id === target ? { ...b, content: [{ text: "Edited meanwhile." }] } : b)) })
			expect(yield* docs.decideChange({ page: "p-onboarding", suggestion: suggestion!.id, index: 1, how: "accept", force: false })).toBe("edited")
			expect((yield* docs.page("p-onboarding")).suggestions[0]!.changes[1]!.conflict).toBe("edited")
			yield* docs.settleSuggestion({ page: "p-onboarding", suggestion: suggestion!.id, how: "reject" })
			expect((yield* docs.page("p-onboarding")).suggestions).toEqual([])
		})))

	it("starts the stress case with a deep tree, many subpages and odd titles, each page a link", () =>
		Effect.runPromise(Effect.gen(function* () {
			const workspace = yield* (yield* Docs).workspace
			const byId = new Map(workspace.pages.map((p) => [p.id, p]))
			let depth = 0
			for (let p = byId.get("p-deep-12"); p?.parent != null; p = byId.get(p.parent)) depth++
			expect(depth).toBeGreaterThanOrEqual(12)
			expect(workspace.pages.filter((p) => p.parent === "p-w-german").length).toBe(240)
			expect(workspace.pages.map((p) => p.title)).toEqual(expect.arrayContaining(["", "x", "Benachrichtigungseinstellungen"]))
		}).pipe(Effect.provide(Docs.sample), Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(DocsFixture, "worst"))))))

	it("lists the tree in seven teamspaces, with each page's facts", () =>
		run(Effect.gen(function* () {
			const workspace = yield* (yield* Docs).workspace
			expect(workspace.pages.length).toBeGreaterThanOrEqual(55)
			expect(workspace.teamspaces.map((t) => t.name)).toEqual(["Company", "Engineering", "Product", "People", "Sales", "Design", "Finance"])
			for (const t of workspace.teamspaces) expect(workspace.pages.find((p) => p.id === t.page)?.parent ?? null).toBeNull()
			expect(workspace.pages.find((p) => p.id === "p-spec")).toMatchObject({ title: "Shared calendars spec", parent: "p-product", href: "/pages/p-spec" })
			expect(workspace.info["p-handbook"]).toMatchObject({ kind: "wiki", owner: "ana" })
			expect(workspace.info["p-roadmap"]?.database).toBe(true)
			expect(workspace.trashed).toBe(1)
		})))

	it("writes every page mention as a link to a page that exists, or one Freya can't open", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const ids = new Set((yield* docs.workspace).pages.map((p) => p.id))
			const closed = new Set<string>()
			for (const id of ids) {
				const { page } = yield* docs.page(id)
				for (const block of page.blocks) for (const inline of block.content) {
					expect(inline.text).not.toContain("@[")
					if (inline.mention?.kind === "page" && !ids.has(inline.mention.id)) closed.add(inline.mention.id)
				}
			}
			expect([...closed]).toEqual(["p-board"])
		})))

	it("asks for access to a page Freya can't open, and lets someone in from the inbox", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			expect((yield* Effect.flip(docs.page("p-board")))._tag).toBe("PageNotFound")
			expect(yield* docs.myRequest("p-board")).toEqual({ status: "none" })
			yield* docs.requestAccess("p-board", "view", "For the board prep")
			expect(yield* docs.myRequest("p-board")).toEqual({ status: "asked", role: "view" })
			const ask = (yield* docs.inbox).find((i) => i.kind === "access")
			expect(ask).toMatchObject({ page: "p-strategy", actor: "kofi", access: { request: "r-kofi", role: "edit" } })
			expect((yield* docs.inbox)[0]?.kind).toBe("access")
			yield* docs.answerRequest("r-kofi", "edit")
			expect((yield* docs.inbox).some((i) => i.kind === "access")).toBe(false)
			expect((yield* docs.page("p-strategy")).sharing.entries).toContainEqual(expect.objectContaining({ id: "kofi", role: "edit" }))
		})))

	it("publishes a page with the pages under it, and takes them off the web with it", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			// the handbook is on the web, so its policies are public through it
			const handbook = (yield* docs.page("p-handbook")).web.published
			expect(handbook).toMatchObject({ link: "handbook-k3v9", indexing: true })
			expect((yield* docs.page("p-pto")).web).toMatchObject({ published: null, via: { id: "p-handbook", title: "Employee handbook" } })
			const pto = yield* docs.publicPage("handbook-k3v9", "p-pto")
			expect(pto.trail.map((p) => p.id)).toEqual(["p-handbook", "p-pto"])
			// a mention of another page under the handbook links to its public copy; others aren't links
			const handbookPage = yield* docs.publicPage("handbook-k3v9", null)
			const mentions = handbookPage.page.blocks.flatMap((b) => b.content.flatMap((i) => (i.mention === undefined ? [] : [i.mention])))
			expect(mentions.find((m) => m.id === "p-pto")?.href).toBe("/public/handbook-k3v9?page=p-pto")
			expect((yield* Effect.flip(docs.publicPage("handbook-k3v9", "p-spec")))._tag).toBe("PageNotFound")
			yield* docs.publishPage("p-handbook", { published: true, indexing: false })
			expect((yield* docs.page("p-handbook")).web.published).toMatchObject({ link: "handbook-k3v9", indexing: false })
			yield* docs.publishPage("p-handbook", { published: false, indexing: false })
			expect((yield* Effect.flip(docs.publicPage("handbook-k3v9", "p-pto")))._tag).toBe("PageNotFound")
			// published again, it gets a new address
			yield* docs.publishPage("p-handbook", { published: true, indexing: false })
			expect((yield* docs.page("p-handbook")).web.published?.link).not.toBe("handbook-k3v9")
		})))

	it("opens a page with its database, comments and sharing", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const detail = yield* docs.page("p-spec")
			expect(detail.collections["tasks"]?.items).toHaveLength(10)
			expect(detail.threads.map((t) => t.id)).toEqual(["c-drift", "c-resolve"])
			expect((yield* docs.page("p-roadmap")).collections["roadmap"]?.schema).toBe("roadmap")
			expect((yield* docs.page("p-accounts")).collections["accounts"]?.items.length).toBeGreaterThan(5)
			expect((yield* Effect.flip(docs.page("nope")))._tag).toBe("PageNotFound")
		})))

	it("anchors the sample comments on the words they quote", () =>
		run(Effect.gen(function* () {
			const detail = yield* (yield* Docs).page("p-spec")
			for (const anchor of detail.anchors) {
				const block = detail.page.blocks.find((b) => b.id === anchor.range.anchor.block)!
				const text = block.content.map((i) => i.text).join("").slice(anchor.range.anchor.offset, anchor.range.focus.offset)
				expect(text).toBe(detail.threads.find((t) => t.id === anchor.id)?.quote)
			}
		})))

	it("creates, edits, moves and stars pages", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const created = yield* docs.createPage({ parent: "p-eng", section: "workspace" })
			yield* docs.editPage(created.id, { title: "Postmortems", icon: "🧯" })
			yield* docs.movePage({ page: created.id, parent: null, section: "private", before: null })
			yield* docs.favoritePage(created.id, true)
			const workspace = yield* docs.workspace
			expect(workspace.pages.find((p) => p.id === created.id)).toMatchObject({ title: "Postmortems", icon: "🧯", section: "private" })
			expect(workspace.info[created.id]?.author).toBe("freya")
			expect(workspace.favorites).toContain(created.id)
		})))

	it("moves a page and its subpages to the trash, and restores them", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			expect(yield* docs.trashPage("p-research")).toBe("p-product")
			const [entry] = yield* docs.trash
			expect(entry?.children.length).toBeGreaterThan(0)
			expect(yield* docs.restorePage("p-research")).toBe("p-research")
			yield* docs.deleteForever("p-pricing-old")
			expect(yield* docs.trash).toHaveLength(0)
		})))

	it("lists the pages that link here, at the linking block", () =>
		run(Effect.gen(function* () {
			const research = yield* (yield* Docs).page("p-research")
			expect(research.linkedFrom).toContainEqual({ id: "p-spec", title: "Shared calendars spec", icon: "📝", excerpt: "Research lives in Customer research. Questions go to Theo Lambert.", block: "s17" })
		})))

	it("counts views and keeps recent pages, newest first", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const before = (yield* docs.analytics("p-pto")).days.reduce((a, b) => a + b, 0)
			yield* docs.viewPage("p-pto")
			yield* docs.viewPage("p-pto")
			const after = yield* docs.analytics("p-pto")
			expect(after.days.reduce((a, b) => a + b, 0)).toBe(before + 2)
			expect(after.days).toHaveLength(28)
			expect(after.viewers[0]?.person).toBe("freya")
			expect((yield* docs.workspace).recent[0]).toBe("p-pto")
		})))

	it("keeps a version per editing session, and restores one", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const versions = yield* docs.versions("p-pto")
			expect(versions.length).toBeGreaterThanOrEqual(2)
			const oldest = versions.at(-1)!
			yield* docs.editPage("p-pto", { title: "Time off" })
			yield* docs.editPage("p-pto", { title: "Time off and holidays" })
			const edited = yield* docs.versions("p-pto")
			// two saves seconds apart are one version
			expect(edited).toHaveLength(versions.length + 1)
			expect(edited[0]?.title).toBe("Time off and holidays")
			yield* docs.restoreVersion("p-pto", oldest.id)
			const { page } = yield* docs.page("p-pto")
			expect(page.blocks).toEqual(oldest.blocks)
			expect((yield* docs.versions("p-pto"))[0]?.note).toMatch(/^Restored from /u)
		})))

	it("counts the inbox the same way everywhere: everything waiting, mentions named in the label", () =>
		run(Effect.gen(function* () {
			const inbox = yield* (yield* Docs).inbox
			const badge = inboxBadge(inbox)
			expect(badge.count).toBe(inbox.length)
			expect(badge.mentions).toBeLessThan(badge.count)
			expect(badge.label).toBe(`${inbox.length} waiting, ${badge.mentions} mentions`)
			expect(inboxBadge([]).label).toBe("0 waiting")
		})))

	it("reads a notice when it's opened, marks all read, and counts only what's unread", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const before = yield* docs.inbox
			const mention = before.find((i) => i.kind === "mention")!
			yield* docs.readNotices([mention.id], true)
			const after = yield* docs.inbox
			expect(after.find((i) => i.id === mention.id)?.read).toBe(true)
			expect(inboxBadge(after).count).toBe(inboxBadge(before).count - 1)
			// requests and pages to verify wait until they're done, not until they're read
			yield* docs.readNotices(unreadNotices(after), true)
			const all = yield* docs.inbox
			expect(unreadNotices(all)).toEqual([])
			expect(inboxBadge(all).count).toBe(all.filter((i) => !isNotice(i)).length)
			yield* docs.readNotices([mention.id], false)
			expect((yield* docs.inbox).find((i) => i.id === mention.id)?.read).toBeUndefined()
		})))

	it("verifies a page, changes its owner, and reminds the owner before it runs out", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const inbox = yield* docs.inbox
			// the sample has Freya's pages expiring and expired, and mentions of her
			expect(inbox.some((i) => i.kind === "expiring" && i.page === "p-expenses")).toBe(true)
			expect(inbox.some((i) => i.kind === "expired" && i.page === "p-travel")).toBe(true)
			expect(inbox.filter((i) => i.kind === "mention").length).toBeGreaterThanOrEqual(3)
			yield* docs.verifyPage("p-travel", null)
			expect((yield* docs.page("p-travel")).page.verification).toMatchObject({ by: "freya", until: null })
			expect((yield* docs.inbox).some((i) => i.page === "p-travel")).toBe(false)
			yield* docs.verifyPage("p-travel", undefined)
			expect((yield* docs.page("p-travel")).page.verification).toBeUndefined()
			yield* docs.setOwner("p-travel", "jonas")
			expect((yield* docs.workspace).info["p-travel"]?.owner).toBe("jonas")
			yield* docs.setWiki("p-weekly", true)
			expect((yield* docs.workspace).info["p-weekly"]).toMatchObject({ kind: "wiki", owner: "freya" })
		})))

	it("changes a teamspace's access and members", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			yield* docs.editTeamspace("t-eng", { access: "private", pageAccess: "comment", add: "grace", role: { person: "priya", role: "owner" }, remove: "iris" })
			const eng = (yield* docs.workspace).teamspaces.find((t) => t.id === "t-eng")!
			expect(eng).toMatchObject({ access: "private", pageAccess: "comment" })
			expect(eng.members.find((m) => m.person === "priya")?.role).toBe("owner")
			expect(eng.members.map((m) => m.person)).toContain("grace")
			expect(eng.members.map((m) => m.person)).not.toContain("iris")
		})))

	it("browses teamspaces: joins an open one, whose pages join the tree, and asks to join a closed one", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const before = yield* docs.workspace
			expect(browsable(before.teamspaces, me.id, before.asked).map((b) => `${b.teamspace.id}:${b.standing}`).slice(-2)).toEqual(["t-design:join", "t-finance:ask"])
			expect([...outsidePages(before.pages, before.teamspaces, me.id)].toSorted()).toEqual(["p-budget", "p-crit", "p-design", "p-finance"])
			yield* docs.editTeamspace("t-design", { add: me.id })
			yield* docs.askToJoin("t-finance")
			const after = yield* docs.workspace
			expect([...outsidePages(after.pages, after.teamspaces, me.id)].toSorted()).toEqual(["p-budget", "p-finance"])
			expect(standingOf(after.teamspaces.find((t) => t.id === "t-finance")!, me.id, after.asked)).toBe("asked")
		})))

	it("serves a database's form without its records, and files each response as a record", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const form = yield* docs.publicForm("tasks", null)
			expect(form.view).toBe("form")
			expect(form.form.fields.filter((f) => f.hidden !== true).map((f) => f.key)).toEqual(["title", "due"])
			expect("items" in form).toBe(false)
			const before = (yield* docs.database("tasks")).collection.items.length
			yield* docs.submitForm("tasks", "form", { title: "Press kit for the launch", due: "2026-12-20", status: "todo" })
			const after = (yield* docs.database("tasks")).collection.items
			expect(after.length).toBe(before + 1)
			expect(after.at(-1)).toMatchObject({ title: "Press kit for the launch", values: { due: "2026-12-20", status: "todo" } })
			expect((yield* Effect.flip(docs.publicForm("roadmap", null)))._tag).toBe("PageNotFound")
		})))

	it("keeps an AI property fresh: writes it on a new task and an edit, marks it outdated while paused, and runs it again", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const tasks = () => Effect.map(docs.database("tasks"), (d) => d.collection)
			const summary = fieldsOf(yield* tasks()).find((f) => f.key === "summary")!
			expect(summary.ai?.preset).toBe("summary")
			const first = (yield* tasks()).items[0]!
			expect(first.values["summary"]).toMatch(/^Status Done, owner Theo Lambert/u)
			// a changed input writes it again
			yield* docs.editRecord("tasks", first.id, "status", "doing")
			const renamed = (yield* tasks()).items.find((i) => i.id === first.id)!
			expect(renamed.values["summary"]).toMatch(/^Status In progress/u)
			expect(renamed.cells?.["summary"]?.setBy).toEqual({ label: "AI", agent: true })
			// a new task is written at once
			const made = yield* docs.addRecord("tasks")
			expect(made.values["summary"]).toMatch(/^Status Not started/u)
			// paused, an edit leaves the value and says it's out of date; a run writes it again
			yield* docs.setProperty("tasks", { ...summary, ai: { ...summary.ai!, paused: true } }, false)
			yield* docs.editRecord("tasks", first.id, "status", "done")
			const stale = (yield* tasks()).items.find((i) => i.id === first.id)!
			expect(stale.values["summary"]).toMatch(/^Status In progress/u)
			expect(stale.cells?.["summary"]).toEqual({ status: "outdated", note: "Inputs changed" })
			yield* docs.fillAi("tasks", "summary")
			const ran = (yield* tasks()).items.find((i) => i.id === first.id)!
			expect(ran.values["summary"]).toMatch(/^Status Done/u)
			expect(ran.cells?.["summary"]?.status).toBeUndefined()
			// a new AI property writes every row; one without its fill keeps what was written
			yield* docs.setProperty("tasks", { key: "ai-9", label: "Keywords", kind: "text", ai: { preset: "keywords" } }, true)
			expect((yield* tasks()).items.every((i) => typeof i.values["ai-9"] === "string")).toBe(true)
			yield* docs.setProperty("tasks", { key: "ai-9", label: "Keywords", kind: "text" }, false)
			const typed = yield* tasks()
			expect(fieldsOf(typed).find((f) => f.key === "ai-9")?.ai).toBeUndefined()
			expect(typed.items.some((i) => i.cells?.["ai-9"] !== undefined)).toBe(false)
		})))

	it("starts a task from a row template, and has the AI write one from a request", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const fromTemplate = yield* docs.addRecord("tasks", [], "review")
			expect(fromTemplate).toMatchObject({ title: "Review", values: { status: "todo", owner: "iris" } })
			const { item, skipped } = yield* docs.generateRow("tasks", "Search is slow on the roster, for Theo, in progress", "bug")
			expect(item).toMatchObject({ title: "Fix: Search is slow on the roster", values: { status: "doing", owner: "theo" } })
			expect(skipped).toEqual([])
			// the AI summary writes the new row too
			expect(item.values["summary"]).toMatch(/^Status In progress, owner Theo Lambert/u)
			const tasks = (yield* docs.database("tasks")).collection.items
			expect(tasks.at(-1)?.id).toBe(item.id)
			expect((yield* Effect.flip(docs.generateRow("nowhere", "x", null)))._tag).toBe("PageNotFound")
		})))

	it("starts new tasks from the database's default row template, and blank when asked", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			yield* docs.setRowDefault("tasks", "review")
			expect((yield* docs.database("tasks")).collection.rowDefault).toBe("review")
			expect(yield* docs.addRecord("tasks")).toMatchObject({ title: "Review", values: { owner: "iris" } })
			expect((yield* docs.addRecord("tasks", [], "")).title).toBe("New task")
			// only a template the database has
			yield* docs.setRowDefault("tasks", "gone")
			expect((yield* docs.database("tasks")).collection.rowDefault).toBe("review")
			yield* docs.setRowDefault("tasks", null)
			expect((yield* docs.database("tasks")).collection.rowDefault).toBeUndefined()
		})))

	it("opens a row as its own page: a template's body starts it, and its title is the row's", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const bug = yield* docs.addRecord("tasks", [], "bug")
			const opened = (yield* docs.page(bug.id)).page
			expect([opened.row, opened.parent, opened.record?.id]).toEqual(["tasks", "p-spec", bug.id])
			expect(opened.blocks.map((b) => b.type)).toEqual(["heading2", "paragraph", "heading2", "numbered", "heading2", "todo", "todo"])
			// a row with nothing written yet opens too, and is kept once written on
			const plain = (yield* docs.page("task-3")).page
			expect([plain.title, plain.blocks]).toEqual(["Front desk permissions", []])
			yield* docs.editPage("task-3", { title: "Front desk roles" })
			expect((yield* docs.database("tasks")).collection.items.find((i) => i.id === "task-3")?.title).toBe("Front desk roles")
			// rows stay out of the page tree
			expect((yield* docs.workspace).pages.some((p) => p.id === "task-3" || p.id === bug.id)).toBe(false)
		})))

	it("starts a row's empty page from a row template, keeps the row's values, and leads back to its database", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			yield* docs.applyRowTemplate("task-3", "bug")
			const { page, collections } = yield* docs.page("task-3")
			expect(page.blocks.map((b) => b.type)).toEqual(["heading2", "paragraph", "heading2", "numbered", "heading2", "todo", "todo"])
			// the row keeps its title and status; the template only fills what's empty
			expect([page.title, page.record?.values["status"]]).toEqual(["Front desk permissions", "doing"])
			const tree = (yield* docs.workspace).pages
			const trail = pageTrail(tree, page, { title: collections["tasks"]!.title, href: databaseHref("tasks") })
			expect(trail.map((c) => c.label)).toEqual([...trailOf(tree, "p-spec").map((c) => c.label), "Launch tasks", "Front desk permissions"])
			expect(trail.at(-2)?.href).toBe(databaseHref("tasks"))
			// a page in the tree keeps its own trail
			expect(pageTrail(tree, { id: "p-spec", title: "" }, null)).toEqual(trailOf(tree, "p-spec"))
		})))

	it("nests launch tasks under their parent, refuses loops, and moves what a task blocks when its end moves", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const tasks = () => Effect.map(docs.database("tasks"), (d) => new Map(d.collection.items.map((i) => [i.id, i.values])))
			// a task can't sit under its own sub-item
			yield* docs.editRecord("tasks", "task-5", "parent", ["task-5c"])
			expect((yield* tasks()).get("task-5")?.["parent"]).toEqual([])
			yield* docs.editRecord("tasks", "task-3", "parent", ["task-2"])
			expect((yield* tasks()).get("task-3")?.["parent"]).toEqual(["task-2"])
			// Front desk permissions ends two days later: onboarding and the pilot move with it
			const before = yield* tasks()
			yield* docs.editRecord("tasks", "task-3", "due", shift(String(before.get("task-3")?.["due"]), 2))
			const after = yield* tasks()
			expect(after.get("task-4")?.["start"]).toBe(shift(String(before.get("task-4")?.["start"]), 2))
			expect(after.get("task-5")?.["due"]).toBe(shift(String(before.get("task-5")?.["due"]), 2))
			expect(after.get("task-2")?.["due"]).toBe(before.get("task-2")?.["due"])
			// a blocker that already waits on the task would close a loop
			yield* docs.editRecord("tasks", "task-1", "blockedBy", ["task-5", "task-3"])
			expect((yield* tasks()).get("task-1")?.["blockedBy"]).toEqual(["task-3"])
		})))

	it("shows a linked view of a database through its own views, and files its new records in the source", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const linked = (yield* docs.page("p-1on1")).collections["theo-tasks"]
			expect(linked?.source).toEqual({ id: "tasks", title: "Launch tasks" })
			expect(linked?.items.length).toBe((yield* docs.database("tasks")).collection.items.length)
			expect((yield* docs.workspace).databases.map((d) => d.id)).not.toContain("theo-tasks")
			const added = yield* docs.addRecord("theo-tasks")
			expect((yield* docs.database("tasks")).collection.items.some((i) => i.id === added.id)).toBe(true)
			yield* docs.editRecord("theo-tasks", added.id, "title", "Room import")
			expect((yield* docs.database("tasks")).collection.items.find((i) => i.id === added.id)?.title).toBe("Room import")
			const embed = yield* docs.createCollection("roadmap")
			const made = (yield* docs.database(embed.id)).collection
			expect(made.source?.id).toBe("roadmap")
			expect(made.items.length).toBe((yield* docs.database("roadmap")).collection.items.length)
		})))

	it("keeps a synced block alike on every page that holds it", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const deploy = (yield* docs.page("p-deploy")).page
			const run0 = deploy.blocks.filter((b) => b.synced === "freeze")
			expect(run0.length).toBe(1)
			expect((yield* docs.workspace).synced.map((b) => b.id)).toEqual(["freeze"])
			const blocks = deploy.blocks.map((b) => (b.synced === "freeze" ? { ...b, content: [{ text: "Freeze moved to December 22." }] } : b))
			yield* docs.editPage("p-deploy", { blocks })
			const other = (yield* docs.page("p-1on1")).page.blocks.filter((b) => b.synced === "freeze")
			expect(other.map((b) => b.content[0]?.text)).toEqual(["Freeze moved to December 22."])
		})))

	it("imports Markdown as a page and a CSV as a database of its rows", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const notes = yield* docs.importFile("notes.md", "# Kickoff\n\n- Agree on scope\n- Pick a date")
			expect(notes.title).toBe("Kickoff")
			expect(notes.blocks.map((b) => b.type)).toEqual(["bulleted", "bulleted"])
			const sheet = yield* docs.importFile("Vendors.csv", "Vendor,Cost\nNorthwind,120\nFabrikam,80\n")
			expect(sheet.title).toBe("Vendors")
			const embed = sheet.blocks[0]!.embed!
			const { collection } = yield* docs.database(embed.id)
			expect(collection.items.map((i) => [i.title, Object.values(i.values)[0]])).toEqual([["Northwind", 120], ["Fabrikam", 80]])
			expect(fieldsOf(collection).map((f) => f.kind)).toEqual(["number"])
		})))

	it("runs a database's automations as its records change", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const before = (yield* docs.database("tasks")).collection
			const todo = before.items.find((i) => i.values["status"] === "todo")!
			yield* docs.editRecord("tasks", todo.id, "status", "doing")
			const after = (yield* docs.database("tasks")).collection.items.find((i) => i.id === todo.id)!
			expect(after.values["start"]).toMatch(/^\d{4}-\d{2}-\d{2}$/u)
			yield* docs.editCollection("tasks", { automations: (before.automations ?? []).map((a) => ({ ...a, on: false })) })
			const other = before.items.find((i) => i.values["status"] === "todo" && i.id !== todo.id)!
			yield* docs.editRecord("tasks", other.id, "status", "doing")
			expect((yield* docs.database("tasks")).collection.items.find((i) => i.id === other.id)?.values["start"]).toBe(other.values["start"])
		})))

	it("tells the person an automation names, in its inbox, in the automation's words", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const before = (yield* docs.database("tasks")).collection
			const todo = before.items.find((i) => i.values["status"] === "todo")!
			const notify = { id: "auto-tell", on: true, when: { kind: "set" as const, key: "status", to: "done" }, then: [], notify: { person: me.id, message: "{title} is done" } }
			yield* docs.editCollection("tasks", { automations: [...(before.automations ?? []), notify, { ...notify, id: "auto-other", notify: { person: "ana", message: "" } }] })
			yield* docs.editRecord("tasks", todo.id, "status", "done")
			const told = (yield* docs.inbox).filter((i) => i.kind === "automation")
			expect(told).toEqual([expect.objectContaining({ page: todo.id, title: todo.title, excerpt: `${todo.title} is done` })])
			expect(automationText(notify, fieldsOf(before), "task", nameOf)).toBe("When Status is set to Done, notify " + nameOf(me.id) + ": “{title} is done”")
		})))

	it("builds an automation one choice at a time, and only one that does something", () => {
		const fields = [
			{ key: "status", label: "Status", kind: "select" as const, options: [{ value: "todo", label: "To do" }, { value: "done", label: "Done" }] },
			{ key: "closed", label: "Closed", kind: "date" as const },
		]
		let draft = newDraft(fields)
		expect(draft).toMatchObject({ when: "status", to: "todo", field: "status", value: "v:todo" })
		draft = pickedDraft(draft, "field", "closed", fields)
		expect(draft.value).toBe("today")
		draft = pickedDraft(pickedDraft(draft, "when", "added", fields), "field", "", fields)
		expect(draftAutomation(draft, fields, "a")).toBeNull()
		draft = pickedDraft(draft, "notify", "ana", fields)
		expect(draftAutomation(draft, fields, "a")).toEqual({ id: "a", on: true, when: { kind: "added" }, then: [], notify: { person: "ana", message: "" } })
		expect(draftChoices(draft, fields, "task", people).field.map((c) => c.label)).toEqual(["Status", "Closed", "nothing"])
	})

	it("keeps notification settings: the workspace level, a page's own level, channels and the digest hour", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const before = yield* docs.notify
			expect(before.workspace).toBe("mentions")
			expect(before.pages.map((p) => `${p.page}:${p.level}`)).toEqual(["p-oncall:all", "p-allhands:off"])
			expect(before.pages[0]!.title).toBe("On-call handbook")
			yield* docs.setNotify({ workspace: "all", page: { page: "p-pto", level: "off" } })
			yield* docs.setNotify({ page: { page: "p-oncall", level: null } })
			yield* docs.setNotify({ value: { mention: ["inbox"] }, cadence: { email: "Daily digest" }, digestHour: 17 })
			const after = yield* docs.notify
			expect(after.workspace).toBe("all")
			expect(ownLevel(after, "p-pto")).toBe("off")
			expect(ownLevel(after, "p-oncall")).toBeUndefined()
			expect(after.value).toEqual({ mention: ["inbox"] })
			expect(digestOn(after)).toBe(true)
			expect(hourLabel(after.digestHour)).toBe("5:00 PM")
			expect([hourLabel(0), hourLabel(12)]).toEqual(["12:00 AM", "12:00 PM"])
		})))
})

describe("company brain: search and answers", () => {
	it("finds pages by their words, with the matching block, and filters them", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const hits = yield* docs.search("carry over unused days", noFilters)
			expect(hits[0]?.page).toBe("p-pto")
			expect(hits[0]?.path).toBe("Company / Employee handbook")
			expect(hits[0]?.block).not.toBeNull()
			const people = yield* docs.search("", { ...noFilters, teamspace: "t-people" })
			expect(people.length).toBeGreaterThan(3)
			expect(people.every((h) => h.page === "p-people" || h.path.startsWith("People"))).toBe(true)
			const titles = yield* docs.search("deploy", { ...noFilters, titleOnly: true })
			expect(titles.map((h) => h.page)).toEqual(["p-deploy"])
			const wikis = yield* docs.search("", { ...noFilters, type: "wiki", author: "ana" })
			expect(wikis.every((h) => h.kind === "wiki" && h.author === "ana")).toBe(true)
			expect(yield* docs.search("zebra xylophone", noFilters)).toEqual([])
		})))

	it("answers a question from the pages, citing the block it read", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const turn = yield* docs.ask({ question: "How many days of paid time off do we get?", scope: { kind: "all", id: null } })
			expect(turn.found).toBe(true)
			expect(turn.answer).toContain("25 days")
			expect(turn.answer).toMatch(/\[1\]/u)
			const source = turn.sources[0]!
			expect(source.page).toBe("p-pto")
			const { page } = yield* docs.page("p-pto")
			expect(page.blocks.some((b) => b.id === source.block)).toBe(true)
			expect(turn.followUps.length).toBeGreaterThan(0)
			expect((yield* docs.chat).map((t) => t.id)).toEqual([turn.id])
		})))

	it("summarizes a page, says what changed, names owners, and admits when it can't answer", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const summary = yield* docs.ask({ question: "Summarize this page", scope: { kind: "page", id: "p-pto" } })
			expect(summary.answer).toMatch(/^Here are the key points of \*\*Paid time off\*\*/u)
			expect(new Set(summary.sources.map((s) => s.page))).toEqual(new Set(["p-pto"]))
			const changed = yield* docs.ask({ question: "What changed this week?", scope: { kind: "all", id: null } })
			expect(changed.sources).toHaveLength(5)
			const owner = yield* docs.ask({ question: "Who owns the expense policy?", scope: { kind: "all", id: null } })
			expect(owner.answer).toContain("Freya Lindgren")
			const nothing = yield* docs.ask({ question: "What is the airspeed of a swallow?", scope: { kind: "teamspace", id: "t-sales" } })
			expect(nothing).toMatchObject({ found: false, sources: [] })
			const again = yield* docs.ask({ question: "How do I roll back a deploy?", scope: { kind: "all", id: null }, again: nothing.id })
			expect(again.id).toBe(nothing.id)
			expect((yield* docs.chat).map((t) => t.id)).toHaveLength(4)
			yield* docs.clearChat
			expect(yield* docs.chat).toEqual([])
		})))

	it("renames and pins past chats, pinned first in the history menu", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			expect((yield* docs.chats).find((c) => c.id === "chat-expenses")?.pinned).toBe(true)
			yield* docs.labelChat("chat-oncall", { title: "On call" })
			yield* docs.labelChat("chat-oncall", { pinned: true })
			yield* docs.labelChat("chat-expenses", { pinned: false })
			const chats = yield* docs.chats
			expect(chats.find((c) => c.id === "chat-oncall")).toMatchObject({ title: "On call", pinned: true })
			expect(chats.find((c) => c.id === "chat-expenses")?.pinned).toBeUndefined()
			const first = historyEntries(chats)[0]
			expect(first).toMatchObject({ label: "On call", value: "open:chat-oncall" })
		})))

	it("reads attached pages whatever narrows the rest, and summarizes one", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const pto = { id: "p-pto", title: "Paid time off" }
			const sources = attached({ ...openSources, sinceDays: 1, author: "kofi" }, pto)
			expect(attached(sources, pto)).toBe(sources)
			const turn = yield* docs.ask({ question: "How many days of paid time off do we get?", scope: everywhere, sources })
			expect(turn).toMatchObject({ found: true, attached: ["Paid time off"] })
			expect(turn.sources[0]?.page).toBe("p-pto")
			const summary = yield* docs.ask({ question: "Summarize this", scope: everywhere, sources: attached(openSources, pto) })
			expect(summary.answer).toMatch(/^Here are the key points of \*\*Paid time off\*\*/u)
			expect(detached(sources, "page:p-pto").attach).toEqual([])
			let full = openSources
			for (const n of [1, 2, 3, 4, 5, 6]) full = attached(full, { id: `p${n}`, title: `P${n}` })
			expect(full.attach).toHaveLength(MAX_ATTACHED)
			expect(attachEntries(full, [{ id: "x", title: "X" }])).toEqual([{ _tag: "Label", label: "Attach up to 5 pages" }])
		})))

	it("reads attached text files, cites them, and says what it can't read", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const b64 = (text: string) => btoa(text)
			const notes = { name: "offsite.md", mime: "text/markdown", data: b64("# Offsite\n\nThe offsite is in Lisbon on the second week of May.\n") }
			const sources = attachedFiles(openSources, [notes])
			if (typeof sources === "string") throw new Error(sources)
			const turn = yield* docs.ask({ question: "Where is the offsite?", scope: everywhere, sources })
			expect(turn).toMatchObject({ found: true, attached: ["offsite.md"] })
			expect(turn.sources[0]).toMatchObject({ page: "offsite.md", file: true, path: "Attached file", block: null })
			expect(turn.answer).toContain("Lisbon")
			// the same name again replaces it; a fifth file and a big one are refused
			expect(attachedFiles(sources, [notes])).toEqual(sources)
			const four = [1, 2, 3, 4, 5].map((n) => ({ name: `f${n}.txt`, mime: "text/plain", data: b64("x") }))
			expect(attachedFiles(openSources, four)).toBe("Attach up to 4 files.")
			expect(attachedFiles(openSources, [{ name: "big.pdf", mime: "application/pdf", data: "A".repeat(6_000_000) }])).toBe("big.pdf is over 4 MB.")
			const photo = attachedFiles(openSources, [{ name: "chart.png", mime: "image/png", data: b64("png") }])
			if (typeof photo === "string") throw new Error(photo)
			const missed = yield* docs.ask({ question: "zzqx flurb", scope: everywhere, sources: photo })
			expect(missed.answer).toMatch(/can’t read chart\.png\.$/u)
			expect(detached(photo, "file:chart.png").attach).toEqual([])
		})))

	it("narrows an answer by its sources, and asks one database", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const ws = yield* docs.workspace
			const question = "How many days of paid time off do we get?"
			const all = yield* docs.ask({ question, scope: everywhere })
			expect(all.reach).toBeUndefined()
			// only pages someone else created, so not the policy
			const other = people.find((p) => p.id === "kofi")!
			const theirs = yield* docs.ask({ question, scope: everywhere, sources: { ...openSources, author: other.id } })
			expect(theirs.reach).toBe(`by ${other.name}`)
			expect(theirs.searched).toBe(Object.values(ws.info).filter((i) => i.author === other.id).length)
			expect(theirs.sources.map((s) => s.page)).not.toContain("p-pto")
			const none = yield* docs.ask({ question, scope: everywhere, sources: { ...openSources, author: other.id, sinceDays: 1 } })
			expect(none).toMatchObject({ found: false, searched: 0, reach: `last day · by ${other.name}` })
			expect(none.answer).toContain("widen the sources")
			// edited in the last day: fewer pages than all of them
			const lately = yield* docs.ask({ question, scope: everywhere, sources: { ...openSources, sinceDays: 1 } })
			expect(lately.searched).toBeLessThan(all.searched)
			expect(lately.reach).toBe("last day")
			// a teamspace narrows only an answer from everything
			const team = ws.teamspaces[0]!
			const inTeam = yield* docs.ask({ question, scope: everywhere, sources: { ...openSources, teamspace: team.id } })
			expect(inTeam.reach).toBe(team.name)
			expect(inTeam.searched).toBeLessThan(all.searched)
			const onPage = yield* docs.ask({ question, scope: { kind: "page", id: "p-pto" }, sources: { ...openSources, teamspace: team.id } })
			expect(onPage.reach).toBeUndefined()
			// a database and the pages under it
			const database = ws.pages.find((p) => ws.info[p.id]?.database === true)!
			const asked = yield* docs.ask({ question: "What is left to do?", scope: { kind: "database", id: database.id } })
			expect(asked.searched).toBeGreaterThan(0)
			expect(asked.searched).toBeLessThan(all.searched)
			expect(scopeOfValue(scopeValue({ kind: "database", id: database.id }))).toEqual({ kind: "database", id: database.id })
			expect(pickedSource(openSources, "since", "30")).toEqual({ ...openSources, sinceDays: 30 })
			expect(sourcesLabel(pickedSource(pickedSource(openSources, "since", "7"), "author", other.id))).toBe("Sources · 2")
		})))

	it("answers from the web and from the connected apps Ask may use, and leaves them out when switched off", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			// the workspace says nothing about it; the web does
			const web = yield* docs.ask({ question: "What is the mileage rate for 2026?", scope: everywhere })
			expect(web.found).toBe(true)
			expect(web.sources[0]).toMatchObject({ from: "web", url: "https://travel.example/mileage-rates-2026", path: "travel.example" })
			expect(web.answer).toContain("72 cents")
			const offline = yield* docs.ask({ question: "What is the mileage rate for 2026?", scope: everywhere, sources: { ...openSources, web: false } })
			expect(offline.sources.some((s) => s.from === "web")).toBe(false)
			// a shared drive item, through the app
			const apps = yield* docs.askApps
			expect(apps.map((a) => a.id)).toEqual(["drive", "tickets"])
			const pilot = yield* docs.ask({ question: "When does Harbor Family Care start the scheduling pilot?", scope: everywhere })
			expect(pilot.sources[0]).toMatchObject({ from: "drive", path: "Shared drive" })
			const noDrive = toggledSource(openSources, "app:drive", false, apps)
			expect(noDrive.apps).toEqual(["tickets"])
			expect(sourcesLabel(noDrive)).toBe("Sources · 1")
			const without = yield* docs.ask({ question: "When does Harbor Family Care start the scheduling pilot?", scope: everywhere, sources: noDrive })
			expect(without.sources.some((s) => s.from === "drive")).toBe(false)
			// every app on again reads as every app
			expect(toggledSource(noDrive, "app:drive", true, apps).apps).toBeNull()
			// another person's unshared app is never read
			const renewal = yield* docs.ask({ question: "When does Riverside Pediatrics renew its seats?", scope: everywhere })
			expect(renewal.sources.some((s) => s.from === "crm")).toBe(false)
			// a question asked of one page stays on the workspace
			const onPage = yield* docs.ask({ question: "What is the mileage rate for 2026?", scope: { kind: "page", id: "p-pto" } })
			expect(onPage.sources.some((s) => s.url !== undefined)).toBe(false)
			// the workspace's own answer still comes first
			const pto = yield* docs.ask({ question: "How many days of paid time off do we get?", scope: everywhere })
			expect(pto.sources[0]?.url).toBeUndefined()
		})))

})

describe("company brain: pieces", () => {
	it("reads where a verification stands", () => {
		const now = "2026-12-01T12:00:00.000Z"
		expect(verificationState(undefined, now)).toBe("none")
		expect(verificationState({ by: "ana", at: now, until: null }, now)).toBe("verified")
		expect(verificationState({ by: "ana", at: now, until: "2026-12-04T00:00:00.000Z" }, now)).toBe("expiring")
		expect(verificationState({ by: "ana", at: now, until: "2026-11-20T00:00:00.000Z" }, now)).toBe("expired")
		expect(verificationLabel({ by: "ana", at: now, until: "2027-03-03T12:00:00.000Z" }, now)).toBe("Verified until Mar 3")
	})

	it("tells a question from words to find", () => {
		expect(isQuestion("how do I deploy")).toBe(true)
		expect(isQuestion("expense limit for meals?")).toBe(true)
		expect(isQuestion("deploy")).toBe(false)
	})

	it("fills a page from a template with ids of its own", () => {
		const blocks = templateBlocks(pageTemplates[0]!, "page-9")
		expect(blocks[0]).toMatchObject({ id: "page-9-t1", type: "heading2" })
		expect(new Set(blocks.map((b) => b.id)).size).toBe(blocks.length)
	})
})

describe("company brain: routes", () => {
	it("invites, refuses a second invite to the same address, and keeps the AI's instructions", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			yield* docs.changeSettings({ _tag: "Invite", email: "Sol@Oakline.example", role: "member" })
			const invited = yield* docs.settings
			expect(invited.admin.invitations.some((i) => i.email === "sol@oakline.example")).toBe(true)
			const again = yield* Effect.flip(docs.changeSettings({ _tag: "Invite", email: "sol@oakline.example", role: "guest" }))
			expect(again.reason).toContain("already invited")
			yield* docs.setAi({ ...invited.ai, mode: "own", personal: "Answer in bullets." })
			const ai = (yield* docs.settings).ai
			expect([ai.mode, ai.personal]).toEqual(["own", "Answer in bullets."])
		})))

	it("connects an app, shares it, limits what the AI uses it for, and keeps others' apps theirs", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const app = (id: string) => Effect.map(docs.settings, (s) => s.apps.find((a) => a.id === id))
			yield* docs.changeApp({ _tag: "Connect", id: "chat" })
			expect(yield* app("chat")).toMatchObject({ by: me.id, shared: false, uses: ["ask", "previews"] })
			yield* docs.changeApp({ _tag: "Share", id: "chat", shared: true })
			yield* docs.changeApp({ _tag: "Uses", id: "chat", uses: ["previews", "actions", "bogus"] })
			expect(yield* app("chat")).toMatchObject({ shared: true, uses: ["previews", "actions"] })
			yield* docs.changeApp({ _tag: "Connect", id: "code" })
			expect((yield* app("code"))?.broken).toBeUndefined()
			yield* docs.changeApp({ _tag: "Disconnect", id: "chat" })
			expect(yield* app("chat")).toMatchObject({ shared: false, uses: [] })
			expect((yield* app("chat"))?.account).toBeUndefined()
			const apps = (yield* docs.settings).apps
			expect(visibleApps(apps, "theo").map((a) => a.id)).not.toContain("crm")
			const ana = appConnector(apps.find((a) => a.id === "tickets")!, { me: "theo", admin: false }, nameOf)
			expect([ana.owner, ana.can, ana.appliesTo?.options[0]?.lockedReason]).toEqual(["Ana Ruiz’s, shared with the workspace", [], "Set by Ana Ruiz"])
			expect(applyAppChange(apps, { _tag: "Disconnect", id: "tickets" }, { me: "theo", email: "theo@oakline.example", admin: false })).toContain("Only who connected it")
		})))

	it("turns an empty page into a whiteboard and keeps what's drawn on it", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			expect((yield* docs.page("p-journey")).page.board?.filter((s) => s.kind === "sticky").length).toBe(10)
			const page = yield* docs.createPage({ parent: null, section: "private" })
			yield* docs.editPage(page.id, { board: [] })
			expect((yield* docs.page(page.id)).page.board).toEqual([])
			const note = { id: "n1", kind: "sticky" as const, name: "Sticky note", x: 0, y: 0, w: 176, h: 140, text: "Ship it" }
			yield* docs.editPage(page.id, { board: [note] })
			expect((yield* docs.page(page.id)).page.board).toEqual([note])
		})))

	it("saves a board when its shapes change, not when the view moves", () => {
		const s = Story.start(WhiteboardLogic, { page: "p-new", title: "Plan", shapes: [] })
		s.send(WhiteboardMessage.RequestedCanvas({ event: CanvasViewportEvents.LeftPointer() }))
		expect(s.current.model.canvas).toBeNull()
		s.send(WhiteboardMessage.PickedTool({ tool: "sticky" }))
		expect(s.current.model.canvas?.tool).toBe("sticky")
		const note = { id: "n1", kind: "sticky" as const, name: "Sticky note", x: 0, y: 0, w: 176, h: 140, text: "Ship it" }
		s.send(WhiteboardMessage.RequestedCanvas({ event: CanvasViewportEvents.RequestedChange({ changes: [create([note])] }) }))
		expect(s.current.model.canvas?.shapes).toEqual([note])
		s.send(WhiteboardMessage.ClickedUndo())
		expect(s.current.model.canvas?.shapes).toEqual([])
	})

	it("previews a link through a connected app, or bookmarks it and says why not", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			expect(yield* docs.previewLink("drive.oakline.example/doc/q1-planning")).toMatchObject({ kind: "Shared drive", title: "Q1 planning", detail: "Slides · Freya Lindgren · edited Nov 27", href: "https://drive.oakline.example/doc/q1-planning" })
			// the code host's sign-in expired: a bookmark that says so
			expect(yield* docs.previewLink("https://code.oakline.example/oakline/app/pull/312")).toMatchObject({ kind: "Link", title: "312", detail: "code.oakline.example · Code host: Sign-in expired Dec 2" })
			expect(yield* docs.previewLink("https://example.com/blog/shared-calendars-launch")).toMatchObject({ kind: "Link", title: "Shared calendars launch", detail: "example.com" })
			expect(yield* Effect.flip(docs.previewLink("not a link"))).toMatchObject({ reason: "That isn’t a web address." })
		})))

	it("makes a token for an outside AI tool, shown once, and revokes it", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			expect(yield* Effect.flip(docs.createToken("  "))).toMatchObject({ reason: "Name the token, so you know what uses it." })
			const secret = yield* docs.createToken(" Editor on my desktop ")
			const { tokens } = yield* docs.settings
			expect(tokens[0]).toMatchObject({ label: "Editor on my desktop", prefix: secret.slice(0, 7) })
			// the list never holds the whole token
			expect(JSON.stringify(tokens)).not.toContain(secret)
			expect(tokenKey(tokens.find((t) => t.id === "token-laptop")!)).toMatchObject({ name: "Assistant on my laptop", created: "Created Nov 3", lastUsed: "Used Nov 28" })
			yield* docs.revokeToken(tokens[0]!.id)
			expect((yield* docs.settings).tokens.map((t) => t.id)).toEqual(["token-laptop", "token-editor"])
		})))

	it("keeps past Ask chats: New chat shelves the open one, a past one reopens, and deleting the open one starts over", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			expect((yield* docs.chats).map((c) => c.title)).toEqual(["How do I file an expense?", "Who is on call this week?"])
			yield* docs.ask({ question: "What are our values?", scope: { kind: "all", id: null } })
			const [open] = yield* docs.chats
			expect(open).toMatchObject({ title: "What are our values?", current: true })
			yield* docs.clearChat
			expect(yield* docs.chat).toEqual([])
			expect((yield* docs.chats).map((c) => c.current)).toEqual([false, false, false])
			yield* docs.openChat("chat-expenses")
			expect((yield* docs.chat).map((t) => t.question)).toEqual(["How do I file an expense?", "What's the limit for meals?"])
			expect((yield* docs.chats).find((c) => c.id === "chat-expenses")?.current).toBe(true)
			yield* docs.deleteChat("chat-expenses")
			expect(yield* docs.chat).toEqual([])
			expect((yield* docs.chats).map((c) => c.title)).toEqual(["What are our values?", "Who is on call this week?"])
		})))

	it("sets up a custom agent, shares a page, runs it and answers the write it waits on", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			expect(yield* Effect.flip(docs.changeAgent({ _tag: "Create", name: " ", instructions: "" }))).toMatchObject({ reason: "Give the agent a name." })
			const id = yield* docs.changeAgent({ _tag: "Create", name: " Glossary keeper ", instructions: "Keep the glossary current." })
			expect((yield* docs.settings).agents[0]).toMatchObject({ id, name: "Glossary keeper", trigger: "manual", version: 0, pages: [] })
			// it opens only what's shared, so a run waits for a page
			expect(yield* Effect.flip(docs.changeAgent({ _tag: "Run", id }))).toMatchObject({ reason: "Share a page with it first: it opens only pages you share." })
			yield* docs.changeAgent({ _tag: "Share", id, page: "p-glossary", level: "edit" })
			yield* docs.changeAgent({ _tag: "Setup", id, trigger: "schedule" })
			expect((yield* docs.settings).agents[0]).toMatchObject({ trigger: "schedule", every: 1440, version: 1 })
			const run = yield* docs.changeAgent({ _tag: "Run", id })
			const waiting = (yield* docs.settings).runs.find((r) => r.id === run)!
			expect(waiting).toMatchObject({ stage: "waiting", version: 1, waiting: { title: "Edit Glossary" } })
			expect(yield* Effect.flip(docs.changeAgent({ _tag: "Run", id }))).toMatchObject({ reason: "It’s already running." })
			yield* docs.changeAgent({ _tag: "Answer", run, allow: false })
			expect((yield* docs.settings).runs.find((r) => r.id === run)).toMatchObject({ stage: "done", note: "You denied the edit to Glossary, so it changed nothing." })
			yield* docs.changeAgent({ _tag: "Pause", id, paused: true })
			expect(yield* Effect.flip(docs.changeAgent({ _tag: "Run", id }))).toMatchObject({ reason: "Resume it first: a paused agent doesn’t run." })
			yield* docs.changeAgent({ _tag: "Delete", id })
			expect((yield* docs.settings).agents.some((a) => a.id === id)).toBe(false)
		})))

	it("runs a scheduled agent when it comes due, and a watching agent on a page added under its page", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			// the hourly agent last ran an hour and ten minutes ago: reading settings starts the run it owes, dated when it came due
			const owed = (yield* docs.settings).runs.filter((r) => r.agent === "agent-launches")
			expect(owed.map((r) => r.cause)).toEqual(["schedule", "schedule"])
			expect(owed[0]!.at).toBe("2026-11-30T13:35:00.000Z")
			// once only: the next is an hour off
			expect((yield* docs.settings).runs.filter((r) => r.agent === "agent-launches")).toHaveLength(2)
			// a page under Incidents gets a comment from the agent watching it; one elsewhere starts nothing
			const before = (yield* docs.settings).runs.length
			const incident = yield* docs.createPage({ parent: "p-incidents", section: "workspace" })
			const runs = (yield* docs.settings).runs
			expect(runs[0]).toMatchObject({ agent: "agent-incidents", cause: "page", page: incident.id, stage: "done", note: "Commented on the new page." })
			yield* docs.createPage({ parent: null, section: "private" })
			expect((yield* docs.settings).runs).toHaveLength(before + 1)
		})))

	it("imports a zip's files under one page, folders as pages, a page beside its folder as that folder", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const root = yield* docs.importFiles("Handbook.zip", [
				{ path: "Handbook/Time off/Holidays.md", text: "# Holidays\n\nTwelve a year." },
				{ path: "Handbook/Time off.md", text: "# Time off\n\nAsk your lead." },
				{ path: "Handbook/Team.csv", text: "Name,Role\nAda,Lead" },
				{ path: "Handbook/logo.png", text: "" },
			])
			const tree = (yield* docs.workspace).pages
			const under = (parent: string) => tree.filter((p) => p.parent === parent).map((p) => p.title).sort()
			expect(root.title).toBe("Handbook")
			// the zip's one top folder is the page it lands under
			expect(under(root.id)).toEqual(["Team", "Time off"])
			const timeOff = tree.find((p) => p.parent === root.id && p.title === "Time off")!
			expect(under(timeOff.id)).toEqual(["Holidays"])
			expect((yield* docs.page(root.id)).page.blocks[0]?.content[0]?.text).toBe("Imported from Handbook.zip. Left out 1 file it can’t read: logo.png.")
			// files picked together, rather than a zip, say how many
			const picked = yield* docs.importFiles("Imported files", [{ path: "Notes.md", text: "Hi" }, { path: "Tasks.csv", text: "Name\nShip" }])
			expect((yield* docs.page(picked.id)).page.blocks[0]?.content[0]?.text).toBe("Imported 2 files.")
		})))

	it("reads a zip back as the files an export wrote", async () => {
		const zip = zipFiles([{ path: "A/B.md", data: "# B" }, { path: "__MACOSX/A/._B.md", data: "x" }, { path: "A/", data: "" }])
		expect(await unzipFiles(zip)).toEqual([{ path: "A/B.md", data: new TextEncoder().encode("# B") }])
		await expect(unzipFiles(new Uint8Array([1, 2, 3]))).rejects.toThrow("That isn't a zip file.")
	})

	it("exports a page and the pages under it as Markdown, with its databases as CSV", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const tree = (yield* docs.workspace).pages
			const withDatabase = tree.find((p) => p.id === "p-spec")!
			const files = yield* docs.exportPage(withDatabase.id)
			const md = files.find((f) => f.path === "Shared calendars spec.md")
			expect(md?.data).toContain("# 📝 Shared calendars spec")
			const csv = files.find((f) => f.path.startsWith("Shared calendars spec/") && f.path.endsWith(".csv"))
			expect(csv?.data).toMatch(/^Task,Status,Owner/u)
			expect(md?.data).toContain(`](Shared%20calendars%20spec/${encodeURIComponent(csv!.path.split("/")[1]!)})`)
			const pto = yield* docs.exportPage("p-pto")
			expect(pto.length).toBeGreaterThan(0)
			expect(yield* Effect.flip(docs.exportPage("nope"))).toMatchObject({ _tag: "PageNotFound" })
		})))

	it("imports a CSV's rows into a database by column name, and says what it left out", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const before = (yield* docs.database("tasks")).collection.items.length
			const csv = "Task,Owner,Status,Mood\r\nShip the beta,Ana Ruiz,In progress,great\r\n,Theo Lambert,Done,\r\nWrite the FAQ,,Nope,\r\n"
			const result = yield* docs.importRows("tasks", csv, false)
			expect(result).toEqual({ added: 2, updated: 0, ignored: ["Mood"], untitled: 1 })
			expect(importNote(result)).toBe("Added 2 rows. Left out the column “Mood”: no property has that name. Skipped 1 row with no name.")
			const items = (yield* docs.database("tasks")).collection.items
			expect(items).toHaveLength(before + 2)
			const beta = items.find((i) => i.title === "Ship the beta")!
			expect([beta.values.owner, beta.values.status]).toEqual(["ana", "doing"])
			expect(items.find((i) => i.title === "Write the FAQ")?.values.status).toBeNull()
			// what an export writes comes back in
			const again = yield* docs.importRows("tasks", databaseCsv((yield* docs.database("tasks")).collection), false)
			expect([again.added, again.ignored]).toEqual([before + 2, []])
		})))

	it("updates rows named like existing ones, keeping what empty cells don't fill", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			const items = (yield* docs.database("tasks")).collection.items
			const first = items[0]!
			const csv = `Task,Status,Owner\r\n${first.title.toUpperCase()},Not started,\r\nA new one,Done,\r\n`
			const result = yield* docs.importRows("tasks", csv, true)
			expect([result.added, result.updated]).toEqual([1, 1])
			expect(importNote(result)).toBe("Added 1 row, updated 1.")
			const after = (yield* docs.database("tasks")).collection.items
			expect(after).toHaveLength(items.length + 1)
			const changed = after.find((i) => i.id === first.id)!
			expect([changed.values.status, changed.values.owner]).toEqual(["todo", first.values.owner])
			// the same file again changes nothing
			expect(importNote(yield* docs.importRows("tasks", csv.split("\r\n").slice(0, 2).join("\r\n"), true))).toBe("Nothing changed.")
		})))

	it("keeps a page's style", () =>
		run(Effect.gen(function* () {
			const docs = yield* Docs
			yield* docs.setPageStyle("p-onboarding", { font: "serif", small: true, wide: true })
			expect((yield* docs.page("p-onboarding")).page.style).toEqual({ font: "serif", small: true, wide: true })
		})))

	it("prints and parses every screen", () => {
		expect(DocWorkspaceRoute.print(DocWorkspaceRoute.Home())).toBe("/")
		expect(pageHref("p-spec")).toBe("/pages/p-spec")
		expect(pageHref("p-pto", "p-pto-3")).toBe("/pages/p-pto?block=p-pto-3")
		expect(DocWorkspaceRoute.print(DocWorkspaceRoute.Ask())).toBe("/ask")
		expect(DocWorkspaceRoute.print(DocWorkspaceRoute.Public({ params: { link: "handbook-k3v9" }, search: { page: "p-pto" } }))).toBe("/public/handbook-k3v9?page=p-pto")
		expect(DocWorkspaceRoute.print(DocWorkspaceRoute.Teamspace({ params: { id: "t-eng" } }))).toBe("/teamspaces/t-eng")
		expect(notificationsHref()).toBe("/settings/notifications")
		expect(settingsHref()).toBe("/settings")
		expect(settingsHref("members")).toBe("/settings/members")
		const notify = DocWorkspaceRoute.parse("/settings/notifications")
		expect(notify._tag === "Some" && notify.value._tag).toBe("Notifications")
		expect(formHref("tasks", "form")).toBe("/forms/tasks?view=form")
		const parsed = DocWorkspaceRoute.parse("/pages/p-roadmap?block=x")
		expect(parsed._tag === "Some" && parsed.value._tag === "Page" && parsed.value.search.block).toBe("x")
		const unknown = DocWorkspaceRoute.parse("/nowhere/at/all")
		expect(unknown._tag === "Some" && unknown.value._tag).toBe("NotFound")
	})
})

describe("a chat's own address", () => {
	it("holds a placeholder while it opens, not the empty Ask", () => {
		const past = [{ id: "chat-expenses" }, { id: "chat-oncall" }]
		expect(chatOpening("chat-expenses", 0, false, null)).toBe(true)
		expect(chatOpening("chat-expenses", 0, false, past)).toBe(true)
		expect(chatOpening("chat-expenses", 3, false, past)).toBe(false)
		expect(chatOpening("chat-expenses", 0, true, past)).toBe(false)
		expect(chatOpening("chat-gone", 0, false, past)).toBe(false)
		expect(chatOpening(null, 0, false, past)).toBe(false)
	})
})

describe("a database's own screen", () => {
	it("measures a board's titles in the theme's own sans", () => {
		// the stack is copied as text for a canvas: it must not drift from the theme
		expect(SANS).toBe(defaultTheme.family.sans)
	})

	it("holds the view's place while its code loads, so Automations doesn't jump", async () => {
		// how long the view's import takes is the machine's to say, so the slot is drawn on its own: the
		// block's frame, title and tabs, and rows as tall as the view will be
		const now = "2026-11-30T09:00:00.000Z"
		const loading = textOf(await serverHtml((h) => DatabaseLoading(h as Html.H<never>, { block: "tasks", found: collectionsSeed(sampleTimeAt(Date.parse(now))).tasks!, now, full: true })))
		expect(loading).toContain("Launch tasks")
		expect(loading).toContain("Loading Launch tasks")
		// and on the page, the view's slot (loading or loaded) comes after the view's tabs and before Automations
		const text = textOf(await ssr(DatabasePage, { id: "tasks", now }))
		expect(text).toContain("All tasks")
		expect(text).toContain("Automations")
		expect(text.indexOf("Launch tasks")).toBeLessThan(text.indexOf("Automations"))
	})
})

describe("a screen whose code is on its way", () => {
	it("holds its place with grey rows rather than an empty page", async () => {
		// before any lazy code arrives: on an idle machine the screen's module loads inside the default budget
		const text = textOf(await ssr(DocWorkspaceApp, { route: DocWorkspaceRoute.Ask() }, { budget: 0 }))
		expect(text).toContain("Loading Ask AI")
	})
})
