import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { ChannelMessage, toggleReaction } from "../../../../Channel.core.ts"
import { Actor } from "../../../../domain/Actor.ts"
import { ComposerFile } from "../../../../Composer.core.ts"
import type { MessageAttachment } from "../../../../Conversation.core.ts"
import { Outcome } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { Approval } from "../../../../native/Approval.ts"
import { Composer } from "../../../../native/Composer.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type ChannelApproval, me, members, MessagesTag, scout, workingLabel } from "../../domain/Team.ts"
import { GetChannel } from "../../queries/GetChannel.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { GetThread } from "../../queries/GetThread.ts"
import { ReloadTeam } from "../../queries/ReloadTeam.ts"
import { TeamAssistantRoute } from "../../routes.ts"
import { Team } from "../../services/Team.ts"
import { Loaded } from "../Loaded.ts"
import { MessageRow } from "../MessageRow.ts"
import { AnswerApproval, DismissMessage, PostMessage, PostReply, React } from "../../writes.ts"

// A channel on a phone, or a thread in one: the messages, newest at the bottom, and the composer
// under them. Mention @Scout and its answer streams in under a run status; Stop ends it. Scout's
// approvals sit in the message that asks, with the choices to answer. A message's replies open its
// thread as a screen of its own. What the reader sends shows at once, faded until it's stored; a
// reaction shows at once too, and settles from the channel. Attach adds photos or files from the
// app's picker; they go with the message.

export const ChannelScreenMessage = UiSchema.TaggedEnum({
	Sent: { text: Schema.String, mentions: Schema.Array(Actor), files: Schema.Array(ComposerFile) },
	PressedStop: {},
	Streamed: { id: Schema.String, text: Schema.String },
	Completed: { id: Schema.String },
	Posted: { id: Schema.String },
	FailedPost: { id: Schema.String, reason: Schema.String },
	PressedThread: { id: Schema.String },
	PressedDismiss: { message: Schema.String },
	Reacted: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	SettledReact: { message: Schema.String, emoji: Schema.String },
	ToggledPicker: { message: Schema.String, open: Schema.Boolean },
	PickedApproval: { approval: Schema.String, message: Schema.String, digest: Schema.String, choice: Schema.String },
	Answered: {},
	FailedAnswer: { approval: Schema.String, reason: Schema.String },
	PressedRetry: {},
})

/** Streams Scout's answer into the channel, a few words at a time. */
export class AskScout extends Command.Service<AskScout>()("team-assistant/native/AskScout", {
	args: { channel: Schema.String, id: Schema.String, body: Schema.String, at: Schema.String },
	success: ChannelScreenMessage,
	stream: true,
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (question) =>
		team.ask(question).pipe(
			Stream.map((text) => ChannelScreenMessage.Streamed({ id: question.id, text })),
			Stream.concat(Stream.succeed(ChannelScreenMessage.Completed({ id: question.id }))),
		)))
}

const Post = Schema.Struct({ message: ChannelMessage, failed: Schema.NullOr(Schema.String) })
const Working = Schema.Struct({ id: Schema.String, at: Schema.String, body: Schema.String, status: Schema.Literals(["running", "succeeded", "stopped"]) })

