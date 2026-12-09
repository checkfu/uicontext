import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { Badge } from "../../../Badge.ts"
import { Button, ButtonLabel } from "../../../Button.ts"
import { ConfirmDialog } from "../../../Dialog.ts"
import { accepted, Outcome, pending, pendingOf, refused } from "../../../domain/Outcome.ts"
import { Switch } from "../../../Switch.ts"
import { InlineNotice } from "../../../InlineNotice.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { Bot, ChannelChange, workspace } from "../domain/Bot.ts"
import { channelRowsOf, channelsSummary, inWorkspace, threadMeta, threadTone } from "../channels.ts"
import { BotsLive } from "../services/Bots.ts"
import { ChangeChannels } from "../writes.ts"

// Where a bot works in team chat, in its side panel: add it to the workspace, then pick the
// channels it's in and where it answers every message rather than only when mentioned. A private
// channel takes it only by an invite from inside. Taking it out of the workspace asks first.

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.45 },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap", alignItems: "center" },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	row: { display: "flex", flexDirection: "column", gap: space.sm, paddingBlock: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	head: { display: "flex", alignItems: "flex-start", gap: space.md },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium },
	meta: { color: color.muted, fontSize: font.xs, lineHeight: 1.4 },
	answers: { paddingInlineStart: space.md },
	refusal: { margin: 0, color: color.danger, fontSize: font.sm },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.medium },
	thread: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: space.xs, paddingBlock: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	said: { margin: 0, fontSize: font.sm, lineHeight: 1.45, overflowWrap: "anywhere" },
	reply: { margin: 0, fontSize: font.sm, lineHeight: 1.45, color: color.muted, paddingInlineStart: space.md, borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line, overflowWrap: "anywhere" },
})

const ChannelsPanelMessage = UiSchema.TaggedEnum({
	RequestedChange: { change: ChannelChange },
	ClickedDisconnect: {},
	ClickedCancel: {},
	SucceededChange: { request: Schema.String },
	FailedChange: { request: Schema.String, reason: Schema.String },
})

/** the request a change shows busy on: the workspace, or one channel's switch */
const requestOf = (change: ChannelChange) =>
	change._tag === "Join" || change._tag === "AnswerAll" ? `${change._tag}:${change.channel}` : change._tag

export const ChannelsPanelNoDeps = Html.component({
	name: "ChannelsPanel",
	props: Schema.Struct({ bot: Bot }),
	model: Schema.Struct({ confirming: Schema.Boolean, outcome: Schema.NullOr(Outcome) }),
	message: ChannelsPanelMessage,
	restore: () => ({ confirming: false, outcome: null }),
}).make({
	init: () => ({ confirming: false, outcome: null }),
	update: {
		RequestedChange: ($, { change }) => {
			if (pendingOf($.model.outcome) !== null) return $.model
			const request = requestOf(change)
			return $.evolve({ confirming: false, outcome: pending(request) }).run(ChangeChannels.make({ bot: $.props.bot.id, change }).pipe(Command.match({
				onSuccess: () => ChannelsPanelMessage.SucceededChange({ request }),
				onFailure: (e) => ChannelsPanelMessage.FailedChange({ request, reason: e.reason }),
			})))
		},
		ClickedDisconnect: ($) => $.evolve({ confirming: true }),
		ClickedCancel: ($) => $.evolve({ confirming: false }),
		SucceededChange: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedChange: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
	},
	view: (h, model) => {
		const { bot } = h.props
		const busy = pendingOf(model.outcome)
		const ask = (change: ChannelChange) => ChannelsPanelMessage.RequestedChange({ change })
		const refusal = model.outcome?._tag === "Refused" ? model.outcome.reason : null
		const joinedCount = channelRowsOf(bot).filter((r) => r.joined).length
		const locked = bot.locked !== undefined
		return h.div.attrs(sx(styles.root)).children(
			h.p.attrs({ role: "status", ...sx(styles.hint) }).children(channelsSummary(bot)),
			locked && InlineNotice(h, { tone: "info", text: bot.locked ?? "" }),
			!inWorkspace(bot)
				? !locked && h.div.key("connect").attrs(sx(styles.actions)).children(
					Button(h, { size: "sm" }).disabled(busy !== null).on("click", ask({ _tag: "Connect" }))
						.children(ButtonLabel(h, busy === "Connect", `Add to ${workspace.name}`, "Adding…")),
				)
				: [
					h.ul.key("channels").attrs({ "aria-label": `Channels in ${workspace.name}`, ...sx(styles.list) }).children(channelRowsOf(bot).map((row) =>
						h.li.key(row.name).attrs(sx(styles.row)).children(
							h.div.attrs(sx(styles.head)).children(
								h.span.attrs(sx(styles.text)).children(
									h.span.attrs(sx(styles.name)).children(`#${row.name}`),
									h.span.attrs(sx(styles.meta)).children(row.private === true && !row.joined
										? `Private. Invite ${bot.name} from inside the channel.`
										: `${row.topic} · ${row.members} members`),
								),
								Switch(h, {
									key: `join-${row.name}`, checked: row.joined, size: "sm",
									disabled: busy !== null || locked || (row.private === true && !row.joined),
									ariaLabel: `${bot.name} in #${row.name}`,
									onToggle: (on) => ask({ _tag: "Join", channel: row.name, on }),
								}),
							),
							row.joined && h.div.attrs(sx(styles.answers)).children(Switch(h, {
								key: `all-${row.name}`, checked: row.answersAll, size: "sm", disabled: busy !== null || locked,
								label: "Answer every message",
								onToggle: (on) => ask({ _tag: "AnswerAll", channel: row.name, on }),
							})),
						))),
					(bot.threads ?? []).length > 0 && h.section.key("threads").attrs({ "aria-labelledby": "team-chat-threads", ...sx(styles.root) }).children(
						h.h3.attrs({ id: "team-chat-threads", ...sx(styles.heading) }).children("Lately in team chat"),
						h.ul.attrs(sx(styles.list)).children((bot.threads ?? []).map((t) =>
							h.li.key(t.id).attrs(sx(styles.thread)).children(
								h.span.attrs(sx(styles.meta)).children(threadMeta(t)),
								h.p.attrs(sx(styles.said)).children(t.text),
								h.p.attrs(sx(styles.reply)).children(t.reply),
								Badge(h, { tone: threadTone(t), dot: true, size: "sm" }).children(t.outcome.label),
								h.span.attrs(sx(styles.meta)).children(t.outcome.why),
							))),
					),
					!locked && h.div.key("disconnect").attrs(sx(styles.actions)).children(
						Button(h, { size: "sm", emphasis: "ghost" }).disabled(busy !== null).on("click", ChannelsPanelMessage.ClickedDisconnect())
							.children(ButtonLabel(h, busy === "Disconnect", `Remove from ${workspace.name}`, "Removing…")),
					),
				],
			refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
			ConfirmDialog(h, {
				open: model.confirming,
				title: `Remove ${bot.name} from ${workspace.name}?`,
				description: joinedCount === 0
					? `People can't mention ${bot.name} in team chat until you add it back.`
					: `It leaves ${joinedCount === 1 ? "its channel" : `all ${joinedCount} channels`}, and people can't mention it until you add it back.`,
				confirmLabel: "Remove",
				onCancel: ChannelsPanelMessage.ClickedCancel(),
				onConfirm: ask({ _tag: "Disconnect" }),
			}),
		)
	},
})

export const ChannelsPanel = ChannelsPanelNoDeps.pipe(Component.provide(ChangeChannels.layer.pipe(Layer.provide(BotsLive))))
