import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { relativeTime } from "../../../../domain/Time.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { sectionOf, sections, timeZone } from "../../domain/Bot.ts"
import { WatchBots, WatchRoutines } from "../../queries/WatchBots.ts"
import { BotsRoute } from "../../routes.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { Heading, Row } from "../Row.ts"

// Every bot on a phone, grouped by how often it works on its own, with its latest line. A search
// narrows them by name, role or status; a row opens the bot's conversation.

const DirectoryMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	TypedSearch: { text: Schema.String },
	PressedBot: { bot: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	bar: { paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
} as const))

export const Directory = Native.component({
	name: "Directory",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ search: Schema.String }),
	message: DirectoryMessage,
	reads: { theme: themeSource },
	queries: {
		bots: { query: WatchBots, args: () => ({}) },
		routines: { query: WatchRoutines, args: () => ({}) },
	},
}).make({
	init: () => ({ search: "" }),
	update: {
		PressedRetry: ($) => $.run(ReloadBots.make()),
		TypedSearch: ($, { text }) => $.evolve({ search: text }),
		PressedBot: ($, { bot }) => $.run(Router.push(BotsRoute, BotsRoute.Bot({ params: { bot } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.bots)) return h.view.style(s.screen).children(QueryView(h, h.queries.bots, { label: "Loading bots", fill: true, retry: DirectoryMessage.PressedRetry(), ready: () => null }))
		const routines = AsyncResult.getOrElse(h.queries.routines, () => [])
		const q = model.search.trim().toLowerCase()
		const bots = AsyncResult.getOrElse(h.queries.bots, () => [])
			.filter((b) => q === "" || [b.name, b.role, b.status].some((v) => v.toLowerCase().includes(q)))
		const format = { timeZone, locale: "en-US" }
		return h.view.style(s.screen).children(
			h.view.style(s.bar).children(
				TextField(h, { key: "search", label: "Search bots", value: model.search, placeholder: "Name, role or status", onChange: (text) => DirectoryMessage.TypedSearch({ text }), returnKey: "search", autoCapitalize: "none", testID: "bots-search" }),
			),
			bots.length === 0
				? EmptyState(h, q === "" ? { title: "No bots yet", hint: "Make one from a sentence with New bot." } : { title: "No bots match", hint: "Try a name or a role." })
				: h.scroll.style(s.list).contentContainerStyle(s.content).children(
					sections.flatMap((cadence) => {
						const group = bots.filter((b) => sectionOf(b, routines) === cadence)
						return group.length === 0 ? [] : [
							Heading(h, `h-${cadence}`, cadence, group.length),
							...group.map((b) => Row(h, {
								key: b.id, bot: b, title: b.primary ? `${b.name} · Lead` : b.name, line: `${b.role} · ${b.status}`, when: relativeTime(b.at, h.props.now, format),
								onPress: DirectoryMessage.PressedBot({ bot: b.id }), testID: `bot-row-${b.id}`,
							})),
						]
					}),
				),
		)
	},
})
