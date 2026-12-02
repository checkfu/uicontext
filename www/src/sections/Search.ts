import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Search, SearchAnswer, type SearchResult } from "../../../src/kit/Search.ts"
import { sx } from "../../../src/Sx.ts"
import { Section } from "../Section.ts"

// K-SEARCH over a pretend workspace: results arrive after 300 ms, sources filter them, and the AI
// answer streams in, cites its sources, and can be stopped.

const corpus: ReadonlyArray<SearchResult> = [
	{
		id: "p1",
		title: "Onboarding checklist",
		href: "#p1",
		source: "Pages",
		path: "Handbook › People",
		snippet: "Every new hire gets a laptop, a buddy, and an onboarding plan for the first two weeks.",
		meta: "Edited 2 days ago",
	},
	{
		id: "p2",
		title: "Security review process",
		href: "#p2",
		source: "Pages",
		path: "Engineering › Specs",
		snippet: "Changes to sign-in, payments or permissions need a security review before release.",
		meta: "Edited last week",
	},
	{
		id: "i1",
		title: "Fix the sign-in redirect loop",
		href: "#i1",
		source: "Issues",
		path: "ENG-12",
		snippet: "After sign-in the redirect returns to the sign-in page when the session cookie is missing.",
		meta: "In Progress",
	},
	{
		id: "i2",
		title: "Onboarding emails go out twice",
		href: "#i2",
		source: "Issues",
		path: "GROW-88",
		snippet: "The onboarding sequence sends the welcome email twice for invited members.",
		meta: "Todo",
	},
	{
		id: "s1",
		title: "#eng: sign-in incident follow-up",
		href: "#s1",
		source: "Messages",
		snippet: "Ana: the sign-in fix needs a security review before Friday's release.",
		meta: "Yesterday",
	},
]

const sourceIds = new Map([
	["Pages", "pages"],
	["Issues", "issues"],
	["Messages", "messages"],
])

const Message = UiSchema.TaggedEnum({
	RequestedSearch: { query: Schema.String, sources: Schema.Array(Schema.String) },
	CompletedSearch: { query: Schema.String },
	OpenedResult: { id: Schema.String },
	ClickedAsk: { query: Schema.String },
	CompletedAnswer: {},
	ClickedStop: {},
})

const Wait = Command.make("WaitForSearch", { args: { query: Schema.String } }, ({ query }) =>
	Effect.sleep("300 millis").pipe(Effect.as(Message.CompletedSearch({ query }))),
)
const Think = Command.make("WaitForAnswer", {}, () =>
	Effect.sleep("1400 millis").pipe(Effect.as(Message.CompletedAnswer())),
)

const matches = (query: string, sources: ReadonlyArray<string>) => {
	const words = query
		.toLowerCase()
		.split(/\s+/u)
		.filter((w) => w !== "")
	return corpus.filter(
		(r) =>
			words.length > 0 &&
			words.every((w) => `${r.title} ${r.snippet ?? ""}`.toLowerCase().includes(w)) &&
			(sources.length === 0 || sources.includes(sourceIds.get(r.source ?? "") ?? "")),
	)
}

const citations = [
	{ id: "p2", label: "1", title: "Security review process", source: "Pages", href: "#p2" },
	{ id: "s1", label: "2", title: "#eng: sign-in incident follow-up", source: "Messages", href: "#s1" },
]
const fullAnswer =
	"Sign-in changes need a **security review** before release [1]. The fix for the redirect loop is waiting on that review, which Ana asked for before Friday [2]."

const styles = stylex.create({ box: { maxWidth: 680 } })

export const SearchSection = Html.component({
	name: "SearchSection",
	model: Schema.Struct({
		query: Schema.String,
		sources: Schema.Array(Schema.String),
		status: Schema.Literals(["idle", "loading", "ready"]),
		answer: Schema.NullOr(SearchAnswer),
		opened: Schema.NullOr(Schema.String),
	}),
	message: Message,
}).make({
	init: () => ({ query: "sign-in", sources: [], status: "ready", answer: null, opened: null }),
	update: {
		RequestedSearch: ($, { query, sources }) =>
			$.evolve({ query, sources, status: query.trim() === "" ? "idle" : "loading", answer: null }).run(
				Wait.make({ query }),
			),
		CompletedSearch: ($, { query }) => (query === $.model.query ? $.evolve({ status: "ready" }) : $.model),
		OpenedResult: ($, { id }) => $.evolve({ opened: id }),
		ClickedAsk: ($) =>
			$.evolve({ answer: { status: "streaming", text: fullAnswer.slice(0, 60), citations: [] } }).run(Think.make({})),
		CompletedAnswer: ($) =>
			$.model.answer?.status === "streaming"
				? $.evolve({ answer: { status: "succeeded", text: fullAnswer, citations } })
				: $.model,
		ClickedStop: ($) =>
			$.model.answer === null
				? $.model
				: $.evolve({ answer: { ...$.model.answer, status: "succeeded", notice: "Stopped before the end." } }),
	},
	view: (h, model) => {
		const results = matches(model.query, model.sources)
		const count = (source: string) => matches(model.query, [source]).length
		return Section(h, {
			title: "Search with an AI answer",
			children: [
				h.div.attrs(sx(styles.box)).children(
					Search(h, {
						props: {
							query: model.query,
							results: model.status === "loading" ? [] : results,
							status: model.status,
							sources: [
								{ id: "pages", label: "Pages", count: count("pages") },
								{ id: "issues", label: "Issues", count: count("issues") },
								{ id: "messages", label: "Messages", count: count("messages") },
							],
							selected: model.sources,
							answer: model.answer,
							can: ["ask"],
							hint: "Search pages, issues and messages.",
							placeholder: "Search the workspace…",
							agentId: "gallery-search",
						},
						onEmit: {
							RequestedSearch: ({ query, sources }) => Message.RequestedSearch({ query, sources }),
							RequestedOpen: ({ id }) => Message.OpenedResult({ id }),
							RequestedAsk: ({ query }) => Message.ClickedAsk({ query }),
							RequestedStop: () => Message.ClickedStop(),
						},
					}),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
