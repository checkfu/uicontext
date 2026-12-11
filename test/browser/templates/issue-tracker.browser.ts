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

// Display's layout tiles: List, Board, Timeline
const pickLayout = async (root: HTMLElement, name: string) => {
	await userEvent.click(await find(root, 'button[aria-label^="Display"]'))
	const tile = await found(() => [...document.querySelectorAll<HTMLElement>('[role="group"][aria-label="Layout"] button')].find((b) => b.textContent?.includes(name)), `the ${name} tile`)
	await userEvent.click(tile)
	await until(() => tile.getAttribute("aria-pressed") === "true", `${name} is chosen`)
	await userEvent.keyboard("{Escape}")
}

/** Picks `item` from the menu a right click opens on the list's row for `id`. */
const fromRowMenu = async (root: HTMLElement, id: string, item: string) => {
	await userEvent.pointer({ keys: "[MouseRight]", target: await find(root, `[role="row"][data-key="r:${id}"]`) })
	await userEvent.click(await found(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((m) => m.textContent?.startsWith(item)), item))
}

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

	it("decides from a row's right-click menu", async () => {
		const root = start(IssueTrackerRoute.Triage())
		await until(() => text(root).includes("9 issues to triage"), "the queue loads")
		const row = root.querySelector<HTMLElement>('[data-triage-row="WEB-61"] > div')!
		await userEvent.pointer({ keys: "[MouseRight]", target: row })
		await userEvent.click(await found(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((m) => m.textContent?.trim() === "Decline"), "Decline"))
		await until(() => text(root).includes("8 issues to triage"), "declined")
		expect(text(root)).not.toContain("Export button does nothing in Safari")
	})

	it("makes a copy of an issue from its row's menu, and opens the copy", async () => {
		const root = start()
		await until(() => text(root).includes("Inline errors for expired cards"), "the issues load")
		await fromRowMenu(root, "WEB-43", "Make a copy")
		await until(() => (document.body.textContent ?? "").includes("Made a copy: WEB-"), "the copy is announced")
		await until(() => root.querySelector("h1")?.textContent === "Inline errors for expired cards (copy)", "the copy opens")
	})

	it("makes a project of an issue from its row's menu, and opens the project", async () => {
		const root = start()
		await until(() => text(root).includes("Inline errors for expired cards"), "the issues load")
		await fromRowMenu(root, "WEB-43", "Convert to project")
		await until(() => (document.body.textContent ?? "").includes("WEB-43 is now the project Inline errors for expired cards"), "the project is announced")
		await until(() => root.querySelector("h1")?.textContent === "Inline errors for expired cards", "the project opens")
	})

	it("draws a new blocking link by dragging a bar's dot onto the next bar", async () => {
		const root = start()
		await until(() => text(root).includes("Inline errors for expired cards"), "the issues load")
		await pickLayout(root, "Timeline")
		const dots = await found(() => {
			const all = [...root.querySelectorAll<HTMLElement>("[data-link]")]
			return all.length >= 2 ? all : undefined
		}, "two bars with dates")
		const [from, to] = [dots[0]!, dots[1]!]
		const bar = () => to.parentElement!.querySelector<HTMLElement>('[aria-roledescription]')!
		expect(bar().getAttribute("aria-label")).not.toContain("blocked by")
		await commands.dragBy(`[data-link="${from.dataset["link"]}"]`, 0, to.getBoundingClientRect().top - from.getBoundingClientRect().top, 80)
		await until(() => bar().getAttribute("aria-label")?.includes("blocked by") === true, "the next bar is blocked by the first")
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

	it("starts a new issue from a comment's menu, quoting it, and copies a link to the comment", async () => {
		const root = start(IssueTrackerRoute.Issue({ params: { id: "WEB-40" } }))
		const more = () => found(() => root.querySelector<HTMLButtonElement>('button[aria-label="Actions for Leo Martins\'s comment"]') ?? undefined, "the comment's menu")
		const pick = async (item: string) => {
			await userEvent.click(await more())
			await userEvent.click(await found(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((m) => m.textContent?.startsWith(item)), item))
		}
		await pick("Copy link")
		await until(() => /link to the comment/u.test(document.body.textContent ?? ""), "the copy is announced")
		await pick("New issue from comment")
		const title = await find<HTMLInputElement>(document.body, "#new-issue-title")
		expect(title.value).toBe("The disabled state comes from the old submit handler.")
		await until(() => (title.closest('dialog, [role="dialog"]')?.textContent ?? "").includes("comment on WEB-40."), "the comment is quoted")
	})

	it("moves a Workspace link in the sidebar with Alt+Shift+Up, as Favorites move", async () => {
		const root = start()
		const names = () => [...root.querySelectorAll<HTMLElement>('ul[aria-labelledby] a')].map((a) => a.textContent?.trim() ?? "")
		const projects = await found(() => [...root.querySelectorAll<HTMLAnchorElement>("a")].find((a) => a.textContent?.trim() === "Projects" && a.hasAttribute("aria-keyshortcuts")), "the Workspace links")
		projects.focus()
		await userEvent.keyboard("{Alt>}{Shift>}{ArrowUp}{/Shift}{/Alt}")
		await until(() => names().indexOf("Projects") === names().indexOf("Cycles") - 1, "Projects moves above Cycles")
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

	it("moves a cycle's unfinished issues to the next cycle", async () => {
		const root = start(IssueTrackerRoute.Cycle({ params: { id: "c24" } }))
		const move = await found(() => [...root.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Move unfinished issues")), "the cycle loads")
		await userEvent.click(move)
		const confirm = await found(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "Move issues"), "it asks first")
		await userEvent.click(confirm)
		await until(() => /Moved \d+ issues to Cycle 25/u.test(document.body.textContent ?? ""), "the issues move")
		await until(() => ![...root.querySelectorAll("button")].some((b) => b.textContent?.startsWith("Move unfinished issues")), "nothing is left to move")
	})

	it("posts a project update, which becomes the latest, and puts the composer away", async () => {
		const root = start(IssueTrackerRoute.Project({ params: { id: "offline" } }))
		const write = await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Write an update"), "Write an update")
		expect(root.querySelector('textarea[aria-label="What’s happening"]')).toBeNull()
		await userEvent.click(write)
		const box = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="What’s happening"]')
		await until(() => document.activeElement === box, "the box has focus")
		await userEvent.click([...root.querySelectorAll<HTMLElement>('[role="radiogroup"] label')].find((e) => e.textContent?.includes("At risk"))!)
		await userEvent.click(box)
		await userEvent.keyboard("Android sync needs another week.")
		await userEvent.keyboard("{Meta>}{Enter}{/Meta}")
		await until(() => (root.querySelector('section[aria-labelledby="project-update"]')?.textContent ?? "").includes("Android sync needs another week."), "the update shows")
		expect(root.querySelector('section[aria-labelledby="project-update"]')?.textContent).toContain("At risk")
		expect(root.querySelector('textarea[aria-label="What’s happening"]')).toBeNull()
	})

	it("asks for a project's first update, and Escape keeps what was written for later", async () => {
		const root = start(IssueTrackerRoute.Project({ params: { id: "onboarding" } }))
		const first = await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.startsWith("Write the first update")), "the first-update ask")
		await userEvent.click(first)
		const box = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="What’s happening"]')
		await until(() => document.activeElement === box, "the box has focus")
		await userEvent.keyboard("Invites are next.{Escape}")
		await until(() => root.querySelector('textarea[aria-label="What’s happening"]') === null, "the composer goes")
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.startsWith("Write the first update")), "the ask again"))
		expect((await find<HTMLTextAreaElement>(root, 'textarea[aria-label="What’s happening"]')).value).toBe("Invites are next.")
	})

	it("plans a new project's milestones in its dialog, and lists them in date order", async () => {
		const root = start(IssueTrackerRoute.Projects())
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "New project"), "New project"))
		await userEvent.type(await find<HTMLInputElement>(document.body, "#project-name"), "Search")
		const add = await found(() => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Add milestone"), "Add milestone")
		await userEvent.click(add)
		await userEvent.click(add)
		await userEvent.click(await found(() => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Create project"), "Create project"))
		await until(() => (document.body.textContent ?? "").includes("Name each milestone, or remove it."), "an unnamed milestone is refused")
		await userEvent.type(await find<HTMLInputElement>(document.body, 'input[aria-label="Milestone 1 name"]'), "Launch")
		await userEvent.click(await find<HTMLButtonElement>(document.body, 'button[aria-label="Remove milestone 2"]'))
		expect(document.querySelector('input[aria-label="Milestone 2 name"]')).toBeNull()
		await userEvent.click([...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Create project")!)
		await until(() => (root.querySelector("h1")?.textContent ?? "") === "Search", "the new project opens")
		await until(() => (root.querySelector("main")?.textContent ?? "").includes("Launch"), "its milestone shows")
	})

	it("splits a project's issues by assignee, then by label", async () => {
		const root = start(IssueTrackerRoute.Project({ params: { id: "checkout" } }))
		const tab = await found(() => [...root.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === "Labels"), "the Labels tab")
		expect(root.querySelector('ul[aria-label="Assignees"]')).not.toBeNull()
		await userEvent.click(tab)
		await find(root, 'ul[aria-label="Labels"]')
	})

	it("restores a deleted issue from Recently deleted, back into the lists", async () => {
		const root = start(IssueTrackerRoute.Deleted())
		await find(root, 'ul[aria-label="Deleted projects"]')
		expect(root.querySelector('ul[aria-label="Deleted issues"]')?.textContent).toContain("left")
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.getAttribute("aria-label") === "Restore Draft copy for the holiday promo"), "Restore"))
		await until(() => !(root.querySelector('ul[aria-label="Deleted issues"]')?.textContent ?? "").includes("holiday promo"), "it leaves the trash")
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === "Archived"), "the Archived tab"))
		expect((await find(root, 'ul[aria-label="Archived issues"]')).querySelectorAll("li")).toHaveLength(3)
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

	it("opens your preferences in a window over the page from the account menu", async () => {
		const root = start(IssueTrackerRoute.MyIssues())
		await userEvent.click(await find<HTMLButtonElement>(root, 'button[aria-label$="account menu"]'))
		await userEvent.click(await found(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((e) => e.textContent?.includes("Preferences")), "the Preferences item"))
		// the window's pages sit in a nav beside the open one
		const pane = () => document.querySelector<HTMLElement>('nav[aria-label="Sections"]')?.parentElement ?? undefined
		const window = await found(pane, "the window")
		await until(() => text(window).includes("On this device"), "Appearance shows first")
		await userEvent.click(await found(() => [...window.querySelectorAll<HTMLElement>("button")].find((e) => e.textContent?.trim() === "Notifications"), "the Notifications page"))
		await until(() => text(window).includes("Assigned to me"), "Notifications shows")
		await userEvent.keyboard("{Escape}")
		await until(() => pane()?.checkVisibility() !== true, "Escape closes it")
		expect(text(root)).toContain("My issues")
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

describe("issue tracker template: description history", () => {
	it("lists the description's versions and puts an earlier one back", async () => {
		const root = start(IssueTrackerRoute.Issue({ params: { id: "WEB-47" } }))
		await userEvent.click(await find(root, 'button[aria-label="More actions"]'))
		await userEvent.click(await found(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((m) => m.textContent?.includes("Show description history")), "the history item"))
		// the page holds other dialogs, closed: take the one with the history
		const dialog = await found(() => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((d) => d.textContent?.startsWith("Description history")), "the history dialog")
		await until(() => dialog.textContent?.includes("Current version") === true, "the versions show")
		const older = await found(() => [...dialog.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].find((b) => b.textContent?.includes("Autosave")), "an earlier version")
		await userEvent.click(older)
		await userEvent.click(await found(() => [...dialog.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === "Restore"), "Restore"))
		await until(() => document.body.textContent?.includes("Restored an earlier description") === true, "the toast says so")
	})
})

describe("issue tracker template: projects", () => {
	it("switches between the list and the timeline from Display", async () => {
		const root = start(IssueTrackerRoute.Projects())
		await until(() => text(root).includes("Checkout redesign"), "the list shows")
		await pickLayout(root, "Timeline")
	})

	it("leaves finished projects out and orders by priority, as Display asks", async () => {
		const root = start(IssueTrackerRoute.Projects())
		await until(() => text(root).includes("Sign in by email link"), "a finished project shows by default")
		await userEvent.click(await find(root, 'button[aria-label^="Display"]'))
		const finished = await found(() => [...document.querySelectorAll<HTMLSelectElement>("select")].find((s) => [...s.options].some((o) => o.value === "none")), "the Finished choice")
		await userEvent.selectOptions(finished, "none")
		await until(() => !text(root).includes("Sign in by email link"), "the finished project leaves")
		// the list groups by status: one run of rows, so the order shows
		const group = await find<HTMLSelectElement>(document.body, 'select[id$="-group"]')
		await userEvent.selectOptions(group, [...group.options].find((o) => o.value === "" || o.value === "none")!.value)
		const order = await find<HTMLSelectElement>(document.body, 'select[aria-label="Order by"]')
		await userEvent.selectOptions(order, "priority")
		await until(() => {
			// the page, not the sidebar, which stars Checkout redesign
			const t = root.querySelector("main")?.textContent ?? ""
			return t.indexOf("Public API v2") >= 0 && t.indexOf("Public API v2") < t.indexOf("Checkout redesign") && t.indexOf("Checkout redesign") < t.indexOf("Self-serve signup")
		}, "urgent first, low last")
	})

	it("lays projects on a board by status, and a move changes the status", async () => {
		const root = start(IssueTrackerRoute.Projects())
		await pickLayout(root, "Board")
		const column = (name: string) => [...root.querySelectorAll<HTMLElement>('[role="list"][aria-labelledby]')].find((c) => document.getElementById(c.getAttribute("aria-labelledby")!)?.textContent?.startsWith(name) === true)
		const card = await found(() => [...root.querySelectorAll<HTMLElement>('[role="article"]')].find((c) => c.textContent?.includes("Self-serve signup")), "the planned card")
		expect(card.textContent).toContain("No issues yet")
		card.focus()
		await userEvent.keyboard("{Control>}{ArrowRight}{/Control}")
		await until(() => column("In progress")?.textContent?.includes("Self-serve signup") === true, "the card moves to In progress")
		// drawn again from the saved projects, it stays where it was put
		await pickLayout(root, "List")
		await until(() => column("In progress") === undefined, "the list shows")
		await pickLayout(root, "Board")
		await until(() => column("In progress")?.textContent?.includes("Self-serve signup") === true && column("Planned")?.textContent?.includes("Self-serve signup") !== true, "the move was saved")
	})

	it("shows a saved view of the projects from its tab", async () => {
		const root = start(IssueTrackerRoute.Projects())
		await until(() => text(root).includes("Checkout redesign"), "the list shows")
		const tab = await found(() => [...root.querySelectorAll<HTMLElement>("nav button")].find((b) => b.textContent?.trim() === "Needs attention"), "the Needs attention tab")
		await userEvent.click(tab)
		await until(() => tab.getAttribute("aria-current") === "true", "the view is shown")
		// only projects whose latest update says at risk or off track
		await until(() => !(root.querySelector("main")?.textContent ?? "").includes("Self-serve signup"), "a project with no updates leaves")
	})

	it("lists every saved view, and a project view opens the projects in it", async () => {
		const root = start(IssueTrackerRoute.Views())
		await until(() => root.querySelector('[aria-label="Issue views"]')?.textContent?.includes("Urgent bugs") === true, "the issue views show")
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent?.trim() === "Projects"), "the Projects tab"))
		const link = await found(() => [...root.querySelectorAll<HTMLAnchorElement>('[aria-label="Project views"] a')].find((a) => a.textContent?.includes("Needs attention")), "the Needs attention view")
		expect(link.getAttribute("href")).toContain("/projects?view=projects-attention")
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
