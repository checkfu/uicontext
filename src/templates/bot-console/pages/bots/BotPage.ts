import { Command, Component, Mount, Router, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent_ from "../../../../agent/Agent.ts"
import { accepted, Outcome, pending, pendingOf, refusalOf, refused } from "../../../../domain/Outcome.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { Composer } from "../../../../Composer.ts"
import { ComputerView } from "../../../../Computer.ts"
import { ConversationViewport } from "../../../../ConversationViewport.ts"
import { PersonaAvatar } from "../../../../Persona.ts"
import { RoutineEditor } from "../../../../RoutineEditor.ts"
import { scheduleSentence } from "../../../../ScheduledTasks.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Sheet } from "../../../../Sheet.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, tracking, weight } from "../../../../tokens.stylex.ts"
import { FrameIcon } from "../../../../AppFrame.ts"
import { TrackWidth } from "../../../shared/width.ts"
import { Conversation, CONVERSATION_PAGE, drawnFrom, entryDomId } from "../../components/Conversation.ts"
import { MemoryPanel } from "../../components/MemoryPanel.ts"
import { ProfilePanel } from "../../components/Profile.ts"
import { ReportBody } from "../../components/Report.ts"
import { SkillsPanel } from "../../components/SkillsPanel.ts"
import { TeamPanel } from "../../components/TeamPanel.ts"
import { SecretsPanel } from "../../components/SecretsPanel.ts"
import { ChannelsPanel } from "../../components/ChannelsPanel.ts"
import { RoutineWebhook } from "../../components/RoutineWebhook.ts"
import { RoutineAppEvents } from "../../components/RoutineAppEvents.ts"
import { appMentions, Bot, type BotRefused, type Entry, mentionedIn, skillCommands, possessive, quietNote, Report, Routine, SentFile, timeZone, waitsOnPerson } from "../../domain/Bot.ts"
import { primaryChoice } from "../../../../domain/Approval.ts"
import { screenImage } from "../../domain/screen.ts"
import { WatchSession } from "../../queries/WatchSession.ts"
import { ListSkills } from "../../queries/ListSkills.ts"
import { KeepControl } from "../../queries/KeepControl.ts"
import { botHref, BotsRoute, channelsHref, directoryHref, Panel, reportHref } from "../../routes.ts"
import { Bots, BotsLive } from "../../services/Bots.ts"
import { only } from "../../../../Emit.ts"
import { Menu } from "../../../../Menu.ts"
import { turnModelMenu, turnModelOf } from "../../settings.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { ChangeRoutine, MarkReportRead } from "../../writes.ts"

// `/bots/:bot` and its panel routes: a conversation with one bot, like messaging a coworker, and
// beside it the bot's profile: what it does, its routines, tools, connections, computer and recent
// runs, with Pause and Delete. A routine, its memory or skills open in the panel with their own URL,
// and a report opens over the conversation. Follow up on a report and your next message quotes it.
// Taking over the bot's screen fills the conversation's place until you hand it back. On a narrow
// frame the panel is a sheet.

export const BotPageMessage = UiSchema.TaggedEnum({
	SentComposer: { text: Schema.String, mentions: Schema.Array(Schema.String), request: Schema.optional(Schema.String), files: Schema.Array(SentFile) },
	/** an agent's shortcut to the composer */
	RequestedSend: { text: Schema.String },
	RequestedStopComposer: {},
	/** ⌘↵ in an empty composer: Yes to the one card waiting, if there's only one */
	ConfirmedFromComposer: {},
	SucceededSendMessage: { request: Schema.String },
	/** the model for the next message alone, from the composer; "" is the bot's own */
	PickedTurnModel: { model: Schema.String },
	FailedSendMessage: { request: Schema.String, reason: Schema.String },
	SawUnread: {},
	/** the reader scrolled to the top of what's drawn: draw a page of older messages */
	ReachedStartConversation: {},
	SawReport: { report: Schema.String },
	ChangedWidth: { wide: Schema.Boolean },
	ClickedSide: {},
	ClickedClosePanel: {},
	RequestedCloseSheet: {},
	RequestedCloseReport: {},
	ClickedFollowUp: { report: Schema.String },
	ClickedCancelFollowUp: {},
	ClickedOpenScreen: {},
	ClickedCloseScreen: {},
	ClickedTakeOver: {},
	ClickedHandBack: {},
	UsedScreen: {},
	CompletedChangeControl: { request: Schema.String },
	FailedChangeControl: { request: Schema.String, reason: Schema.String },
	PickedCard: { entry: Schema.String, choice: Schema.String },
	SucceededAnswer: { entry: Schema.String },
	FailedAnswer: { entry: Schema.String, reason: Schema.String },
	ClickedNewRoutine: {},
	SucceededCreateRoutine: { routine: Schema.String },
	RequestedSaveRoutine: { routine: Schema.String, name: Schema.String, instruction: Schema.String, schedules: Schema.Array(Schema.String) },
	RequestedActiveRoutine: { routine: Schema.String, active: Schema.Boolean },
	RequestedRunRoutine: { routine: Schema.String },
	RequestedDeleteRoutine: { routine: Schema.String },
	SucceededChangeRoutine: { request: Schema.String },
	FailedChangeRoutine: { request: Schema.String, reason: Schema.String },
	ClickedPause: {},
	ClickedResume: {},
	ClickedDelete: {},
	ClickedCancelDelete: {},
	ClickedConfirmDelete: {},
	SucceededChangeBot: { request: Schema.String },
	FailedChangeBot: { request: Schema.String, reason: Schema.String },
})
type BotPageMessage = typeof BotPageMessage.Type

