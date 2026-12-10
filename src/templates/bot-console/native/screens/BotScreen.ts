import { KeyboardAvoidingView } from "@effect/ui-native/kit/KeyboardAvoidingView"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, Subscription, UiSchema } from "effect/ui"
import { Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Approval } from "../../../../native/Approval.ts"
import { Ask } from "../../../../native/Ask.ts"
import { Button } from "../../../../native/Button.ts"
import { SAVE_RULE } from "../../review.ts"
import { Composer } from "../../../../native/Composer.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { EDGE_FADE, EdgeFade, fadingEdges } from "../../../../native/EdgeFade.ts"
import { Icon } from "../../../../native/Icon.ts"
import { Menu } from "../../../../native/Menu.ts"
import { turnModelMenu, turnModelOf } from "../../settings.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { appMentions, type Bot, cardFields, type Entry, expiresProp, mentionedIn, newestFrom, questionProps, quietNote, skillCommands, timeZone } from "../../domain/Bot.ts"
import { WatchSession } from "../../queries/WatchSession.ts"
import { WatchBots } from "../../queries/WatchBots.ts"
import { ListSkills } from "../../queries/ListSkills.ts"
import { BotsRoute } from "../../routes.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { AnswerAction, ChangeControl, MarkBotRead, MessageBot, StopReply } from "../commands.ts"
import { KeepControl } from "../../queries/KeepControl.ts"
import { ConversationEntry } from "./Entries.ts"
import { ComputerView } from "../../../../native/Computer.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { screenImage } from "../../domain/screen.ts"

// A bot's conversation on a phone: your messages on the end side, the bot's replies and what it
// did across the screen, and the composer under them. A card that waits on your OK, or a question
// the bot asks, answers in place; a reply's report opens over the conversation. Memory, Skills, Team
// Secrets and Settings open from the top, and Screen shows the bot's computer in place of the conversation. When the
// bot asks for you (a sign-in, a code), a banner says so; while you drive, the screen stays until you
// hand it back.

const BotScreenMessage = UiSchema.TaggedEnum({
	SawUnread: {},
	PressedRetry: {},
	Sent: { text: Schema.String, mentions: Schema.Array(Schema.String) },
	SucceededSend: {},
	/** the model for the next message alone; "" is the bot's own */
	PickedTurnModel: { model: Schema.String },
	PressedStop: {},
	FailedSend: { reason: Schema.String },
	PressedChoice: { entry: Schema.String, choice: Schema.String },
	SucceededAnswer: { entry: Schema.String },
	FailedAnswer: { entry: Schema.String, reason: Schema.String },
	PressedOpen: { route: BotsRoute },
	PressedScreen: { open: Schema.Boolean },
	RequestedControl: { who: Schema.Literals(["person", "agent"]) },
	UsedScreen: {},
	CompletedControl: { request: Schema.String },
	FailedControl: { request: Schema.String, reason: Schema.String },
	/** the reader scrolled near the top of what's drawn: draw a page of older messages */
	ScrolledConversation: { first: Schema.Number, scrolling: Schema.Boolean },
})

const BotScreenModel = Schema.Struct({
	/** cards being answered */
	answering: Schema.Array(Schema.String),
	/** why a card's answer didn't go, by card */
	refused: Schema.Record(Schema.String, Schema.String),
	error: Schema.NullOr(Schema.String),
	/** the computer shows in place of the conversation */
	watching: Schema.Boolean,
	/** taking or handing back the computer */
	control: Schema.NullOr(Outcome),
	/** pages of older messages drawn above the newest, for the bot they were drawn for */
	older: Schema.optional(Schema.Struct({ bot: Schema.String, pages: Schema.Number })),
	/** the model picked for the message being written; "" (or none) is the bot's own */
	turnModel: Schema.optional(Schema.String),
})

const olderPages = (model: typeof BotScreenModel.Type, bot: string) => (model.older?.bot === bot ? model.older.pages : 0)
/** Older pages load while this many drawn messages are still above the reader, so the scroll doesn't stop at a wall. */
const NEAR_START = 10

