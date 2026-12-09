import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { BrowserRouter } from "effect/ui/html"
import { commands, userEvent } from "vitest/browser"
import { DocWorkspace, DocWorkspaceApp } from "../../../src/templates/doc-workspace/App.ts"
import { DocWorkspaceRoute } from "../../../src/templates/doc-workspace/routes.ts"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { caretAtEnd, find, mount, until } from "../harness.ts"

// The company brain as a whole app on its in-memory Router: every route renders its screen, the
// page tree's links move between pages, search and Ask find what's written, a citation opens its
// page at the block, verification and history change a page, and the trash restores one.

let dispose = async () => {}
afterEach(() => dispose())

const start = (route?: DocWorkspaceRoute) => {
	const mounted = mount(DocWorkspace, route === undefined ? {} : { route }, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 0) })
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
const title = (root: HTMLElement) =>
	root.querySelector<HTMLTextAreaElement>('textarea[aria-label="Page title"]')?.value ?? root.querySelector<HTMLElement>("h1")?.textContent ?? ""
const button = (label: string | RegExp) => {
	const found = [...document.querySelectorAll<HTMLElement>("button, [role=menuitemradio]")].find((b) =>
		typeof label === "string" ? b.textContent?.trim() === label : label.test(b.textContent?.trim() ?? ""))
	if (found === undefined) throw new Error(`No button ${String(label)}.`)
	return found
}