export class SendMessage extends Command.Service<SendMessage>()("bot-console/SendMessage", {
	args: { bot: Schema.String, text: Schema.String, mentions: Schema.Array(Schema.String), about: Schema.optional(Schema.String), files: Schema.optional(Schema.Array(SentFile)), model: Schema.optional(Schema.String), request: Schema.String },
	success: BotPageMessage,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, text, mentions, about, files, model, request }) =>
		bots.send(bot, text, mentions, about, files, model).pipe(Effect.match({
			onSuccess: () => BotPageMessage.SucceededSendMessage({ request }),
			onFailure: (error) => BotPageMessage.FailedSendMessage({ request, reason: error._tag === "BotRefused" ? error.reason : "This bot no longer exists." }),
		}))))
}

export class StopBot extends Command.Service<StopBot>()("bot-console/StopBot", { args: { bot: Schema.String } }) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.stop(bot)))
}

export class MarkRead extends Command.Service<MarkRead>()("bot-console/MarkRead", { args: { bot: Schema.String } }) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.markRead(bot)))
}

export class ChangeControl extends Command.Service<ChangeControl>()("bot-console/ChangeControl", {
	args: { bot: Schema.String, who: Schema.Literals(["person", "agent"]), request: Schema.String },
	success: BotPageMessage,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, who, request }) =>
		bots.control(bot, who).pipe(Effect.match({
			onSuccess: () => BotPageMessage.CompletedChangeControl({ request }),
			onFailure: (error) => BotPageMessage.FailedChangeControl({ request, reason: error._tag === "BotRefused" ? error.reason : "This bot no longer exists." }),
		}))))
}

export class AnswerCard extends Command.Service<AnswerCard>()("bot-console/AnswerCard", {
	args: { bot: Schema.String, entry: Schema.String, choice: Schema.String },
	success: BotPageMessage,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, entry, choice }) =>
		bots.answer(bot, entry, choice).pipe(Effect.match({
			onSuccess: () => BotPageMessage.SucceededAnswer({ entry }),
			onFailure: ({ reason }) => BotPageMessage.FailedAnswer({ entry, reason }),
		}))))
}

export class CreateRoutine extends Command.Service<CreateRoutine>()("bot-console/CreateRoutine", {
	args: { bot: Schema.String },
	success: BotPageMessage,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) =>
		bots.createRoutine(bot).pipe(Effect.match({
			onSuccess: (routine) => BotPageMessage.SucceededCreateRoutine({ routine }),
			onFailure: ({ reason }) => BotPageMessage.FailedChangeRoutine({ request: "new", reason }),
		}))))
}


export class ChangeBot extends Command.Service<ChangeBot>()("bot-console/ChangeBot", {
	args: { bot: Schema.String, change: Schema.Literals(["pause", "resume"]), request: Schema.String },
	success: BotPageMessage,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, change, request }) =>
		bots.setPaused(bot, change === "pause").pipe(Effect.match({
			onSuccess: () => BotPageMessage.SucceededChangeBot({ request }),
			onFailure: ({ reason }) => BotPageMessage.FailedChangeBot({ request, reason }),
		}))))
}

