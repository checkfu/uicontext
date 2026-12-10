import { Layer } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { Router } from "effect/ui"
import { IssueTracker, IssueTrackerApp } from "../../../src/templates/issue-tracker/App.ts"
import { IssueTrackerRoute } from "../../../src/templates/issue-tracker/routes.ts"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { find, mount, until } from "../harness.ts"

// The issue tracker as a whole app on its in-memory Router: every screen renders, the sidebar moves
// between them, and the keyboard does the daily work: triage, create, change, move a cycle's
// unfinished work, post a project update.

let dispose = async () => {}
afterEach(() => dispose())

const start = (route?: IssueTrackerRoute, outage = false) => {
	const mounted = mount(IssueTracker, route === undefined ? {} : { route }, {
		width: 1280, height: 800, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(SampleOutage, outage)),
	})
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
/** Waits for `get` to find an element, and gives it back. */
const found = <E>(get: () => E | undefined, what: string) =>
	vi.waitFor(() => {
		const element = get()
		if (element === undefined) throw new Error(`Still waiting: ${what}`)
		return element
	}, { timeout: 8000 })

/** A row's words without its hidden marks: the picker adds a ✓ and the choice's digit. */
const shownName = (e: Element) =>
	[...e.childNodes].filter((n) => !(n instanceof Element && n.getAttribute("aria-hidden") === "true")).map((n) => n.textContent ?? "").join("").trim()

