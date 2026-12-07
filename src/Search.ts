import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { allows } from "./domain/Permission.ts"
import { Button } from "./Button.ts"
import { GlyphView } from "./Glyph.ts"
import { sx, liveRegion } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { CitedProse, CiteList } from "./Cite.ts"
import { EmptyState } from "./States.ts"
import { SkeletonList } from "./Skeleton.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { searchLabels } from "./locale/en/search.ts"
import {
	ALL,
	countText,
	parseSearchQuery,
	RECENT,
	recentOf,
	resultVisible,
	scopeAtEnd,
	SearchEvents,
	SearchProps,
	SearchResult,
	toggledSources,
	withScope,
	withScopeValue,
} from "./Search.core.ts"

export { parseSearchQuery, SearchResult }
export { SearchAnswer, SearchEvents, SearchProps, SearchScope, SearchSource } from "./Search.core.ts"

const { t } = labels(searchLabels)

// Search: search with an AI answer. A search field (an ARIA combobox over the results), filters by
// source with counts, the results as real links with the matched words marked, and above them an AI
// answer: asked for on request, streamed, then shown with its citations. Results come from the app
// and only ever include what the asker may open, so counts differ per person; the empty state says so.
//
// The app owns the query's results and the answer: typing reports `RequestedSearch` (the app
// debounces and cancels as its Query does), the answer is asked for with `RequestedAsk`. Arrow keys
// move through the results from the field, Enter opens one.
//
// Scopes narrow a search with tokens in the query, as chat search does: `from:@maya`, `in:#design`,
// `has:file`. Their buttons put the token in the field and offer its values as the person types;
// `parseSearchQuery` reads them back out for the backend. Results that come grouped by source (in
// the order the app sends them) get a heading per group.

const SearchModel = /* @__PURE__ */ Schema.Struct({ draft: Schema.String, active: Schema.NullOr(Schema.String) })
type SearchModel = typeof SearchModel.Type

const SearchMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	/** Enter in the field, or an agent */
	SubmittedQuery: { query: Schema.String },
	PressedKey: { key: Schema.String },
	ToggledSource: { id: Schema.String },
	HoveredResult: { id: Schema.String },
	OpenedResult: { id: Schema.String },
	ClickedRecent: { query: Schema.String },
	ClickedAsk: {},
	ClickedStop: {},
	ClickedScope: { token: Schema.String },
	ClickedScopeValue: { value: Schema.String },
})

const Result = /* @__PURE__ */ Html.ref("Search.result", "li")
const Field = /* @__PURE__ */ Html.ref("Search.field", "input")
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
				allows(props.can, "ask") && props.query.trim() !== "" && props.answer?.status !== "streaming",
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
		height: `calc(${density.control} + 8px)`,
		paddingInline: space.lg,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-visible": color.fg },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
		boxShadow: { default: elevation.control, ":focus-visible": `0 0 0 3px ${tint.fgWash}` },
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
		height: { default: 26, "@media (pointer: coarse)": density.control },
		minWidth: { default: null, "@media (pointer: coarse)": density.control },
		justifyContent: "center",
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		transitionProperty: "background-color, color, border-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	sourceOn: {
		backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } },
		color: color.fg,
		borderColor: "transparent",
	},
	sourceCount: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	scopeToken: { fontFamily: family.mono, color: color.muted },
	group: { paddingInline: space.md, paddingBlockStart: space.md, paddingBlockEnd: space.xs, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted, listStyle: "none" },
	answer: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.xl,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.card,
	},
	answerHead: { display: "flex", alignItems: "center", gap: space.md },
	answerTitle: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg, letterSpacing: "-0.01em" },
	notice: { margin: 0, color: color.muted, fontSize: font.sm },
	noticeBad: { color: color.danger },
	sourcesList: { fontSize: font.sm, color: color.muted },
	summary: { cursor: "pointer", color: color.muted, fontSize: font.sm },
	count: { margin: 0, color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	list: { display: "flex", flexDirection: "column", gap: space.px, margin: 0, padding: 0, listStyle: "none" },
	busy: { opacity: 0.6 },
	result: {
		display: "flex",
		gap: space.md,
		paddingInline: space.md,
		paddingBlock: space.md,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		cursor: "pointer",
		// no fade: the highlight keeps up with the arrow keys
	},
	resultActive: { backgroundColor: color.hover },
	resultBody: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, flexGrow: 1 },
	// the title keeps at least 24 characters on its line; past that the meta wraps under it
	resultTop: { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: space.md, rowGap: 0, minWidth: 0 },
	title: {
		flexGrow: 1,
		flexBasis: "24ch",
		minWidth: 0,
		maxWidth: "100%",
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		color: color.fg,
		fontWeight: weight.medium,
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
	mark: { backgroundColor: "transparent", color: color.fg, fontWeight: weight.semibold },
	hint: { margin: 0, color: color.faint },
	recent: { display: "flex", flexDirection: "column", gap: space.xs },
	recentTitle: { margin: 0, paddingInline: space.md, fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	recentRow: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: { default: `calc(${density.row} - 4px)`, "@media (pointer: coarse)": density.row },
		paddingInline: space.md,
		borderRadius: corner.control,
		cursor: "pointer",
		fontSize: font.base,
	},
	recentIcon: { color: color.faint, fontSize: font.sm },
	recentText: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
})

