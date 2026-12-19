import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Search, SearchAnswer, SearchResult } from "../src/Search.ts"
import { run, ssr } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// K-SEARCH: a search field over its results, source filters, the AI answer, and the agent contract.

const results: ReadonlyArray<SearchResult> = [
	{
		id: "r1",
		title: "Security review process",
		href: "/p/1",
		source: "Pages",
		snippet: "Sign-in changes need a review.",
	},
	{ id: "r2", title: "Fix the sign-in loop", href: "/i/2", source: "Issues" },
]

const HostMessage = UiSchema.TaggedEnum({
	Heard: { event: Schema.String },
	Searched: { query: Schema.String, sources: Schema.Array(Schema.String) },
})

const Host = Html.component({
	name: "Host",
	props: Schema.Struct({
		answer: Schema.NullOr(SearchAnswer),
		results: Schema.optional(Schema.Array(SearchResult)),
		recent: Schema.optional(Schema.Array(Schema.String)),
	}),
	model: Schema.Struct({
		query: Schema.String,
		sources: Schema.Array(Schema.String),
		heard: Schema.Array(Schema.String),
	}),
	message: HostMessage,
}).make({
	init: () => ({ query: "sign-in", sources: [], heard: [] }),
	update: {
		Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }),
		// answers at once: results for any query, filtered by source
		Searched: ($, { query, sources }) =>
			$.evolve({ query, sources, heard: (h) => [...h, `search:${query}:${sources.join(",")}`] }),
	},
	view: (h, model) =>
		h.div.children(
			Search(h, {
				props: {
					query: model.query,
					results: h.props.results ?? (
						model.query === "nothing"
							? []
							: results.filter(
									(r) => model.sources.length === 0 || model.sources.includes((r.source ?? "").toLowerCase()),
								)),
					status: "ready",
					sources: [
						{ id: "pages", label: "Pages", count: 1 },
						{ id: "issues", label: "Issues", count: 1 },
					],
					selected: model.sources,
					answer: h.props.answer,
					can: ["ask"],
					recent: h.props.recent ?? [],
					agentId: "search",
				},
				onEmit: {
					RequestedSearch: ({ query, sources }) => HostMessage.Searched({ query, sources }),
					RequestedOpen: ({ id }) => HostMessage.Heard({ event: `open:${id}` }),
					RequestedAsk: ({ query }) => HostMessage.Heard({ event: `ask:${query}` }),
					RequestedStop: () => HostMessage.Heard({ event: "stop" }),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})

const key = (k: string) => ({ key: k, shift: false, ctrl: false, meta: false, alt: false })
const heard = (root: TestHost.TestRoot<any, any, any, any>) => Locator.textOf(root.get(Locator.tag("output")))

describe("K-SEARCH", () => {
	it("lists recent searches in an empty field, and runs one from the keyboard", () =>
		run(Effect.gen(function* () {
			const root = yield* TestHost.mount(Host, { answer: null, recent: ["onboarding", " ", "sign-in", "onboarding"] })
			yield* TestHost.settle
			const field = () => root.get(Locator.attr("role", "combobox"))
			// with a query, recent searches stay out of the way
			expect(root.all(Locator.attr("role", "option")).map((o) => Locator.textOf(o))).not.toContain("↺onboarding")
			Locator.fire(field(), "input", { value: "" })
			yield* TestHost.settle
			// blanks and repeats are dropped
			expect(root.all(Locator.attr("role", "option")).map((o) => Locator.textOf(o))).toEqual(["↺onboarding", "↺sign-in"])
			expect(field().attrs?.["aria-expanded"]).toBe("true")
			Locator.fire(field(), "keydown", key("ArrowDown"))
			Locator.fire(field(), "keydown", key("ArrowDown"))
			yield* TestHost.settle
			expect(field().attrs?.["aria-activedescendant"]).toContain("sign_19_in")
			Locator.fire(field(), "keydown", key("Enter"))
			yield* TestHost.settle
			expect(heard(root)).toBe("search:: search:sign-in:")
		}))),

	it("drops the active descendant when a response replaces the results", () =>
		run(Effect.gen(function* () {
			const root = yield* TestHost.mount(Host, { answer: null })
			yield* TestHost.settle
			const field = Locator.attr("role", "combobox")
			Locator.fire(root.get(field), "keydown", key("ArrowDown"))
			yield* TestHost.settle
			expect(root.get(field).attrs?.["aria-activedescendant"]).toContain("r1")
			root.setProps({ answer: null, results: [] })
			yield* TestHost.settle
			expect(root.get(field).attrs?.["aria-activedescendant"]).toBeUndefined()
			Locator.fire(root.get(field), "keydown", key("Enter"))
			yield* TestHost.settle
			expect(heard(root)).not.toContain("open:r1")
		}))),

	it("renders a search form, results as links with the query marked, and a count", async () => {
		const html = await ssr(Host, { answer: null })
		expect(html).toMatch(/<form [^>]*role="search"/u)
		expect(html).toMatch(/<input [^>]*type="search"[^>]*role="combobox"/u)
		expect(html).toMatch(/<a [^>]*href="\/i\/2"[^>]*>Fix the <mark[^>]*>sign-in<\/mark> loop<\/a>/u)
		expect(html).toContain("2 results")
		expect(html).toMatch(/<button [^>]*aria-pressed="true"[^>]*>All/u)
		expect(html).toContain("Ask AI about “sign-in”")
	})

	it("searches as people type, filters by source, and opens a result from the keyboard", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, { answer: null })
				yield* TestHost.settle
				const field = () => root.get(Locator.attr("role", "combobox"))
				Locator.fire(field(), "input", { value: "review" })
				yield* TestHost.settle
				Locator.fire(root.all(Locator.attr("aria-pressed", "false"))[0]!, "click", {})
				yield* TestHost.settle
				expect(root.all(Locator.attr("role", "option"))).toHaveLength(1)
				Locator.fire(field(), "keydown", key("ArrowDown"))
				yield* TestHost.settle
				expect(field().attrs?.["aria-activedescendant"]).toContain("r1")
				Locator.fire(field(), "keydown", key("Enter"))
				yield* TestHost.settle
				expect(heard(root)).toBe("search:review: search:review:pages open:r1")
			}),
		))

	it("says when nothing matches, and that results only include what the person can open", async () => {
		const html = await ssr(
			Html.component({ name: "Empty", model: Schema.Struct({}), message: Schema.Never }).make({
				init: () => ({}),
				update: ($) => $.model,
				view: (h) =>
					Search(h, { props: { query: "nothing", results: [], status: "ready", agentId: "s" }, onEmit: {} as any }),
			}),
			{},
		)
		expect(html).toContain("No results for “nothing”")
		expect(html).toContain("only shows what you can open")
	})

	it("streams an answer with a stop control, then shows it with its sources", async () => {
		const streaming = await ssr(Host, { answer: { status: "streaming", text: "Sign-in changes", citations: [] } })
		expect(streaming).toMatch(
			/aria-label="AI answer"[^>]*aria-busy="true"|aria-busy="true"[^>]*aria-label="AI answer"/u,
		)
		expect(streaming).toContain(">Stop<")
		const done = await ssr(Host, {
			answer: {
				status: "succeeded",
				text: "They need a review [1].",
				citations: [{ id: "r1", label: "1", title: "Security review process", href: "/p/1" }],
			},
		})
		expect(done).toContain('aria-label="Source 1: Security review process"')
		expect(done).toContain("Sources (1)")
		const refused = await ssr(Host, {
			answer: { status: "refused", text: "", citations: [], notice: "AI answers are off for this workspace." },
		})
		expect(refused).toMatch(/role="alert"[^>]*>AI answers are off/u)
	})

	it("lets agents search and wait for the results, filter, open, and ask", () =>
		run(
			Effect.gen(function* () {
				const { act, snapshot, root } = yield* withAgent(Host, { answer: null }, { allow: ["Search.*"] })
				const searched = yield* act([{ id: "search", action: "SubmittedQuery", input: { query: "loop" } }])
				expect(searched.results[0].after.query).toBe("loop")
				const filtered = yield* act([{ id: "search", action: "ToggledSource", input: { id: "issues" } }])
				expect(filtered.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect((yield* snapshot("search")).state.results).toEqual([
					{ id: "r2", title: "Fix the sign-in loop", source: "Issues" },
				])
				yield* act([
					{ id: "search", action: "OpenedResult", input: { id: "r2" } },
					{ id: "search", action: "ClickedAsk" },
				])
				const stop = yield* act([{ id: "search", action: "ClickedStop" }])
				expect(stop.results[0].error).toContain("isn't available")
				yield* TestHost.settle
				expect(heard(root)).toBe("search:loop: search:loop:issues open:r2 ask:loop")
			}),
		))
})
