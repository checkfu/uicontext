import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import { noFilters, type SearchHit } from "../../domain/Brain.ts"
import { SearchPages } from "../../queries/SearchPages.ts"

// Search in a sheet over any screen: pages whose words match, best first, each with where it lives
// and the words around the match. A hit opens its page at the matching block; Ask carries the words
// over as a question.

const SearchMessage = UiSchema.TaggedEnum({
	ChangedQuery: { text: Schema.String },
	PressedHit: { page: Schema.String, block: Schema.NullOr(Schema.String) },
	PressedAsk: {},
	RequestedClose: {},
})

export const SearchEvents = UiSchema.TaggedEnum({
	Opened: { page: Schema.String, block: Schema.NullOr(Schema.String) },
	Asked: { question: Schema.String },
	Closed: {},
})

const styles = themed((t) => ({
	hit: { flexDirection: "row", gap: t.space.md, paddingVertical: t.space.md },
	pressed: { backgroundColor: t.color.hover },
	icon: { fontSize: t.font.lg, width: 24, textAlign: "center" },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg },
	path: { ...t.type.meta, color: t.color.faint },
	snippet: { ...t.type.body, color: t.color.muted },
	ask: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingHorizontal: t.space.sm, borderRadius: t.corner.control, backgroundColor: t.color.selected },
	askText: { ...t.type.body, color: t.color.accent, fontWeight: t.weight.medium, flex: 1 },
} as const))

export const Search = Native.component({
	name: "DocSearch",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ query: Schema.String }),
	message: SearchMessage,
	events: SearchEvents,
	reads: { theme: themeSource },
	queries: {
		hits: { query: SearchPages, args: ({ model }) => (model.query.trim() === "" ? undefined : { query: model.query.trim(), filters: noFilters }) },
	},
}).make({
	init: () => ({ query: "" }),
	update: {
		ChangedQuery: ($, { text }) => $.evolve({ query: text }),
		PressedHit: ($, { page, block }) => $.emit(SearchEvents.Opened({ page, block })),
		PressedAsk: ($) => $.emit(SearchEvents.Asked({ question: $.model.query.trim() })),
		RequestedClose: ($) => $.emit(SearchEvents.Closed()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const query = model.query.trim()
		const hits = h.queries.hits
		const hit = (r: SearchHit, last: boolean) =>
			Pressable(h, { onPress: SearchMessage.PressedHit({ page: r.page, block: r.block }), props: { ...pressFeedback(s.pressed) } })
				.key(`${r.page}-${r.block ?? ""}`)
				.style(s.hit)
				.prop("role", "link")
				.prop("accessibilityLabel", `${r.title}. ${r.path}. ${r.snippet}`)
				.prop("testID", `hit-${r.page}`)
				.children(
					h.text.style(s.icon).prop("importantForAccessibility", "no").children(r.icon ?? "📄"),
					h.view.style(s.text).children(
						h.text.style(s.title).prop("numberOfLines", 1).children(r.title || "Untitled"),
						r.path !== "" && h.text.style(s.path).prop("numberOfLines", 1).children(`${r.path} · ${since(r.editedAt, h.props.now)}`),
						r.snippet !== "" && h.text.style(s.snippet).prop("numberOfLines", 2).children(r.snippet),
					),
					!last && RowSeparator(h, { inset: 24 + theme.space.md }),
				)
		const results = AsyncResult.getOrElse(hits, () => [])
		return h.view.children(Sheet(h, {
			open: true,
			title: "Search",
			onOpenChange: (open) => (open ? undefined : SearchMessage.RequestedClose()),
			children: [
				TextField(h, { label: "Search pages", value: model.query, placeholder: "Title or words in a page", onChange: (text) => SearchMessage.ChangedQuery({ text }), returnKey: "search", autoCapitalize: "none", autoFocus: true, testID: "search-field" }),
				query !== "" && Pressable(h, { onPress: SearchMessage.PressedAsk(), props: { ...pressFeedback(s.pressed) } })
					.style(s.ask)
					.prop("role", "button")
					.prop("accessibilityLabel", `Ask AI: ${query}`)
					.children(h.text.style(s.askText).prop("numberOfLines", 1).children(`Ask AI: “${query}”`)),
				query === ""
					? EmptyState(h, { title: "Search the workspace", hint: "Titles and the words in pages.", density: "compact" })
					: AsyncResult.isInitial(hits) || (AsyncResult.isWaiting(hits) && results.length === 0)
						? Skeleton(h, { lines: 3 })
						: results.length === 0
							? EmptyState(h, { title: "Nothing found", hint: "Try other words, or ask AI.", density: "compact" })
							: h.view.children(...results.slice(0, 30).map((r, i, shown) => hit(r, i === shown.length - 1))),
			],
		}))
	},
})
