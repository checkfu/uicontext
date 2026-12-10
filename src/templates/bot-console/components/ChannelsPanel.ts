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
import { color, font, leading, space, stroke, weight } from "../../../tokens.stylex.ts"
import { Bot, ChannelChange, workspace } from "../domain/Bot.ts"
import { channelRowsOf, channelsSummary, inWorkspace, threadMeta, threadTone } from "../channels.ts"
import { channelsHref } from "../routes.ts"
import { Bubble, BubbleGroup, ThreadEvent } from "../../../Messaging.ts"
import { touchArea } from "../../../touch.stylex.ts"
import { BotsLive } from "../services/Bots.ts"
import { ChangeChannels } from "../writes.ts"

// Where a bot works in team chat, in its side panel: add it to the workspace, then pick the
// channels it's in and where it answers every message rather than only when mentioned. A private
// channel takes it only by an invite from inside. Taking it out of the workspace asks first. A thread
// it answered opens in the panel: the post, its reply, what it was asked to do and what came of it.

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap", alignItems: "center" },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	row: { display: "flex", flexDirection: "column", gap: space.sm, paddingBlock: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	head: { display: "flex", alignItems: "flex-start", gap: space.md },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium },
	meta: { color: color.muted, fontSize: font.xs, lineHeight: leading.label },
	answers: { paddingInlineStart: space.md },
	refusal: { margin: 0, color: color.danger, fontSize: font.sm },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.medium },
	thread: { borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	threadLink: {
		display: "flex", flexDirection: "column", alignItems: "flex-start", gap: space.xs, paddingBlock: space.md, paddingInline: space.sm, marginInline: `calc(-1 * ${space.sm})`,
		borderRadius: space.sm, color: "inherit", textDecoration: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":active": color.hover },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	said: { margin: 0, fontSize: font.sm, lineHeight: leading.body, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" },
	back: {
		alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: space.xs, color: color.muted, fontSize: font.sm, textDecoration: "none", borderRadius: space.xs,
		position: "relative", "::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	from: { margin: 0, color: color.muted, fontSize: font.xs },
	messages: { display: "flex", flexDirection: "column", gap: space.md },
	card: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: space.sm, padding: space.md, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: space.sm },
	cardTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, overflowWrap: "anywhere" },
	fields: { display: "grid", gridTemplateColumns: "auto 1fr", columnGap: space.md, rowGap: space.xs, margin: 0, fontSize: font.sm },
	fieldLabel: { color: color.muted },
	fieldValue: { margin: 0, overflowWrap: "anywhere", fontVariantNumeric: "tabular-nums" },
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
	/** `back`: a link back to the channels, where the panel's own header has none (the sheet) */
	props: Schema.Struct({ bot: Bot, thread: Schema.optional(Schema.String), back: Schema.optional(Schema.Boolean) }),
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
		if (h.props.thread !== undefined) {
			const t = (bot.threads ?? []).find((x) => x.id === h.props.thread)
			const back = h.props.back !== false && h.a.attrs({ href: channelsHref(bot.id), ...sx(styles.back) }).children("← Channels")
			if (t === undefined) return h.div.attrs(sx(styles.root)).children(back, h.p.attrs(sx(styles.hint)).children("This thread isn't here any more."))
			return h.div.attrs(sx(styles.root)).children(
				back,
				h.section.attrs({ "aria-label": `Thread in #${t.channel}`, ...sx(styles.root) }).children(
					h.h3.attrs(sx(styles.heading)).children(`#${t.channel}`),
					h.div.attrs(sx(styles.messages)).children(
						h.div.children(h.p.attrs(sx(styles.from)).children(threadMeta(t).replace(`#${t.channel} · `, "")), BubbleGroup(h, { children: Bubble(h, { text: t.text, mentions: [bot.name] }) })),
						h.div.children(h.p.attrs(sx(styles.from)).children(bot.name), BubbleGroup(h, { children: Bubble(h, { text: t.reply }) })),
					),
					t.action !== undefined && h.div.attrs({ role: "group", "aria-label": t.action.title, ...sx(styles.card) }).children(
						h.p.attrs({ dir: "auto", ...sx(styles.cardTitle) }).children(t.action.title),
						t.action.fields.length > 0 && h.dl.attrs(sx(styles.fields)).children(t.action.fields.flatMap((f) => [h.dt.key(`l-${f.label}`).attrs(sx(styles.fieldLabel)).children(f.label), h.dd.key(`v-${f.label}`).attrs({ dir: "auto", ...sx(styles.fieldValue) }).children(f.value)])),
						Badge(h, { tone: threadTone(t), dot: true, size: "sm" }).children(t.outcome.label),
					),
					ThreadEvent(h, { text: t.outcome.why, icon: t.outcome.state === "waiting" ? "pause" : "check" }),
				),
			)
		}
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
							h.li.key(t.id).attrs(sx(styles.thread)).children(h.a.attrs({ href: channelsHref(bot.id, t.id), "aria-label": `${threadMeta(t)}: ${t.text} ${t.outcome.label}`, ...sx(styles.threadLink) }).children(
								h.span.attrs(sx(styles.meta)).children(threadMeta(t)),
								h.p.attrs(sx(styles.said)).children(t.text),
								Badge(h, { tone: threadTone(t), dot: true, size: "sm" }).children(t.outcome.label),
							)))),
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
