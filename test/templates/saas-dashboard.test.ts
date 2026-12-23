import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { addDays } from "../../src/dates/DateMath.ts"
import { closeTab, moveTab } from "../../src/TabStrip.ts"
import { DashboardTemplate, openTab } from "../../src/templates/saas-dashboard/App.ts"
import { DashboardRoute, routeOfTab, tabOf } from "../../src/templates/saas-dashboard/routes.ts"
import { Dashboard, DashboardFixture } from "../../src/templates/saas-dashboard/services/Dashboard.ts"
import { overviewOf } from "../../src/templates/saas-dashboard/services/seed.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { run, ssr } from "../kit-harness.ts"

// The SaaS dashboard: every region of the app frame on the server, tabs that open, close and move
// through the root, an account picked into the side panel, and the sample service behind it.

const service = <A, E>(effect: Effect.Effect<A, E, Dashboard>, fixture: "sample" | "worst" | "empty" = "sample") =>
	Effect.runPromise(effect.pipe(Effect.provide(Dashboard.sample.pipe(Layer.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(DashboardFixture, fixture)))))))

describe("dashboard: frame", () => {
	it("renders all six regions on the server, each a named landmark", async () => {
		const html = await ssr(DashboardTemplate, {})
		expect(html).toMatch(/<nav[^>]*aria-label="Tallyhawk"/u)
		expect(html).toMatch(/<aside[^>]*aria-label="Tallyhawk navigation"/u)
		expect(html).toMatch(/<section[^>]*aria-label="Tabs"/u)
		expect(html).toMatch(/role="tablist"[^>]*aria-label="Open tabs"|aria-label="Open tabs"[^>]*role="tablist"/u)
		expect(html).toMatch(/<main[^>]*aria-label="Overview"/u)
		expect(html).toMatch(/<section[^>]*aria-label="Status"/u)
		// the start tabs, the overview shown
		expect(html).toMatch(/aria-selected="true"[^>]*>(?:<[^>]+>)*Overview/u)
		for (const tab of ["Customers", "Billing"]) expect(html).toContain(`>${tab}<`)
		// the side panel waits for an account
		expect(html).not.toContain('aria-label="Account details"')
	}, 30_000)

	it("opens a route's tab after the one showing, and closes and moves tabs", () => {
		const start = ["overview", "customers", "billing"]
		expect(openTab(start, "overview", "customer:harbor-logistics")).toEqual(["overview", "customer:harbor-logistics", "customers", "billing"])
		expect(openTab(start, "billing", "customers")).toBe(start)
		expect(openTab(start, null, "docs")).toEqual([...start, "docs"])
		const tabs = start.map((id) => ({ id }))
		expect(closeTab(tabs, "billing", "billing")).toMatchObject({ current: "customers" })
		expect(closeTab(tabs, "customers", "customers")).toMatchObject({ current: "billing" })
		expect(closeTab(tabs, "customers", "overview")).toMatchObject({ current: "overview" })
		expect(moveTab(tabs, "billing", 0).map((t) => t.id)).toEqual(["billing", "overview", "customers"])
		for (const route of [DashboardRoute.Customer({ params: { id: "q" } }), DashboardRoute.SettingsTab({ params: { tab: "team" } }), DashboardRoute.Billing()]) {
			expect(tabOf(routeOfTab(tabOf(route)!))).toBe(tabOf(route))
		}
	})

	it("shows the account picked in the sidebar in the side panel", () =>
		run(Effect.gen(function* () {
			const root = yield* TestHost.mount(DashboardTemplate, {})
			for (let i = 0; i < 20 && root.all(Locator.text("Bluefin Analytics", { exact: false })).length === 0; i++) yield* TestHost.settle
			const row = root.all(Locator.tag("button")).find((b) => Locator.textOf(b).includes("Bluefin AnalyticsEnterprise"))
			expect(row).toBeDefined()
			Locator.fire(row!, "click", {})
			yield* TestHost.settle
			expect(root.query(Locator.attr("aria-label", "Account details"))).toBeDefined()
			expect(root.all(Locator.attr("aria-current", "true")).some((b) => Locator.textOf(b).includes("Bluefin AnalyticsEnterprise"))).toBe(true)
		}).pipe(Effect.provide(Layer.succeed(SampleLatency, 0)))), 30_000)
})

describe("dashboard: sample service", () => {
	it("saves a note on an account, and refuses an empty one", () =>
		service(Effect.gen(function* () {
			const dashboard = yield* Dashboard
			yield* dashboard.addNote("bluefin-analytics", "  Usage review booked.  ")
			const detail = yield* dashboard.customer("bluefin-analytics")
			expect(detail.notes[0]).toMatchObject({ body: "Usage review booked.", author: "Ada Okafor" })
			expect((yield* Effect.flip(dashboard.addNote("bluefin-analytics", "   "))).reason).toBe("Write something first.")
			expect((yield* Effect.flip(dashboard.customer("nobody")))._tag).toBe("DashboardNotFound")
		})))

	it("retries failed payments: most go through, an expired card stays failed with why", () =>
		service(Effect.gen(function* () {
			const dashboard = yield* Dashboard
			const today = "2026-11-30"
			const before = yield* dashboard.overview({ start: addDays(today, -29), end: today })
			expect(before.failed.length).toBe(3)
			const result = yield* dashboard.retryPayments(before.failed.map((f) => f.id))
			expect(result.recovered.length).toBe(2)
			expect(result.failed[0]!.reason).toContain("card expired")
			const after = yield* dashboard.overview({ start: addDays(today, -29), end: today })
			expect(after.failed.map((f) => f.customer)).toEqual(["meridian-legal"])
			expect((yield* dashboard.customer("cedar-pine-studio")).customer.status).toBe("active")
		})))

	it("draws revenue steadily, with the period before beside it", () => {
		const range = { start: "2026-11-01", end: "2026-11-30" }
		const a = overviewOf(range, "2026-11-30", 100_000, 40)
		expect(overviewOf(range, "2026-11-30", 100_000, 40)).toEqual(a)
		expect(a.days.length).toBe(30)
		expect(a.previous.length).toBe(30)
		expect(a.days.at(-1)!.mrr).toBeGreaterThan(a.days[0]!.mrr)
		expect(a.previous.at(-1)!.date).toBe("2026-10-31")
	})

	it("starts the stress case with long names and huge numbers", () =>
		service(Effect.gen(function* () {
			const list = yield* (yield* Dashboard).customers
			expect(list[0]!.name.length).toBeGreaterThan(60)
			expect(list[0]!.mrr).toBeGreaterThan(1_000_000)
			expect(list.map((c) => c.name)).toEqual(expect.arrayContaining(["Q", "شركة نور الهدى للتجارة"]))
			expect((yield* (yield* Dashboard).notices)[0]!.excerpt).toContain("@northwind-industries-holdings.example.com")
		}), "worst"))

	it("starts an empty company with no customers or notifications", () =>
		service(Effect.gen(function* () {
			const dashboard = yield* Dashboard
			expect(yield* dashboard.customers).toEqual([])
			expect(yield* dashboard.notices).toEqual([])
		}), "empty"))
})