const ChannelScreenModel = Schema.Struct({
	posts: Schema.Array(Post),
	/** Scout's answer while it writes */
	working: Schema.NullOr(Working),
	dismissed: Schema.Array(Schema.String),
	/** the reader's reactions on their way, shown before the channel has them */
	reactions: Schema.Array(Schema.Struct({ message: Schema.String, emoji: Schema.String, on: Schema.Boolean })),
	/** the message whose emoji sheet is open */
	picking: Schema.NullOr(Schema.String),
	/** the reader's answer to an approval: on its way, or refused */
	answer: Schema.NullOr(Outcome),
	error: Schema.NullOr(Schema.String),
	/** numbers this screen's new messages, with the channel's `next` */
	sent: Schema.Number,
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	list: { flex: 1 },
	content: { paddingVertical: t.space.md },
	composer: { paddingHorizontal: t.space.md, paddingTop: t.space.sm, paddingBottom: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line, gap: t.space.sm },
	topic: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.lg, paddingBottom: t.space.sm },
	parent: { borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, paddingBottom: t.space.md },
	count: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.lg, paddingTop: t.space.md },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const ChannelScreen = Native.component({
	name: "ChannelScreen",
	props: Schema.Struct({
		channel: Schema.String,
		/** the thread's first message, for a thread */
		thread: Schema.NullOr(Schema.String),
		now: Schema.String,
	}),
	model: ChannelScreenModel,
	message: ChannelScreenMessage,
	reads: { theme: themeSource },
	queries: {
		detail: { query: GetChannel, args: ($) => ({ id: $.props.channel }) },
		thread: { query: GetThread, args: ($) => ($.props.thread === null ? undefined : { channel: $.props.channel, parent: $.props.thread }) },
		settings: { query: GetSettings, args: () => ({}) },
	},
}).make({
	init: () => ({ posts: [], working: null, dismissed: [], reactions: [], picking: null, answer: null, error: null, sent: 0 }),
	update: {
		Sent: ($, { text, mentions, files }) => {
			const body = text.trim()
			const detail = $.queries.detail
			if ((body === "" && files.length === 0) || !AsyncResult.isSuccess(detail)) return $.model
			const { channel, next } = detail.value
			const at = $.props.now
			const id = `${channel.id}-${next}-${$.model.sent}`
			// the sample keeps the picked file where it is; your app uploads it and sends its address
			const attachments = files.map((f): MessageAttachment => ({ id: f.id, name: f.name, size: f.size, type: f.type, ...(f.uri === undefined ? {} : { href: f.uri }), ...(f.preview === null ? {} : { preview: f.preview }) }))
			const message: ChannelMessage = { id, actor: me, at, body, ...(attachments.length === 0 ? {} : { attachments }) }
			const parent = $.props.thread
			const post = { message, failed: null }
			const settle = Command.match({
				onSuccess: () => ChannelScreenMessage.Posted({ id }),
				onFailure: () => ChannelScreenMessage.FailedPost({ id, reason: "This channel is gone." }),
			})
			// in a thread, the service has Scout answer when it's mentioned there
			if (parent !== null) return $.evolve({ posts: (all) => [...all, post], sent: (n) => n + 1, error: null }).run(PostReply.make({ channel: channel.id, parent, id, body, at, attachments }).pipe(settle))
			const settings = AsyncResult.getOrElse($.queries.settings, () => undefined)
			const mentioned = mentions.some((a) => a.id === scout.id) || new RegExp(`@${settings?.name ?? scout.name}\\b`, "iu").test(body)
			const asks = (mentioned || settings?.mentionsOnly === false) && $.model.working?.status !== "running"
			if (!asks) return $.evolve({ posts: (all) => [...all, post], sent: (n) => n + 1, error: null }).run(PostMessage.make({ channel: channel.id, id, body, at, attachments }).pipe(settle))
			const reply = `${channel.id}-${next}-${$.model.sent + 1}`
			return $.evolve({ posts: (all) => [...all, post], sent: (n) => n + 2, error: null, working: { id: reply, at, body: "", status: "running" as const } }).run(
				PostMessage.make({ channel: channel.id, id, body, at, attachments }).pipe(settle),
				AskScout.make({ channel: channel.id, id: reply, body, at }),
			)
		},
		PressedStop: ($) => $.model.working?.status !== "running" ? $.model
			: $.evolve({ working: (w) => (w === null ? w : { ...w, status: "stopped" as const }) }).run(Command.interrupt(AskScout)),
		Streamed: ($, { id, text }) => $.model.working?.id !== id ? $.model : $.evolve({ working: (w) => (w === null ? w : { ...w, body: w.body + text }) }),
		Completed: ($, { id }) => $.model.working?.id !== id ? $.model : $.evolve({ working: (w) => (w === null ? w : { ...w, status: "succeeded" as const }) }),
		Posted: ($, { id }) => $.evolve({ posts: (all) => all.filter((p) => p.message.id !== id) }),
		FailedPost: ($, { id, reason }) => $.evolve({ posts: (all) => all.map((p) => (p.message.id === id ? { ...p, failed: reason } : p)) }),
		PressedThread: ($, { id }) =>
			$.run(Router.push(TeamAssistantRoute, TeamAssistantRoute.Thread({ params: { channel: $.props.channel, thread: id } })).pipe(Command.asNoop)),
		PressedDismiss: ($, { message }) => $.evolve({ dismissed: (all) => [...all, message] }).run(DismissMessage.make({ message }).pipe(Command.asNoop)),
		Reacted: ($, reaction) => $.evolve({ reactions: (all) => [...all, reaction], picking: null })
			.run(React.make(reaction).pipe(Command.map(() => ChannelScreenMessage.SettledReact({ message: reaction.message, emoji: reaction.emoji })), Command.afterRefetch("3 seconds"))),
		SettledReact: ($, { message, emoji }) => {
			const index = $.model.reactions.findIndex((r) => r.message === message && r.emoji === emoji)
			return index < 0 ? $.model : $.evolve({ reactions: (all) => all.filter((_, i) => i !== index) })
		},
		ToggledPicker: ($, { message, open }) => $.evolve({ picking: open ? message : null }),
		PickedApproval: ($, { approval, message, digest, choice }) => {
			if ($.model.answer?._tag === "Pending" || !AsyncResult.isSuccess($.queries.detail)) return $.model
			const id = `${$.props.channel}-${$.queries.detail.value.next}-${$.model.sent}`
			return $.evolve({ answer: { _tag: "Pending", request: approval } satisfies Outcome, sent: (n) => n + 1 }).run(
				AnswerApproval.make({ message, digest, choice, id, at: $.props.now }).pipe(Command.match({
					onSuccess: () => ChannelScreenMessage.Answered(),
					onFailure: (e) => ChannelScreenMessage.FailedAnswer({ approval, reason: e.reason }),
				})),
			)
		},
		Answered: ($) => $.evolve({ answer: null }),
		FailedAnswer: ($, { approval, reason }) => $.evolve({ answer: { _tag: "Refused", request: approval, reason } satisfies Outcome }),
		PressedRetry: ($) => $.run(ReloadTeam.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { channel: id, thread } = h.props
		const settings = AsyncResult.getOrElse(h.queries.settings, () => undefined)
		const scoutName = settings?.name ?? scout.name
		const sending = new Map(model.posts.map((p) => [p.message.id, p.failed] as const))
		const missing = AsyncResult.isFailure(h.queries.detail) && Option.exists(AsyncResult.error(h.queries.detail), (e) => e._tag === "ChannelNotFound")
		if (missing) {
			return h.view.style({ ...s.screen, justifyContent: "center" }).children(
				EmptyState(h, { title: "This channel doesn't exist", hint: "It may have been archived, or the link is mistyped.", headingLevel: 2 }))
		}
		// the reader's reactions on their way, over what the channel has
		const withMine = (m: ChannelMessage): ChannelMessage => {
			const mine = model.reactions.filter((r) => r.message === m.id)
			return mine.length === 0 ? m : { ...m, reactions: mine.reduce((all, r) => toggleReaction(all, r.emoji, r.on, me.name), m.reactions ?? []) }
		}
		const reacting = {
			onReact: (message: string, emoji: string, on: boolean) => ChannelScreenMessage.Reacted({ message, emoji, on }),
			picker: { open: model.picking, onOpenChange: (message: string, open: boolean) => ChannelScreenMessage.ToggledPicker({ message, open }) },
		}
		const list = (messages: ReadonlyArray<ChannelMessage>, approvals: ReadonlyArray<ChannelApproval>, header?: Native.NoTextInput<typeof ChannelScreenMessage.Type>) => {
			const all = messages.filter((m) => !model.dismissed.includes(m.id)).map(withMine)
			const options = {
				sending,
				...reacting,
				onDismiss: (message: string) => ChannelScreenMessage.PressedDismiss({ message }),
				extra: (m: ChannelMessage) => {
					const approval = approvals.find((a) => a.message === m.id)
					return approval === undefined ? undefined : h.view.key(approval.id).children(Approval(h, {
						key: approval.id,
						props: { ...approval, actor: { ...scout, name: scoutName }, can: ["answer"], outcome: model.answer },
						onEmit: only({ RequestedPick: ({ choice }) => ChannelScreenMessage.PickedApproval({ approval: approval.id, message: approval.message, digest: approval.digest, choice }) }),
					}))
				},
				...(thread === null ? { onOpenThread: (message: string) => ChannelScreenMessage.PressedThread({ id: message }) } : {}),
			}
			return VirtualList(h, {
				props: { keys: all.map((m) => m.id), itemSize: 72, initialCount: 24, followEnd: true, scrollTo: { target: { _tag: "End" } } },
				view: (v) =>
					v.list(h.scroll.style(s.list).contentContainerStyle(s.content).prop("accessibilityLabel", thread === null ? "Messages" : "Replies")).children(
						header ?? null,
						...v.items.map((index) => v.item({ element: MessageRow(h, all[index]!, all[index - 1], options), index })),
					),
			})
		}
		const composer = (label: string, placeholder: string, running: boolean) =>
			h.view.style(s.composer).children(
				model.error !== null && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(model.error),
				Composer(h, {
					key: thread === null ? `composer-${id}` : `reply-${thread}`,
					props: { label, placeholder, mentionables: members, running, attachments: true },
					onEmit: only({
						RequestedSend: ({ text, mentions, files }) => ChannelScreenMessage.Sent({ text, mentions: mentions ?? [], files: files ?? [] }),
						RequestedStop: () => ChannelScreenMessage.PressedStop(),
					}),
				}),
			)
		return h.view.style(s.screen).prop("testID", thread === null ? `channel-${id}` : `thread-${thread}`).children(
			Loaded(h, h.queries.detail, {
				label: `Loading #${id}`,
				failed: `Couldn't load #${id}.`,
				retry: ChannelScreenMessage.PressedRetry(),
				ready: (detail) => {
					const name = detail.channel.name
					const stored = detail.messages
					const has = new Set(stored.map((m) => m.id))
					const mine = model.posts.map((p) => p.message).filter((m) => !has.has(m.id))
					if (thread === null) {
						const working = model.working !== null && !has.has(model.working.id) ? model.working : null
						const scoutMessage: ReadonlyArray<ChannelMessage> = working === null ? [] : [{
							id: working.id, actor: scout, onBehalfOf: me, at: working.at, body: working.body,
							status: working.status === "running" ? { status: "running" as const, label: workingLabel(name) }
								: working.status === "stopped" ? { status: "stopped" as const, label: "Stopped" } : { status: "succeeded" as const, label: `Read #${name}` },
						}]
						return h.view.style(s.screen).children(
							list([...stored, ...mine, ...scoutMessage], detail.approvals, h.text.style(s.topic).children(detail.channel.topic)),
							composer(`Message #${name}`, `Message #${name}, @${scoutName} to ask`, working?.status === "running"),
						)
					}
					return h.view.style(s.screen).children(
						Loaded(h, h.queries.thread, {
							label: "Loading replies",
							failed: "Couldn't load this thread.",
							retry: ChannelScreenMessage.PressedRetry(),
							ready: ({ parent, replies }) => {
								const stored = new Set(replies.map((m) => m.id))
								return list([...replies, ...mine.filter((m) => !stored.has(m.id))], detail.approvals, h.view.style(s.parent).children(
									MessageRow(h, withMine(parent), undefined, reacting),
									h.text.style(s.count).children(`${replies.length} ${replies.length === 1 ? "reply" : "replies"}`),
								))
							},
						}),
						composer("Reply", `Reply, @${scoutName} to ask`, false),
					)
				},
			}),
		)
	},
})
