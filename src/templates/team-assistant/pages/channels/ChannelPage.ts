import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Actor } from "../../../../domain/Actor.ts"
import { Approval } from "../../../../Approval.ts"
import { Channel, ChannelMessage } from "../../../../Channel.ts"
import { Composer } from "../../../../Composer.ts"
import { toggleReaction } from "../../../../Reactions.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { ThreadPane } from "../../../../ThreadPane.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space } from "../../../../tokens.stylex.ts"
import { since } from "../../../shared/clock.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { type AssistantSettings, type ChannelDetail, me, members, MessagesTag, scout, workingLabel } from "../../domain/Team.ts"
import { GetChannel } from "../../queries/GetChannel.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { GetThread } from "../../queries/GetThread.ts"
import { ReloadTeam } from "../../queries/ReloadTeam.ts"
import { homeHref, SIDEBAR, TeamAssistantRoute } from "../../routes.ts"
import { Team, TeamLive } from "../../services/Team.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"

// `/`, `/channels/:channel` and `/channels/:channel/threads/:thread`: a channel where the team and
// Scout work together. Mention @Scout and its message appears at once with its run status, then
// streams its answer in; Stop ends it. Scout asks before it changes anything (an approval card in
// the timeline) and replies privately when only you need to know. Threads open beside the channel,
// or as a sheet on a phone, and each has its own link. Every write is a Command below; a post, a
// reply, a reaction and a dismissal show at once and settle from the channel query.

export const ChannelPageMessage = UiSchema.TaggedEnum({
	SentComposer: { text: Schema.String, mentions: Schema.Array(Actor) },
	/** an agent posts to the channel as the person; mentioning @Scout asks it */
	RequestedPost: { text: Schema.String },
	RequestedStopComposer: {},
	SentReplyComposer: { text: Schema.String },
	RequestedReactionChannel: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	RequestedOpenThreadChannel: { message: Schema.String },
	RequestedCloseThreadPane: {},
	RequestedDismissChannel: { message: Schema.String },
	ChoseApproval: { message: Schema.String, digest: Schema.String, choice: Schema.String },
	StreamedAskScout: { id: Schema.String, text: Schema.String },
	CompletedAskScout: { id: Schema.String },
	SettledPostMessage: { id: Schema.String },
	SettledPostReply: { id: Schema.String },
	SettledReact: { message: Schema.String, emoji: Schema.String },
	SettledDismiss: { message: Schema.String },
	SucceededAnswerApproval: {},
	FailedAnswerApproval: { reason: Schema.String },
	ClickedRetry: {},
})
type ChannelPageMessage = typeof ChannelPageMessage.Type

const PostArgs = { channel: Schema.String, id: Schema.String, body: Schema.String, at: Schema.String }

export class PostMessage extends Command.Service<PostMessage>()("team-assistant/PostMessage", {
	args: PostArgs, success: ChannelPageMessage, mode: "queue", invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (post) =>
		Effect.as(Effect.ignore(team.post(post)), ChannelPageMessage.SettledPostMessage({ id: post.id }))))
}

/** Streams Scout's answer into the channel, a few words at a time. */
export class AskScout extends Command.Service<AskScout>()("team-assistant/AskScout", {
	args: PostArgs, success: ChannelPageMessage, stream: true, invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (question) =>
		team.ask(question).pipe(
			Stream.map((text) => ChannelPageMessage.StreamedAskScout({ id: question.id, text })),
			Stream.concat(Stream.succeed(ChannelPageMessage.CompletedAskScout({ id: question.id }))),
		)))
}

export class PostReply extends Command.Service<PostReply>()("team-assistant/PostReply", {
	args: { ...PostArgs, parent: Schema.String }, success: ChannelPageMessage, mode: "queue", invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (reply) =>
		Effect.as(Effect.ignore(team.reply(reply)), ChannelPageMessage.SettledPostReply({ id: reply.id }))))
}

export class React extends Command.Service<React>()("team-assistant/React", {
	args: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean }, success: ChannelPageMessage, mode: "queue", invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (reaction) =>
		Effect.as(team.react(reaction), ChannelPageMessage.SettledReact({ message: reaction.message, emoji: reaction.emoji }))))
}