const styles = themed((t) => ({
	rule: { flexDirection: "row", marginTop: t.space.xs },
	ruleNote: { ...t.type.meta, color: t.color.muted, marginTop: t.space.xs },
	screen: { flex: 1, backgroundColor: t.color.panel },
	// one row that scrolls sideways, so the conversation keeps the height on a phone
	toolsBar: { flexGrow: 0, flexShrink: 0, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	toolsRow: { flexGrow: 1 },
	// its end clears the fade over the edge
	tools: { flexDirection: "row", gap: t.space.xs, paddingStart: t.space.lg, paddingEnd: EDGE_FADE, paddingVertical: t.space.xs },
	list: { flex: 1 },
	content: { padding: t.space.xl, gap: t.space.lg },
	error: { ...t.type.meta, color: t.color.danger, paddingHorizontal: t.space.xl },
	computer: { flex: 1 },
	back: { alignSelf: "flex-start" },
	computerContent: { padding: t.space.xl, gap: t.space.md },
	asks: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	asksText: { ...t.type.body, color: t.color.fg, flex: 1 },
	composer: { paddingHorizontal: t.space.md, paddingTop: t.space.sm, paddingBottom: t.space.md },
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
		skills: { query: ListSkills, args: ({ props }) => ({ bot: props.bot }) },
	},
}).make({
	init: ($) => $.set({ answering: [], refused: {}, error: null, watching: false, control: null }).run(MarkBotRead.make({ bot: $.props.bot })),
	// a reply that lands while the conversation is open is read as it arrives
	subscriptions: ($) => {
		const unread = AsyncResult.isSuccess($.queries.bots) && $.queries.bots.value.some((b) => b.id === $.props.bot && b.unread)
		return [unread && Subscription.make("bot-console-native-seen", $.props.bot, () => Stream.make(BotScreenMessage.SawUnread()))]
	},
	update: {
		SawUnread: ($) => $.run(MarkBotRead.make({ bot: $.props.bot })),
		PressedRetry: ($) => $.run(ReloadBots.make()),
		// the picked model is for this message alone
		Sent: ($, { text, mentions }) =>
			$.evolve({ error: null, turnModel: "" }).run(
				MessageBot.make({ bot: $.props.bot, text, mentions, ...(($.model.turnModel ?? "") === "" ? {} : { model: $.model.turnModel }) }).pipe(Command.match({
					onSuccess: () => BotScreenMessage.SucceededSend(),
					onFailure: (e) => BotScreenMessage.FailedSend({ reason: e._tag === "BotRefused" ? e.reason : "This bot no longer exists." }),
				})),
			),
		SucceededSend: ($) => $.model,
		PickedTurnModel: ($, { model }) => $.evolve({ turnModel: model }),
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
		PressedScreen: ($, { open }) => $.evolve({ watching: open }),
		UsedScreen: ($) => $.run(KeepControl.make({ bot: $.props.bot }).pipe(Command.asNoop)),
		RequestedControl: ($, { who }) => {
			const request = who === "person" ? "take" : "return"
			return $.evolve({ control: pending(request), watching: true }).run(ChangeControl.make({ bot: $.props.bot, who }).pipe(Command.match({
				onSuccess: () => BotScreenMessage.CompletedControl({ request }),
				onFailure: (error) => BotScreenMessage.FailedControl({ request, reason: error._tag === "BotRefused" ? error.reason : "This bot no longer exists." }),
			})))
		},
		CompletedControl: ($, { request }) => $.evolve({ control: accepted(request) }),
		FailedControl: ($, { request, reason }) => $.evolve({ control: refused(request, reason) }),
		// only the reader's own scroll loads more: the list opening at the end passes the top on its way
		ScrolledConversation: ($, { first, scrolling }) => {
			const pages = olderPages($.model, $.props.bot)
			const count = AsyncResult.isSuccess($.queries.session) ? $.queries.session.value.entries.length : 0
			return !scrolling || first >= NEAR_START || newestFrom(count, pages) === 0 ? $.model : $.evolve({ older: { bot: $.props.bot, pages: pages + 1 } })
		},
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const t = themeOf(h)
		const result = h.queries.session
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the bot", fill: true, retry: BotScreenMessage.PressedRetry(), copy: { BotNotFound: { sentence: "This bot doesn't exist.", nextStep: "It may have been deleted." } }, ready: () => null }),
			)
		}
		const session = result.value
		const bots = AsyncResult.getOrElse(h.queries.bots, (): ReadonlyArray<Bot> => [])
		const bot = bots.find((b) => b.id === h.props.bot)
		const nameOf = (id: string) => bots.find((b) => b.id === id)?.name ?? "Bot"

		const entry = (e: Entry) => {
			switch (e._tag) {
				case "Person": case "Reply": case "Event":
					return ConversationEntry(h, e, {
						bots, entries, now: h.props.now,
						retry: (text) => BotScreenMessage.Sent({ text, mentions: [] }),
						openReport: (_, report) => BotScreenMessage.PressedOpen({ route: BotsRoute.Report({ params: { bot: h.props.bot, report } }) }),
					}) ?? h.view.key(e.id)
				case "Question": {
					const refused = model.refused[e.id]
					return h.view.key(e.id).children(Ask(h, {
						key: e.id,
						props: {
							...questionProps(e, bots.find((b) => b.id === e.from)),
							can: ["answer"],
							outcome: model.answering.includes(e.id) ? { _tag: "Pending", request: e.id } : refused === undefined ? null : { _tag: "Refused", request: e.id, reason: refused },
						},
						onEmit: only({ RequestedAnswer: ({ value }) => BotScreenMessage.PressedChoice({ entry: e.id, choice: value }) }),
					}))
				}
				case "Action": {
					const refused = model.refused[e.id]
					return h.view.key(e.id).children(Approval(h, {
						key: e.id,
						props: {
							id: e.id, title: e.title, fields: cardFields(e), digest: e.id, choices: e.choices,
							...(e.warnings === undefined ? {} : { warnings: e.warnings }),
							...expiresProp(e, h.props.now),
							actor: { id: e.from, name: nameOf(e.from), kind: "agent" },
							...(e.tool === undefined ? {} : { tool: e.tool }),
							can: ["answer"], state: e.state, timeZone,
							outcome: model.answering.includes(e.id) ? { _tag: "Pending", request: e.id } : refused === undefined ? null : { _tag: "Refused", request: e.id, reason: refused },
						},
						onEmit: only({ RequestedPick: ({ choice }) => BotScreenMessage.PressedChoice({ entry: e.id, choice }) }),
					}),
					// after an approval: let the same action run on its own next time
					e.rule === "offer" && h.view.style(s.rule).children(Button(h, {
						label: "Always allow next time", size: "sm", emphasis: "ghost", busy: model.answering.includes(e.id),
						onPress: BotScreenMessage.PressedChoice({ entry: e.id, choice: SAVE_RULE }),
					})),
					e.rule === "saved" && h.text.style(s.ruleNote).prop("role", "status").children("Saved to your Auto Review rules."),
					)
				}
			}
		}

		// thousands of messages draw a page at a time; older ones are drawn above as the reader nears the top
		const from = newestFrom(session.entries.length, olderPages(model, h.props.bot))
		const entries = from === 0 ? session.entries : session.entries.slice(from)
		const screen = session.screen
		const name = bot?.name ?? "The bot"
		// while you drive, the screen stays until you hand it back
		const showScreen = model.watching || screen.control === "person"
		const computer = h.scroll.key("computer").style(s.computer).contentContainerStyle(s.computerContent).children(
			screen.control !== "person" && h.view.style(s.back).children(Button(h, { label: "Conversation", size: "sm", emphasis: "ghost", icon: Icon(h, "back", { size: 14, color: t.color.muted }), onPress: BotScreenMessage.PressedScreen({ open: false }) })),
			ComputerView(h, {
				key: `screen-${h.props.bot}`,
				props: {
					id: h.props.bot, label: `${name}'s computer`,
					source: { _tag: "Image", src: screenImage(screen) }, state: screen.state, control: screen.control,
					...(screen.url === undefined ? {} : { url: screen.url }),
					...(screen.control === "person" ? { controlNote: quietNote(name) } : screen.note === undefined || screen.control !== "offered" ? {} : { controlNote: screen.note }),
					can: ["take", "return"], timeZone, aspect: "16/10", outcome: model.control,
				},
				onEmit: only({
					RequestedTakeControl: () => BotScreenMessage.RequestedControl({ who: "person" }),
					RequestedReturnControl: () => BotScreenMessage.RequestedControl({ who: "agent" }),
					UsedScreen: () => BotScreenMessage.UsedScreen(),
				}),
			}),
		)
		// the composer rises above the keyboard, so what's typed stays in sight
		return KeyboardAvoidingView(h, {
			props: { behavior: "padding" },
			view: (avoiding) => avoiding.root(h.view.style(s.screen).prop("testID", `bot-${h.props.bot}`)).children(
				// a cut item at the edge fades out, so the row reads as more to scroll
				h.view.style(s.toolsBar).children(h.scroll.horizontal(true).style(s.toolsRow).contentContainerStyle(s.tools).prop("showsHorizontalScrollIndicator", false).prop("fadingEdgeLength", fadingEdges(false)).prop("role", "toolbar").prop("accessibilityLabel", `About ${name}`).children(
					Button(h, { label: "Memory", size: "sm", emphasis: "ghost", icon: Icon(h, "brain", { size: 14, color: t.color.muted }), onPress: BotScreenMessage.PressedOpen({ route: BotsRoute.Memory({ params: { bot: h.props.bot } }) }) }),
					Button(h, { label: "Skills", size: "sm", emphasis: "ghost", icon: Icon(h, "spark", { size: 14, color: t.color.muted }), onPress: BotScreenMessage.PressedOpen({ route: BotsRoute.Skills({ params: { bot: h.props.bot } }) }) }),
					Button(h, { label: "Team", size: "sm", emphasis: "ghost", icon: Icon(h, "people", { size: 14, color: t.color.muted }), onPress: BotScreenMessage.PressedOpen({ route: BotsRoute.Team({ params: { bot: h.props.bot } }) }) }),
					Button(h, { label: "Secrets", size: "sm", emphasis: "ghost", icon: Icon(h, "key", { size: 14, color: t.color.muted }), onPress: BotScreenMessage.PressedOpen({ route: BotsRoute.Secrets({ params: { bot: h.props.bot } }) }) }),
					Button(h, { label: "Settings", size: "sm", emphasis: "ghost", icon: Icon(h, "settings", { size: 14, color: t.color.muted }), onPress: BotScreenMessage.PressedOpen({ route: BotsRoute.Settings({ params: { bot: h.props.bot } }) }) }),
					Button(h, { label: "Channels", size: "sm", emphasis: "ghost", icon: Icon(h, "chat", { size: 14, color: t.color.muted }), onPress: BotScreenMessage.PressedOpen({ route: BotsRoute.Channels({ params: { bot: h.props.bot }, search: {} }) }) }),
					!showScreen && Button(h, { label: "Screen", size: "sm", emphasis: "ghost", icon: Icon(h, "monitor", { size: 14, color: t.color.muted }), onPress: BotScreenMessage.PressedScreen({ open: true }) }),
				), EdgeFade(h, { os: t.os, color: t.color.panel })),
				!showScreen && screen.control === "offered" && h.view.style(s.asks).prop("role", "alert").children(
					h.text.style(s.asksText).children(screen.note ?? `${name} needs you on its computer.`),
					Button(h, { label: "Take over", size: "sm", tone: "primary", onPress: BotScreenMessage.RequestedControl({ who: "person" }) }),
				),
				showScreen ? computer : entries.length === 0
					? h.view.style(s.list).children(EmptyState(h, { title: `Say hello to ${bot?.name ?? "this bot"}`, hint: bot?.role ?? "Ask it anything it can do.", headingLevel: 2 }))
					: VirtualList(h, {
						// keys keep the reader's place as a page lands above; the space held there keeps the scroll going meanwhile
						props: { keys: entries.map((e) => e.id), itemSize: 96, initialCount: 30, overscan: 8, followEnd: true, scrollTo: { target: { _tag: "End" } }, reserveStart: from === 0 ? 0 : 96 * NEAR_START },
						onEmit: { Scrolled: ({ first, scrolling }) => BotScreenMessage.ScrolledConversation({ first, scrolling }) },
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
							// "/" runs one of its skills; "@" brings in another bot or names one of its apps, as on the web
							commands: skillCommands(AsyncResult.getOrElse(h.queries.skills, () => [])),
							mentionables: [...bots.filter((b) => b.id !== h.props.bot).map((b) => ({ id: b.id, name: b.name, kind: "agent" as const })), ...(bot === undefined ? [] : appMentions(bot))],
						},
						slots: {
							tools: bot === undefined ? h.view.key("no-model") : Menu(h, {
								key: "turn-model",
								// the sheet's title names the list, so its group needs no label of its own
								props: (({ label, entries }) => ({ label, entries: entries.map(({ label: _, ...radio }) => radio), title: "Model for this message", emphasis: "ghost" as const, size: "sm" as const }))(turnModelMenu(bot, model.turnModel ?? "")),
								onEmit: only({ RequestedPickRadio: ({ value }) => BotScreenMessage.PickedTurnModel({ model: turnModelOf(bot, value) }) }),
							}),
						},
						onEmit: only({
							RequestedSend: ({ text }) => BotScreenMessage.Sent({ text, mentions: mentionedIn(text, bots) }),
							RequestedStop: () => BotScreenMessage.PressedStop(),
						}),
					}),
				),
			),
		})
	},
})
