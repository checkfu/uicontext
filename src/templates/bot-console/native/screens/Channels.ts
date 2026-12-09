import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Bubble, BubbleGroup, ThreadEvent } from "../../../../native/Messaging.ts"
import { BotsRoute } from "../../routes.ts"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, pendingOf, refused } from "../../../../domain/Outcome.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { Switch } from "../../../../native/Switch.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { pressFeedback, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type Bot, ChannelChange, workspace } from "../../domain/Bot.ts"
import { channelRowsOf, channelsSummary, inWorkspace, threadMeta, threadTone } from "../../channels.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { WatchBots } from "../../queries/WatchBots.ts"
import { ChangeChannels } from "../../writes.ts"

// Where a bot works in team chat, on a phone: add it to the workspace, pick its channels, and
// where it answers every message. Taking it out of the workspace asks first. On a bot you can't
// change, it says why and the switches are off-limits. A thread it answered opens on its own screen:
// the post, its reply, what it was asked to do and what came of it.

const ChannelsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedThread: { thread: Schema.String },
	RequestedChange: { change: ChannelChange },
	PressedDisconnect: {},
	CancelledDisconnect: {},
	SucceededChange: { request: Schema.String },
	FailedChange: { request: Schema.String, reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	hint: { ...t.type.meta, color: t.color.muted },
	row: { gap: t.space.sm, paddingVertical: t.space.md },
	answers: { paddingStart: t.space.lg },
	refusal: { ...t.type.meta, color: t.color.danger },
	heading: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg, paddingTop: t.space.md },
	thread: { gap: t.space.xs, paddingVertical: t.space.md, paddingHorizontal: t.space.md, marginHorizontal: -t.space.md, borderRadius: t.corner.control },
	threadPressed: { backgroundColor: t.color.hover },
	badgeRow: { flexDirection: "row" },
	said: { ...t.type.body, color: t.color.fg },
	from: { ...t.type.meta, color: t.color.muted, marginBottom: t.space.xs },
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	cardTitle: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	field: { flexDirection: "row", gap: t.space.md },
	fieldLabel: { ...t.type.meta, color: t.color.muted, minWidth: 72 },
	fieldValue: { ...t.type.meta, color: t.color.fg, flex: 1, fontVariant: ["tabular-nums"] },
} as const))

const requestOf = (change: ChannelChange) =>
	change._tag === "Join" || change._tag === "AnswerAll" ? `${change._tag}:${change.channel}` : change._tag

