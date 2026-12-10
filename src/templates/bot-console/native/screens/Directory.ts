import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { relativeTime } from "../../../../domain/Time.ts"
import { Button } from "../../../../native/Button.ts"
import { Icon } from "../../../../native/Icon.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { accepted, Outcome, pending, pendingOf, refusalOf, refused } from "../../../../domain/Outcome.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { sectionOf, sections, timeZone } from "../../domain/Bot.ts"
import { WatchBots, WatchGroups, WatchRoutines } from "../../queries/WatchBots.ts"
import { BotsRoute } from "../../routes.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { ListTeamBots } from "../../queries/ListTeamBots.ts"
import { AddTeamBot } from "../../writes.ts"
import { Heading, Row } from "../Row.ts"

// Every bot on a phone, grouped by how often it works on its own, with its latest line. A search
// narrows them by name, role or status; a row opens the bot's conversation. Below, the bots coworkers
// shared with the team, each with Add.

const DirectoryMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	TypedSearch: { text: Schema.String },
	PressedBot: { bot: Schema.String },
	PressedGroup: { group: Schema.String },
	PressedNewGroup: {},
	PressedAdd: { bot: Schema.String },
	Added: { bot: Schema.String },
	FailedAdd: { bot: Schema.String, reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	bar: { paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	content: { paddingBottom: t.space.xxl },
	shelf: { gap: t.space.xs, paddingHorizontal: t.space.xl },
	newGroup: { alignItems: "flex-start", paddingHorizontal: t.space.md, paddingVertical: t.space.xs },
	hint: { ...t.type.meta, color: t.color.muted },
	shared: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingVertical: t.space.sm },
	sharedText: { flex: 1, gap: t.space.xxs },
	sharedName: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	refusal: { ...t.type.meta, color: t.color.danger },
} as const))

export const Directory = Native.component({
	name: "Directory",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ search: Schema.String, outcome: Schema.NullOr(Outcome) }),
	message: DirectoryMessage,
	reads: { theme: themeSource },
	queries: {
		bots: { query: WatchBots, args: () => ({}) },
		routines: { query: WatchRoutines, args: () => ({}) },
		groups: { query: WatchGroups, args: () => ({}) },
		shelf: { query: ListTeamBots, args: () => ({}) },
	},
}).make({
	init: () => ({ search: "", outcome: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadBots.make()),
		TypedSearch: ($, { text }) => $.evolve({ search: text }),
		PressedBot: ($, { bot }) => $.run(Router.push(BotsRoute, BotsRoute.Bot({ params: { bot } })).pipe(Command.asNoop)),
		PressedGroup: ($, { group }) => $.run(Router.push(BotsRoute, BotsRoute.Group({ params: { group } })).pipe(Command.asNoop)),
		PressedNewGroup: ($) => $.run(Router.push(BotsRoute, BotsRoute.NewGroup()).pipe(Command.asNoop)),
		PressedAdd: ($, { bot }) => $.evolve({ outcome: pending(bot) }).run(AddTeamBot.make({ bot }).pipe(Command.match({
			onSuccess: () => DirectoryMessage.Added({ bot }),
			onFailure: (e) => DirectoryMessage.FailedAdd({ bot, reason: e.reason }),
		}))),
		Added: ($, { bot }) => $.evolve({ outcome: accepted(bot) }),
		FailedAdd: ($, { bot, reason }) => $.evolve({ outcome: refused(bot, reason) }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.bots)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.bots, { label: "Loading bots", fill: true, retry: DirectoryMessage.PressedRetry(), ready: () => null }))
		const routines = AsyncResult.getOrElse(h.queries.routines, () => [])
		const q = model.search.trim().toLowerCase()
		const bots = AsyncResult.getOrElse(h.queries.bots, () => [])
			.filter((b) => q === "" || [b.name, b.role, b.status].some((v) => v.toLowerCase().includes(q)))
		const format = { timeZone, locale: "en-US" }
		const allBots = AsyncResult.getOrElse(h.queries.bots, () => [])
		const groups = AsyncResult.getOrElse(h.queries.groups, () => []).filter((g) => q === "" || g.name.toLowerCase().includes(q))
		const shelf = AsyncResult.getOrElse(h.queries.shelf, () => [])
			.filter((b) => q === "" || [b.name, b.role, b.owner ?? ""].some((v) => v.toLowerCase().includes(q)))
		const busy = pendingOf(model.outcome)
		// the search field heads the list, under the large title, and scrolls away with it
		const bar = h.view.key("bar").style(s.bar).children(
			TextField(h, { key: "search", label: "Search bots", value: model.search, placeholder: "Name, role or status", onChange: (text) => DirectoryMessage.TypedSearch({ text }), returnKey: "search", autoCapitalize: "none", testID: "bots-search" }),
		)
		// one scroll whatever it holds, so the field keeps focus as matches come and go
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			bar,
			bots.length === 0 && shelf.length === 0
				? h.view.key("empty").children(EmptyState(h, q === "" ? { title: "No bots yet", hint: "Make one from a sentence with New bot." } : { title: "No bots match", hint: "Try a name or a role." }))
				: h.view.key("rows").children(
					sections.flatMap((cadence) => {
						const group = bots.filter((b) => sectionOf(b, routines) === cadence)
						return group.length === 0 ? [] : [
							Heading(h, `h-${cadence}`, cadence, group.length),
							...group.map((b) => Row(h, {
								key: b.id, bot: b, title: b.primary ? `${b.name} · Lead` : b.name, line: `${b.role} · ${b.status}`, when: relativeTime(b.at, h.props.now, format, "narrow"), unread: b.unread,
								onPress: DirectoryMessage.PressedBot({ bot: b.id }), testID: `bot-row-${b.id}`,
							})),
						]
					}),
					// conversations with several bots at once
					Heading(h, "h-groups", "Groups", groups.length),
					...groups.map((g) => {
						const members = allBots.filter((b) => g.members.includes(b.id))
						return Row(h, {
							key: `group-${g.id}`, bot: members[0], showState: false, title: g.name,
							line: g.status === "" ? members.map((b) => b.name).join(", ") : g.status,
							when: relativeTime(g.at, h.props.now, format, "narrow"), unread: g.unread,
							onPress: DirectoryMessage.PressedGroup({ group: g.id }), testID: `group-row-${g.id}`,
						})
					}),
					q === "" && h.view.key("new-group").style(s.newGroup).children(Button(h, { label: "New group", size: "sm", emphasis: "ghost", icon: Icon(h, "plus", 14), onPress: DirectoryMessage.PressedNewGroup(), testID: "new-group" })),
					shelf.length > 0 && Heading(h, "h-shelf", "Shared by your team", shelf.length),
					shelf.length > 0 && h.view.key("shelf").style(s.shelf).children(
						h.text.style(s.hint).children("Add one to talk to it. Only you see your conversation."),
						...shelf.map((b) => {
							const refusal = model.outcome?.request === b.id ? refusalOf(model.outcome) : null
							return h.view.key(b.id).prop("testID", `shelf-${b.id}`).children(
								h.view.style(s.shared).children(
									h.view.style(s.sharedText).children(
										h.text.style(s.sharedName).children(b.name),
										h.text.style(s.hint).children(`${b.role} · shared by ${b.owner ?? "a coworker"}`),
									),
									Button(h, { label: "Add", accessibilityLabel: `Add ${b.name}`, size: "sm", emphasis: "outline", busy: busy === b.id, busyLabel: "Adding…", disabled: busy !== null, onPress: DirectoryMessage.PressedAdd({ bot: b.id }) }),
								),
								refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
							)
						}),
					),
				),
		)
	},
})
