import { Link } from "@effect/ui-native/kit/Link"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { allows } from "../domain/Permission.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { localeSource } from "../locale/key.ts"
import { searchLabels } from "../locale/en/search.ts"
import {
	ALL,
	countText,
	recentOf,
	resultVisible,
	scopeAtEnd,
	SearchEvents,
	SearchProps,
	type SearchResult,
	toggledSources,
	withScope,
	withScopeValue,
} from "../Search.core.ts"
import { themeSource } from "../theme/key.ts"
import { Button } from "./Button.ts"
import { Chip } from "./Chip.ts"
import { EmptyState } from "./EmptyState.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon } from "./Icon.ts"
import { SkeletonList } from "./Skeleton.ts"
import { themed, themeOf } from "./Theme.ts"

export { SearchAnswer, SearchEvents, SearchProps, SearchResult, SearchScope, SearchSource } from "../Search.core.ts"

const { t } = labels(searchLabels)

// Search on a phone: a search field over results from the app, filters by source, recent searches
// before anything is typed, and an AI answer with its sources, as the browser's (../Search.core.ts).
// Typing reports `RequestedSearch`; a tap opens a result. Scope buttons put `from:` and the like in
// the field and then offer its values. Past 50 results the list draws only what's on screen.
//
//   Search(h, { props: { query, results, status }, onEmit: { RequestedSearch: ..., RequestedOpen: ..., RequestedAsk: ..., RequestedStop: ... } })

const SearchMessage = UiSchema.TaggedEnum({
	Typed: { query: Schema.String },
	Submitted: {},
	ToggledSource: { id: Schema.String },
	PressedResult: { id: Schema.String },
	PressedRecent: { query: Schema.String },
	PressedScope: { token: Schema.String },
	PressedScopeValue: { value: Schema.String },
	PressedAsk: {},
	PressedStop: {},
})

const styles = themed((t) => ({
	root: { flex: 1, minHeight: 0, gap: t.space.sm },
	field: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.sm,
		minHeight: t.density.control,
		marginHorizontal: t.space.lg,
		paddingHorizontal: t.space.md,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
		backgroundColor: t.color.panel,
	},
	input: { ...t.type.body, fontSize: t.font.lg, lineHeight: undefined, flex: 1, minHeight: t.density.control, color: t.color.fg },
	chips: { flexGrow: 0 },
	chipsRow: { gap: t.space.xs, paddingHorizontal: t.space.lg },
	answer: { marginHorizontal: t.space.lg, padding: t.space.md, gap: t.space.sm, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.sidebar },
	answerHead: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	answerTitle: { ...t.type.control, fontWeight: t.weight.semibold, flex: 1, color: t.color.fg },
	answerText: { ...t.type.body, color: t.color.fg },
	notice: { ...t.type.body, color: t.color.muted },
	noticeBad: { color: t.color.danger },
	cite: { flexDirection: "row", gap: t.space.sm, paddingVertical: t.space.xs },
	citeLabel: { ...t.type.meta, color: t.color.accent, fontVariant: ["tabular-nums"] },
	citeTitle: { ...t.type.body, flex: 1, color: t.color.fg },
	ask: { marginHorizontal: t.space.lg, alignItems: "flex-start" },
	status: { height: 0, opacity: 0 },
	hint: { ...t.type.body, color: t.color.muted, paddingHorizontal: t.space.lg },
	heading: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted, paddingHorizontal: t.space.lg, paddingTop: t.space.md, paddingBottom: t.space.xs },
	list: { flex: 1 },
	busy: { opacity: 0.6 },
	result: { flexDirection: "row", gap: t.space.md, paddingVertical: t.space.md, paddingHorizontal: t.space.lg, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	pressed: { backgroundColor: t.color.hover },
	resultBody: { flex: 1, minWidth: 0, gap: t.space.xxs },
	resultTop: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	title: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg, flexShrink: 1 },
	meta: { ...t.type.meta, color: t.color.muted, marginStart: "auto" },
	path: { ...t.type.meta, color: t.color.muted },
	snippet: { ...t.type.body, color: t.color.muted },
	recent: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.lg },
	recentText: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
} as const))