export const ChannelsScreen = Native.component({
	name: "ChannelsScreen",
	props: Schema.Struct({ bot: Schema.String, thread: Schema.optional(Schema.NullOr(Schema.String)) }),
	model: Schema.Struct({ confirming: Schema.Boolean, outcome: Schema.NullOr(Outcome) }),
	message: ChannelsMessage,
	reads: { theme: themeSource },
	queries: { bots: { query: WatchBots, args: () => ({}) } },
}).make({
	init: () => ({ confirming: false, outcome: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadBots.make()),
		PressedThread: ($, { thread }) => $.run(Router.push(BotsRoute, BotsRoute.Channels({ params: { bot: $.props.bot }, search: { thread } })).pipe(Command.asNoop)),
		RequestedChange: ($, { change }) => {
			if (pendingOf($.model.outcome) !== null) return $.model
			const request = requestOf(change)
			return $.evolve({ confirming: false, outcome: pending(request) }).run(ChangeChannels.make({ bot: $.props.bot, change }).pipe(Command.match({
				onSuccess: () => ChannelsMessage.SucceededChange({ request }),
				onFailure: (e) => ChannelsMessage.FailedChange({ request, reason: e.reason }),
			})))
		},
		PressedDisconnect: ($) => $.evolve({ confirming: true }),
		CancelledDisconnect: ($) => $.evolve({ confirming: false }),
		SucceededChange: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedChange: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.bots)) return h.view.style(s.screen).children(QueryView(h, h.queries.bots, { label: "Loading the bot", fill: true, retry: ChannelsMessage.PressedRetry(), ready: () => null }))
		const bot: Bot | undefined = h.queries.bots.value.find((b) => b.id === h.props.bot)
		if (bot === undefined) return h.view.style(s.screen).children(h.text.style(s.hint).children("This bot doesn't exist."))
		const busy = pendingOf(model.outcome)
		const ask = (change: ChannelChange) => ChannelsMessage.RequestedChange({ change })
		const rows = channelRowsOf(bot)
		const joined = rows.filter((r) => r.joined).length
		const locked = bot.locked !== undefined
		const thread = h.props.thread ?? null
		if (thread !== null) {
			const t = (bot.threads ?? []).find((x) => x.id === thread)
			return h.view.style(s.screen).children(h.scroll.style(s.screen).contentContainerStyle(s.content).children(
				t === undefined ? h.text.style(s.hint).children("This thread isn't here any more.") : [
					h.text.key("channel").style(s.heading).prop("role", "heading").children(`#${t.channel}`),
					h.view.key("post").children(h.text.style(s.from).children(threadMeta(t).replace(`#${t.channel} · `, "")), BubbleGroup(h, { children: Bubble(h, { text: t.text, mentions: [bot.name], testID: "thread-post" }) })),
					h.view.key("reply").children(h.text.style(s.from).children(bot.name), BubbleGroup(h, { children: Bubble(h, { text: t.reply }) })),
					t.action !== undefined && h.view.key("action").style(s.card).prop("accessibilityLabel", t.action.title).children(
						h.text.style(s.cardTitle).children(t.action.title),
						...t.action.fields.map((f) => h.view.key(f.label).style(s.field).children(h.text.style(s.fieldLabel).children(f.label), h.text.style(s.fieldValue).children(f.value))),
						h.view.style(s.badgeRow).children(Badge(h, { label: t.outcome.label, tone: threadTone(t), dot: true, size: "sm", testID: `thread-${t.id}` })),
					),
					h.view.key("why").children(ThreadEvent(h, { text: t.outcome.why, icon: t.outcome.state === "waiting" ? "pause" : "check" })),
				],
			))
		}
		return h.view.style(s.screen).children(
			h.scroll.style(s.screen).contentContainerStyle(s.content).children(
				h.text.style(s.hint).prop("accessibilityLiveRegion", "polite").children(channelsSummary(bot)),
				locked && Callout(h, { tone: "info" }, bot.locked ?? ""),
				!inWorkspace(bot)
					? !locked && Button(h, { label: `Add to ${workspace.name}`, tone: "primary", busy: busy === "Connect", busyLabel: "Adding…", disabled: busy !== null, onPress: ask({ _tag: "Connect" }) })
					: [
						...rows.map((row, i) => h.view.key(row.name).style(s.row).children(
							Switch(h, {
								key: `join-${row.name}`, checked: row.joined, label: `#${row.name}`, testID: `channel-${row.name}`,
								description: row.private === true && !row.joined ? `Private. Invite ${bot.name} from inside the channel.` : `${row.topic} · ${row.members} members`,
								disabled: busy !== null || locked || (row.private === true && !row.joined),
								onToggle: (on) => ask({ _tag: "Join", channel: row.name, on }),
							}),
							row.joined && h.view.style(s.answers).children(Switch(h, {
								key: `all-${row.name}`, checked: row.answersAll, label: "Answer every message", disabled: busy !== null || locked,
								onToggle: (on) => ask({ _tag: "AnswerAll", channel: row.name, on }),
							})),
							i < rows.length - 1 && RowSeparator(h, { inset: 0 }),
						)),
						(bot.threads ?? []).length > 0 && h.view.key("threads").children(
							h.text.style(s.heading).prop("role", "heading").children("Lately in team chat"),
							...(bot.threads ?? []).flatMap((t, i) => [
								Pressable(h, { onPress: ChannelsMessage.PressedThread({ thread: t.id }), props: { ...pressFeedback(s.threadPressed) } })
									.key(t.id).style(s.thread).prop("role", "button").prop("testID", `open-${t.id}`)
									.prop("accessibilityLabel", `${threadMeta(t)}. ${t.text} ${t.outcome.label}`)
									.prop("accessibilityHint", "Opens the thread")
									.children(
										h.text.style(s.hint).children(threadMeta(t)),
										h.text.style(s.said).prop("numberOfLines", 2).children(t.text),
										h.view.style(s.badgeRow).children(Badge(h, { label: t.outcome.label, tone: threadTone(t), dot: true, size: "sm", testID: `thread-${t.id}` })),
									),
								i < (bot.threads ?? []).length - 1 && h.view.key(`sep-${t.id}`).children(RowSeparator(h, { inset: 0 })),
							]),
						),
						!locked && h.view.key("disconnect").children(
							Button(h, { label: `Remove from ${workspace.name}`, size: "sm", emphasis: "ghost", busy: busy === "Disconnect", busyLabel: "Removing…", disabled: busy !== null, onPress: ChannelsMessage.PressedDisconnect() }),
						),
					],
				model.outcome?._tag === "Refused" && h.text.style(s.refusal).prop("role", "alert").children(model.outcome.reason),
			),
			ConfirmDialog(h, {
				key: "disconnect-chat",
				open: model.confirming,
				title: `Remove ${bot.name} from ${workspace.name}?`,
				description: joined === 0
					? `People can't mention ${bot.name} in team chat until you add it back.`
					: `It leaves ${joined === 1 ? "its channel" : `all ${joined} channels`}, and people can't mention it until you add it back.`,
				confirmLabel: "Remove",
				onCancel: ChannelsMessage.CancelledDisconnect(),
				onConfirm: ask({ _tag: "Disconnect" }),
			}),
		)
	},
})
