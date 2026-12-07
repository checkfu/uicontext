import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { Button } from "../../../../native/Button.ts"
import { Composer } from "../../../../native/Composer.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon } from "../../../../native/Icon.ts"
import { SkeletonList } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type Bot, type Entry, mentionedIn, timeZone } from "../../domain/Bot.ts"
import { WatchSession } from "../../queries/WatchSession.ts"
import { WatchBots } from "../../queries/WatchBots.ts"
import { BotsRoute } from "../../routes.ts"
import { AnswerAction, MarkBotRead, MessageBot, StopReply } from "../commands.ts"

// A bot's conversation on a phone: your messages on the end side, the bot's replies and what it
// did across the screen, and the composer under them. A card that waits on your OK answers in
// place; a reply's report opens over the conversation. Memory and Skills open from the top.

const BotScreenMessage = UiSchema.TaggedEnum({
	Sent: { text: Schema.String, mentions: Schema.Array(Schema.String) },
	SucceededSend: {},
	PressedStop: {},
	FailedSend: { reason: Schema.String },
	PressedChoice: { entry: Schema.String, choice: Schema.String },
	SucceededAnswer: { entry: Schema.String },
	FailedAnswer: { entry: Schema.String, reason: Schema.String },
	PressedOpen: { route: BotsRoute },
})

const BotScreenModel = Schema.Struct({
	/** cards being answered */
	answering: Schema.Array(Schema.String),
	/** why a card's answer didn't go, by card */
	refused: Schema.Record(Schema.String, Schema.String),
	error: Schema.NullOr(Schema.String),
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	tools: { flexDirection: "row", gap: t.space.sm, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	list: { flex: 1 },
	content: { padding: t.space.xl, gap: t.space.lg },
	mine: { alignSelf: "flex-end", maxWidth: "85%", backgroundColor: t.color.selected, borderRadius: t.corner.card, paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
	reply: { gap: t.space.xs },
	from: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	body: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	doing: { ...t.type.body, color: t.color.muted, fontStyle: "italic" },
	event: { ...t.type.meta, color: t.color.faint, textAlign: "center" },
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	cardTitle: { ...t.type.cardTitle, color: t.color.fg },
	field: { gap: 2 },
	label: { ...t.type.meta, color: t.color.muted },
	value: { ...t.type.body, color: t.color.fg },
	choices: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	answered: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.medium },
	error: { ...t.type.meta, color: t.color.danger, paddingHorizontal: t.space.xl },
	composer: { paddingHorizontal: t.space.md, paddingTop: t.space.sm, paddingBottom: t.space.md },
	loading: { padding: t.space.xl },
} as const))