/** Answer text as plain prose: Markdown's marks dropped, `[n]` kept to point at the sources below. */
const plain = (text: string) =>
	text
		.replaceAll(/^#{1,6}\s+/gmu, "")
		.replaceAll(/\*\*(.+?)\*\*/gu, "$1")
		.replaceAll(/`([^`]+)`/gu, "$1")

export const Search = Native.component({
	name: "Search",
	props: SearchProps,
	model: Schema.Struct({ draft: Schema.String }),
	message: SearchMessage,
	events: SearchEvents,
	reads: { locale: localeSource, theme: themeSource },
}).make({
	init: ($) => ({ draft: $.props.query }),
	update: ($, message) => {
		const props = $.props
		const search = (query: string) => $.evolve({ draft: query }).emit(SearchEvents.RequestedSearch({ query, sources: props.selected ?? [] }))
		return SearchMessage.match(message, {
			Typed: ({ query }) => search(query),
			Submitted: () => search($.model.draft),
			ToggledSource: ({ id }) => $.emit(SearchEvents.RequestedSearch({ query: $.model.draft, sources: toggledSources(props.selected ?? [], id) })),
			PressedResult: ({ id }) => (resultVisible(props, id) ? $.emit(SearchEvents.RequestedOpen({ id })) : $.model),
			PressedRecent: ({ query }) => search(query),
			PressedScope: ({ token }) => $.evolve({ draft: withScope($.model.draft, token) }),
			PressedScopeValue: ({ value }) => {
				const query = withScopeValue($.model.draft, value)
				return $.evolve({ draft: query }).emit(SearchEvents.RequestedSearch({ query: query.trim(), sources: props.selected ?? [] }))
			},
			PressedAsk: () => (allows(props.can, "ask") ? $.emit(SearchEvents.RequestedAsk({ query: props.query })) : $.model),
			PressedStop: () => $.emit(SearchEvents.RequestedStop()),
		})
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		const label = props.label ?? "Search"
		const query = props.query.trim()
		const selected = props.selected ?? []
		const sources = props.sources ?? []
		const answer = props.answer ?? null
		const recent = recentOf(props, model.draft)
		const scopes = props.scopes ?? []
		const typing = scopeAtEnd(model.draft, scopes)
		const number = (n: number) => new Intl.NumberFormat(locale).format(n)

		const chips = (accessibilityLabel: string, children: ReadonlyArray<Native.NoTextInput<typeof SearchMessage.Type>>) =>
			h.scroll.horizontal().style(s.chips).contentContainerStyle(s.chipsRow).keyboardShouldPersistTaps("handled").prop("role", "toolbar").prop("accessibilityLabel", accessibilityLabel).children(...children)

		const scopeRow =
			scopes.length > 0 &&
			(typing === undefined
				? chips(
						t(h, "search.narrowTheSearch"),
						scopes.map((scope) => Chip(h, { label: scope.token, onPress: SearchMessage.PressedScope({ token: scope.token }) }).key(scope.token).prop("accessibilityLabel", t(h, "search.narrowByLabel", { label: scope.label.toLowerCase() }))),
					)
				: chips(
						t(h, "search.labelPickOne", { label: typing.scope.label }),
						typing.scope.values
							.filter((v) => typing.typed === "" || v.value.toLowerCase().includes(typing.typed) || v.label.toLowerCase().includes(typing.typed))
							.slice(0, 8)
							.map((v) => Chip(h, { label: v.label, onPress: SearchMessage.PressedScopeValue({ value: v.value }) }).key(v.value)),
					))

		const sourceRow =
			sources.length > 0 &&
			chips(t(h, "search.filterBySource"), [
				Chip(h, { label: "All", selected: selected.length === 0, onPress: SearchMessage.ToggledSource({ id: ALL }) }).key(ALL),
				...sources.map((source) =>
					// a count belongs to a query: before one, "Pages 0" would read as an empty workspace
					Chip(h, { label: source.count !== undefined && query !== "" ? `${source.label} ${number(source.count)}` : source.label, selected: selected.includes(source.id), onPress: SearchMessage.ToggledSource({ id: source.id }) }).key(source.id),
				),
			])

		const answerCard =
			answer !== null
				? h.view.style(s.answer).prop("accessibilityLabel", t(h, "search.aiAnswer")).prop("accessibilityLiveRegion", "polite").prop("accessibilityState", { busy: answer.status === "streaming" }).children(
						h.view.style(s.answerHead).children(
							h.text.style(s.answerTitle).prop("role", "heading").children(t(h, "search.aiAnswer2")),
							answer.status === "streaming" && Button(h, { label: t(h, "search.stop"), size: "sm", emphasis: "outline", onPress: SearchMessage.PressedStop() }),
							(answer.status === "succeeded" || answer.status === "failed") && allows(props.can, "ask") && Button(h, { label: t(h, "search.askAgain"), size: "sm", emphasis: "ghost", onPress: SearchMessage.PressedAsk() }),
						),
						answer.text !== "" && h.text.style(s.answerText).prop("selectable", true).children(plain(answer.text)),
						answer.notice !== undefined &&
							h.text
								.style({ ...s.notice, ...(answer.status === "failed" || answer.status === "refused" ? s.noticeBad : {}) })
								.prop("role", answer.status === "failed" || answer.status === "refused" ? "alert" : "none")
								.children(answer.notice),
						answer.status === "succeeded" &&
							answer.citations.length > 0 && [
								h.text.key("sources").style(s.notice).prop("role", "heading").children(t(h, "search.sourcesLength", { length: answer.citations.length })),
								...answer.citations.map((c) => {
									const body = [h.text.style(s.citeLabel).children(`[${c.label}]`), h.text.style(s.citeTitle).prop("numberOfLines", 2).children(c.source === undefined ? c.title : `${c.title} · ${c.source}`)]
									return c.href === undefined || c.unavailable === true
										? h.view.key(c.id).style(s.cite).children(body)
										: Link(h, { href: c.href, props: { pressedStyle: s.pressed } }).key(c.id).style(s.cite).prop("role", "link").children(body)
								}),
							],
					)
				: allows(props.can, "ask") &&
					query !== "" &&
					h.view.style(s.ask).children(Button(h, { label: t(h, "search.askAiAboutQuery", { query: props.query }), size: "sm", emphasis: "outline", onPress: SearchMessage.PressedAsk() }))

		const result = (r: SearchResult, heading: boolean) => {
			const meta = [props.grouped === true ? undefined : r.source, r.meta].filter((x) => x !== undefined).join(" · ")
			const row = (r.href === undefined
				? Pressable(h, { onPress: SearchMessage.PressedResult({ id: r.id }), props: { pressedStyle: s.pressed } })
				: Link(h, { href: r.href, onPress: SearchMessage.PressedResult({ id: r.id }), props: { pressedStyle: s.pressed } }))
				.style(s.result)
				.prop("role", r.href === undefined ? "button" : "link")
				.prop("accessibilityLabel", [r.title, meta === "" ? undefined : meta, r.path, r.snippet].filter((x) => x !== undefined).join(", "))
				.prop("testID", `result-${r.id}`)
				.children(
					r.glyph !== undefined && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, r.glyph)),
					h.view.style(s.resultBody).children(
						h.view.style(s.resultTop).children(
							h.text.style(s.title).prop("numberOfLines", 2).children(r.title),
							meta !== "" && h.text.style(s.meta).prop("numberOfLines", 1).children(meta),
						),
						r.path !== undefined && h.text.style(s.path).prop("numberOfLines", 1).children(r.path),
						r.snippet !== undefined && h.text.style(s.snippet).prop("numberOfLines", 2).children(r.snippet),
					),
				)
			return heading ? h.view.key(r.id).children(h.text.style(s.heading).prop("role", "heading").children(r.source ?? ""), row) : row.key(r.id)
		}

		const headed = (index: number) => props.grouped === true && props.results[index]!.source !== undefined && props.results[index]!.source !== props.results[index - 1]?.source

		const body =
			query === ""
				? recent.length > 0
					? h.view.children(
							h.text.style(s.heading).prop("role", "heading").children(t(h, "search.recentSearches")),
							recent.map((q) =>
								Pressable(h, { onPress: SearchMessage.PressedRecent({ query: q }), props: { pressedStyle: s.pressed } })
									.key(q)
									.style(s.recent)
									.prop("role", "button")
									.prop("accessibilityLabel", q)
									.children(Icon(h, "clock", { size: 16, color: theme.color.muted }), h.text.style(s.recentText).prop("numberOfLines", 1).children(q)),
							),
						)
					: props.hint !== undefined && h.text.style(s.hint).children(props.hint)
				: props.status === "loading" && props.results.length === 0
					? SkeletonList(h, { label: t(h, "search.searching2"), shape: "rows", count: 4 })
					: props.status === "ready" && props.results.length === 0
						? EmptyState(h, { title: t(h, "search.noResultsForQuery", { query: props.query }), hint: selected.length > 0 ? t(h, "search.searchOnlyShowsWhat") : t(h, "search.searchOnlyShowsWhat2") })
						: VirtualList(h, {
								props: { keys: props.results.map((r) => r.id), itemSize: 72, initialCount: 16, overscan: 6 },
								view: (list) =>
									list
										.list(
											h.scroll
												.style({ ...s.list, ...(props.status === "loading" ? s.busy : {}) })
												.keyboardShouldPersistTaps("handled")
												.prop("accessibilityLabel", t(h, "search.resultsForQuery", { query: props.query }))
												.prop("accessibilityState", { busy: props.status === "loading" }),
										)
										.children(list.items.map((index) => list.item({ element: result(props.results[index]!, headed(index)), index }))),
							})

		return h.view.style(s.root).children(
			h.view.style(s.field).children(
				Icon(h, "search", { size: 16, color: theme.color.muted }),
				h.input
					.style(s.input)
					.value(model.draft)
					.placeholder(props.placeholder ?? t(h, "search.search"))
					.prop("placeholderTextColor", theme.color.faint)
					.prop("selectionColor", theme.color.accent)
					.prop("autoCapitalize", "none")
					.prop("autoCorrect", false)
					.prop("returnKeyType", "search")
					.prop("accessibilityLabel", label)
					.on("input", ({ value }) => SearchMessage.Typed({ query: value }))
					.on("submit", SearchMessage.Submitted()),
			),
			scopeRow,
			sourceRow,
			answerCard,
			// the count, said as it changes
			h.text
				.style(s.status)
				.prop("accessibilityLiveRegion", "polite")
				.children(query === "" ? "" : props.status === "loading" ? t(h, "search.searching") : countText(props.total ?? props.results.length, locale)),
			body,
		)
	},
})
