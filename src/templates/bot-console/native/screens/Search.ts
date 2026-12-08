import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Search } from "../../../../native/Search.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type Bot, type Group } from "../../domain/Bot.ts"
import { WatchBots, WatchGroups } from "../../queries/WatchBots.ts"
import { ReloadSearch, SearchWork } from "../../queries/SearchWork.ts"
import { BotsRoute } from "../../routes.ts"
import { resultsOf, scopesOf } from "../../search.ts"

// Search past work on a phone: what you asked and what the bots answered, grouped. From narrows it
// to you or one bot. A hit opens its conversation on top, so Back returns to the search.

const SearchMessage = UiSchema.TaggedEnum({
	Searched: { query: Schema.String },
	PressedResult: { id: Schema.String },
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel, paddingHorizontal: t.space.lg, paddingTop: t.space.sm },
	failed: { flex: 1, justifyContent: "center" },
} as const))

export const SearchScreen = Native.component({
	name: "SearchScreen",
	props: Schema.Struct({ query: Schema.String, now: Schema.String }),
	model: Schema.Struct({ query: Schema.String, recent: Schema.Array(Schema.String) }),
	message: SearchMessage,
	reads: { theme: themeSource },
	queries: {
		hits: { query: SearchWork, debounce: "200 millis", args: ({ model }) => (model.query.trim() === "" ? undefined : { query: model.query.trim() }) },
		bots: { query: WatchBots, args: () => ({}) },
		groups: { query: WatchGroups, args: () => ({}) },
	},
}).make({
	init: ($) => ({ query: $.props.query, recent: [] }),
	update: {
		Searched: ($, { query }) => {
			const q = query.trim()
			return $.evolve({ query: () => query, recent: (all) => (q === "" ? all : [q, ...all.filter((r) => r !== q)].slice(0, 5)) })
		},
		PressedResult: ($, { id }) => {
			const hits = AsyncResult.getOrElse($.queries.hits, () => [])
			const bots = AsyncResult.getOrElse($.queries.bots, (): ReadonlyArray<Bot> => [])
			const groups = AsyncResult.getOrElse($.queries.groups, (): ReadonlyArray<Group> => [])
			const result = resultsOf(hits, $.model.query, bots, groups, $.props.now).find((r) => r.id === id)
			const route = result?.href === undefined ? Option.none() : BotsRoute.parse(result.href)
			return Option.match(route, { onNone: () => $.model, onSome: (r) => $.run(Router.push(BotsRoute, r).pipe(Command.asNoop)) })
		},
		PressedRetry: ($) => $.run(ReloadSearch.make({ query: $.model.query.trim() })),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.hits
		const query = model.query.trim()
		const hits = AsyncResult.getOrElse(result, () => [])
		const bots = AsyncResult.getOrElse(h.queries.bots, (): ReadonlyArray<Bot> => [])
		const groups = AsyncResult.getOrElse(h.queries.groups, (): ReadonlyArray<Group> => [])
		if (query !== "" && AsyncResult.isFailure(result)) {
			return h.view.style(s.failed).children(EmptyState(h, {
				title: "Couldn't search past work.",
				hint: "Check your connection and try again.",
				actions: Button(h, { label: "Try again", onPress: SearchMessage.PressedRetry() }),
			}))
		}
		return h.view.style(s.screen).prop("testID", "search").children(
			Search(h, {
				key: "search",
				props: {
					query,
					results: query === "" ? [] : resultsOf(hits, query, bots, groups, h.props.now),
					status: query === "" ? "idle" : AsyncResult.isSuccess(result) && !result.waiting ? "ready" : "loading",
					total: hits.length,
					label: "Search past work",
					placeholder: "Search past work",
					hint: "Narrow it with from:me or from:@otto.",
					recent: model.recent,
					grouped: true,
					scopes: scopesOf(bots),
				},
				onEmit: only({
					RequestedSearch: ({ query }) => SearchMessage.Searched({ query }),
					RequestedOpen: ({ id }) => SearchMessage.PressedResult({ id }),
				}),
			}),
		)
	},
})
