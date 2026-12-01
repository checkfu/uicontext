import { Component, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { Glyph, GlyphView } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { Citation, CitedProse, CiteList } from "./Cite.ts"
import { Empty, Skeleton } from "./States.ts"

// K-SEARCH: search with an AI answer. A search field (an ARIA combobox over the results), filters by
// source with counts, the results as real links with the matched words marked, and above them an AI
// answer: asked for on request, streamed, then shown with its citations. Results come from the app
// and only ever include what the asker may open, so counts differ per person; the empty state says so.
//
// The app owns the query's results and the answer: typing reports `RequestedSearch` (the app
// debounces and cancels as its Query does), the answer is asked for with `RequestedAsk`. Arrow keys
// move through the results from the field, Enter opens one.

export const SearchResult = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	href: Schema.optional(Schema.String),
	/** a line of the match in context */
	snippet: Schema.optional(Schema.String),
	/** where it lives: "Engineering › Specs" */
	path: Schema.optional(Schema.String),
	/** The source label, such as "Pages" or "Messages". */
	source: Schema.optional(Schema.String),
	/** a quiet detail: "Edited 3 days ago", already formatted by the app */
	meta: Schema.optional(Schema.String),
	glyph: Schema.optional(Glyph),
})
export type SearchResult = typeof SearchResult.Type

export const SearchSource = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	count: Schema.optional(Schema.Number),
})
export type SearchSource = typeof SearchSource.Type

export const SearchAnswer = Schema.Struct({
	status: Schema.Literals(["streaming", "done", "failed", "refused"]),
	/** Markdown, with `[n]` markers naming citations */
	text: Schema.String,
	citations: Schema.Array(Citation),
	/** why it failed or was refused, or a note under a done answer */
	notice: Schema.optional(Schema.String),
})
export type SearchAnswer = typeof SearchAnswer.Type

export const SearchProps = Schema.Struct({
	/** the query the results are for */
	query: Schema.String,
	results: Schema.Array(SearchResult),
	status: Schema.Literals(["idle", "loading", "ready"]),
	/** every match, when there are more than shown */
	total: Schema.optional(Schema.Number),
	sources: Schema.optional(Schema.Array(SearchSource)),
	/** the sources filtered to; none means all */
	selected: Schema.optional(Schema.Array(Schema.String)),
	answer: Schema.optional(Schema.NullOr(SearchAnswer)),
	/** the asker may ask for an AI answer (plan, role and setting allowing) */
	canAsk: Schema.optional(Schema.Boolean),
	label: Schema.optional(Schema.String),
	placeholder: Schema.optional(Schema.String),
	/** shown before anything is typed */
	hint: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
})
export type SearchProps = typeof SearchProps.Type

const resultVisible = (props: SearchProps, id: string) =>
	props.query.trim() !== "" && props.results.some((result) => result.id === id)

const SearchModel = Schema.Struct({ draft: Schema.String, active: Schema.NullOr(Schema.String) })
type SearchModel = typeof SearchModel.Type

const SearchMessage = UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	/** Enter in the field, or an agent */
	SubmittedQuery: { query: Schema.String },
	PressedKey: { key: Schema.String },
	ToggledSource: { id: Schema.String },
	HoveredResult: { id: Schema.String },
	OpenedResult: { id: Schema.String },
	ClickedAsk: {},
	ClickedStop: {},
})

export const SearchEvents = UiSchema.TaggedEnum({
	RequestedSearch: { query: Schema.String, sources: Schema.Array(Schema.String) },
	RequestedOpen: { id: Schema.String },
	RequestedAsk: { query: Schema.String },
	RequestedStop: {},
})

/** "all" for every source */
const ALL = "all"

const Result = Html.ref("Search.result", "li")
const silent = () => Component.noop

