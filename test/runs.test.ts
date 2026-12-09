import { UiSchema } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { runsByDay, runTotals } from "../src/domain/Run.ts"
import * as Agent from "../src/agent/Agent.ts"
import { makeTools } from "../src/agent/AgentPage.ts"
import {
	RunDetail,
	RunDetailEvents,
	RunHistory,
	RunHistoryEvents,
	type RunHistoryProps,
	RUN_PAGE,
	type RunSummary,
} from "../src/Runs.ts"

const failed: RunSummary = {
	id: "r1",
	title: "New lead to CRM",
	status: "failed",
	reason: "Rate limit exceeded",
	trigger: "Webhook",
	startedAt: "2026-11-29T15:00:00Z",
	durationMs: 1200,
	cost: { value: 3, unit: "tasks" },
	version: "v12",
	group: "Version 12",
	sideEffects: true,
	can: ["replay", "replayFromStart", "delete"],
}
const ok: RunSummary = {
	id: "r2",
	title: "Daily summary",
	status: "succeeded",
	startedAt: "2026-11-29T09:00:00Z",
	durationMs: 95_000,
	cost: { value: 0.42, currency: "USD" },
	group: "Version 11",
	can: ["replay", "delete"],
}
const running: RunSummary = {
	id: "r3",
	title: "Weekly report",
	status: "running",
	startedAt: "2026-11-29T15:30:00Z",
	group: "Version 12",
	can: ["stop"],
}

const history: RunHistoryProps = {
	runs: [failed, ok, running],
	status: "ready",
	label: "Run history",
	timeZone: "Europe/London",
	locale: "en-GB",
	selectable: true,
}

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