const phone = "@container bot (max-width: 639px)"
const fine = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	root: { containerName: "bot", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%" },
	split: { display: "flex", flexGrow: 1, minHeight: 0 },
	main: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.lg, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	who: { display: "flex", alignItems: "center", gap: space.md, flexGrow: 1, minWidth: 0, padding: 0, paddingInlineEnd: space.sm, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer", borderRadius: corner.control,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	names: { display: "flex", flexDirection: "column", minWidth: 0 },
	name: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, letterSpacing: tracking.title, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// the live caption under the name: its role, or what it's doing right now
	caption: { color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	captionLive: { color: color.info },
	iconButton: {
		position: "relative", display: "grid", placeItems: "center", flexShrink: 0,
		width: density.control, height: density.control,
		padding: 0, borderWidth: 0, borderRadius: corner.control, backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		color: { default: color.muted, [fine]: { default: color.muted, ":hover": color.fg } }, cursor: "pointer", textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transitionProperty: "background-color, color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	lit: { color: color.info },
	pressed: { backgroundColor: color.selected, color: color.fg },
	liveDot: { position: "absolute", top: 6, insetInlineEnd: 6, width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.info },
	thread: { display: "grid", flexGrow: 1, minHeight: 0 },
	composer: { flexShrink: 0, display: "flex", flexDirection: "column", gap: space.sm, width: "100%", maxWidth: 760, marginInline: "auto", boxSizing: "border-box",
		paddingInline: { default: space.xl, [phone]: space.md }, paddingBottom: space.lg, paddingTop: space.xs },
	about: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, paddingBlock: space.xs, paddingInlineStart: space.md, paddingInlineEnd: space.xs,
		borderRadius: corner.control, backgroundColor: color.raised, color: color.muted, fontSize: font.sm },
	aboutText: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	aboutTitle: { color: color.fg, fontWeight: weight.medium },
	paused: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap", padding: space.md, borderRadius: corner.card, backgroundColor: color.raised, color: color.muted, fontSize: font.sm },
	pausedText: { flexGrow: 1, minWidth: "12rem" },
	resume: { minHeight: { default: 32, "@media (pointer: coarse)": density.control }, paddingInline: space.lg, borderWidth: 0, borderRadius: corner.pill, backgroundColor: color.fg, color: color.panel,
		fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, cursor: "pointer", outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "transform", transitionDuration: motion.fast, transform: { default: "none", ":active": `scale(${motion.press})` } },
	hello: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: space.md, height: "100%", padding: space.xl, textAlign: "center" },
	helloTitle: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, color: color.fg },
	helloHint: { margin: 0, maxWidth: "36ch", color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	screen: { display: "flex", flexDirection: "column", gap: space.md, flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: { default: space.xl, [phone]: space.md } },
	screenBar: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	textButton: { display: "inline-flex", alignItems: "center", gap: space.xs, height: density.control, paddingInline: space.sm, marginInlineStart: `calc(-1 * ${space.sm})`, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } }, color: color.muted, fontFamily: "inherit", fontSize: font.sm, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	panel: { display: "flex", flexDirection: "column", flexShrink: 0, width: 360, minHeight: 0,
		borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line, backgroundColor: color.panel },
	panelHead: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0, minHeight: density.header, paddingInline: space.sm,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	panelTitle: { flexGrow: 1, margin: 0, paddingInline: space.sm, fontSize: font.sm, fontWeight: weight.semibold, textAlign: "center" },
	panelBody: { display: "flex", flexDirection: "column", gap: space.xl, flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.lg },
	routine: { display: "flex", flexDirection: "column", gap: space.lg },
	none: { margin: 0, paddingInline: space.sm, color: color.faint, fontSize: font.sm, lineHeight: leading.body },
	sheet: { maxHeight: "88dvh" },
	sheetBody: { display: "flex", flexDirection: "column", gap: space.xl },
	report: { paddingBlock: space.md },
	spacer: { width: 32, flexShrink: 0 },
	loading: { padding: space.xl },
})

const BotPageProps = Schema.Struct({
	bot: Bot,
	bots: Schema.Array(Bot),
	routines: Schema.Array(Routine),
	reports: Schema.Array(Report),
	now: Schema.String,
	panel: Panel,
	/** the report open over the conversation */
	report: Schema.optional(Schema.String),
	sidebarId: Schema.String,
	/** why deleting or leaving it was just refused, said where a change's refusal shows */
	removeRefused: Schema.optional(Schema.String),
})
type BotPageProps = typeof BotPageProps.Type

const BotPageModel = Schema.Struct({
	/** wide enough for the panel beside the conversation; narrower, it's a sheet */
	wide: Schema.Boolean,
	panelOpen: Schema.Boolean,
	sheetOpen: Schema.Boolean,
	/** the full screen in the conversation's place */
	screenOpen: Schema.Boolean,
	/** the report the next message follows up on */
	about: Schema.NullOr(Schema.String),
	confirmingDelete: Schema.Boolean,
	send: Schema.NullOr(Outcome),
	control: Schema.NullOr(Outcome),
	answers: Schema.Record(Schema.String, Outcome),
	routine: Schema.NullOr(Outcome),
	change: Schema.NullOr(Outcome),
	seq: Schema.Number,
	/** the model picked in the composer for the message being written; "" (or none) runs it on the bot's own */
	turnModel: Schema.optional(Schema.String),
	/** pages of older messages drawn above the newest, for the bot they were drawn for */
	older: Schema.optional(Schema.Struct({ bot: Schema.String, pages: Schema.Number })),
})
type BotPageModel = typeof BotPageModel.Type

const PageAgent = Agent_.contract({
	component: "BotPage",
	message: BotPageMessage,
	id: (props: BotPageProps) => `bot-console-bot:${props.bot.id}`,
	label: (_model: BotPageModel, props: BotPageProps) => `Conversation with ${props.bot.name}`,
	snapshot: {
		schema: Schema.Struct({ bot: Schema.String, role: Schema.String, status: Schema.String, paused: Schema.Boolean, panel: Schema.String, report: Schema.NullOr(Schema.String) }),
		from: (_model, props) => ({ bot: props.bot.name, role: props.bot.role, status: props.bot.status, paused: props.bot.paused, panel: props.panel._tag, report: props.report ?? null }),
	},
	actions: {
		RequestedSend: { description: "Send the bot a message, as the person would from the composer. Name another bot with @Name to hand it work." },
		ClickedFollowUp: { description: "Follow up on a report by its id: the next message quotes it" },
		RequestedRunRoutine: { description: "Run one of this bot's routines now, by its id" },
		ClickedPause: { description: "Pause the bot: its routines stop and it takes no messages", consequential: true },
		ClickedResume: { description: "Resume a paused bot" },
		ClickedTakeOver: { description: "Take over the bot's screen", consequential: true },
		ClickedHandBack: { description: "Hand the screen back to the bot" },
		ClickedNewRoutine: { description: "Start a new routine for this bot and open it in the panel" },
	},
})

const push = (route: BotsRoute) => Router.push(BotsRoute, route).pipe(Command.asNoop)
type Step = { readonly model: BotPageModel; readonly props: BotPageProps }