describe("issue tracker template", () => {
	it("says so when the issues can't load, and keeps the sidebar", async () => {
		const root = start(undefined, true)
		await until(() => root.querySelector('[role="alert"]')?.textContent?.includes("load the issues") === true, "the failure shows")
		expect(text(root)).toContain("Triage")
		const retry = [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => root.querySelector('[role="alert"]') !== null, "it fails again, and says so again")
	})

	it("opens on the first view and follows the sidebar to every screen", async () => {
		const root = start()
		await until(() => text(root).includes("Inline errors for expired cards"), "the issues load")
		for (const [href, shows] of [["/inbox", "Priya Das mentioned you in a comment"], ["/triage", "issues to triage"], ["/cycles", "of capacity"], ["/projects", "Checkout redesign"], ["/my-issues", "Assigned"]] as const) {
			await userEvent.click(await find(root, `a[href="${href}"]`))
			await until(() => text(root).includes(shows), `${href} shows`)
		}
	})

	it("triages by keyboard: 1 accepts, 3 declines, and the next issue takes focus", async () => {
		const root = start(IssueTrackerRoute.Triage())
		await until(() => text(root).includes("9 issues to triage"), "the queue loads")
		await userEvent.keyboard("1")
		await until(() => text(root).includes("8 issues to triage"), "accepted")
		expect(root.querySelector('[role="option"][aria-selected="true"]')?.textContent).toContain("Export button does nothing in Safari")
		await userEvent.keyboard("3")
		await until(() => text(root).includes("7 issues to triage"), "declined")
		expect(text(root)).not.toContain("Export button does nothing in Safari")
	})

	it("takes the focused issue's suggestions with y, and merges a suggested duplicate", async () => {
		const root = start(IssueTrackerRoute.Triage())
		await until(() => text(root).includes("9 issues to triage") && text(root).includes("Suggested"), "the suggestions load")
		const preview = root.querySelector<HTMLElement>('[aria-label="Selected issue"]')!
		expect(text(preview)).toContain("suggests Assignee: Sam Rivera")
		await userEvent.keyboard("y")
		await until(() => !text(preview).includes("Suggested"), "the suggestions are taken")
		expect(text(root)).toContain("9 issues to triage")
		// the webhook request duplicates an issue the team already has
		for (let i = 0; i < 9 && !text(preview).includes("Looks like a duplicate of PLT-44"); i++) await userEvent.keyboard("j")
		const merge = [...preview.querySelectorAll("button")].find((b) => b.textContent?.includes("Merge into PLT-44"))!
		await userEvent.click(merge)
		await until(() => text(root).includes("8 issues to triage"), "merged")
		expect(text(root)).not.toContain("Webhook retries flood our endpoint")
	})

	it("answers the same keys with the queue focused, which names the row the keys are on", async () => {
		const root = start(IssueTrackerRoute.Triage())
		await until(() => text(root).includes("9 issues to triage"), "the queue loads")
		const queue = root.querySelector<HTMLElement>('[role="listbox"]')!
		queue.focus()
		const first = queue.getAttribute("aria-activedescendant")
		await userEvent.keyboard("j")
		await until(() => queue.getAttribute("aria-activedescendant") !== first, "j moves")
		const second = queue.getAttribute("aria-activedescendant")!
		expect(root.querySelector(`#${second}`)?.getAttribute("aria-selected")).toBe("true")
		await userEvent.keyboard("1")
		await until(() => text(root).includes("8 issues to triage"), "accepted")
		expect(document.activeElement).toBe(queue)
	})

	it("creates an issue with c and Mod+Enter, numbered in its team", async () => {
		// on a slow CPU the refetch lags the create; "Created" must still wait for the list
		await commands.throttleCpu(6)
		try {
			const root = start()
			await until(() => text(root).includes("Inline errors"), "the issues load")
			await userEvent.keyboard("c")
			const title = await find<HTMLInputElement>(document.body, "#new-issue-title")
			await userEvent.type(title, "Write the template docs")
			await userEvent.keyboard("{Meta>}{Enter}{/Meta}")
			// the list is long and only draws what's on screen, so the toast and the count say it's there
			await until(() => (document.body.textContent ?? "").includes("Created WEB-69"), "the new issue is announced")
			expect(text(root)).toContain("112 issues")
		} finally {
			await commands.throttleCpu(1)
		}
	})

	it("moves with j j, peeks the second issue with Space, and c still creates after Escape", async () => {
		const root = start()
		await until(() => text(root).includes("Inline errors for expired cards"), "the issues load")
		const row = () => document.activeElement?.closest('[role="row"]')?.getAttribute("data-key")
		await userEvent.keyboard("j")
		await until(() => row() === "r:WEB-43", "j lands on the first issue, not its group")
		await userEvent.keyboard("j")
		await until(() => row() === "r:MOB-11", "j moves to the second")
		await userEvent.keyboard(" ")
		await until(() => [...document.querySelectorAll('[role="dialog"]')].some((d) => d.querySelector("h2")?.textContent === "Remember scroll position in lists"), "it peeks the second issue")
		// straight after Escape, while the peek is still leaving, c is New issue
		await userEvent.keyboard("{Escape}")
		await userEvent.keyboard("c")
		const title = await found(() => document.querySelector<HTMLInputElement>('input[placeholder="Issue title"]') ?? undefined, "New issue opens")
		await until(() => document.activeElement === title, "the title has focus")
		await userEvent.keyboard("Refund stays disabled after a partial refund")
		expect(title.value).toBe("Refund stays disabled after a partial refund")
	})

	it("changes an issue's status with s on its page, and keeps the history", async () => {
		const root = start(IssueTrackerRoute.Issue({ params: { id: "WEB-40" } }))
		await until(() => text(root).includes("Pay button stays disabled after a retry"), "the issue loads")
		expect(text(root)).toContain("Every retry after the first")
		await userEvent.keyboard("s")
		const review = await found(() => [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"], [role="option"], [role="menuitem"]')].find((e) => shownName(e) === "In Review"), "the status picker opens")
		await userEvent.click(review)
		await until(() => (root.querySelector('section[aria-labelledby="issue-WEB-40-activity"]')?.textContent ?? "").includes("In Review"), "the change shows in the history")
		const status = () => [...root.querySelectorAll("button")].find((b) => b.getAttribute("aria-label")?.startsWith("Status") === true)?.textContent ?? ""
		await until(() => text(document.body).includes("WEB-40: Status In Review"), "a toast says what changed")
		await until(() => status().includes("In Review"), "the panel shows it")
		await userEvent.keyboard("{Meta>}z{/Meta}")
		await until(() => !status().includes("In Review"), "Mod+Z puts the status back, once")
		await new Promise((done) => setTimeout(done, 400))
		expect(status()).not.toContain("In Review")
	})

	it("reacts to a comment, and the reaction stays after the refetch", async () => {
		const root = start(IssueTrackerRoute.Issue({ params: { id: "WEB-40" } }))
		const add = await found(() => root.querySelector<HTMLButtonElement>('button[aria-label="Add a reaction"]') ?? undefined, "the comments load")
		await userEvent.click(add)
		await userEvent.click(await found(() => document.querySelector<HTMLButtonElement>('button[aria-label="React with 👍"]') ?? undefined, "the picker opens"))
		const mine = () => root.querySelector('button[aria-label^="👍 1"]')
		await until(() => mine() !== null, "the reaction shows at once")
		await new Promise((resolve) => setTimeout(resolve, 3500))
		expect(mine()).not.toBeNull()
	})

	it("stars a project into the sidebar's Favorites, and takes it off from the Favorites page", async () => {
		const root = start(IssueTrackerRoute.Project({ params: { id: "offline" } }))
		const pinned = () => root.querySelector('nav a[href="/projects/offline"]')
		await userEvent.click(await find(root, 'button[aria-label="Add to favorites"]'))
		await until(() => pinned() !== null, "the project shows under Favorites")
		await until(() => root.querySelector('button[aria-label="Remove from favorites"][aria-pressed="true"]') !== null, "the star stays on")
		await userEvent.click(await find(root, 'a[href="/favorites"]'))
		const remove = await found(() => root.querySelector<HTMLButtonElement>('button[aria-label="Remove from favorites: Offline mode"]') ?? undefined, "the page lists it")
		await userEvent.click(remove)
		await until(() => pinned() === null, "it leaves the sidebar")
	})

	it("creates a release, adds an issue by its key, and the issue's page names it", async () => {
		const root = start(IssueTrackerRoute.Releases())
		await userEvent.click(await found(() => [...root.querySelectorAll("button")].find((b) => b.textContent?.includes("New release")), "the page loads"))
		await userEvent.type(await find(root, "#new-release-name"), "Web 3.0")
		await userEvent.click(await found(() => [...root.querySelectorAll("button")].find((b) => b.textContent === "Create release"), "the form opens"))
		await until(() => root.querySelector("h1")?.textContent === "Web 3.0", "it opens the new release")
		await userEvent.type(await find(root, 'input[aria-label="Issue key"]'), "WEB-42{Enter}")
		await until(() => root.querySelector('a[href="/issues/WEB-42"]') !== null, "the issue ships in it")
		await userEvent.click(await find(root, 'a[href="/issues/WEB-42"]'))
		await until(() => root.querySelector("[data-ships-in]")?.textContent?.includes("Web 3.0") === true, "the issue's page names its release")
	})

	it("shows likely duplicates while a title is typed, and marks one from an issue's page", async () => {
		const root = start()
		await until(() => text(root).includes("Inline errors"), "the issues load")
		await userEvent.keyboard("c")
		await userEvent.type(await find<HTMLInputElement>(document.body, "#new-issue-title"), "Crash when I open a deleted rec")
		await until(() => document.querySelector('[data-similar] a[href^="/issues/MOB-"]')?.textContent === "Crash when opening a deleted record", "the dialog lists the likely duplicate")
		await userEvent.keyboard("{Escape}")
		await dispose()
		const page = start(IssueTrackerRoute.Issue({ params: { id: "PLT-63" } }))
		await userEvent.click(await find(page, 'button[aria-label="Mark as a duplicate of PLT-44"]'))
		await until(() => text(page).includes("Closed as a duplicate of PLT-44."), "the banner says so")
		expect(page.querySelector("[data-similar]")).toBeNull()
	})

	it("shows an urgent issue's SLA clock on its page, and in the list", async () => {
		const root = start(IssueTrackerRoute.Issue({ params: { id: "MOB-41" } }))
		await until(() => root.querySelector('[role="img"][aria-label^="SLA: Due in"]') !== null, "the page shows the clock")
		await dispose()
		// urgent and high bugs only: rows with a clock, whatever earlier tests left in the full list
		const list = start(IssueTrackerRoute.View({ params: { view: "urgent-bugs" } }))
		await until(() => [...list.querySelectorAll("span")].some((chip) => /^−?\d+[dhm]( \d+[hm])?$/u.test(chip.textContent ?? "")), "a row's chip shows the time left")
	})

	it("attaches a link to an issue, and refuses the same link twice", async () => {
		const root = start(IssueTrackerRoute.Issue({ params: { id: "WEB-40" } }))
		const section = () => root.querySelector<HTMLElement>('section[aria-labelledby="issue-WEB-40-links"]')
		await until(() => (section()?.textContent ?? "").includes("Checkout states"), "the links load")
		const add = () => [...section()!.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Add link")!
		await userEvent.click(add())
		await userEvent.keyboard("code.example/northwind/web/pull/482{Enter}")
		await until(() => (section()?.textContent ?? "").includes("That link is already on WEB-40."), "the same link is refused")
		await userEvent.click([...section()!.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Edit and try again")!)
		const url = section()!.querySelector<HTMLInputElement>('input[inputmode="url"]')!
		await until(() => document.activeElement === url && url.value.endsWith("/pull/482"), "the address comes back, with focus")
		await userEvent.clear(url)
		await userEvent.keyboard("code.example/northwind/web/pull/483{Enter}")
		await until(() => section()?.querySelector('a[href="https://code.example/northwind/web/pull/483"]') != null, "the new link shows")
	})

	it("re-runs a failed check and merges the pull request, which closes the issue", async () => {
		const root = start(IssueTrackerRoute.Issue({ params: { id: "WEB-40" } }))
		const section = () => root.querySelector<HTMLElement>('section[aria-labelledby="issue-WEB-40-pulls"]')
		await userEvent.click(await find<HTMLButtonElement>(root, 'button[aria-label="Re-run Unit tests"]'))
		const merge = await found(() => [...(section()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((b) => b.textContent?.startsWith("Squash and merge") === true && !b.disabled), "it can merge once the checks pass")
		await userEvent.click(merge)
		await until(() => (section()?.textContent ?? "").includes("Merged"), "it merges")
		await until(() => text(root).includes("merged #482"), "the history says so")
	})

	it("summarizes the discussion with citations", async () => {
		const root = start(IssueTrackerRoute.Issue({ params: { id: "WEB-40" } }))
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Generate"), "the summary offers to generate"))
		await until(() => text(root).includes("2 open threads") && text(root).includes("Kwame Asare answered"), "the summary arrives")
		expect(text(root)).toContain("Regenerate")
	})

	it("finds an issue by its comments from the command menu, and opens it", async () => {
		const root = start(IssueTrackerRoute.Issues())
		await until(() => text(root).includes("Rate-limit headers"), "the issues load")
		await userEvent.keyboard("{Control>}k{/Control}")
		const field = await find<HTMLInputElement>(document.body, 'input[role="combobox"]')
		await userEvent.type(field, "parser only")
		const hit = await found(() => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.includes("PLT-44 · in a comment")), "a comment's issue is found")
		await userEvent.click(hit)
		await until(() => text(root).includes("The parser only reads seconds"), "the issue opens")
	})

	it("delegates an issue to the agent, which reports its steps, takes a message and stops", async () => {
		const root = start(IssueTrackerRoute.Issue({ params: { id: "WEB-41" } }))
		const panel = () => root.querySelector<HTMLElement>('section[aria-labelledby="delegation-WEB-41"]')?.textContent ?? ""
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Delegate to Scout"), "the agent panel"))
		await until(() => panel().includes("Read WEB-41 and its comments"), "the agent reports its first step")
		await userEvent.type(await find(root, 'textarea[aria-label="Message Scout"]'), "Keep the old API")
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Send"), "Send"))
		await until(() => panel().includes("You: Keep the old API"), "the message shows among the steps")
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Stop"), "Stop"))
		await until(() => panel().includes("Nothing was pushed"), "it stops")
		expect(panel()).toContain("Delegate again")
	})

	it("moves a cycle's unfinished issues to the next cycle", async () => {
		const root = start(IssueTrackerRoute.Cycle({ params: { id: "c24" } }))
		const move = await found(() => [...root.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Move unfinished issues")), "the cycle loads")
		await userEvent.click(move)
		const confirm = await found(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "Move issues"), "it asks first")
		await userEvent.click(confirm)
		await until(() => /Moved \d+ issues to Cycle 25/u.test(document.body.textContent ?? ""), "the issues move")
		await until(() => ![...root.querySelectorAll("button")].some((b) => b.textContent?.startsWith("Move unfinished issues")), "nothing is left to move")
	})

	it("posts a project update, which becomes the latest", async () => {
		const root = start(IssueTrackerRoute.Project({ params: { id: "offline" } }))
		const box = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="What’s happening"]')
		await userEvent.click([...root.querySelectorAll<HTMLElement>('[role="radiogroup"] label')].find((e) => e.textContent?.includes("At risk"))!)
		await userEvent.click(box)
		await userEvent.keyboard("Android sync needs another week.")
		await userEvent.keyboard("{Meta>}{Enter}{/Meta}")
		await until(() => (root.querySelector('section[aria-labelledby="project-update"]')?.textContent ?? "").includes("Android sync needs another week."), "the update shows")
		expect(root.querySelector('section[aria-labelledby="project-update"]')?.textContent).toContain("At risk")
		expect(box.value).toBe("")
	})

	it("renames a label in place from Settings, and refuses a name taken", async () => {
		const root = start(IssueTrackerRoute.SettingsTab({ params: { tab: "labels" } }))
		await find<HTMLElement>(root, 'ul[aria-label="Type labels"]')
		await userEvent.click(await find<HTMLButtonElement>(root, 'button[aria-label="Docs options"]'))
		await userEvent.click(await found(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((e) => e.textContent?.includes("Rename")), "the Rename item"))
		const field = await find<HTMLInputElement>(root, 'input[aria-label="Rename Docs"]')
		await userEvent.clear(field)
		await userEvent.keyboard("Bug{Enter}")
		await until(() => root.querySelector('[role="alert"]')?.textContent === "There's already a label called Bug.", "the refusal shows")
		await userEvent.clear(field)
		await userEvent.keyboard("Documentation{Enter}")
		await until(() => text(root.querySelector('ul[aria-label="Labels"]')!).includes("Documentation"), "the new name shows")
	})

	it("lists initiatives with their projects' health, and opens one to its projects", async () => {
		const root = start(IssueTrackerRoute.Initiatives())
		const list = await find<HTMLElement>(root, 'ul[aria-label="Initiatives"]')
		await until(() => (list.textContent ?? "").includes("Buy from anywhere"), "the initiatives load")
		const row = [...list.querySelectorAll("li")].find((li) => li.textContent?.includes("Buy from anywhere"))!
		expect(row.textContent).toContain("At risk")
		expect(row.textContent).toContain("1 on track, 1 at risk")
		await userEvent.click(row.querySelector("a")!)
		await until(() => root.querySelector("h1")?.textContent === "Buy from anywhere", "the initiative opens")
		const projects = root.querySelector('section[aria-labelledby="initiative-projects"]')!
		expect(projects.textContent).toContain("Checkout redesign")
		expect(projects.textContent).toContain("Offline mode")
		await userEvent.click([...projects.querySelectorAll("a")].find((a) => a.textContent?.includes("Offline mode"))!)
		await until(() => root.querySelector("h1")?.textContent === "Offline mode", "the project opens")
		// and links back to its initiative
		expect([...root.querySelectorAll("a")].some((a) => a.textContent === "Buy from anywhere")).toBe(true)
	})

	it("shows a not-found page for an unknown issue and an unknown path", async () => {
		const root = start(IssueTrackerRoute.Issue({ params: { id: "WEB-999" } }))
		await until(() => text(root).includes("This issue doesn’t exist"), "the issue is missing")
		await dispose()
		const parsed = IssueTrackerRoute.parse("/nowhere/at/all")
		if (parsed._tag === "None") throw new Error("The catch-all route parses every path.")
		const other = start(parsed.value)
		await until(() => text(other).includes("Page not found"), "the not-found page shows")
	})
})

describe("issue tracker template: under an app's Router", () => {
	it("leaves its links to that Router", async () => {
		const mounted = mount(IssueTrackerApp, {}, {
			width: 1280, height: 800,
			layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Router.memory({ routes: IssueTrackerRoute, url: IssueTrackerRoute.print(IssueTrackerRoute.Issues()) })),
		})
		dispose = mounted.dispose
		const link = await find<HTMLAnchorElement>(mounted.root, `a[href="${IssueTrackerRoute.print(IssueTrackerRoute.Triage())}"]`)
		let taken: boolean | null = null
		const after = (event: MouseEvent) => {
			taken = event.defaultPrevented
			event.preventDefault()
		}
		window.addEventListener("click", after)
		await userEvent.click(link)
		window.removeEventListener("click", after)
		expect(taken).toBe(false)
	})
})

describe("issue tracker template: dialogs", () => {
	it("asks for a title, clears the ask on typing, and opens the shortcuts on ?", async () => {
		const root = start()
		await until(() => text(root).includes("WEB-43"), "the issues load")
		await userEvent.keyboard("c")
		const title = await found(() => document.querySelector<HTMLInputElement>('input[placeholder="Issue title"]') ?? undefined, "New issue opens")
		await until(() => document.activeElement === title, "the title has focus")
		await userEvent.keyboard("{Control>}{Enter}{/Control}")
		await until(() => (document.body.textContent ?? "").includes("Give the issue a title."), "an empty title is refused")
		await userEvent.keyboard("x")
		await until(() => !(document.body.textContent ?? "").includes("Give the issue a title."), "typing clears the ask")
		await userEvent.keyboard("{Escape}")
		await until(() => document.querySelector('input[placeholder="Issue title"]') === null, "the dialog closes")
		await userEvent.keyboard("?")
		await found(() => [...document.querySelectorAll('[role="dialog"]')].find((d) => d.textContent?.includes("Keyboard shortcuts")), "the shortcuts open")
	})
})

describe("issue tracker template: projects", () => {
	it("switches between the list and the timeline from a radio group", async () => {
		const root = start(IssueTrackerRoute.Projects())
		const group = await find(root, '[role="radiogroup"][aria-label="Layout"]')
		const timeline = [...group.querySelectorAll<HTMLElement>('[role="radio"]')].find((r) => r.textContent === "Timeline")!
		expect(timeline.getAttribute("aria-checked")).toBe("false")
		await userEvent.click(timeline)
		await until(() => timeline.getAttribute("aria-checked") === "true", "Timeline is chosen")
	})

	it("keeps the inbox off a phone's edges", async () => {
		const mounted = mount(IssueTracker, { route: IssueTrackerRoute.Inbox() }, { width: 390, height: 800, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		await until(() => text(root).includes("Mark all read"), "the inbox shows")
		const edge = root.getBoundingClientRect()
		const mark = [...root.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.trim() === "Mark all read")!
		const all = [...root.querySelectorAll<HTMLElement>("button, [role=tab], [role=radio]")].find((b) => b.textContent?.trim() === "All")!
		expect(all.getBoundingClientRect().left - edge.left).toBeGreaterThanOrEqual(12)
		expect(edge.right - mark.getBoundingClientRect().right).toBeGreaterThanOrEqual(12)
	})
})
