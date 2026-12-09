import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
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
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type Bot, ChannelChange, workspace } from "../../domain/Bot.ts"
import { channelRowsOf, channelsSummary, inWorkspace, threadMeta, threadTone } from "../../channels.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { WatchBots } from "../../queries/WatchBots.ts"
import { ChangeChannels } from "../../writes.ts"

// Where a bot works in team chat, on a phone: add it to the workspace, pick its channels, and
// where it answers every message. Taking it out of the workspace asks first. On a bot you can't
// change, it says why and the switches are off-limits.

const ChannelsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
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
	thread: { gap: t.space.xs, paddingVertical: t.space.md },
	badgeRow: { flexDirection: "row" },
	said: { ...t.type.body, color: t.color.fg },
	reply: { ...t.type.body, color: t.color.muted, paddingStart: t.space.md, borderStartWidth: 1, borderStartColor: t.color.line },
} as const))

const requestOf = (change: ChannelChange) =>
	change._tag === "Join" || change._tag === "AnswerAll" ? `${change._tag}:${change.channel}` : change._tag

export const ChannelsScreen = Native.component({
	name: "ChannelsScreen",
	props: Schema.Struct({ bot: Schema.String }),
	model: Schema.Struct({ confirming: Schema.Boolean, outcome: Schema.NullOr(Outcome) }),
	message: ChannelsMessage,
	reads: { theme: themeSource },
	queries: { bots: { query: WatchBots, args: () => ({}) } },
}).make({
	init: () => ({ confirming: false, outcome: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadBots.make()),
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
							...(bot.threads ?? []).map((t, i) => h.view.key(t.id).style(s.thread).children(
								h.text.style(s.hint).children(threadMeta(t)),
								h.text.style(s.said).children(t.text),
								h.text.style(s.reply).children(t.reply),
								h.view.style(s.badgeRow).children(Badge(h, { label: t.outcome.label, tone: threadTone(t), dot: true, size: "sm", testID: `thread-${t.id}` })),
								h.text.style(s.hint).children(t.outcome.why),
								i < (bot.threads ?? []).length - 1 && RowSeparator(h, { inset: 0 }),
							)),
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