const send = ($: Step, text: string, mentions: ReadonlyArray<string>, request?: string, files: ReadonlyArray<SentFile> = []) => {
	const id = request ?? `send-${$.model.seq + 1}`
	return {
		id,
		run: SendMessage.make({ bot: $.props.bot.id, text, mentions: [...mentions], request: id, ...($.model.about === null ? {} : { about: $.model.about }), ...(files.length === 0 ? {} : { files: [...files] }), ...(($.model.turnModel ?? "") === "" ? {} : { model: $.model.turnModel }) }),
	}
}
const botRoute = (bot: string) => BotsRoute.Bot({ params: { bot } })

const olderPages = (model: BotPageModel, bot: string) => (model.older?.bot === bot ? model.older.pages : 0)

/** Opens an unread conversation at what's new: its first unread report, or else what came in since the person last wrote. */
const firstUnread = (unread: boolean, entries: ReadonlyArray<Entry>, reports: ReadonlyArray<Report>) => {
	if (!unread) return {}
	const fresh = new Set(reports.filter((r) => !r.read).map((r) => r.id))
	const first = entries.find((e) => e._tag === "Reply" && e.report !== undefined && fresh.has(e.report))
		?? entries[entries.findLastIndex((e) => e._tag === "Person") + 1]
	return first === undefined ? {} : { unread: entryDomId(first.id), unreadLabel: "Jump to what's new" }
}

/** A routine change's answer, as the page's message for the request that made it. */
const routineAnswer = (request: string) => Command.match({
	onSuccess: () => BotPageMessage.SucceededChangeRoutine({ request }),
	onFailure: ({ reason }: BotRefused) => BotPageMessage.FailedChangeRoutine({ request, reason }),
})

/** What the page asks of the app: delete the bot, or leave a coworker's. */
export const BotPageEvents = UiSchema.TaggedEnum({
	Removing: { bot: Schema.String, leave: Schema.Boolean },
})

