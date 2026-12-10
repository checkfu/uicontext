import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { SidebarButton } from "../../../../AppShell.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { QueryView } from "../../../../QueryView.ts"
import { Search } from "../../../../Search.ts"
import { sx } from "../../../../Sx.ts"
import { color, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { Bot, Group } from "../../domain/Bot.ts"
import { ReloadSearch, SearchWork } from "../../queries/SearchWork.ts"
import { BotsRoute } from "../../routes.ts"
import { resultsOf, scopesOf } from "../../search.ts"
import { BotsLive } from "../../services/Bots.ts"

// `/search?q=`: what you asked and what the bots answered, across every conversation and group.
// `from:me` or `from:@otto` keeps one speaker. The query lives in the URL, so Back returns to it.

const SearchPageMessage = UiSchema.TaggedEnum({
	RequestedSearchQuery: { query: Schema.String },
	RequestedOpenResult: { id: Schema.String },
	ClickedRetry: {},
})

const phone = "@container search (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "search", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, minWidth: 0, fontSize: font.sm, fontWeight: weight.medium },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.lg, width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", padding: { default: space.xxl, [phone]: space.lg } },
})

export const SearchPageNoDeps = Html.component({
	name: "SearchPage",
	props: Schema.Struct({ query: Schema.String, bots: Schema.Array(Bot), groups: Schema.Array(Group), now: Schema.String, sidebarId: Schema.String }),
	model: Schema.Struct({ recent: Schema.Array(Schema.String) }),
	message: SearchPageMessage,
	reads: { locale: localeSource },
	queries: { hits: { query: SearchWork, debounce: "200 millis", args: ({ props }) => (props.query.trim() === "" ? undefined : { query: props.query.trim() }) } },
}).make({
	init: () => ({ recent: [] }),
	update: {
		RequestedSearchQuery: ($, { query }) => $.evolve({ recent: (all) => (query.trim() === "" ? all : [query.trim(), ...all.filter((q) => q !== query.trim())].slice(0, 5)) })
			.run(Router.replace(BotsRoute, BotsRoute.Search({ search: query === "" ? {} : { q: query } })).pipe(Command.asNoop)),
		RequestedOpenResult: ($, { id }) => {
			const hit = AsyncResult.getOrElse($.queries.hits, () => [])
			const result = resultsOf(hit, $.props.query, $.props.bots, $.props.groups, $.props.now).find((r) => r.id === id)
			const route = result?.href === undefined ? Option.none() : BotsRoute.parse(result.href)
			return Option.match(route, { onNone: () => $.model, onSome: (r) => $.run(Router.push(BotsRoute, r).pipe(Command.asNoop)) })
		},
		ClickedRetry: ($) => $.run(ReloadSearch.make({ query: $.props.query.trim() })),
	},
	view: (h, model) => {
		const result = h.queries.hits
		const query = h.props.query.trim()
		const hits = AsyncResult.getOrElse(result, () => [])
		const failed = query !== "" && AsyncResult.isFailure(result)
		return h.section.attrs({ "aria-labelledby": "search-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.h1.attrs({ id: "search-title", ...sx(styles.title) }).children("Search"),
			),
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(
				failed ? QueryView(h, result, {
					label: "Searching",
					copy: { Unreachable: "Couldn’t search past work." },
					retry: SearchPageMessage.ClickedRetry(),
					ready: () => null,
				}) : Search(h, {
					key: "search",
					props: {
						query: h.props.query,
						results: query === "" ? [] : resultsOf(hits, query, h.props.bots, h.props.groups, h.props.now, localeOf(h, undefined) ?? "en-US"),
						status: query === "" ? "idle" : AsyncResult.isSuccess(result) && !result.waiting ? "ready" : "loading",
						total: hits.length,
						label: "Search past work",
						placeholder: "Search what you asked and what bots answered",
						hint: "Narrow it with from:me or from:@otto.",
						recent: model.recent,
						grouped: true,
						agentId: "bot-console-search",
						scopes: scopesOf(h.props.bots),
					},
					onEmit: only({
						RequestedSearch: ({ query }) => SearchPageMessage.RequestedSearchQuery({ query }),
						RequestedOpen: ({ id }) => SearchPageMessage.RequestedOpenResult({ id }),
					}),
				}),
			)),
		)
	},
})

export const SearchPage = SearchPageNoDeps.pipe(Component.provide(SearchWork.layer.pipe(Layer.provide(BotsLive))))