describe("company brain template", () => {
	it("says so when the page and the page tree can't load, instead of loading forever", async () => {
		const mounted = mount(DocWorkspace, {}, { width: 1280, height: 800, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(SampleOutage, true)) })
		dispose = mounted.dispose
		const alerts = () => [...mounted.root.querySelectorAll('[role="alert"]')].map((a) => a.textContent ?? "")
		await until(() => alerts().some((a) => a.includes("Couldn’t load this page.")) && alerts().some((a) => a.includes("Couldn’t load the pages.")), "both failures show")
		const retry = [...mounted.root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => alerts().some((a) => a.includes("Couldn’t load this page.")), "it fails again, and says so again")
	})

	it("draws the page's outline at once, and loads the start page beside the page tree, not after it", async () => {
		const mounted = mount(DocWorkspace, {}, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 600) })
		dispose = mounted.dispose
		const outline = () => [...mounted.root.querySelectorAll<HTMLElement>('[role="status"]')].find((s) => s.textContent === "Loading page")
		// on the first frames: a page-wide outline, already showing
		await until(() => outline() !== undefined, "the page's outline is there")
		const box = outline()!.getBoundingClientRect()
		expect(box.width).toBeGreaterThan(400)
		expect(getComputedStyle(outline()!).opacity).toBe("1")
		// the page and the tree each take one round trip, side by side
		const started = performance.now()
		await until(() => title(mounted.root).includes("Oakline wiki"), "the wiki loads")
		expect(performance.now() - started).toBeLessThan(1100)
		// a page with no database doesn't load the database views, nor screens it isn't on
		const loaded = performance.getEntriesByType("resource").map((r) => r.name)
		expect(loaded.filter((name) => /doc-workspace\/(components\/Database\.ts|components\/AskPanel|pages\/(inbox|trash|today|databases)\/)/u.test(name))).toEqual([])
	})

	it("opens on the wiki with its pages to verify, and a spec with its database and comments", async () => {
		const root = start()
		await until(() => title(root).includes("Oakline wiki"), "the wiki loads")
		await until(() => text(root).includes("All wiki pages") && text(root).includes("need a look"), "the wiki lists its pages and what needs a look")
		await userEvent.click(await find(root, '[role="tree"] a[href="/pages/p-spec"]'))
		await until(() => title(root).includes("Shared calendars spec"), "the spec opens")
		await until(() => text(root).includes("Conflict detection on drag"), "the inline database shows its tasks")
		await userEvent.click(await find(root, 'button[aria-label^="Comments,"]'))
		await until(() => text(root).includes("Harbor said a week"), "the comments panel opens")
	})

	it("searches with a filter, asks AI from search, and opens a citation at its block", async () => {
		const root = start()
		await until(() => title(root).includes("Oakline wiki"), "the wiki loads")
		await userEvent.keyboard("{Control>}k{/Control}")
		const field = await find<HTMLInputElement>(document.body, 'input[aria-label="Search pages"]')
		await userEvent.type(field, "expense")
		await until(() => document.querySelector("#search-rows a[href^='/pages/p-expenses']") !== null, "the expense policy matches")
		await userEvent.click(button(/^Teamspace/u))
		await until(() => document.querySelector("[role=menuitemradio]") !== null, "the teamspace menu opens")
		await userEvent.click(button(/Sales$/u))
		await until(() => document.querySelector("#search-rows a[href^='/pages/p-expenses']") === null, "the filter narrows the results")
		// a filter menu stays open for another pick; Escape closes it and leaves search open
		await userEvent.keyboard("{Escape}")
		await userEvent.click(button("Clear"))
		await userEvent.clear(field)
		await userEvent.type(field, "how many days of paid time off do we get?")
		await userEvent.keyboard("{Shift>}{Enter}{/Shift}")
		await until(() => text(root).includes("Everyone gets 25 days of paid time off"), "Ask answers from the handbook")
		const source = await find<HTMLAnchorElement>(root, 'section[aria-label="Sources"] a')
		expect(source.getAttribute("href")).toMatch(/^\/pages\/p-pto\?block=/u)
		const block = new URL(source.href).searchParams.get("block")
		await userEvent.click(source)
		await until(() => title(root).includes("Paid time off"), "the cited page opens")
		await until(() => root.querySelector("[data-revealed]")?.getAttribute("data-revealed") === block, "at the cited block")
	})

	it("shows everything waiting in the inbox's number, not only the mentions", async () => {
		const root = start()
		const count = () => root.querySelector<HTMLElement>('a[href$="/inbox"] [aria-label$="mentions"], a[href$="/inbox"] [aria-label$="mention"]')
		await until(() => count() !== null, "the inbox number shows")
		const waiting = Number(/^(\d+) waiting/u.exec(count()!.getAttribute("aria-label") ?? "")?.[1])
		expect(count()!.textContent).toBe(String(waiting))
	})

	it("titles the Ask page once, in its bar", async () => {
		const root = start(DocWorkspaceRoute.Ask())
		await until(() => text(root).includes("What do you want to know?"), "Ask opens")
		const head = [...root.querySelectorAll<HTMLElement>("header h2")].find((h) => h.textContent === "Ask")!
		expect(head.closest("header")!.getBoundingClientRect().height).toBeLessThanOrEqual(1)
	})

	it("quotes a source's command as code, not in backticks", async () => {
		const root = start(DocWorkspaceRoute.Ask())
		await until(() => text(root).includes("What do you want to know?"), "Ask opens")
		await userEvent.click(button(/How do I roll back a deploy\?/u))
		const source = await find<HTMLAnchorElement>(root, 'section[aria-label="Sources"] a')
		expect(source.querySelector("code")?.textContent).toBe("oak deploy rollback --service api --to previous")
		expect(source.textContent).not.toContain("`")
	})

	it("verifies a page, and restores an earlier version", async () => {
		const root = start(DocWorkspaceRoute.Page({ params: { id: "p-travel" } }))
		await until(() => text(root).includes("Your verification of this page has run out"), "the owner is reminded")
		await userEvent.click(await find(root, 'button[popovertarget^="verify-"]'))
		await userEvent.click(button(/For 90 days/u))
		await until(() => (root.querySelector('button[popovertarget^="verify-"]')?.textContent ?? "").startsWith("Verified until"), "the badge says verified")
		await until(() => !text(root).includes("Your verification of this page has run out"), "and the reminder goes")
		await userEvent.click(await find(root, 'button[aria-label="Page history"]'))
		const versions = () => [...root.querySelectorAll<HTMLButtonElement>('ul[aria-label="Versions"] button')]
		await until(() => versions().length >= 2, "the history lists versions")
		const before = versions().length
		await userEvent.click(versions().at(-1)!)
		await userEvent.click(button("Restore this version"))
		await until(() => versions().length === before + 1 && (versions()[0]?.textContent ?? "").includes("Restored from"), "the restore is a new version")
	})

	it("deep-links to a page, and shows a not-found page for an unknown one", async () => {
		const root = start(DocWorkspaceRoute.Page({ params: { id: "p-oncall" } }))
		await until(() => title(root).includes("On-call handbook"), "the page loads")
		await dispose()
		const missing = start(DocWorkspaceRoute.Page({ params: { id: "nope" } }))
		// a page that isn't there may be one the person can't see: it offers to ask for access
		await until(() => text(missing).includes("You can’t open this page"), "the missing page explains itself")
		await dispose()
		const parsed = DocWorkspaceRoute.parse("/nowhere/at/all")
		if (parsed._tag === "None") throw new Error("The catch-all route parses every path.")
		const other = start(parsed.value)
		await until(() => text(other).includes("Page not found"), "the not-found page shows")
	})

	it("restores a page from the trash and opens it", async () => {
		const root = start(DocWorkspaceRoute.Trash())
		await until(() => text(root).includes("Pricing draft (old)"), "the trash lists its page")
		const restore = [...root.querySelectorAll("button")].find((b) => b.textContent === "Restore")
		if (restore === undefined) throw new Error("No restore button.")
		await userEvent.click(restore)
		await until(() => title(root).includes("Pricing draft (old)"), "the restored page opens")
		await until(() => root.querySelector('a[href="/pages/p-pricing-old"]') !== null, "the tree lists it again")
	})

	it("renames the page from its title and the tree follows", async () => {
		const root = start(DocWorkspaceRoute.Page({ params: { id: "p-weekly" } }))
		await until(() => title(root).includes("Weekly notes"), "the page loads")
		const heading = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Page title"]')
		await userEvent.click(heading)
		await userEvent.keyboard("{End} log")
		await until(() => [...root.querySelectorAll('a[href="/pages/p-weekly"]')].some((a) => a.textContent?.includes("Weekly notes log") === true), "the tree shows the new title")
	})

	it("shows the title in the breadcrumb and the tree as it's typed, before the save", async () => {
		const root = start(DocWorkspaceRoute.Page({ params: { id: "p-weekly" } }))
		await until(() => title(root).includes("Weekly notes"), "the page loads")
		const heading = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Page title"]')
		await userEvent.click(heading)
		await userEvent.keyboard("{End} draft")
		// two frames: long before the save that follows a pause in the typing
		await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
		expect([...root.querySelectorAll('[role="tree"] a[href="/pages/p-weekly"]')].map((a) => a.textContent)).toContain("Weekly notes draft")
		expect(root.querySelector('nav[aria-label="Breadcrumb"]')?.textContent).toContain("Weekly notes draft")
	})

	it("names a new page first, and keeps fast typing when the person leaves at once", async () => {
		const root = start()
		await until(() => title(root).includes("Oakline wiki"), "the wiki loads")
		;(await find<HTMLButtonElement>(root, 'button[aria-label="Add a page inside Product"]')).click()
		await until(() => document.activeElement?.getAttribute("aria-label") === "Page title", "the new page's title has the caret")
		await userEvent.keyboard("Launch plan{Enter}")
		await userEvent.keyboard("Ship on Thursday")
		// straight to another page, before any pause in the typing
		await userEvent.click(await find<HTMLAnchorElement>(root, '[role="tree"] a[href="/pages/p-roadmap"]'))
		await until(() => title(root) === "Roadmap", "the other page opens")
		;(await find<HTMLAnchorElement>(root, '[role="tree"] a[href^="/pages/page-"]')).click()
		await until(() => title(root) === "Launch plan", "the new page kept its title")
		await until(() => text(root).includes("Ship on Thursday"), "and its body")
	})

	it("keeps the last typing when the person presses Back before the autosave, on a slow machine", async () => {
		// the browser's own history, so Back is the real one
		const was = location.href
		history.replaceState(null, "", "/pages/p-roadmap")
		const mounted = mount(DocWorkspaceApp, { route: DocWorkspaceRoute.Page({ params: { id: "p-roadmap" } }) }, {
			width: 1280,
			height: 800,
			layer: Layer.mergeAll(BrowserRouter.layer({ routes: DocWorkspaceRoute }), Layer.succeed(SampleLatency, 0)),
		})
		dispose = async () => {
			await commands.throttleCpu(1)
			await mounted.dispose()
			history.replaceState(null, "", was)
		}
		const root = mounted.root
		await until(() => title(root) === "Roadmap", "the roadmap loads")
		await userEvent.click(await find(root, '[role="tree"] a[href="/pages/p-weekly"]'))
		await until(() => title(root).includes("Weekly notes"), "the weekly notes open")
		const body = await find<HTMLElement>(root, "[data-editor]")
		body.focus()
		caretAtEnd(body)
		await commands.throttleCpu(6)
		await userEvent.keyboard(" Shipped the beta")
		history.back()
		await until(() => title(root) === "Roadmap", "Back opens the roadmap")
		await commands.throttleCpu(1)
		// a fresh visit, not Forward, which would bring back the page's own copy from history
		await userEvent.click(await find(root, '[role="tree"] a[href="/pages/p-weekly"]'))
		await until(() => title(root).includes("Weekly notes"), "the notes open again")
		await until(() => text(root).includes("Shipped the beta"), "with the typing kept")
	})

	it("keeps one workspace across screens that load later: today's note shows in the tree, in search and in the trash", async () => {
		const root = start()
		await until(() => title(root).includes("Oakline wiki"), "the wiki loads")
		;(await find<HTMLAnchorElement>(root, 'a[href="/today"]')).click()
		// the screen's bar says "Today" while it loads; the note's own title comes after
		await until(() => !title(root).includes("Oakline wiki") && title(root) !== "" && title(root) !== "Today", "today's note opens")
		const note = title(root)
		const tree = () => [...root.querySelectorAll('[role="tree"]')].map((t) => t.textContent).join(" ")
		await until(() => tree().includes(note), "the tree lists the note the today screen made")
		await userEvent.keyboard("{Control>}k{/Control}")
		await userEvent.type(await find<HTMLInputElement>(document.body, 'input[aria-label="Search pages"]'), note)
		await until(() => (document.querySelector("#search-rows")?.textContent ?? "").includes(note), "search finds it")
		await userEvent.keyboard("{Escape}")
		;(await find<HTMLAnchorElement>(root, 'a[href="/trash"]')).click()
		await until(() => text(root).includes("Pricing draft (old)"), "the trash opens")
		const restore = [...root.querySelectorAll("button")].find((b) => b.textContent === "Restore")
		if (restore === undefined) throw new Error("No restore button.")
		await userEvent.click(restore)
		await until(() => title(root).includes("Pricing draft (old)"), "the restored page opens")
		await until(() => tree().includes("Pricing draft (old)") && tree().includes(note), "the tree has both")
	})

	it("shows who links here, opens a page from search with the keyboard, and opens today's note ready to write", async () => {
		const root = start(DocWorkspaceRoute.Page({ params: { id: "p-research" } }))
		await until(() => /Linked from \d+ pages?/u.test(text(root)), "the backlinks show")
		await userEvent.keyboard("{Control>}k{/Control}")
		await userEvent.type(await find<HTMLInputElement>(document.body, 'input[aria-label="Search pages"]'), "harbor dental")
		await until(() => document.querySelector("#search-rows a[href^='/pages/p-int-harbor']") !== null, "the interview matches")
		await userEvent.keyboard("{ArrowDown}{Enter}")
		await until(() => title(root) === "Interview: Harbor Family Dental", "search opens the page")
		;(await find<HTMLAnchorElement>(root, 'a[href="/today"]')).click()
		await until(() => (root.querySelector('[data-editor]') ?? null) === document.activeElement && title(root) !== "", "today's note opens with the caret in its body")
		await userEvent.keyboard("Standup")
		await until(() => text(root).includes("Standup"), "writing lands in the note")
	})
})