/** Text with each word of the query marked, as people scan for it. */
const marked = <M>(h: Html.H<M>, text: string, query: string) => {
	const words = query
		.trim()
		.split(/\s+/u)
		.filter((w) => w.length > 0)
		.map((w) => w.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`))
	if (words.length === 0) return [text]
	const split = new RegExp(`(${words.join("|")})`, "giu")
	const whole = new RegExp(`^(?:${words.join("|")})$`, "iu")
	return text
		.split(split)
		.filter((part) => part !== "")
		.map((part) => (whole.test(part) ? h.mark.attrs(sx(styles.mark)).children(part) : part))
}

const countText = (count: number, locale: string | undefined) => {
	const n = new Intl.NumberFormat(locale).format(count)
	return new Intl.PluralRules(locale).select(count) === "one" ? `${n} result` : `${n} results`
}

// --- agents ------------------------------------------------------------------------------------------

const SNAPSHOT_RESULTS = 10

const SearchAgent = Agent.contract({
	component: "Search",
	message: SearchMessage,
	id: (props: SearchProps) => props.agentId ?? "search",
	label: (_model: SearchModel, props) => props.label ?? "Search",
	snapshot: {
		schema: Schema.Struct({
			query: Schema.String,
			status: Schema.String,
			total: Schema.Number,
			sources: Schema.Array(Schema.String),
			results: Schema.Array(
				Schema.Struct({ id: Schema.String, title: Schema.String, source: Schema.NullOr(Schema.String) }),
			),
			answer: Schema.NullOr(Schema.Struct({ status: Schema.String, text: Schema.String })),
		}),
		from: (_model, props) => ({
			query: props.query,
			status: props.status,
			total: props.total ?? props.results.length,
			sources: props.selected ?? [],
			results: props.results
				.slice(0, SNAPSHOT_RESULTS)
				.map((r) => ({ id: r.id, title: r.title, source: r.source ?? null })),
			answer:
				props.answer === undefined || props.answer === null
					? null
					: { status: props.answer.status, text: props.answer.text.slice(0, 600) },
		}),
	},
	choices: (_model, props) => props.results.map((r) => ({ value: r.id, label: r.title })),
	actions: {
		SubmittedQuery: {
			description: "Search for a query; returns once its results are in",
			settled: (_model, props, m: { readonly query: string }) => props.query === m.query && props.status !== "loading",
		},
		ToggledSource: {
			description: 'Filter to a source by id, or "all"',
			enabled: (_model, props) => (props.sources ?? []).length > 0,
			check: (_model, props, m: { readonly id: string }) =>
				m.id === ALL || (props.sources ?? []).some((s) => s.id === m.id) ? undefined : `No source ${m.id}.`,
		},
		OpenedResult: {
			description: "Open a result by its id",
			check: (_model, props, m: { readonly id: string }) =>
				props.results.some((r) => r.id === m.id) ? undefined : `No result ${m.id}.`,
		},
		ClickedAsk: {
			description: "Ask for an AI answer to the current query, with sources",
			enabled: (_model, props) =>
				props.canAsk === true && props.query.trim() !== "" && props.answer?.status !== "streaming",
		},
		ClickedStop: {
			description: "Stop the answer being written",
			enabled: (_model, props) => props.answer?.status === "streaming",
		},
	},
})

// --- styles ------------------------------------------------------------------------------------------

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0 },
	form: { margin: 0 },
	field: {
		boxSizing: "border-box",
		width: "100%",
		height: 40,
		paddingInline: space.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-visible": color.fg },
		borderRadius: radius.md,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		outline: { default: "none", ":focus": "2px solid transparent" },
		boxShadow: { default: shadow.sm, ":focus-visible": `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)` },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		"::placeholder": { color: color.faint },
	},
	sources: { display: "flex", flexWrap: "wrap", gap: space.xs },
	source: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: 26,
		paddingInline: space.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.full,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: { default: color.muted, ":hover": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		transitionProperty: "background-color, color, border-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	sourceOn: {
		backgroundColor: { default: color.selected, ":hover": color.selected },
		color: color.fg,
		borderColor: "transparent",
	},
	sourceCount: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	answer: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: shadow.sm,
	},
	answerHead: { display: "flex", alignItems: "center", gap: space.md },
	answerTitle: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: 600, color: color.fg, letterSpacing: "-0.01em" },
	notice: { margin: 0, color: color.muted, fontSize: font.sm },
	noticeBad: { color: color.danger },
	sourcesList: { fontSize: font.sm, color: color.muted },
	summary: { cursor: "pointer", color: color.muted, fontSize: font.sm },
	count: { margin: 0, color: color.faint, fontSize: font.sm },
	list: { display: "flex", flexDirection: "column", gap: space.px, margin: 0, padding: 0, listStyle: "none" },
	busy: { opacity: 0.6 },
	result: {
		display: "flex",
		gap: space.md,
		paddingInline: space.md,
		paddingBlock: space.md,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		cursor: "pointer",
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	resultActive: { backgroundColor: color.hover },
	resultBody: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, flexGrow: 1 },
	resultTop: { display: "flex", alignItems: "baseline", gap: space.md, minWidth: 0 },
	title: {
		minWidth: 0,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		color: color.fg,
		fontWeight: 500,
		textDecoration: "none",
	},
	meta: { flexShrink: 0, marginInlineStart: "auto", color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	path: { color: color.faint, fontSize: font.xs },
	snippet: {
		margin: 0,
		color: color.muted,
		fontSize: font.sm,
		lineHeight: 1.5,
		overflow: "hidden",
		display: "-webkit-box",
		WebkitLineClamp: 2,
		WebkitBoxOrient: "vertical",
	},
	mark: { backgroundColor: "transparent", color: color.fg, fontWeight: 600 },
	hint: { margin: 0, color: color.faint },
})

// --- the component -----------------------------------------------------------------------------------

export const Search = Html.component({
	name: "Search",
	props: SearchProps,
	model: SearchModel,
	message: SearchMessage,
	events: SearchEvents,
}).make({
	init: ($) => ({ draft: $.props.query, active: null }),
	subscriptions: ($) => [SearchAgent($)],
	update: {
		UpdatedQuery: ($, { query }) =>
			$.evolve({ draft: query, active: null }).emit(
				SearchEvents.RequestedSearch({ query, sources: $.props.selected ?? [] }),
			),
		SubmittedQuery: ($, { query }) =>
			$.evolve({ draft: query, active: null }).emit(
				SearchEvents.RequestedSearch({ query, sources: $.props.selected ?? [] }),
			),
		ToggledSource: ($, { id }) => {
			const selected = $.props.selected ?? []
			const sources = id === ALL ? [] : selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]
			return $.emit(SearchEvents.RequestedSearch({ query: $.model.draft, sources }))
		},
		PressedKey: ($, { key }) => {
			const results = $.props.query.trim() === "" ? [] : $.props.results
			const index = results.findIndex((r) => r.id === $.model.active)
			const move = (to: SearchResult | undefined) =>
				to === undefined
					? $.evolve({ active: null })
					: $.evolve({ active: to.id }).run(HtmlCommand.scrollIntoView(Result.at(to.id), silent, { block: "nearest" }))
			switch (key) {
				case "ArrowDown":
					return move(results[index + 1] ?? results[0])
				case "ArrowUp":
					return move(index <= 0 ? undefined : results[index - 1])
				case "Enter":
					return index < 0 ? $.evolve({ active: null }) : $.emit(SearchEvents.RequestedOpen({ id: results[index]!.id }))
				default:
					return $.model
			}
		},
		HoveredResult: ($, { id }) => resultVisible($.props, id) && $.model.active !== id ? $.evolve({ active: id }) : $.model,
		OpenedResult: ($, { id }) =>
			resultVisible($.props, id) ? $.evolve({ active: id }).emit(SearchEvents.RequestedOpen({ id })) : $.model,
		ClickedAsk: ($) => $.emit(SearchEvents.RequestedAsk({ query: $.props.query })),
		ClickedStop: ($) => $.emit(SearchEvents.RequestedStop()),
	},
	view: (h, model) => {
		const props = h.props
		const label = props.label ?? "Search"
		const listId = h.id("results")
		const optionId = (id: string) => h.id("result", id)
		const activeId = model.active !== null && resultVisible(props, model.active) ? model.active : null
		const selected = props.selected ?? []
		const sources = props.sources ?? []
		const answer = props.answer ?? null
		const query = props.query.trim()
		const total = props.total ?? props.results.length

		const sourceButton = (id: string, text: string, count: number | undefined, on: boolean) =>
			h.button
				.key(id)
				.attrs({ type: "button", "aria-pressed": String(on), ...sx(styles.source, on && styles.sourceOn) })
				.on("click", SearchMessage.ToggledSource({ id }))
				.children(text, count !== undefined && h.span.attrs(sx(styles.sourceCount)).children(String(count)))

		const answerCard =
			answer !== null
				? h.section
						.attrs({
							"aria-label": "AI answer",
							"aria-live": "polite",
							"aria-busy": answer.status === "streaming" ? "true" : undefined,
							...sx(styles.answer),
						})
						.children(
							h.div
								.attrs(sx(styles.answerHead))
								.children(
									h.h3.attrs(sx(styles.answerTitle)).children("✦ AI answer"),
									answer.status === "streaming" &&
										Button(h, { size: "sm", emphasis: "outline" })
											.on("click", SearchMessage.ClickedStop())
											.children("Stop"),
									(answer.status === "done" || answer.status === "failed") &&
										props.canAsk === true &&
										Button(h, { size: "sm", emphasis: "ghost" })
											.on("click", SearchMessage.ClickedAsk())
											.children("Ask again"),
								),
							answer.text !== "" && CitedProse(h, answer.text, answer.citations),
							answer.notice !== undefined &&
								h.p
									.attrs({
										role: answer.status === "failed" || answer.status === "refused" ? "alert" : undefined,
										...sx(
											styles.notice,
											(answer.status === "failed" || answer.status === "refused") && styles.noticeBad,
										),
									})
									.children(answer.notice),
							answer.status === "done" &&
								answer.citations.length > 0 &&
								h.details
									.attrs(sx(styles.sourcesList))
									.children(
										h.summary.attrs(sx(styles.summary)).children(`Sources (${answer.citations.length})`),
										CiteList(h, { citations: answer.citations }),
									),
						)
				: props.canAsk === true &&
					query !== "" &&
					h.div.children(
						Button(h, { size: "sm", emphasis: "outline" })
							.on("click", SearchMessage.ClickedAsk())
							.children(`✦ Ask AI about “${props.query}”`),
					)

		const body =
			query === ""
				? props.hint !== undefined && h.p.attrs(sx(styles.hint)).children(props.hint)
				: props.status === "loading" && props.results.length === 0
					? Skeleton(h, { label: "Searching", shape: "rows", count: 4 })
					: props.status === "ready" && props.results.length === 0
						? Empty(h, {
								title: `No results for “${props.query}”`,
								hint: "Search only shows what you can open. Try other words, or every source.",
								heading: "p",
							})
						: h.ul
								.attrs({
									id: listId,
									role: "listbox",
									"aria-label": `Results for ${props.query}`,
									"aria-busy": props.status === "loading" ? "true" : undefined,
									...sx(styles.list, props.status === "loading" && styles.busy),
								})
								.children(
									...props.results.map((r) => {
										const active = activeId === r.id
										return h.li
											.key(r.id)
											.ref(Result.at(r.id))
											.attrs({
												id: optionId(r.id),
												role: "option",
												"aria-selected": String(active),
												...sx(styles.result, active && styles.resultActive),
											})
											.on("pointermove", SearchMessage.HoveredResult({ id: r.id }))
											.on("click", ({ button, alt, ctrl, meta, shift }) =>
												r.href !== undefined && (button !== 0 || alt || ctrl || meta || shift)
													? undefined
													: SearchMessage.OpenedResult({ id: r.id }),
											)
											.children(
												r.glyph !== undefined && GlyphView(h, r.glyph),
												h.div
													.attrs(sx(styles.resultBody))
													.children(
														h.div
															.attrs(sx(styles.resultTop))
															.children(
																r.href === undefined
																	? h.span.attrs(sx(styles.title)).children(...marked(h, r.title, props.query))
																	: h.a
																			.attrs({ href: r.href, tabindex: "-1", ...sx(styles.title) })
																			.children(...marked(h, r.title, props.query)),
																(r.source !== undefined || r.meta !== undefined) &&
																	h.span
																		.attrs(sx(styles.meta))
																		.children([r.source, r.meta].filter((x) => x !== undefined).join(" · ")),
															),
														r.path !== undefined && h.span.attrs(sx(styles.path)).children(r.path),
														r.snippet !== undefined &&
															h.p.attrs(sx(styles.snippet)).children(...marked(h, r.snippet, props.query)),
													),
											)
									}),
								)

		return h.div.attrs(sx(styles.root)).children(
			h.form
				.attrs({ role: "search", "aria-label": label, ...sx(styles.form) })
				.on("submit", SearchMessage.SubmittedQuery({ query: model.draft }), { preventDefault: true })
				.children(
					h.input
						.attrs({
							type: "search",
							name: "q",
							role: "combobox",
							autocomplete: "off",
							"aria-label": label,
							placeholder: props.placeholder ?? "Search…",
							"aria-expanded": String(props.results.length > 0 && query !== ""),
							"aria-controls": listId,
							"aria-autocomplete": "list",
							"aria-activedescendant": activeId === null ? undefined : optionId(activeId),
							...sx(styles.field),
						})
						.value(model.draft)
						.on("input", ({ value }) => SearchMessage.UpdatedQuery({ query: value }))
						.on(
							"keydown",
							({ key, composing }) =>
								!composing && (key === "ArrowDown" || key === "ArrowUp" || (key === "Enter" && activeId !== null))
									? SearchMessage.PressedKey({ key })
									: undefined,
							{ preventDefault: true },
						),
				),
			sources.length > 0 &&
				h.div
					.attrs({ role: "group", "aria-label": "Filter by source", ...sx(styles.sources) })
					.children(
						sourceButton(ALL, "All", undefined, selected.length === 0),
						...sources.map((s) => sourceButton(s.id, s.label, s.count, selected.includes(s.id))),
					),
			answerCard,
			query !== "" &&
				h.p
					.attrs({ role: "status", ...sx(styles.count) })
					.children(props.status === "loading" ? "Searching…" : countText(total, props.locale)),
			body,
		)
	},
})