export class DismissMessage extends Command.Service<DismissMessage>()("team-assistant/DismissMessage", {
	args: { message: Schema.String }, success: ChannelPageMessage, invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => ({ message }) =>
		Effect.as(team.dismiss(message), ChannelPageMessage.SettledDismiss({ message }))))
}

export class AnswerApproval extends Command.Service<AnswerApproval>()("team-assistant/AnswerApproval", {
	args: { message: Schema.String, digest: Schema.String, choice: Schema.String, id: Schema.String, at: Schema.String },
	success: ChannelPageMessage, invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (answer) =>
		team.answer(answer).pipe(Effect.match({
			onSuccess: () => ChannelPageMessage.SucceededAnswerApproval(),
			onFailure: ({ reason }) => ChannelPageMessage.FailedAnswerApproval({ reason }),
		}))))
}

const Working = Schema.Struct({
	channel: Schema.String,
	id: Schema.String,
	at: Schema.String,
	body: Schema.String,
	status: Schema.Literals(["running", "succeeded", "stopped"]),
})
const ChannelPageModel = Schema.Struct({
	/** the person's posts the channel doesn't have yet */
	posts: Schema.Array(Schema.Struct({ channel: Schema.String, message: ChannelMessage })),
	replies: Schema.Array(Schema.Struct({ parent: Schema.String, message: ChannelMessage })),
	/** Scout's reply while it writes */
	working: Schema.NullOr(Working),
	reactions: Schema.Array(Schema.Struct({ message: Schema.String, emoji: Schema.String, on: Schema.Boolean })),
	dismissed: Schema.Array(Schema.String),
	answering: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	/** numbers this page's new messages, with the channel's `next` */
	sent: Schema.Number,
})
type ChannelPageModel = typeof ChannelPageModel.Type
/** How long Scout's request waits for an answer: a day from when it asked. */
const approvalWindow = 24 * 60 * 60 * 1000

const ChannelPageProps = Schema.Struct({ channel: Schema.String, thread: Schema.NullOr(Schema.String), now: Schema.String })
type ChannelPageProps = typeof ChannelPageProps.Type

