import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../locale/key.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Search } from "../../../../native/Search.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { kitCitation } from "../../domain/Chat.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { SearchChat } from "../../queries/SearchChat.ts"
import { TeamChatRoute } from "../../routes.ts"

// Search on a phone: every message, file, channel and person that matches, grouped. From, In and
// Has narrow it. A question gets an answer at the top that cites the messages it came from. A
// result opens on top, so Back returns to the search.

export const SearchScreenMessage = UiSchema.TaggedEnum({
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
	props: Schema.Struct({ query: Schema.String }),
	model: Schema.Struct({ query: Schema.String, recent: Schema.Array(Schema.String) }),
	message: SearchScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		results: { query: SearchChat, debounce: "200 millis", args: ({ model }) => (model.query.trim() === "" ? undefined : { query: model.query.trim() }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: ($) => ({ query: $.props.query, recent: [] }),
	update: {
		Searched: ($, { query }) => {
			const q = query.trim()
			return $.evolve({ query: () => query, recent: (all) => (q === "" ? all : [q, ...all.filter((r) => r !== q)].slice(0, 5)) })
		},
		PressedResult: ($, { id }) => {
			const result = AsyncResult.getOrElse($.queries.results, () => undefined)?.results.find((r) => r.id === id)
			const route = result?.href === undefined ? Option.none() : TeamChatRoute.parse(result.href)
			return Option.match(route, { onNone: () => $.model, onSome: (r) => $.run(Router.push(TeamChatRoute, r).pipe(Command.asNoop)) })
		},
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.results
		const value = AsyncResult.getOrElse(result, () => undefined)
		const query = model.query.trim()
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => undefined)
		if (query !== "" && AsyncResult.isFailure(result)) {
			return h.view.style(s.failed).children(
				EmptyState(h, {
					title: "Couldn't search messages.",
					hint: "Check your connection and try again.",
					actions: Button(h, { label: "Try again", onPress: SearchScreenMessage.PressedRetry() }),
				}),
			)
		}
		return h.view.style(s.screen).prop("testID", "search").children(
			Search(h, {
				key: "search",
				props: {
					query,
					results: query === "" ? [] : value?.results ?? [],
					status: query === "" ? "idle" : AsyncResult.isSuccess(result) && !result.waiting ? "ready" : "loading",
					total: value?.total ?? 0,
					placeholder: "Search messages and people",
					hint: "Narrow it with from:, in: or has:file.",
					recent: model.recent,
					grouped: true,
					answer: query === "" || value?.answer == null ? null : {
						status: "succeeded",
						text: value.answer.text,
						citations: value.answer.citations.map((c, i) => kitCitation(c, i)),
						notice: "Written by Scout from this workspace's messages. Check the sources.",
					},
					scopes: [
						{ token: "from:", label: "From", values: (workspace?.people ?? []).filter((p) => p.kind === "person").map((p) => ({ value: `@${p.id}`, label: p.name })) },
						{ token: "in:", label: "In", values: (workspace?.conversations ?? []).filter((c) => c.kind === "public" || c.kind === "private").map((c) => ({ value: `#${c.name}`, label: `#${c.name}` })) },
						{ token: "has:", label: "Has", values: [{ value: "file", label: "A file" }, { value: "link", label: "A link" }] },
					],
				},
				onEmit: only({
					RequestedSearch: ({ query }) => SearchScreenMessage.Searched({ query }),
					RequestedOpen: ({ id }) => SearchScreenMessage.PressedResult({ id }),
				}),
			}),
		)
	},
})