export const BotPageNoDeps = Html.component({
	name: "BotPage",
	props: BotPageProps,
	model: BotPageModel,
	message: BotPageMessage,
	events: BotPageEvents,
	reads: { locale: localeSource },
	queries: {
		session: { query: WatchSession, args: ({ props }) => ({ bot: props.bot.id }) },
		skills: { query: ListSkills, args: ({ props }) => ({ bot: props.bot.id }) },
	},
	restore: (model) => ({ ...model, send: null, control: null, answers: {}, routine: null, change: null, sheetOpen: false, confirmingDelete: false }),
}).make({
	init: ($) => ({
		wide: true, panelOpen: true, sheetOpen: false, screenOpen: false, about: null, confirmingDelete: false,
		send: null, control: null, answers: {}, routine: null, change: $.props.removeRefused === undefined ? null : refused("delete", $.props.removeRefused), seq: 0,
	}),
	subscriptions: ($) => [
		PageAgent($),
		// reading the conversation reads its news: when the bot reports while it's open, it's read
		// once it shows, so the conversation opens on what's new first
		$.props.bot.unread && AsyncResult.isSuccess($.queries.session) && Subscription.make("bot-console-seen", $.props.bot.id, () => Stream.make(BotPageMessage.SawUnread())),
		$.props.report !== undefined && $.props.reports.some((r) => r.id === $.props.report && !r.read)
		&& Subscription.make("bot-console-report-seen", $.props.report, (report) => Stream.make(BotPageMessage.SawReport({ report }))),
	],
	update: {
		SentComposer: ($, { text, mentions, request, files }) => {
			const { id, run } = send($, text, mentions, request, files)
			// the picked model was for this message alone
			return $.evolve({ send: pending(id), seq: (n) => n + 1, screenOpen: false, about: null, turnModel: "" }).run(run)
		},
		RequestedSend: ($, { text }) => {
			const { id, run } = send($, text, mentionedIn(text, $.props.bots.filter((b) => b.id !== $.props.bot.id)))
			return $.evolve({ send: pending(id), seq: (n) => n + 1, about: null, turnModel: "" }).run(run)
		},
		SucceededSendMessage: ($, { request }) => $.evolve({ send: accepted(request) }),
		PickedTurnModel: ($, { model }) => $.evolve({ turnModel: model }),
		FailedSendMessage: ($, { request, reason }) => $.evolve({ send: refused(request, reason) }),
		RequestedStopComposer: ($) => $.run(StopBot.make({ bot: $.props.bot.id })),
		SawUnread: ($) => $.run(MarkRead.make({ bot: $.props.bot.id })),
		ReachedStartConversation: ($) => {
			const pages = olderPages($.model, $.props.bot.id)
			const count = AsyncResult.isSuccess($.queries.session) ? $.queries.session.value.entries.length : 0
			return (pages + 1) * CONVERSATION_PAGE >= count ? $.model : $.evolve({ older: { bot: $.props.bot.id, pages: pages + 1 } })
		},
		SawReport: ($, { report }) => $.run(MarkReportRead.make({ report })),
		ChangedWidth: ($, { wide }) => $.evolve({ wide, sheetOpen: false }),
		ClickedSide: ($) => ($.model.wide ? $.evolve({ panelOpen: (open) => !open }) : $.evolve({ sheetOpen: true })),
		ClickedClosePanel: ($) => {
			const step = $.evolve({ panelOpen: false })
			return $.props.panel._tag === "Profile" ? step : step.run(push(botRoute($.props.bot.id)))
		},
		RequestedCloseSheet: ($) => {
			const step = $.evolve({ sheetOpen: false })
			// a panel route on a phone is the sheet: closing it goes back to the conversation
			return $.props.panel._tag === "Profile" ? step : step.run(push(botRoute($.props.bot.id)))
		},
		RequestedCloseReport: ($) => $.run(push(botRoute($.props.bot.id))),
		ClickedFollowUp: ($, { report }) => {
			const step = $.evolve({ about: report, screenOpen: false, sheetOpen: false })
			return $.props.report === undefined ? step : step.run(push(botRoute($.props.bot.id)))
		},
		ClickedCancelFollowUp: ($) => $.evolve({ about: null }),
		ClickedOpenScreen: ($) => $.evolve({ screenOpen: true, sheetOpen: false }),
		ClickedCloseScreen: ($) => $.evolve({ screenOpen: false }),
		ClickedTakeOver: ($) => pendingOf($.model.control) !== null ? $.model
			: $.evolve({ screenOpen: true, sheetOpen: false, control: pending("take") })
				.run(ChangeControl.make({ bot: $.props.bot.id, who: "person", request: "take" })),
		ClickedHandBack: ($) => pendingOf($.model.control) !== null ? $.model
			: $.evolve({ screenOpen: false, control: pending("return") })
				.run(ChangeControl.make({ bot: $.props.bot.id, who: "agent", request: "return" })),
		UsedScreen: ($) => $.run(KeepControl.make({ bot: $.props.bot.id }).pipe(Command.asNoop)),
		CompletedChangeControl: ($, { request }) => $.evolve({ control: accepted(request) }),
		FailedChangeControl: ($, { request, reason }) => $.evolve({ control: refused(request, reason) }),
		ConfirmedFromComposer: ($) => {
			const entries = AsyncResult.isSuccess($.queries.session) ? $.queries.session.value.entries : []
			const waiting = entries.filter(waitsOnPerson)
			const only = waiting.length === 1 && waiting[0]!._tag === "Action" ? waiting[0]! : undefined
			const choice = only?._tag === "Action" ? primaryChoice(only.choices) : undefined
			if (only === undefined || choice === undefined || $.model.answers[only.id]?._tag === "Pending") return $.model
			return $.evolve({ answers: (all) => ({ ...all, [only.id]: pending(only.id) }) }).run(AnswerCard.make({ bot: $.props.bot.id, entry: only.id, choice: choice.id }))
		},
		PickedCard: ($, { entry, choice }) => $.evolve({ answers: (all) => ({ ...all, [entry]: pending(entry) }) })
			.run(AnswerCard.make({ bot: $.props.bot.id, entry, choice })),
		SucceededAnswer: ($, { entry }) => $.evolve({ answers: (all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== entry)) }),
		FailedAnswer: ($, { entry, reason }) => $.evolve({ answers: (all) => ({ ...all, [entry]: refused(entry, reason) }) }),
		ClickedNewRoutine: ($) => $.run(CreateRoutine.make({ bot: $.props.bot.id })),
		SucceededCreateRoutine: ($, { routine }) => $.evolve({ panelOpen: true }).run(push(BotsRoute.Routine({ params: { bot: $.props.bot.id, routine } }))),
		RequestedSaveRoutine: ($, { routine, name, instruction, schedules }) => $.evolve({ routine: pending("save") })
			.run(ChangeRoutine.make({ routine, change: { _tag: "Save", name, instruction, schedules } }).pipe(routineAnswer("save"))),
		RequestedActiveRoutine: ($, { routine, active }) => $.evolve({ routine: pending("active") })
			.run(ChangeRoutine.make({ routine, change: { _tag: "Active", active } }).pipe(routineAnswer("active"))),
		RequestedRunRoutine: ($, { routine }) => $.evolve({ routine: pending("test") })
			.run(ChangeRoutine.make({ routine, change: { _tag: "Run" } }).pipe(routineAnswer("test"))),
		RequestedDeleteRoutine: ($, { routine }) => $.evolve({ routine: pending("delete") })
			.run(ChangeRoutine.make({ routine, change: { _tag: "Delete" } }).pipe(routineAnswer("delete"))),
		SucceededChangeRoutine: ($, { request }) => {
			// a deleted routine's panel goes; on a phone, a run closes the sheet to show the conversation it reports in
			const leave = request === "delete" || (request === "test" && !$.model.wide)
			const step = $.evolve({ routine: accepted(request), sheetOpen: (open) => open && !leave })
			return leave ? step.run(push(botRoute($.props.bot.id))) : step
		},
		FailedChangeRoutine: ($, { request, reason }) => $.evolve({ routine: refused(request, reason) }),
		ClickedPause: ($) => $.evolve({ change: pending("pause") }).run(ChangeBot.make({ bot: $.props.bot.id, change: "pause", request: "pause" })),
		ClickedResume: ($) => $.evolve({ change: pending("resume") }).run(ChangeBot.make({ bot: $.props.bot.id, change: "resume", request: "resume" })),
		ClickedDelete: ($) => $.evolve({ confirmingDelete: true }),
		ClickedCancelDelete: ($) => $.evolve({ confirmingDelete: false }),
		// the app removes it and moves on, since this page goes with the bot
		ClickedConfirmDelete: ($) => $.evolve({ confirmingDelete: false }).emit(BotPageEvents.Removing({ bot: $.props.bot.id, leave: $.props.bot.owner !== undefined })),
		SucceededChangeBot: ($, { request }) => {
			const step = $.evolve({ change: accepted(request), confirmingDelete: false })
			return request === "delete" ? step.run(push(BotsRoute.Directory())) : step
		},
		FailedChangeBot: ($, { request, reason }) => $.evolve({ change: refused(request, reason) }),
	},
	view: (h, model) => {
		const { bot, bots, now, panel } = h.props
		const sessionResult = h.queries.session
		const session = AsyncResult.isSuccess(sessionResult) ? sessionResult.value : undefined
		const routines = h.props.routines.filter((r) => r.bot === bot.id)
		const reports = h.props.reports
		const screen = session?.screen
		const running = session?.running === true
		const live = screen !== undefined && (screen.state === "live" || screen.control !== "agent")
		const others = bots.filter((b) => b.id !== bot.id)
		const showPanel = model.wide && (model.panelOpen || panel._tag !== "Profile")
		const sheetOpen = !model.wide && (model.sheetOpen || panel._tag !== "Profile")
		const icon = (name: Parameters<typeof FrameIcon>[1]) => FrameIcon(h, name, 18)
		const report = h.props.report === undefined ? undefined : reports.find((r) => r.id === h.props.report)
		const about = model.about === null ? undefined : reports.find((r) => r.id === model.about)
		const caption = bot.paused ? "Paused" : bot.activity !== undefined ? `${bot.activity}…` : running ? "Thinking…" : bot.role

		const unread = session === undefined ? {} : firstUnread(bot.unread, session.entries, reports)
		const thread = AsyncResult.isFailure(sessionResult)
			? EmptyState(h, { headingLevel: 2, title: "This bot isn't available", hint: "It may have been deleted." })
			: session === undefined
			? h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading the conversation", shape: "rows", count: 4 }))
			: session.entries.length === 0
			? h.div.attrs(sx(styles.hello)).children(
				PersonaAvatar(h, { persona: bot.persona, size: "xl", state: "idle" }),
				h.h2.attrs(sx(styles.helloTitle)).children(bot.name),
				h.p.attrs(sx(styles.helloHint)).children(`Give ${bot.name} a job in your first message. It works on its own computer and reports back here.`),
			)
			: ConversationViewport(h, {
				key: bot.id,
				props: { label: `Conversation with ${bot.name}`, latest: session.entries.findLast((e) => e._tag === "Person")?.id ?? "", ...unread },
				onEmit: only({ ReachedStart: () => BotPageMessage.ReachedStartConversation() }),
				slots: {
					content: Conversation(h, {
						label: `Conversation with ${bot.name}`, entries: session.entries, from: session.entries[drawnFrom(session.entries, olderPages(model, bot.id), unread.unread)]?.id, bots, reports, now, group: false,
						answer: (entry, choice) => BotPageMessage.PickedCard({ entry, choice }),
						followUp: (r) => BotPageMessage.ClickedFollowUp({ report: r }),
						outcomes: model.answers, confirmFromComposer: true,
						retry: (text) => BotPageMessage.RequestedSend({ text }),
					}),
				},
			})

		const takeover = screen !== undefined && (model.screenOpen || screen.control === "person") && h.div.attrs(sx(styles.screen)).children(
			// while you drive, the screen stays until you hand it back; watching, you can go back
			screen.control !== "person" && h.div.attrs(sx(styles.screenBar)).children(
				h.button.attrs({ type: "button", ...sx(styles.textButton) }).on("click", BotPageMessage.ClickedCloseScreen()).children(icon("back"), "Conversation"),
			),
			ComputerView(h, {
				key: `screen-${bot.id}`,
				props: {
					id: bot.id, label: `${possessive(bot.name)} computer`, agentId: `bot-console-computer:${bot.id}`,
					source: { _tag: "Image", src: screenImage(screen) }, state: screen.state, control: screen.control,
					...(screen.url === undefined ? {} : { url: screen.url }),
					...(screen.control === "person" ? { controlNote: quietNote(bot.name) } : screen.note === undefined || screen.control !== "offered" ? {} : { controlNote: screen.note }),
					can: ["take", "return"], timeZone, locale: localeOf(h, undefined) ?? "en-US", aspect: "16/10", outcome: model.control,
				},
				onEmit: only({
					RequestedTakeControl: () => BotPageMessage.ClickedTakeOver(),
					RequestedReturnControl: () => BotPageMessage.ClickedHandBack(),
					UsedScreen: () => BotPageMessage.UsedScreen(),
				}),
			}),
		)

		const routineId = panel._tag === "Routine" ? panel.routine : undefined
		const routine = routines.find((r) => r.id === routineId)
		const panelView = (where: string) => {
			switch (panel._tag) {
				case "Profile": return ProfilePanel(h, {
					where, bot, routines, reports, now, screen, running,
					confirmingDelete: model.confirmingDelete, change: model.change, routineOutcome: model.routine, control: model.control,
					on: {
						pause: BotPageMessage.ClickedPause(), resume: BotPageMessage.ClickedResume(),
						delete: BotPageMessage.ClickedDelete(), cancelDelete: BotPageMessage.ClickedCancelDelete(), confirmDelete: BotPageMessage.ClickedConfirmDelete(),
						newRoutine: BotPageMessage.ClickedNewRoutine(), runRoutine: (r) => BotPageMessage.RequestedRunRoutine({ routine: r }),
						openScreen: BotPageMessage.ClickedOpenScreen(), takeOver: BotPageMessage.ClickedTakeOver(), handBack: BotPageMessage.ClickedHandBack(),
					},
				})
				case "Memory": return MemoryPanel(h, { key: `${where}-${bot.id}`, props: { bot } })
				case "Skills": return SkillsPanel(h, { key: `${where}-${bot.id}`, props: { bot } })
				case "Team": return TeamPanel(h, { key: `${where}-${bot.id}`, props: { bot } })
				case "Secrets": return SecretsPanel(h, { key: `${where}-${bot.id}`, props: { bot } })
				case "Channels": return ChannelsPanel(h, { key: `${where}-${bot.id}`, props: { bot, ...(panel.thread === undefined ? {} : { thread: panel.thread, back: where === "sheet" }) } })
				case "Routine": return routine === undefined
					? h.p.attrs(sx(styles.none)).children("This routine was deleted.")
					: h.div.attrs(sx(styles.routine)).children(RoutineEditor(h, {
						key: `${where}-${routine.id}`,
						props: {
							id: routine.id, name: routine.name, instruction: routine.instruction, schedules: routine.schedules.map((s) => scheduleSentence(s)), active: routine.active,
							runs: routine.runs.map((run) => ({ id: run.id, at: run.at, status: run.status, ...((run.reason ?? run.startedBy) === undefined ? {} : { reason: (run.reason ?? run.startedBy)! }), ...(run.report === undefined ? {} : { href: reportHref(bot.id, run.report) }) })),
							now, timeZone, locale: localeOf(h, undefined) ?? "en-US", can: bot.locked === undefined ? ["edit", "toggle", "test", "delete"] : ["test"], outcome: model.routine, agentId: `bot-console-routine:${routine.id}`,
						},
						onEmit: {
							RequestedSave: ({ name, instruction, schedules }) => BotPageMessage.RequestedSaveRoutine({ routine: routine.id, name, instruction, schedules }),
							RequestedActive: ({ active }) => BotPageMessage.RequestedActiveRoutine({ routine: routine.id, active }),
							RequestedTestRun: () => BotPageMessage.RequestedRunRoutine({ routine: routine.id }),
							RequestedDelete: () => BotPageMessage.RequestedDeleteRoutine({ routine: routine.id }),
						},
					}), RoutineWebhook(h, { key: `${where}-webhook-${routine.id}`, props: { routine } }), RoutineAppEvents(h, { key: `${where}-events-${routine.id}`, props: { routine } }))
			}
		}
		const panelTitle = panel._tag === "Profile" ? "Profile" : panel._tag === "Channels" && panel.thread !== undefined ? "Thread" : panel._tag

		return h.div.attrs(sx(styles.root)).onMount(TrackWidth({ at: 880 }).pipe(Mount.map((wide) => BotPageMessage.ChangedWidth({ wide })))).children(
			h.div.attrs(sx(styles.split)).children(
				h.section.attrs({ "aria-label": bot.name, ...sx(styles.main) }).children(
					h.header.attrs(sx(styles.head)).children(
						SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
						h.button.attrs({ type: "button", "aria-label": `${bot.name}'s profile`, ...sx(styles.who) }).on("click", BotPageMessage.ClickedSide()).children(
							PersonaAvatar(h, { persona: bot.persona, size: "md", state: bot.paused ? "idle" : running ? "working" : bot.state === "waiting" ? "waiting" : "idle" }),
							h.span.attrs(sx(styles.names)).children(
								h.h1.attrs(sx(styles.name)).children(bot.name),
								h.span.attrs({ "aria-live": "polite", ...sx(styles.caption, (running || bot.activity !== undefined) && !bot.paused && styles.captionLive) }).children(caption),
							),
						),
						live && h.button.attrs({ type: "button", "aria-label": `${possessive(bot.name)} computer`, title: `${possessive(bot.name)} computer`, ...sx(styles.iconButton, styles.lit) })
							.on("click", BotPageMessage.ClickedOpenScreen()).children(icon("monitor"), h.span.attrs({ "aria-hidden": "true", ...sx(styles.liveDot) })),
						h.button.attrs({
							type: "button", "aria-label": model.wide ? (showPanel ? "Hide profile" : "Show profile") : "Profile",
							title: model.wide ? (showPanel ? "Hide profile" : "Show profile") : "Profile",
							"aria-pressed": model.wide ? `${showPanel}` : undefined,
							...sx(styles.iconButton, model.wide && showPanel && styles.pressed),
						}).on("click", BotPageMessage.ClickedSide()).children(icon("panel")),
					),
					takeover !== false ? takeover : h.div.attrs(sx(styles.thread)).children(thread),
					h.div.attrs(sx(styles.composer)).children(
						h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.paused) }).children(
							bot.paused ? [h.span.attrs(sx(styles.pausedText)).children(`${bot.name} is paused. Its routines won't run, and it won't read new messages.`),
							h.button.attrs({ type: "button", disabled: pendingOf(model.change) !== null ? "" : undefined, ...sx(styles.resume) }).on("click", BotPageMessage.ClickedResume()).children(`Resume ${bot.name}`)] : null,
						),
						about !== undefined && h.div.attrs(sx(styles.about)).children(
							FrameIcon(h, "chat", 14),
							h.span.attrs(sx(styles.aboutText)).children("Following up on ", h.span.attrs(sx(styles.aboutTitle)).children(about.title)),
							h.button.attrs({ type: "button", "aria-label": "Stop following up", title: "Stop following up", ...sx(styles.iconButton) })
								.on("click", BotPageMessage.ClickedCancelFollowUp()).children(FrameIcon(h, "close", 14)),
						),
						Composer(h, {
							key: bot.id,
							props: {
								label: `Message ${bot.name}`, placeholder: about !== undefined ? `Ask ${bot.name} about this report` : `Message ${bot.name}`, running, outcome: model.send,
								agentId: `bot-console-composer:${bot.id}`, attachments: true,
								disabledReason: bot.paused ? `${bot.name} is paused.` : null,
								// "/" runs one of its skills; "@" names another bot or one of its apps
								commands: skillCommands(AsyncResult.getOrElse(h.queries.skills, () => [])),
								mentionables: [...others.map((b) => ({ id: b.id, name: b.name, kind: "agent" as const })), ...appMentions(bot)],
							},
							slots: {
								tools: Menu(h, {
									key: "turn-model",
									props: { ...turnModelMenu(bot, model.turnModel ?? ""), emphasis: "ghost", size: "sm" },
									onEmit: only({ RequestedPickRadio: ({ value }) => BotPageMessage.PickedTurnModel({ model: turnModelOf(bot, value) }) }),
								}),
							},
							onEmit: only({
								RequestedSend: ({ text, request, mentions, files }) => BotPageMessage.SentComposer({
									text, mentions: (mentions ?? []).filter((m) => m.kind === "agent").map((m) => m.id), ...(request === undefined ? {} : { request }),
									// the sample keeps what the file is; a real app uploads it first, with `RequestedAttach`'s files
									files: (files ?? []).map(({ id, name, size, type }) => ({ id, name, size, type })),
								}),
								RequestedStop: () => BotPageMessage.RequestedStopComposer(),
								RequestedConfirm: () => BotPageMessage.ConfirmedFromComposer(),
							}),
						}),
					),
				),
				showPanel && h.aside.attrs({ "aria-label": `${possessive(bot.name)} ${panelTitle.toLowerCase()}`, ...sx(styles.panel) }).children(
					h.div.attrs(sx(styles.panelHead)).children(
						panel._tag !== "Profile"
							? panel._tag === "Channels" && panel.thread !== undefined
								? h.a.attrs({ href: channelsHref(bot.id), "aria-label": "Back to channels", title: "Back to channels", ...sx(styles.iconButton) }).children(icon("back"))
								: h.a.attrs({ href: botHref(bot.id), "aria-label": "Back to profile", title: "Back to profile", ...sx(styles.iconButton) }).children(icon("back"))
							: h.span.attrs({ "aria-hidden": "true", ...sx(styles.spacer) }),
						h.h2.attrs(sx(styles.panelTitle)).children(panelTitle),
						h.button.attrs({ type: "button", "aria-label": "Hide panel", title: "Hide panel", ...sx(styles.iconButton) })
							.on("click", BotPageMessage.ClickedClosePanel()).children(FrameIcon(h, "close", 16)),
					),
					h.div.attrs(sx(styles.panelBody)).children(panelView("panel")),
				),
			),
			Sheet(h, {
				key: "side",
				open: sheetOpen,
				side: "bottom",
				title: panel._tag === "Profile" ? bot.name : panelTitle,
				// the profile opens on the bot's name, big
				titleHidden: panel._tag === "Profile",
				onOpenChange: () => BotPageMessage.RequestedCloseSheet(),
				style: styles.sheet,
				children: sheetOpen ? [h.div.attrs(sx(styles.sheetBody)).children(panelView("sheet"))] : [],
			}),
			Sheet(h, {
				key: "report",
				open: h.props.report !== undefined,
				side: model.wide ? "end" : "bottom",
				size: "lg",
				title: report?.title ?? "Report",
				onOpenChange: () => BotPageMessage.RequestedCloseReport(),
				...(model.wide ? {} : { style: styles.sheet }),
				children: h.props.report === undefined ? [] : [h.div.attrs(sx(styles.report)).children(
					report === undefined
						? EmptyState(h, { headingLevel: 2, title: "This report is gone", hint: "It may have been deleted with its bot.", actions: [h.a.attrs({ href: directoryHref() }).children("See all bots")] })
						: ReportBody(h, { report, bot: bots.find((b) => b.id === report.bot) ?? bot, onFollowUp: BotPageMessage.ClickedFollowUp({ report: report.id }) }),
				)],
			}),
			refusalOf(model.change) !== null && h.p.attrs({ role: "alert", ...sx(styles.none) }).children(refusalOf(model.change)),
		)
	},
})

export const BotPage = BotPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(WatchSession.layer, ListSkills.layer, SendMessage.layer, StopBot.layer, MarkRead.layer, MarkReportRead.layer, ChangeControl.layer, KeepControl.layer, AnswerCard.layer, CreateRoutine.layer, ChangeRoutine.layer, ChangeBot.layer)
		.pipe(Layer.provide(BotsLive)),
))