export const BotScreen = Native.component({
	name: "BotScreen",
	props: Schema.Struct({ bot: Schema.String, now: Schema.String }),
	model: BotScreenModel,
	message: BotScreenMessage,
	reads: { theme: themeSource },
	queries: {
		session: { query: WatchSession, args: ({ props }) => ({ bot: props.bot }) },
		bots: { query: WatchBots, args: () => ({}) },
	},
}).make({
	init: ($) => $.set({ answering: [], refused: {}, error: null }).run(MarkBotRead.make({ bot: $.props.bot })),
	update: {
		Sent: ($, { text, mentions }) =>
			$.evolve({ error: null }).run(
				MessageBot.make({ bot: $.props.bot, text, mentions }).pipe(Command.match({
					onSuccess: () => BotScreenMessage.SucceededSend(),
					onFailure: (e) => BotScreenMessage.FailedSend({ reason: e._tag === "BotRefused" ? e.reason : "This bot no longer exists." }),
				})),
			),
		SucceededSend: ($) => $.model,
		PressedStop: ($) => $.run(StopReply.make({ bot: $.props.bot })),
		FailedSend: ($, { reason }) => $.evolve({ error: reason }),
		PressedChoice: ($, { entry, choice }) =>
			$.model.answering.includes(entry) ? $.model : $.evolve({ answering: (a) => [...a, entry], refused: ({ [entry]: _, ...rest }) => rest }).run(
				AnswerAction.make({ bot: $.props.bot, entry, choice }).pipe(Command.match({
					onSuccess: () => BotScreenMessage.SucceededAnswer({ entry }),
					onFailure: (e) => BotScreenMessage.FailedAnswer({ entry, reason: e.reason }),
				})),
			),
		SucceededAnswer: ($, { entry }) => $.evolve({ answering: (a) => a.filter((x) => x !== entry) }),
		FailedAnswer: ($, { entry, reason }) => $.evolve({ answering: (a) => a.filter((x) => x !== entry), refused: (r) => ({ ...r, [entry]: reason }) }),
		PressedOpen: ($, { route }) => $.run(Router.push(BotsRoute, route).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const t = themeOf(h)
		const result = h.queries.session
		if (AsyncResult.isInitial(result)) return h.view.style(s.screen).children(h.view.style(s.loading).children(SkeletonList(h, { label: "Loading", shape: "rows", count: 4 })))
		if (!AsyncResult.isSuccess(result)) {
			const missing = Option.exists(AsyncResult.error(result), (e) => e._tag === "BotNotFound")
			return h.view.style(s.screen).children(EmptyState(h, missing ? { title: "This bot doesn't exist", hint: "It may have been deleted." } : { title: "Couldn't load this bot", hint: "Check your connection and go back." }))
		}
		const session = result.value
		const bots = AsyncResult.getOrElse(h.queries.bots, (): ReadonlyArray<Bot> => [])
		const bot = bots.find((b) => b.id === h.props.bot)
		const nameOf = (id: string) => bots.find((b) => b.id === id)?.name ?? "Bot"
		const format = { timeZone, locale: "en-US" }
		const when = (at: string) => relativeTime(at, h.props.now, format)

		const entry = (e: Entry) => {
			switch (e._tag) {
				case "Person":
					return h.view.key(e.id).style(s.mine).prop("accessibilityLabel", `You: ${e.text}`).children(h.text.style(s.body).prop("selectable", true).children(e.text))
				case "Reply":
					return h.view.key(e.id).style(s.reply).children(
						h.text.style(s.from).children(`${nameOf(e.from)} · ${when(e.at)}`),
						e.text === "" && e.status === "working"
							? h.text.style(s.doing).prop("accessibilityLiveRegion", "polite").children(`${e.doing ?? "Working"}…`)
							: h.text.style(s.body).prop("selectable", true).children(e.text),
						e.report !== undefined && h.view.style({ alignSelf: "flex-start" }).children(Button(h, {
							label: "Open report", size: "sm", emphasis: "outline", icon: Icon(h, "doc", 14),
							onPress: BotScreenMessage.PressedOpen({ route: BotsRoute.Report({ params: { bot: h.props.bot, report: e.report } }) }),
						})),
					)
				case "Event":
					return h.view.key(e.id).children(h.text.style(s.event).children(`${e.text}${e.subject === undefined ? "" : ` ${e.subject}`}`))
				case "Action": {
					const busy = model.answering.includes(e.id)
					const refused = model.refused[e.id]
					const state = e.state
					return h.view.key(e.id).style(s.card).prop("testID", `action-${e.id}`).children(
						h.text.style(s.from).children(`${nameOf(e.from)} asks · ${when(e.at)}`),
						h.text.style(s.cardTitle).prop("role", "heading").children(e.title),
						...e.fields.map((f) => h.view.key(f.label).style(s.field).children(
							h.text.style(s.label).children(f.label),
							h.text.style(s.value).prop("numberOfLines", f.kind === "long" ? 8 : 3).children(f.value),
						)),
						state._tag === "Pending"
							? h.view.style(s.choices).children(e.choices.map((c) => h.view.key(c.id).children(Button(h, {
								label: c.label, size: "sm", disabled: busy,
								...(c.primary === true ? { tone: "primary" as const } : { emphasis: "outline" as const }),
								onPress: BotScreenMessage.PressedChoice({ entry: e.id, choice: c.id }),
							}))))
							: h.text.style(s.answered).prop("accessibilityLiveRegion", "polite").children(
								state._tag === "Answered"
									? `${(() => { const c = e.choices.find((x) => x.id === state.choice); return c?.answered ?? c?.label ?? state.choice })()} · ${state.actor.name}`
									: state._tag === "Expired" ? "Expired" : state.reason,
							),
						refused !== undefined && h.text.style({ ...s.error, paddingHorizontal: 0 }).prop("accessibilityLiveRegion", "polite").children(refused),
					)
				}
			}
		}

		const entries = session.entries
		return h.view.style(s.screen).prop("testID", `bot-${h.props.bot}`).children(
			h.view.style(s.tools).children(
				Button(h, { label: "Memory", size: "sm", emphasis: "ghost", icon: Icon(h, "brain", { size: 14, color: t.color.muted }), onPress: BotScreenMessage.PressedOpen({ route: BotsRoute.Memory({ params: { bot: h.props.bot } }) }) }),
				Button(h, { label: "Skills", size: "sm", emphasis: "ghost", icon: Icon(h, "spark", { size: 14, color: t.color.muted }), onPress: BotScreenMessage.PressedOpen({ route: BotsRoute.Skills({ params: { bot: h.props.bot } }) }) }),
			),
			entries.length === 0
				? h.view.style(s.list).children(EmptyState(h, { title: `Say hello to ${bot?.name ?? "this bot"}`, hint: bot?.role ?? "Ask it anything it can do.", headingLevel: 2 }))
				: VirtualList(h, {
					props: { keys: entries.map((e) => e.id), itemSize: 96, initialCount: entries.length, followEnd: true, scrollTo: { target: { _tag: "End" } } },
					view: (v) => v.list(h.scroll.style(s.list).contentContainerStyle(s.content).prop("accessibilityLabel", "Conversation")).children(
						v.items.map((index) => v.item({ element: entry(entries[index]!), index })),
					),
				}),
			model.error !== null && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(model.error),
			h.view.style(s.composer).children(
				Composer(h, {
					key: "composer",
					props: {
						label: `Message ${bot?.name ?? "the bot"}`,
						placeholder: bot === undefined ? "Message" : `Message ${bot.name}`,
						running: session.running,
						disabledReason: bot?.paused === true ? "Paused bots take no messages." : null,
					},
					onEmit: only({
						RequestedSend: ({ text }) => BotScreenMessage.Sent({ text, mentions: mentionedIn(text, bots) }),
						RequestedStop: () => BotScreenMessage.PressedStop(),
					}),
				}),
			),
		)
	},
})
