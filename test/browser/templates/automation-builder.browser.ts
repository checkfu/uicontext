import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { AutomationBuilder } from "../../../src/templates/automation-builder/App.ts"
import { WorkflowRoute } from "../../../src/templates/automation-builder/routes.ts"
import { launchWithFixture, SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { find, mount, spokenName, until } from "../harness.ts"

// The workflow builder as a whole app on its in-memory Router: the list, a workflow's editor and
// its run history; adding a step through the catalog, mapping data into it and testing it; the
// publish dialog listing what needs setup; a failed run's fix; and a replay.

let dispose = async () => {}
afterEach(() => dispose())

const start = (route?: WorkflowRoute, width = 1280, outage = false) => {
	const mounted = mount(AutomationBuilder, route === undefined ? {} : { route }, { width, height: 820, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(SampleOutage, outage)) })
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
const lead = WorkflowRoute.Workflow({ params: { id: "lead-intake" } })

describe("workflow builder template", () => {
	it("says so when workflows can't load, instead of loading forever", async () => {
		const root = start(undefined, 1280, true)
		await until(() => root.querySelector('[role="alert"]')?.textContent?.includes("load workflows") === true, "the failure shows")
		expect(text(root)).toContain("Run history")
		const retry = [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => root.querySelector('[role="alert"]') !== null, "it fails again, and says so again")
	})

	it("pages the run history, and says so when a workflow can't load", async () => {
		const root = start(WorkflowRoute.History({ search: {} }))
		await until(() => text(root).includes("Load older runs"), "the history shows its first page")
		const rows = () => root.querySelectorAll("tbody tr").length
		const before = rows()
		await userEvent.click([...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => spokenName(b) === "Load older runs")!)
		await until(() => rows() > before, "older runs show")
		dispose()
		const down = start(lead, 1280, true)
		await until(() => down.querySelector('[role="alert"]')?.textContent?.includes("load this workflow") === true, "the editor says so")
		expect(text(down)).not.toContain("doesn’t exist")
	})

	it("pages the audit log, and narrows it without losing the words being typed", async () => {
		launchWithFixture("huge")
		try {
			const root = start(WorkflowRoute.Audit())
			const more = () => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => /^Load/u.test(spokenName(b)))
			const rows = () => root.querySelectorAll("tbody tr").length
			await until(() => more() !== undefined, "the first page shows")
			for (let press = 0; press < 3; press++) {
				const before = rows()
				await userEvent.click(more()!)
				await until(() => rows() > before, "one press shows the next page")
			}
			const loaded = rows()
			const search = root.querySelector<HTMLInputElement>('input[placeholder="Search who, what or which workflow"]')!
			await userEvent.type(search, "publish")
			await until(() => rows() > 0 && rows() < loaded, "the search starts from its first page")
			expect(search.value).toBe("publish")
			expect(document.activeElement).toBe(search)
		} finally {
			launchWithFixture(null)
		}
	})

	it("holds the sidebar still while it loads, and titles a settings page before its data comes", async () => {
		const mounted = mount(AutomationBuilder, { route: WorkflowRoute.Members() }, { width: 1280, height: 820, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 600), Layer.succeed(SampleOutage, false)) })
		dispose = mounted.dispose
		const root = mounted.root
		const triggers = () => root.querySelector<HTMLElement>('nav a[href="/triggers"]')
		await until(() => triggers() !== null, "the sidebar draws")
		const before = triggers()!.getBoundingClientRect().top
		expect(root.querySelector("h1")?.textContent).toBe("Members")
		expect(text(root)).not.toContain("Owners and admins manage")
		await until(() => text(root).includes("Owners and admins manage") && root.querySelector('nav a[href="/?folder=sales"]') !== null, "the people and the folders load")
		expect(triggers()!.getBoundingClientRect().top).toBe(before)
	})

	it("says On once in a live workflow's head: the switch says it, not a badge beside it", async () => {
		const root = start(WorkflowRoute.Workflow({ params: { id: "pipeline-digest" } }), 390)
		const head = () => root.querySelector('nav[aria-label="Workflow"]')?.parentElement?.parentElement ?? null
		await until(() => head()?.querySelector('[role="switch"]') != null, "the head shows its switch")
		const words = [...head()!.querySelectorAll("*")].filter((e) => e.children.length === 0).map((e) => e.textContent?.trim())
		expect(words.filter((w) => w === "On")).toHaveLength(1)
		expect(words).toContain("v3")
	})

	it("lists the workflows and opens one's editor and run history", async () => {
		const root = start()
		await until(() => text(root).includes("Weekly pipeline digest") && text(root).includes("1 step needs setup"), "the workflows load")
		await userEvent.click(await find(root, 'ul[aria-label="Sales"] a[href="/workflows/lead-intake"]'))
		await until(() => text(root).includes("Split by company size"), "the editor shows")
		expect(text(root)).toContain("Only continue if Email exists")
		await userEvent.click(await find(root, 'nav[aria-label="Workflow"] a[href="/workflows/lead-intake/runs"]'))
		await until(() => text(root).includes("the sign-in expired"), "the run history shows the failed run")
	})

	it("adds a step from the catalog, maps data into it and tests it", async () => {
		const root = start(lead)
		await until(() => root.querySelector('button[aria-label^="Add a step after 2."]') !== null, "the editor loads")
		await userEvent.click(await find(root, 'button[aria-label^="Add a step after 2."]'))
		const search = page.getByRole("combobox", { name: "Search apps" })
		await expect.element(search).toHaveFocus()
		await userEvent.keyboard("send dir{Enter}")
		await until(() => text(root).includes("3. Send direct message"), "the step takes the event")
		await userEvent.click(page.getByRole("button", { name: "Insert data into Person" }))
		await userEvent.keyboard("work{Enter}")
		await until(() => root.querySelector('[title^="1. New form response › Work email"]') !== null, "the pill goes in")
		const message = page.getByRole("textbox", { name: "Message" })
		await userEvent.click(message)
		await userEvent.keyboard("Welcome aboard")
		// Configure is done: Continue opens Test, which waits for the person to run it
		await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }))
		await userEvent.click(page.getByRole("button", { name: "Test step" }))
		await until(() => text(root).includes("Message link"), "the test shows what the step returned")
		await expect.element(page.getByRole("button", { name: "Test, done" })).toBeVisible()
	})

	it("lists what needs setup when publishing, and opens the step", async () => {
		const root = start(lead)
		await until(() => text(root).includes("Split by company size"), "the editor loads")
		await userEvent.click(page.getByRole("button", { name: /^Publish/ }))
		await until(() => text(root).includes("Finish these steps to publish"), "the dialog lists problems")
		await userEvent.click(page.getByRole("dialog", { name: "Finish these steps to publish" }).getByRole("button", { name: "Open" }).first())
		await until(() => root.querySelector('section[aria-labelledby="step-reply-title"]') !== null, "the step's setup opens")
		await userEvent.click(page.getByRole("button", { name: "Reconnect" }))
		await until(() => !text(root).includes("Reconnect the account"), "the account is fixed")
	})

	it("fixes a failed run's step and replays from a step", async () => {
		const root = start(WorkflowRoute.Runs({ params: { id: "lead-intake" } }))
		await until(() => text(root).includes("Reconnect Mail"), "the failed run's fix shows")
		await userEvent.click(page.getByRole("button", { name: "Reconnect Mail" }))
		await until(() => text(root).includes("Reconnected. Replay the run"), "the account reconnects")
		await userEvent.click(page.getByRole("button", { name: "Replay from here: 3B.1. Send email" }))
		await until(() => text(root).includes("Replay from step 3B.1"), "the replay ran")
	})

	it("adds an \"or\" group to a path's rules and says them in a sentence", async () => {
		const root = start(lead)
		await until(() => text(root).includes("Split by company size"), "the editor loads")
		await userEvent.click(page.getByRole("button", { name: /Large company/ }).first())
		await userEvent.click(page.getByRole("button", { name: "+ Add “or” group" }))
		await userEvent.click(page.getByRole("button", { name: "Insert data into data to check, rule 2" }))
		await userEvent.keyboard("message{Enter}")
		await userEvent.selectOptions(page.getByRole("combobox", { name: "Comparison, rule 2" }), "contains")
		await userEvent.click(page.getByRole("textbox", { name: "Value, rule 2" }))
		await userEvent.keyboard("demo")
		await userEvent.tab()
		await until(() => text(root).includes("Passes when Company size is more than 200, or Message contains “demo”."), "the summary reads both groups")
		expect(text(root)).toContain("The sample data passes.")
	})

	it("filters every workflow's runs, and a renamed sheet keeps failing until the step chooses it again", async () => {
		const root = start(WorkflowRoute.History({ search: { status: "failed", workflow: "event-signups" } }))
		await until(() => text(root).includes("3 runs of"), "the filters apply from the link")
		expect(text(root)).toContain("Workflow: Event sign-ups to a sheet")
		await userEvent.click(page.getByRole("button", { name: "Remove Workflow: Event sign-ups to a sheet" }))
		await until(() => !text(root).includes("Workflow: Event sign-ups") && !text(root).includes("3 runs of"), "the chip clears its filter")
		await userEvent.selectOptions(page.getByRole("combobox", { name: "Workflow" }), "event-signups")
		await until(() => text(root).includes("3 runs of"), "the select filters again")
		await userEvent.click(page.getByRole("button", { name: "Event sign-ups to a sheet", exact: true }).first())
		await until(() => text(root).includes("renamed it “Event sign-ups (archive)”"), "the failed step says why")
		await userEvent.click(page.getByRole("button", { name: "Replay from failed step" }))
		await until(() => text(root).includes("Replayed. The new run is open."), "the replay ran")
		await until(() => text(root).includes("Replay from the failed step") && text(root).includes("couldn’t find the sheet"), "and failed again, the sheet still missing")
		// the new run may not match the filters, so they clear to show it
		expect(text(root)).not.toContain("Outcome: Failed")
	})

	it("shows the setup instead of the canvas on a phone, with a way back", async () => {
		const root = start(lead, 390)
		await until(() => text(root).includes("Split by company size"), "the editor loads")
		await userEvent.click(await find(root, 'button[aria-label^="3A.1. Action"]'))
		await expect.element(page.getByRole("button", { name: "Back to steps" })).toBeVisible()
		await userEvent.click(page.getByRole("button", { name: "Back to steps" }))
		await expect.element(page.getByRole("button", { name: /^1\. Trigger/ })).toBeVisible()
	})

	it("names the workflow once on a phone: its header, not the bar too", async () => {
		const root = start(lead, 390)
		await until(() => text(root).includes("Split by company size"), "the editor loads")
		const seen = (e: Element) => e.getClientRects().length > 0
		expect([...root.querySelectorAll("h1")].filter(seen).map((e) => e.textContent?.trim())).toEqual(["New lead intake"])
		const crumbs = [...root.querySelectorAll('nav[aria-label="Breadcrumb"] > span')].filter(seen)
		expect(crumbs.map((c) => c.textContent)).not.toContain("/New lead intake")
		expect(crumbs.map((c) => c.textContent)).not.toContain("New lead intake")
	})

	for (const width of [390, 1280]) it(`lines the board up with the workflow's name at ${width}px`, async () => {
		const root = start(lead, width)
		await until(() => text(root).includes("Split by company size"), "the editor loads")
		const seen = (e: Element) => e.getClientRects().length > 0
		const name = [...root.querySelectorAll("h1")].find(seen)!
		const bar = [...root.querySelectorAll('p[role="status"]')].find((e) => seen(e) && /setup/u.test(e.textContent ?? ""))
		expect(bar).toBeDefined()
		expect(Math.round(bar!.getBoundingClientRect().left)).toBe(Math.round(name.getBoundingClientRect().left))
	})

	it("shows not-found pages for an unknown workflow and an unknown path", async () => {
		const root = start(WorkflowRoute.Workflow({ params: { id: "nope" } }))
		await until(() => text(root).includes("This workflow doesn’t exist"), "the workflow is missing")
		await dispose()
		const parsed = WorkflowRoute.parse("/nowhere/at/all")
		if (parsed._tag === "None") throw new Error("The catch-all route parses every path.")
		const other = start(parsed.value)
		await until(() => text(other).includes("Page not found"), "the not-found page shows")
	})
})
