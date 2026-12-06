import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { AnalyticsTemplate } from "../../../src/templates/analytics/App.ts"
import { AnalyticsRoute } from "../../../src/templates/analytics/routes.ts"
import { AnalyticsFixture } from "../../../src/templates/analytics/services/Analytics.ts"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { find, mount, until } from "../harness.ts"

// The analytics app as a whole on its in-memory Router: a chart drills to a day and back, a source
// narrows the segment, a user opens in a drawer, and a new project says how to start.

let dispose = async () => {}
afterEach(() => dispose())

const start = (route?: AnalyticsRoute, fixture: "sample" | "worst" | "empty" = "sample", width = 1280, outage = false) => {
	const mounted = mount(AnalyticsTemplate, route === undefined ? {} : { route }, {
		width, height: 820, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(AnalyticsFixture, fixture), Layer.succeed(SampleOutage, outage)),
	})
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
const period = (root: HTMLElement) => [...root.querySelectorAll("button")].find((b) => /Last 30 days|\d{4}/u.test(b.textContent ?? ""))?.textContent ?? ""
const stats = (root: HTMLElement) => root.querySelector('[aria-label="Key numbers"]')?.textContent ?? ""

describe("analytics template", () => {
	it("says so when the overview can't load, instead of loading forever", async () => {
		const root = start(undefined, "sample", 1280, true)
		await until(() => root.querySelector('[role="alert"]')?.textContent?.includes("load the overview") === true, "the failure shows")
		expect(period(root)).toContain("Last 30 days")
		const retry = [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => root.querySelector('[role="alert"]') !== null, "it fails again, and says so again")
	})

	it("drills from a chart to one day, by the hour, and back to the period", async () => {
		const root = start()
		await until(() => stats(root).includes("Visitors") && /\d/u.test(stats(root)) && root.querySelector('[aria-roledescription="chart"]') !== null, "the overview loads")
		expect(period(root)).toContain("Last 30 days")
		const plot = root.querySelector<HTMLElement>('[aria-roledescription="chart"]')!
		plot.focus()
		await userEvent.keyboard("{End}{ArrowLeft}{Enter}")
		await until(() => !period(root).includes("Last 30 days"), "the period is one day")
		await until(() => text(root).includes("By hour."), "the chart reads by the hour")
		const back = [...root.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Back to"))!
		await userEvent.click(back)
		await until(() => period(root).includes("Last 30 days"), "the period is back")
	})

	it("narrows the segment to a source from the table, and clears it", async () => {
		const root = start()
		const referral = () => [...root.querySelectorAll<HTMLButtonElement>('ul[aria-label="Sources"] button')].find((b) => b.textContent?.startsWith("Referral"))
		await until(() => referral() !== undefined, "the sources load")
		const before = stats(root)
		await userEvent.click(referral()!)
		await until(() => (root.querySelector('[aria-label="Segment"]')?.textContent ?? "").includes("Source is Referral"), "the segment shows the source")
		await until(() => stats(root) !== before && /\d/u.test(stats(root)), "the numbers narrow")
		await userEvent.click([...root.querySelectorAll('[aria-label="Segment"] button')].find((b) => b.textContent === "Clear")!)
		await until(() => (root.querySelector('[aria-label="Segment"]')?.textContent ?? "").includes("All users"), "the segment is cleared")
	})

	it("opens a user in a drawer with its own route, and closes it with Escape", async () => {
		const root = start(AnalyticsRoute.Users())
		await until(() => root.querySelector('ul[aria-label="Users"] a') !== null, "the users load")
		expect(text(root)).toContain("1,284 users")
		const first = root.querySelector<HTMLAnchorElement>('ul[aria-label="Users"] a')!
		const name = first.querySelector("span span span")?.textContent ?? ""
		await userEvent.click(first)
		await until(() => [...document.querySelectorAll("[role='dialog']")].some((d) => (d.textContent ?? "").includes("Recent events") && (d.textContent ?? "").includes(name)), "the drawer shows the user")
		await userEvent.keyboard("{Escape}")
		await until(() => ![...document.querySelectorAll("[role='dialog']")].some((d) => (d.textContent ?? "").includes("Recent events") && (d as HTMLElement).offsetParent !== null), "the drawer closes")
		await userEvent.type(await find(root, 'input[aria-label="Search users"]'), "zzz nobody")
		await until(() => text(root).includes("No one matches “zzz nobody”"), "an empty search says so")
	})

	it("shows a new project how to start", async () => {
		const root = start(undefined, "empty")
		await until(() => text(root).includes("No data yet"), "the empty state shows")
		expect(text(root)).toContain("data-key=")
	})

	it("keeps huge numbers and long names inside the frame", async () => {
		const root = start(AnalyticsRoute.Users(), "worst", 1000)
		await userEvent.type(await find(root, 'input[aria-label="Search users"]'), "maximiliana")
		await until(() => text(root).includes("Maximiliana Oyelaran"), "the long name is found")
		const frame = root.querySelector<HTMLElement>("[data-shell-frame]")!
		expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth + 1)
	})
})