describe("RunHistory", () => {
	it("draws ten thousand runs a page at a time, then asks the app for older ones", () =>
		scoped(
			Effect.gen(function* () {
				const many = Array.from({ length: 10_000 }, (_, i): RunSummary => ({ ...ok, id: `m${i}`, title: `Run ${i}`, group: undefined, ...(i % 2 === 0 ? { status: "failed" as const } : {}) }))
				const { html } = yield* HtmlServer.renderToHtml(RunHistory, { ...history, runs: many, hasMore: true })
				expect(html).toContain(">Run 99<")
				expect(html).not.toContain(">Run 100<")
				expect(html).toContain("Load older runs")
				const s = yield* Story.make(RunHistory, { ...history, runs: many.slice(0, RUN_PAGE * 2), hasMore: true })
				s.send({ _tag: "ClickedMore" })
				expect(s.model.pages).toBe(1)
				s.send({ _tag: "ClickedMore" }).emitted(RunHistoryEvents.RequestedMore())
				// a filter starts from its first page; its counts are of every run
				s.send({ _tag: "ClickedFilter", filter: "failed" })
				expect(s.model.pages).toBe(0)
			}),
		))

	it("replays a run without side effects at once, and asks first for one with side effects", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(RunHistory, history)
				s.send({ _tag: "ClickedReplay", id: "r2", from: "failed" }).emitted(
					RunHistoryEvents.RequestedReplay({ ids: ["r2"], from: "failed" }),
				)
				s.send({ _tag: "ClickedReplay", id: "r1", from: "start" })
				expect(s.model.confirming).toEqual({ action: "replay", from: "start", ids: ["r1"] })
				s.send({ _tag: "ConfirmedAction" }).emitted(RunHistoryEvents.RequestedReplay({ ids: ["r1"], from: "start" }))
				expect(s.model.confirming).toBeNull()
			}),
		))

	it("won't replay a running run, or stop a finished one", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(RunHistory, history)
				s.send({ _tag: "ClickedReplay", id: "r3", from: "failed" }).send({ _tag: "ClickedStop", id: "r2" })
				s.send({ _tag: "ClickedStop", id: "r3" }).emitted(RunHistoryEvents.RequestedStop({ id: "r3" }))
			}),
		))

	it("deletes the ticked runs it may delete, after a confirmation", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(RunHistory, history)
				s.send({ _tag: "ToggledAll", checked: true })
				expect(s.model.checked).toEqual(["r1", "r2", "r3"])
				s.send({ _tag: "ClickedDeleteChecked" })
				expect(s.model.confirming).toEqual({ action: "delete", from: "failed", ids: ["r1", "r2"] })
				s.send({ _tag: "ConfirmedAction" }).emitted(RunHistoryEvents.RequestedDelete({ ids: ["r1", "r2"] }))
				expect(s.model.checked).toEqual([])
			}),
		))

	it("renders a captioned table, grouped, with times, durations and costs through Intl", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(RunHistory, history)
				expect(html).toContain("<table")
				expect(html).toContain("<caption")
				expect(html).toContain('scope="rowgroup" colspan="8"')
				expect(html).toContain(">Trigger</th>")
				expect(html).toContain(">Duration</th>")
				expect(html).toContain(">Cost</th>")
				expect(html.indexOf("Version 12")).toBeLessThan(html.indexOf("Version 11"))
				// r3 sits with r1 under Version 12, before Version 11
				expect(html.indexOf("Weekly report")).toBeLessThan(html.indexOf("Version 11"))
				expect(html).toContain('datetime="2026-11-29T15:00:00Z"')
				expect(html).toContain("1.2 sec")
				expect(html).toContain("1 min 35 sec")
				expect(html).toContain("3 tasks")
				expect(html).toContain("US$0.42")
				expect(html).toContain("Rate limit exceeded")
				expect(html).toContain('aria-label="Stop: Weekly report')
			}),
		))

	it("omits configured headings and cells and keeps grouped rows aligned", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(RunHistory, {
					...history,
					selectable: false,
					hideColumns: ["trigger", "cost"],
				})
				expect(html).not.toContain(">Trigger</th>")
				expect(html).not.toContain(">Webhook</td>")
				expect(html).not.toContain(">Cost</th>")
				expect(html).not.toContain("3 tasks")
				expect(html).toContain(">Duration</th>")
				expect(html).toContain("1.2 sec")
				expect(html).toContain('aria-label="Stop: Weekly report')
				expect(html.match(/scope="col"/g)).toHaveLength(5)
				expect(html.match(/scope="rowgroup" colspan="5"/g)).toHaveLength(2)
				expect(html.match(/<td[\s>]/g)).toHaveLength(history.runs.length * 5)
			}),
		))

	it("colors a relabeled status with its statusTone, and keeps the status's own tone otherwise", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const degraded: RunSummary = { ...ok, id: "r4", statusLabel: "Degraded", statusTone: "warning" }
				const waiting: RunSummary = { ...ok, id: "r5", status: "waiting" }
				const { html } = yield* HtmlServer.renderToHtml(RunHistory, { ...history, runs: [ok, degraded, waiting] })
				// the tone shows in the badge's dot, the span just before its label
				const dot = (page: string, label: string) => page.match(new RegExp(`<span aria-hidden="true" class="([^"]+)"></span>${label}</span>`))?.[1]
				expect(dot(html, "Degraded")).toBeDefined()
				expect(dot(html, "Degraded")).toBe(dot(html, "Waiting for you"))
				expect(dot(html, "Succeeded")).not.toBe(dot(html, "Degraded"))
				const detail = yield* HtmlServer.renderToHtml(RunDetail, { run: degraded, steps: [], timeZone: "UTC" })
				expect(dot(detail.html, "Degraded")).toBe(dot(html, "Waiting for you"))
			}),
		))

	it("draws no actions column when no run has an action", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const idle = history.runs.map((r): RunSummary => ({ ...r, can: [] }))
				const none = yield* HtmlServer.renderToHtml(RunHistory, { ...history, selectable: false, runs: idle })
				expect(none.html).not.toContain(">Actions</span></th>")
				expect(none.html.match(/scope="col"/g)).toHaveLength(6)
				expect(none.html.match(/scope="rowgroup" colspan="6"/g)).toHaveLength(2)
				expect(none.html.match(/<td[\s>]/g)).toHaveLength(idle.length * 6)
				const some = yield* HtmlServer.renderToHtml(RunHistory, { ...history, selectable: false, runs: [...idle.slice(1), failed] })
				expect(some.html).toContain(">Actions</span></th>")
				expect(some.html.match(/scope="col"/g)).toHaveLength(7)
			}),
		))

	it("shows the loading and empty states", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const loading = yield* HtmlServer.renderToHtml(RunHistory, { ...history, status: "loading" })
				expect(loading.html).toContain('aria-busy="true"')
				const empty = yield* HtmlServer.renderToHtml(RunHistory, { ...history, runs: [] })
				expect(empty.html).toContain("No runs yet")
			}),
		))
})

describe("RunDetail", () => {
	it("stops a running run and asks before replaying one with side effects", () =>
		scoped(
			Effect.gen(function* () {
				const live = yield* Story.make(RunDetail, { run: running, steps: [], streaming: true, timeZone: "UTC" })
				live.send({ _tag: "ClickedStop" }).emitted(RunDetailEvents.RequestedStop({ id: "r3" }))
				const s = yield* Story.make(RunDetail, { run: failed, steps: [], timeZone: "UTC" })
				s.send({ _tag: "ClickedReplay", from: "failed" })
				s.send({ _tag: "ConfirmedReplay" }).emitted(RunDetailEvents.RequestedReplay({ ids: ["r1"], from: "failed" }))
			}),
		))

	it("renders each step with its status, reason and cost, and links a refusal to its setting", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(RunDetail, {
					run: failed,
					timeZone: "UTC",
					locale: "en-US",
					steps: [
						{
							id: "s1",
							title: "Read the lead",
							status: "succeeded",
							durationMs: 300,
							cost: { value: 1, unit: "task" },
						},
						{
							id: "s2",
							title: "Search the web",
							status: "refused",
							reason: "web access is off",
							reasonHref: "/settings/web",
						},
						{ id: "s3", title: "Create the contact", status: "failed", reason: "Rate limit exceeded" },
					],
				})
				expect(html).toContain("Read the lead")
				expect(html).toContain("0.3 sec · 1 task")
				expect(html).toContain("Search the web (refused: web access is off)")
				expect(html).toContain('href="/settings/web"')
				expect(html).toContain("Create the contact: Rate limit exceeded")
				expect(html).toContain("Replay from failed step")
			}),
		))
})