// --- the component -----------------------------------------------------------------------------------

export const Search = /* @__PURE__ */ Html.component({
	name: "Search",
	props: SearchProps,
	model: SearchModel,
	message: SearchMessage,
	events: SearchEvents,
	reads: { locale: localeSource },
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
			return $.emit(SearchEvents.RequestedSearch({ query: $.model.draft, sources: toggledSources($.props.selected ?? [], id) }))
		},
		PressedKey: ($, { key }) => {
			const recent = recentOf($.props, $.model.draft)
			if (recent.length > 0) {
				// before anything is typed, the arrows move through recent searches and Enter runs one
				const ids = recent.map((q) => RECENT + q)
				const at = ids.indexOf($.model.active ?? "")
				switch (key) {
					case "ArrowDown":
						return $.evolve({ active: ids[at + 1] ?? ids[0]! })
					case "ArrowUp":
						return $.evolve({ active: at <= 0 ? null : ids[at - 1]! })
					case "Enter": {
						const picked = at < 0 ? undefined : recent[at]
						return picked === undefined
							? $.model
							: $.evolve({ draft: picked, active: null }).emit(SearchEvents.RequestedSearch({ query: picked, sources: $.props.selected ?? [] }))
					}
					default:
						return $.model
				}
			}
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
		HoveredResult: ($, { id }) =>
			(resultVisible($.props, id) || recentOf($.props, $.model.draft).some((q) => RECENT + q === id)) && $.model.active !== id
				? $.evolve({ active: id })
				: $.model,
		ClickedRecent: ($, { query }) =>
			$.evolve({ draft: query, active: null }).emit(SearchEvents.RequestedSearch({ query, sources: $.props.selected ?? [] })),
		OpenedResult: ($, { id }) =>
			resultVisible($.props, id) ? $.evolve({ active: id }).emit(SearchEvents.RequestedOpen({ id })) : $.model,
		ClickedAsk: ($) => $.emit(SearchEvents.RequestedAsk({ query: $.props.query })),
		ClickedScope: ($, { token }) => {
			return $.evolve({ draft: withScope($.model.draft, token), active: null }).run(HtmlCommand.focus(Field, silent))
		},
		ClickedScopeValue: ($, { value }) => {
			const query = withScopeValue($.model.draft, value)
			return $.evolve({ draft: query, active: null })
				.emit(SearchEvents.RequestedSearch({ query: query.trim(), sources: $.props.selected ?? [] }))
				.run(HtmlCommand.focus(Field, silent))
		},
		ClickedStop: ($) => $.emit(SearchEvents.RequestedStop()),
	},
	view: (h, model) => {
		const props = h.props
		const label = props.label ?? "Search"
		const listId = h.id("results")
		const optionId = (id: string) => h.id("result", id)
		const recent = recentOf(props, model.draft)
		const activeId =
			model.active !== null && (resultVisible(props, model.active) || recent.some((q) => RECENT + q === model.active))
				? model.active
				: null
		const selected = props.selected ?? []
		const sources = props.sources ?? []
		const answer = props.answer ?? null
		const query = props.query.trim()
		const total = props.total ?? props.results.length

		const sourceButton = (id: string, text: string, count: number | undefined, on: boolean) =>
			h.button
				.key(id)
				.attrs({ type: "button", "aria-pressed": `${on}`, ...sx(styles.source, on && styles.sourceOn) })
				.on("click", SearchMessage.ToggledSource({ id }))
				// a count belongs to a query: before one, "Pages 0" would read as an empty workspace
				.children(text, count !== undefined && query !== "" && h.span.attrs(sx(styles.sourceCount)).children(new Intl.NumberFormat(localeOf(h, props.locale)).format(count)))

		const answerCard =
			answer !== null
				// eslint-disable-next-line live/mounted -- the card arrives before its answer streams in, so the answer is heard
				? h.section
						.attrs({
							"aria-label": t(h, "search.aiAnswer"),
							"aria-live": "polite",
							"aria-busy": answer.status === "streaming" ? "true" : undefined,
							...sx(styles.answer),
						})
						.children(
							h.div
								.attrs(sx(styles.answerHead))
								.children(
									h.h3.attrs(sx(styles.answerTitle)).children(t(h, "search.aiAnswer2")),
									answer.status === "streaming" &&
										Button(h, { size: "sm", emphasis: "outline" })
											.on("click", SearchMessage.ClickedStop())
											.children(t(h, "search.stop")),
									(answer.status === "succeeded" || answer.status === "failed") &&
										allows(props.can, "ask") &&
										Button(h, { size: "sm", emphasis: "ghost" })
											.on("click", SearchMessage.ClickedAsk())
											.children(t(h, "search.askAgain")),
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
							answer.status === "succeeded" &&
								answer.citations.length > 0 &&
								h.details
									.attrs(sx(styles.sourcesList))
									.children(
										h.summary.attrs(sx(styles.summary)).children(t(h, "search.sourcesLength", { length: answer.citations.length })),
										CiteList(h, { citations: answer.citations }),
									),
						)
				: allows(props.can, "ask") &&
					query !== "" &&
					h.div.children(
						Button(h, { size: "sm", emphasis: "outline" })
							.on("click", SearchMessage.ClickedAsk())
							.children(t(h, "search.askAiAboutQuery", { query: props.query })),
					)

		const recentList = h.div.attrs(sx(styles.recent)).children(
			h.p.attrs({ id: h.id("recent-label"), ...sx(styles.recentTitle) }).children(t(h, "search.recentSearches")),
			h.ul
				.attrs({ id: listId, role: "listbox", "aria-labelledby": h.id("recent-label"), ...sx(styles.list) })
				.children(
					...recent.map((q) => {
						const id = RECENT + q
						return h.li
							.key(id)
							.attrs({
								id: optionId(id),
								role: "option",
								"aria-selected": `${activeId === id}`,
								...sx(styles.recentRow, activeId === id && styles.resultActive),
							})
							.on("pointermove", SearchMessage.HoveredResult({ id }))
							.on("click", SearchMessage.ClickedRecent({ query: q }))
							.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.recentIcon) }).children("↺"), h.span.attrs(sx(styles.recentText)).children(q))
					}),
				),
		)

		const body =
			query === ""
				? recent.length > 0
					? recentList
					: props.hint !== undefined && h.p.attrs(sx(styles.hint)).children(props.hint)
				: props.status === "loading" && props.results.length === 0
					? SkeletonList(h, { label: t(h, "search.searching2"), shape: "rows", count: 4 })
					: props.status === "ready" && props.results.length === 0
						? EmptyState(h, {
								title: t(h, "search.noResultsForQuery", { query: props.query }),
								hint: selected.length > 0 ? t(h, "search.searchOnlyShowsWhat") : t(h, "search.searchOnlyShowsWhat2"),
							})
						: h.ul
								.attrs({
									id: listId,
									role: "listbox",
									"aria-label": t(h, "search.resultsForQuery", { query: props.query }),
									"aria-busy": props.status === "loading" ? "true" : undefined,
									...sx(styles.list, props.status === "loading" && styles.busy),
								})
								.children(
									...props.results.flatMap((r, index) => {
										const active = activeId === r.id
										const heading = props.grouped === true && r.source !== undefined && r.source !== props.results[index - 1]?.source
											? [h.li.key(`group:${r.source}`).attrs({ role: "presentation", ...sx(styles.group) }).children(r.source)]
											: []
										return [...heading, h.li
											.key(r.id)
											.ref(Result.at(r.id))
											.attrs({
												id: optionId(r.id),
												role: "option",
												"aria-selected": `${active}`,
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
																((r.source !== undefined && props.grouped !== true) || r.meta !== undefined) &&
																	h.span
																		.attrs(sx(styles.meta))
																		.children([props.grouped === true ? undefined : r.source, r.meta].filter((x) => x !== undefined).join(" · ")),
															),
														r.path !== undefined && h.span.attrs(sx(styles.path)).children(r.path),
														r.snippet !== undefined &&
															h.p.attrs(sx(styles.snippet)).children(...marked(h, r.snippet, props.query)),
													),
											)]
									}),
								)

		const scopes = props.scopes ?? []
		const typing = scopeAtEnd(model.draft, scopes)
		const scopeRow = scopes.length > 0 && (typing === undefined
			? h.div.key("scopes").attrs({ role: "group", "aria-label": t(h, "search.narrowTheSearch"), ...sx(styles.sources) }).children(
				...scopes.map((scope) => h.button.key(scope.token).attrs({ type: "button", "aria-label": t(h, "search.narrowByLabel", { label: scope.label.toLowerCase() }), title: scope.label, ...sx(styles.source) })
					.on("click", SearchMessage.ClickedScope({ token: scope.token }))
					.children(h.span.attrs(sx(styles.scopeToken)).children(scope.token))),
			)
			: h.div.key("values").attrs({ role: "group", "aria-label": t(h, "search.labelPickOne", { label: typing.scope.label }), ...sx(styles.sources) }).children(
				...typing.scope.values
					.filter((v) => typing.typed === "" || v.value.toLowerCase().includes(typing.typed) || v.label.toLowerCase().includes(typing.typed))
					.slice(0, 8)
					.map((v) => h.button.key(v.value).attrs({ type: "button", ...sx(styles.source) })
						.on("click", SearchMessage.ClickedScopeValue({ value: v.value }))
						.children(v.label)),
			))
		return h.div.attrs(sx(styles.root)).children(
			h.form
				.attrs({ role: "search", "aria-label": label, ...sx(styles.form) })
				.on("submit", SearchMessage.SubmittedQuery({ query: model.draft }), { preventDefault: true })
				.children(
					h.input
						.ref(Field)
						.attrs({
							type: "search",
							name: "q",
							role: "combobox",
							autocomplete: "off",
							"aria-label": label,
							placeholder: props.placeholder ?? t(h, "search.search"),
							"aria-expanded": `${(props.results.length > 0 && query !== "") || recent.length > 0}`,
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
			scopeRow,
			sources.length > 0 &&
				h.div
					.attrs({ role: "group", "aria-label": t(h, "search.filterBySource"), ...sx(styles.sources) })
					.children(
						sourceButton(ALL, "All", undefined, selected.length === 0),
						...sources.map((s) => sourceButton(s.id, s.label, s.count, selected.includes(s.id))),
					),
			answerCard,
			h.p
					.attrs({ role: "status", ...sx(liveRegion.quiet, styles.count) })
					.children(query !== "" ? props.status === "loading" ? t(h, "search.searching") : countText(total, localeOf(h, props.locale)) : null),
			body,
		)
	},
})
