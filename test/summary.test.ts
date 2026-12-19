import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Summary, SummaryEvents, SummaryMessage, type SummaryProps, SummaryStatus } from "../src/Summary.ts"
import { run, ssr } from "./kit-harness.ts"
import { agentPage } from "./agent-harness.ts"

const done: SummaryProps = {
	id: "discussion",
	title: "Discussion summary",
	status: "succeeded",
	text: "Checkout fails for EU cards [1]. A fix is in review [2].",
	sources: [
		{ id: "c1", label: "1", title: "Ana's comment", href: "#c1" },
		{ id: "c2", label: "2", title: "Ben's comment", href: "#c2" },
	],
	generatedAt: "2026-03-12T09:55:00Z",
	now: "2026-03-12T10:00:00Z",
	locale: "en-US",
	openSourcesInApp: true,
}

const story = <A>(p: SummaryProps, f: (s: Story.Steps<typeof Summary>) => A) =>
	Effect.runPromise(Effect.scoped(Effect.map(Story.make(Summary, p), f)))

describe("K-SUMMARY", () => {
	it("asks to generate once idle, to regenerate once written, and to stop while it runs", async () => {
		await story({ ...done, status: "idle", text: "" }, (s) => {
			s.send(SummaryMessage.ClickedGenerate()).emitted(SummaryEvents.RequestedGenerate({ id: "discussion" }))
			s.resolve(HtmlCommand.Focus, { found: true })
			s.send(SummaryMessage.ClickedRegenerate())
			s.send(SummaryMessage.ClickedStop())
		})
		await story(done, (s) => {
			s.send(SummaryMessage.ClickedRegenerate()).emitted(SummaryEvents.RequestedRegenerate({ id: "discussion" }))
			s.send(SummaryMessage.ClickedGenerate())
			s.send(SummaryMessage.ClickedSource({ id: "c2" })).emitted(SummaryEvents.RequestedOpenSource({ id: "discussion", source: "c2" }))
			s.send(SummaryMessage.ClickedSource({ id: "nope" }))
			s.send(SummaryMessage.ToggledExpanded())
			expect(s.model.expanded).toBe(true)
		})
		await story({ ...done, status: "streaming" }, (s) => {
			s.send(SummaryMessage.ClickedStop()).emitted(SummaryEvents.RequestedStop({ id: "discussion" }))
			s.send(SummaryMessage.ClickedRegenerate())
		})
		await story({ ...done, can: ["stop"] }, (s) => {
			s.send(SummaryMessage.ClickedRegenerate())
		})
	})

	it("server-renders citations as chips, the sources, a stale mark, and each end state", async () => {
		const html = await ssr(Summary, { ...done, stale: true, staleReason: "Two new comments" })
		expect(html).toContain('aria-label="Discussion summary"')
		expect(html).toContain("Source 1: Ana's comment")
		expect(html).toContain("2 sources")
		expect(html).toContain("Out of date")
		expect(html).toContain("Regenerate")
		const waiting = await ssr(Summary, { ...done, status: "waiting", text: "", waitingLabel: "Searching…" })
		expect(waiting).toContain("Searching…")
		expect(waiting).toContain('aria-busy="true"')
		expect(waiting).toContain("Stop")
		const failed = await ssr(Summary, { ...done, status: "failed", text: "", notice: "The model timed out." })
		expect(failed).toContain('role="alert"')
		expect(failed).toContain("Try again")
		const empty = await ssr(Summary, { ...done, status: "empty", text: "", sources: [], notice: "No answer in the pages you can see." })
		expect(empty).toContain("No answer in the pages you can see.")
		const refused = await ssr(Summary, { ...done, status: "refused", text: "", notice: "Summaries need a paid plan." })
		expect(refused).toContain("Summaries need a paid plan.")
		expect(refused).not.toContain("Regenerate")
		expect(html).toContain("Generated 5 minutes ago")
		expect(html).toContain('datetime="2026-03-12T09:55:00Z"')
		const long = await ssr(Summary, { ...done, collapseAfter: 10 })
		expect(long).toContain('aria-expanded="false"')
	})

	it("keeps its run button in place while a run goes, inert, so focus isn't dropped", async () => {
		const html = await ssr(Summary, { ...done, status: "streaming" })
		expect(html).toContain('aria-disabled="true"')
		expect(html).toContain("Regenerate")
		await story({ ...done, status: "streaming" }, (s) => {
			s.send(SummaryMessage.ClickedRegenerate())
			expect(s.current.emitted).toEqual([])
		})
	})

	it("hides citation markers while the text streams, so no raw brackets flash", async () => {
		const html = await ssr(Summary, { ...done, status: "streaming", text: "Checkout fails for EU cards [1]. A fix [2" })
		expect(html).toContain("Checkout fails for EU cards.")
		expect(html).not.toContain("[1]")
		expect(html).not.toContain("[2")
	})

	it("keeps showing a run that cannot be cancelled without rendering Stop", async () => {
		const html = await ssr(Summary, { ...done, status: "streaming", can: ["regenerate"] })
		expect(html).toContain("Checkout fails for EU cards")
		expect(html).toContain('aria-busy="true"')
		expect(html).not.toContain("Stop")
	})
})

const PageMessage = UiSchema.TaggedEnum({ Requested: {}, Stopped: {} })
const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ can: Schema.optional(Schema.Array(Schema.Literals(["regenerate", "stop"]))) }),
	model: Schema.Struct({ status: SummaryStatus }),
	message: PageMessage,
}).make({
	init: () => ({ status: "succeeded" as const }),
	update: {
		Requested: ($) => $.evolve({ status: "streaming" }),
		Stopped: ($) => $.evolve({ status: "stopped" }),
	},
	view: (h, model) =>
		h.div.children(
			Summary(h, {
				props: { ...done, status: model.status, ...h.props },
				onEmit: {
					RequestedGenerate: () => PageMessage.Requested(),
					RequestedRegenerate: () => PageMessage.Requested(),
					RequestedStop: () => PageMessage.Stopped(),
					RequestedOpenSource: () => undefined,
				},
			}),
		),
})

describe("K-SUMMARY's agent contract", () => {
	it("reads the summary with its sources, regenerates, and stops", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["Summary.*"])
				const snapshot = yield* page.snapshot()
				expect(snapshot.components[0]).toMatchObject({
					id: "summary:discussion",
					state: { status: "succeeded", sources: [{ label: "1", title: "Ana's comment" }, { label: "2" }] },
					actions: [{ name: "ClickedRegenerate" }],
				})
				const again = yield* page.act({ id: "summary:discussion", action: "ClickedRegenerate", input: {} })
				expect(again.results[0].after).toMatchObject({ status: "streaming" })
				const stopped = yield* page.act({ id: "summary:discussion", action: "ClickedStop", input: {} })
				expect(stopped.results[0].after).toMatchObject({ status: "stopped" })
				yield* TestHost.settle
				const generate = yield* page.act({ id: "summary:discussion", action: "ClickedGenerate", input: {} })
				expect(generate.results[0].error).toBeDefined()
			}),
		))

	it("rejects agent Stop when the app cannot cancel the run", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, { can: ["regenerate"] }, ["Summary.*"])
				yield* page.act({ id: "summary:discussion", action: "ClickedRegenerate", input: {} })
				const stopped = yield* page.act({ id: "summary:discussion", action: "ClickedStop", input: {} })
				expect(stopped.results[0].error).toBeDefined()
			})
		))
})