// The contract, through the page tools.

const PageMessage = UiSchema.TaggedEnum({
	Replayed: { ids: Schema.Array(Schema.String) },
	Deleted: { ids: Schema.Array(Schema.String) },
})

const Page = Html.component({
	name: "Page",
	model: Schema.Struct({ log: Schema.Array(Schema.String) }),
	message: PageMessage,
}).make({
	init: () => ({ log: [] }),
	update: {
		Replayed: ($, { ids }) => $.evolve({ log: (l) => [...l, `replay:${ids.join(",")}`] }),
		Deleted: ($, { ids }) => $.evolve({ log: (l) => [...l, `delete:${ids.join(",")}`] }),
	},
	view: (h, model) =>
		h.div.children(
			RunHistory(h, {
				props: { ...history, agentId: "runs" },
				onEmit: {
					RequestedOpen: () => undefined,
					RequestedReplay: ({ ids }) => PageMessage.Replayed({ ids }),
					RequestedStop: () => undefined,
					RequestedDelete: ({ ids }) => PageMessage.Deleted({ ids }),
					RequestedMore: () => undefined,
				},
			}),
			h.output.children(model.log.join("|")),
		),
})

const run = <A, E>(effect: Effect.Effect<A, E, TestHost.TestHost | Scope.Scope>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

describe("RunHistory's agent contract", () => {
	it("replays a run with side effects only after opening the confirmation and naming it", () =>
		run(
			Effect.gen(function* () {
				const registry = Agent.makeRegistry()
				const tools = makeTools({
					registry,
					allow: { actions: ["RunHistory.*"] },
					policy: { decide: () => Effect.succeed("allow") },
				})
				const act = (steps: ReadonlyArray<any>) =>
					Effect.promise(() =>
						tools.find((t) => t.name === "page_act")!.execute({ steps }, new AbortController().signal),
					) as Effect.Effect<any>
				const root = yield* TestHost.mount(Page, {}).pipe(Effect.provide(Layer.succeed(Agent.AgentRegistry, registry)))
				yield* TestHost.settle
				const bad = yield* act([{ id: "runs", action: "ClickedReplay", input: { id: "r3", from: "failed" } }])
				expect(bad.results[0].error).toContain("can't be replayed")
				const opened = yield* act([{ id: "runs", action: "ClickedReplay", input: { id: "r1", from: "failed" } }])
				expect(opened.results[0].after.confirming).toEqual({ action: "replay", from: "failed", ids: ["r1"] })
				const wrong = yield* act([
					{ id: "runs", action: "ConfirmedAction", target: { action: "replay", from: "failed", ids: ["r2"] } },
				])
				expect(wrong.results[0].error).toContain("changed since your snapshot")
				const done = yield* act([
					{ id: "runs", action: "ConfirmedAction", target: { action: "replay", from: "failed", ids: ["r1"] } },
				])
				expect(done.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(root.text()).toContain("replay:r1")
			}),
		))
})

describe("runs over time", () => {
	it("counts each day's runs, failures and cost, empty days included and tests left out", () => {
		const run = (startedAt: string, status: "succeeded" | "failed" | "refused" | "skipped", tasks = 1, test = false) => ({ startedAt, status, test, cost: { value: tasks, unit: "tasks" } })
		const days = runsByDay([
			run("2026-11-30T09:00:00Z", "succeeded", 3), run("2026-11-30T23:59:00Z", "failed"), run("2026-11-29T10:00:00Z", "refused", 0),
			run("2026-11-29T11:00:00Z", "skipped", 0), run("2026-11-30T10:00:00Z", "succeeded", 5, true), run("2026-10-01T10:00:00Z", "succeeded"),
		], "2026-11-30T13:45:00Z", 3)
		expect(days.map((d) => d.day)).toEqual(["2026-11-28", "2026-11-29", "2026-11-30"])
		expect(days.map((d) => [d.runs, d.succeeded, d.failed, d.cost])).toEqual([[0, 0, 0, 0], [2, 0, 1, 0], [2, 1, 1, 4]])
		expect(runTotals(days)).toEqual({ runs: 4, succeeded: 1, failed: 2, cost: 4, successRate: 1 / 3 })
		expect(runTotals(days.slice(0, 1)).successRate).toBeNull()
	})
})