const stacked = "@container (max-width: 640px)"
const styles = stylex.create({
	topic: { display: { default: "block", [stacked]: "none" }, maxWidth: "28rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		color: color.muted, fontSize: font.sm },
	// the channel and its thread pane share a row: the pane measures it to choose a panel or a sheet
	row: { display: "flex", flexGrow: 1, minWidth: 0, minHeight: 0 },
	timeline: { display: "grid", gridTemplateRows: "minmax(0, 1fr) auto", flexGrow: 1, minWidth: 0, minHeight: 0 },
	composer: { paddingTop: space.sm, paddingBottom: space.lg, paddingInline: { default: space.lg, [stacked]: space.md } },
	loading: { padding: space.xl },
	error: { margin: 0, paddingInline: space.lg, color: color.danger, fontSize: font.sm },
})

const ChannelAgent = Agent.contract({
	component: "ChannelPage",
	message: ChannelPageMessage,
	id: () => "team-assistant-channel",
	label: (_model: ChannelPageModel, props: ChannelPageProps) => `#${props.channel}`,
	snapshot: {
		schema: Schema.Struct({ channel: Schema.String, thread: Schema.NullOr(Schema.String), scoutWorking: Schema.Boolean }),
		from: (model, props) => ({ channel: props.channel, thread: props.thread, scoutWorking: model.working?.status === "running" }),
	},
	actions: {
		RequestedPost: { description: "Post a message to this channel as the person; start it with @Scout to ask the agent" },
		RequestedOpenThreadChannel: { description: "Open a message's thread, by the message id" },
	},
})

type Queries = {
	readonly detail: AsyncResult.AsyncResult<ChannelDetail, unknown>
	readonly settings: AsyncResult.AsyncResult<AssistantSettings, unknown>
}

/** Posts the person's message, and asks Scout when the message mentions it (or Scout answers everything). */
const post = ($: { readonly model: ChannelPageModel; readonly props: ChannelPageProps; readonly queries: Queries }, raw: string, mentions: ReadonlyArray<Actor>) => {
	const text = raw.trim()
	if (text === "" || !AsyncResult.isSuccess($.queries.detail)) return undefined
	const { channel, next } = $.queries.detail.value
	const settings = AsyncResult.getOrElse($.queries.settings, () => undefined)
	const at = $.props.now
	const id = `${channel.id}-${next}-${$.model.sent}`
	const message: ChannelMessage = { id, actor: me, at, body: text }
	const mentioned = mentions.some((a) => a.id === scout.id) || new RegExp(`@${settings?.name ?? scout.name}\\b`, "iu").test(text)
	const asks = (mentioned || settings?.mentionsOnly === false) && $.model.working?.status !== "running"
	const reply = `${channel.id}-${next}-${$.model.sent + 1}`
	return {
		model: {
			...$.model,
			sent: $.model.sent + 2,
			posts: [...$.model.posts, { channel: channel.id, message }],
			working: asks ? { channel: channel.id, id: reply, at, body: "", status: "running" as const } : $.model.working,
		},
		commands: [
			PostMessage.make({ channel: channel.id, id, body: text, at }).pipe(Command.afterRefetch("3 seconds")),
			...(asks ? [AskScout.make({ channel: channel.id, id: reply, body: text, at })] : []),
		],
	}
}

const routeTo = (route: TeamAssistantRoute) => Router.push(TeamAssistantRoute, route).pipe(Command.asNoop)

export const ChannelPageNoDeps = Html.component({
	name: "ChannelPage",
	props: ChannelPageProps,
	model: ChannelPageModel,
	message: ChannelPageMessage,
	reads: { locale: localeSource },
	queries: {
		detail: { query: GetChannel, args: ({ props }) => ({ id: props.channel }) },
		settings: { query: GetSettings, args: () => ({}) },
		thread: { query: GetThread, args: ({ props }) => (props.thread === null ? undefined : { channel: props.channel, parent: props.thread }) },
	},
	restore: (model) => ({ ...model, working: null, answering: false, error: null }),
}).make({
	init: () => ({ posts: [], replies: [], working: null, reactions: [], dismissed: [], answering: false, error: null, sent: 0 }),
	subscriptions: ($) => [ChannelAgent($)],
	update: {
		SentComposer: ($, { text, mentions }) => {
			const next = post($, text, mentions)
			return next === undefined ? $.model : $.set(next.model).run(...next.commands)
		},
		RequestedPost: ($, { text }) => {
			const next = post($, text, [])
			return next === undefined ? $.model : $.set(next.model).run(...next.commands)
		},
		RequestedStopComposer: ($) => $.model.working?.status !== "running" ? $.model
			: $.evolve({ working: (w) => (w === null ? w : { ...w, status: "stopped" as const }) }).run(Command.interrupt(AskScout)),
		StreamedAskScout: ($, { id, text }) => $.model.working?.id !== id ? $.model
			: $.evolve({ working: (w) => (w === null ? w : { ...w, body: w.body + text }) }),
		CompletedAskScout: ($, { id }) => $.model.working?.id !== id ? $.model
			: $.evolve({ working: (w) => (w === null ? w : { ...w, status: "succeeded" as const }) }),
		SettledPostMessage: ($, { id }) => $.evolve({ posts: (all) => all.filter((p) => p.message.id !== id) }),
		SentReplyComposer: ($, { text }) => {
			const body = text.trim()
			const parent = $.props.thread
			if (body === "" || parent === null || !AsyncResult.isSuccess($.queries.detail)) return $.model
			const id = `${$.props.channel}-${$.queries.detail.value.next}-${$.model.sent}`
			return $.evolve({ sent: (n) => n + 1, replies: (all) => [...all, { parent, message: { id, actor: me, at: $.props.now, body } }] })
				.run(PostReply.make({ channel: $.props.channel, parent, id, body, at: $.props.now }).pipe(Command.afterRefetch("3 seconds")))
		},
		SettledPostReply: ($, { id }) => $.evolve({ replies: (all) => all.filter((r) => r.message.id !== id) }),
		RequestedReactionChannel: ($, reaction) => $.evolve({ reactions: (all) => [...all, reaction] })
			.run(React.make(reaction).pipe(Command.afterRefetch("3 seconds"))),
		SettledReact: ($, { message, emoji }) => {
			const index = $.model.reactions.findIndex((r) => r.message === message && r.emoji === emoji)
			return index < 0 ? $.model : $.evolve({ reactions: (all) => all.filter((_, i) => i !== index) })
		},
		RequestedDismissChannel: ($, { message }) => $.evolve({ dismissed: (all) => [...all, message] })
			.run(DismissMessage.make({ message }).pipe(Command.afterRefetch("3 seconds"))),
		SettledDismiss: ($, { message }) => $.evolve({ dismissed: (all) => all.filter((m) => m !== message) }),
		RequestedOpenThreadChannel: ($, { message }) =>
			$.run(routeTo(TeamAssistantRoute.Thread({ params: { channel: $.props.channel, thread: message } }))),
		RequestedCloseThreadPane: ($) => $.run(routeTo(TeamAssistantRoute.Channel({ params: { channel: $.props.channel } }))),
		ChoseApproval: ($, { message, digest, choice }) => {
			if ($.model.answering || !AsyncResult.isSuccess($.queries.detail)) return $.model
			const id = `${$.props.channel}-${$.queries.detail.value.next}-${$.model.sent}`
			return $.evolve({ answering: true, error: null, sent: (n) => n + 1 })
				.run(AnswerApproval.make({ message, digest, choice, id, at: $.props.now }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededAnswerApproval: ($) => $.evolve({ answering: false }),
		FailedAnswerApproval: ($, { reason }) => $.evolve({ answering: false, error: reason }),
		ClickedRetry: ($) => $.run(ReloadTeam.make()),
	},
	view: (h, model) => {
		const { channel: id, thread, now } = h.props
		const result = h.queries.detail
		const settings = AsyncResult.getOrElse(h.queries.settings, () => undefined)
		const scoutName = settings?.name ?? scout.name
		if (AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "ChannelNotFound")) {
			return h.div.attrs(sx(frame.page)).children(
				PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Commons", href: homeHref() }, { label: "Channel not found" }] }),
				EmptyState(h, { heading: "h2", title: "This channel doesn’t exist", hint: "It may have been archived, or the link is mistyped.",
					actions: [h.a.attrs({ href: homeHref() }).children("Go to the first channel")] }),
			)
		}
		const detail = AsyncResult.getOrElse(result, () => undefined)
		const name = detail?.channel.name ?? id
		const stored = detail?.messages ?? []
		const has = new Set(stored.map((m) => m.id))
		const working = model.working !== null && model.working.channel === id && !has.has(model.working.id) ? model.working : null
		const apply = (m: ChannelMessage): ChannelMessage => {
			const mine = model.reactions.filter((r) => r.message === m.id)
			return mine.length === 0 ? m : { ...m, reactions: mine.reduce((all, r) => toggleReaction(all, r.emoji, r.on, me.name), m.reactions ?? []) }
		}
		const messages: ReadonlyArray<ChannelMessage> = [
			...stored,
			...model.posts.filter((p) => p.channel === id && !has.has(p.message.id)).map((p) => p.message),
			...(working === null ? [] : [{
				id: working.id, actor: scout, onBehalfOf: me, at: working.at, body: working.body,
				status: working.status === "running" ? { status: "running" as const, label: workingLabel(name), detail: "since yesterday" }
					: working.status === "stopped" ? { status: "stopped" as const, label: "Stopped" } : { status: "succeeded" as const, label: `Read #${name}` },
			}]),
		].filter((m) => !model.dismissed.includes(m.id)).map(apply)
		const running = working?.status === "running"
		const approvals = detail?.approvals ?? []
		// Scout's approval sits in the timeline or the thread, in the message that asks for it
		const approvalIn = (m: ChannelMessage) => {
			const approval = approvals.find((a) => a.message === m.id)
			return approval === undefined ? undefined : Approval(h, {
				key: approval.id,
				props: { ...approval, actor: scout, can: model.answering ? [] : ["answer"],
					whoMayAnswer: model.answering ? "Recording your decision…" : undefined,
					expires: approval.state._tag === "Pending" ? `Expires ${since(new Date(Date.parse(m.at) + approvalWindow).toISOString(), now)}` : undefined },
				onEmit: { RequestedChoose: ({ choice }) => ChannelPageMessage.ChoseApproval({ message: approval.message, digest: approval.digest, choice }) },
			})
		}
		const threadResult = h.queries.thread
		const retry = ChannelPageMessage.ClickedRetry()
		const parent = thread === null ? undefined : messages.find((m) => m.id === thread)
			?? (AsyncResult.isSuccess(threadResult) ? threadResult.value.parent : undefined)
		const threadMessages: ReadonlyArray<ChannelMessage> = parent === undefined ? [] : [
			parent,
			...(AsyncResult.isSuccess(threadResult) ? threadResult.value.replies : []),
			...model.replies.filter((r) => r.parent === parent.id && !(AsyncResult.isSuccess(threadResult) && threadResult.value.replies.some((m) => m.id === r.message.id))).map((r) => r.message),
		].map(apply)
		const channelEvents = {
			RequestedReaction: ({ message, emoji, on }: { readonly message: string; readonly emoji: string; readonly on: boolean }) =>
				ChannelPageMessage.RequestedReactionChannel({ message, emoji, on }),
			RequestedOpenThread: ({ message }: { readonly message: string }) => ChannelPageMessage.RequestedOpenThreadChannel({ message }),
			RequestedDismiss: ({ message }: { readonly message: string }) => ChannelPageMessage.RequestedDismissChannel({ message }),
			RequestedAction: () => undefined,
			RequestedEdit: () => undefined, RequestedSave: () => undefined, RequestedDelete: () => undefined, RequestedRetry: () => undefined, RequestedMarkUnread: () => undefined,
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Commons", href: homeHref() }, { label: `#${name}` }],
				actions: detail !== undefined && h.span.attrs(sx(styles.topic)).children(detail.channel.topic),
			}),
			QueryView(h, result, {
				label: `Loading #${name}`,
				fill: true,
				loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: `Loading #${name}`, shape: "rows", count: 6 })),
				copy: { Unreachable: `Couldn’t load #${name}.` },
				retry,
				ready: () => h.div.attrs(sx(styles.row)).children(
					h.div.attrs(sx(styles.timeline)).children(
						Channel(h, {
							key: id,
							props: { label: `#${name}`, agentId: `team-assistant-channel:${id}`, messages, me: me.id, now, typing: running ? [scout] : [] },
							onEmit: channelEvents,
							renderBody: approvalIn,
						}),
						h.div.attrs(sx(styles.composer)).children(
							model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
							Composer(h, {
								key: `composer:${id}`,
								props: {
									label: `Message #${name}`,
									agentId: `team-assistant-composer:${id}`,
									placeholder: `Message #${name}… @${scoutName} to ask the agent`,
									mentionables: members,
									attachments: true,
									running,
								},
								onEmit: only({
									RequestedSend: ({ text, mentions }) => ChannelPageMessage.SentComposer({ text, mentions: mentions ?? [] }),
									RequestedStop: () => ChannelPageMessage.RequestedStopComposer(),
								}),
							}),
						),
					),
					ThreadPane(h, {
						props: { open: thread !== null, title: "Thread", subtitle: `#${name}` },
						onEmit: { RequestedClose: () => ChannelPageMessage.RequestedCloseThreadPane() },
						slots: {
							content: parent === undefined
								? thread === null ? null : QueryView(h, threadResult, {
									label: "Loading the thread",
									loading: () => SkeletonList(h, { label: "Loading the thread", shape: "rows", count: 3 }),
									copy: { Unreachable: "Couldn’t load this thread.", ChannelNotFound: "This thread isn’t here." },
									retry,
									ready: () => null,
								})
								: Channel(h, {
									key: `thread:${parent.id}`,
									props: { label: "Thread", agentId: `team-assistant-thread:${parent.id}`, messages: threadMessages, me: me.id, now, thread: true },
									onEmit: channelEvents,
									renderBody: approvalIn,
								}),
							composer: thread !== null && Composer(h, {
								key: `reply:${thread}`,
								props: { label: "Reply in thread", agentId: `team-assistant-reply:${thread}`, placeholder: "Reply…", mentionables: members, hints: false },
								onEmit: only({ RequestedSend: ({ text }) => ChannelPageMessage.SentReplyComposer({ text }) }),
							}),
						},
					}),
				),
			}),
		)
	},
})

export const ChannelPage = ChannelPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetChannel.layer, GetSettings.layer, GetThread.layer, PostMessage.layer, AskScout.layer, PostReply.layer, React.layer, DismissMessage.layer, AnswerApproval.layer)
		.pipe(Layer.provide(TeamLive)),
))
