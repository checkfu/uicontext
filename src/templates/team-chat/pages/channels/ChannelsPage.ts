import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { ChannelBrowser } from "../../../../ChannelBrowser.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { PageBar } from "../../../../AppFrame.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { NewChannelDialog } from "../../components/NewChannelDialog.ts"
import { channelNameOf, channelNameProblem, Conversation, MessagesTag, WorkspaceTag } from "../../domain/Chat.ts"
import { TeamChatRoute } from "../../routes.ts"
import { Chat, ChatLive } from "../../services/Chat.ts"

// `/channels`: every channel the reader may see, to join, leave or open, and a form for a new one.
// A public channel lists whether or not they're in it; a private one only when they are.

export const ChannelsPageMessage = UiSchema.TaggedEnum({
	RequestedMembership: { request: Schema.String, channel: Schema.String, join: Schema.Boolean },
	AnsweredMembership: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	RequestedOpen: { channel: Schema.String },
	RequestedCreate: { name: Schema.String },
	UpdatedName: { value: Schema.String },
	ToggledPrivate: { on: Schema.Boolean },
	UpdatedTopic: { value: Schema.String },
	ClickedConfirmCreate: {},
	ClosedCreate: {},
	CreatedChannel: { id: Schema.String },
	FailedCreate: { reason: Schema.String },
})
type ChannelsPageMessage = typeof ChannelsPageMessage.Type

/** Joins or leaves a channel. */
export class ChangeMembership extends Command.Service<ChangeMembership>()("team-chat/ChangeMembership", {
	args: { request: Schema.String, channel: Schema.String, join: Schema.Boolean },
	success: ChannelsPageMessage,
	invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ request, channel, join }) =>
		(join ? chat.join(channel) : chat.leave(channel)).pipe(Effect.match({
			onSuccess: () => ChannelsPageMessage.AnsweredMembership({ request, reason: null }),
			onFailure: ({ reason }) => ChannelsPageMessage.AnsweredMembership({ request, reason }),
		}))))
}

/** Makes a new channel with the reader in it. */
export class CreateChannel extends Command.Service<CreateChannel>()("team-chat/CreateChannel", {
	args: { name: Schema.String, private: Schema.Boolean, topic: Schema.String },
	success: ChannelsPageMessage,
	invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (channel) =>
		chat.createChannel(channel).pipe(Effect.match({
			onSuccess: (id) => ChannelsPageMessage.CreatedChannel({ id }),
			onFailure: ({ reason }) => ChannelsPageMessage.FailedCreate({ reason }),
		}))))
}

const open = (id: string) => Router.push(TeamChatRoute, TeamChatRoute.Conversation({ params: { id }, search: {} })).pipe(Command.asNoop)

const Creating = Schema.Struct({ name: Schema.String, private: Schema.Boolean, topic: Schema.String, tried: Schema.Boolean, busy: Schema.Boolean, error: Schema.NullOr(Schema.String) })

const styles = stylex.create({
	// the page's header row over its scrolling body
	column: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0 },
	page: { display: "grid", alignContent: "start", gap: space.lg, padding: space.xl, minWidth: 0, overflowY: "auto", overscrollBehavior: "contain", flexGrow: 1 },
})

export const ChannelsPageNoDeps = Html.component({
	name: "ChannelsPage",
	props: Schema.Struct({
		me: Schema.String,
		conversations: Schema.Array(Conversation),
		/** the workspace is still on its way: grey rows, not "no channels" */
		loading: Schema.optional(Schema.Boolean),
		/** a name to start the new-channel form with: the form is open */
		create: Schema.optional(Schema.String),
	}),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), creating: Schema.NullOr(Creating) }),
	message: ChannelsPageMessage,
}).make({
	init: ($) => ({ outcome: null, creating: $.props.create === undefined ? null : { name: $.props.create, private: false, topic: "", tried: false, busy: false, error: null } }),
	update: {
		RequestedMembership: ($, args) => $.evolve({ outcome: pending(args.request) }).run(ChangeMembership.make(args)),
		AnsweredMembership: ($, { request, reason }) => $.evolve({ outcome: reason === null ? accepted(request) : refused(request, reason) }),
		RequestedOpen: ($, { channel }) => $.run(open(channel)),
		RequestedCreate: ($, { name }) => $.evolve({ creating: { name, private: false, topic: "", tried: false, busy: false, error: null } }),
		UpdatedName: ($, { value }) => $.evolve({ creating: (c) => (c === null ? null : { ...c, name: value, error: null }) }),
		ToggledPrivate: ($, { on }) => $.evolve({ creating: (c) => (c === null ? null : { ...c, private: on }) }),
		UpdatedTopic: ($, { value }) => $.evolve({ creating: (c) => (c === null ? null : { ...c, topic: value }) }),
		ClickedConfirmCreate: ($) => {
			const c = $.model.creating
			if (c === null || c.busy) return $.model
			if (channelNameProblem(channelNameOf(c.name), $.props.conversations) !== null) return $.evolve({ creating: { ...c, tried: true } })
			return $.evolve({ creating: { ...c, tried: true, busy: true, error: null } }).run(CreateChannel.make({ name: c.name, private: c.private, topic: c.topic }))
		},
		ClosedCreate: ($) => ($.model.creating?.busy === true ? $.model : $.evolve({ creating: null })),
		CreatedChannel: ($, { id }) => $.evolve({ creating: null }).run(open(id)),
		FailedCreate: ($, { reason }) => $.evolve({ creating: (c) => (c === null ? null : { ...c, busy: false, error: reason }) }),
	},
	view: (h, model) => {
		const { me, conversations } = h.props
		const channels = conversations
			.filter((c) => (c.kind === "public" || c.kind === "private") && (c.kind === "public" || c.members.includes(me)))
			.map((c) => ({
				id: c.id, name: c.name, members: c.memberCount, joined: c.members.includes(me),
				...(c.topic === undefined ? {} : { topic: c.topic }),
				...(c.kind === "private" ? { private: true } : {}),
				...(c.id === "general" ? { stays: "Everyone is in #general." } : {}),
				...(c.archived === true ? { archived: true } : {}),
			}))
		const c = model.creating
		const problem = c === null || !c.tried ? null : channelNameProblem(channelNameOf(c.name), conversations)
		return h.div.attrs(sx(styles.column)).children(
			PageBar(h, { trail: [{ label: "Channels" }] }),
			h.div.attrs(sx(styles.page)).children(
				h.props.loading === true ? SkeletonList(h, { label: "Loading channels", shape: "rows", count: 6 }) : ChannelBrowser(h, {
					key: "browse",
					props: { id: "team-chat-channels", channels, can: ["join", "leave", "create"], outcome: model.outcome },
					onEmit: {
						RequestedJoin: ({ request, channel }) => ChannelsPageMessage.RequestedMembership({ request, channel, join: true }),
						RequestedLeave: ({ request, channel }) => ChannelsPageMessage.RequestedMembership({ request, channel, join: false }),
						RequestedOpen: ({ channel }) => ChannelsPageMessage.RequestedOpen({ channel }),
						RequestedCreate: ({ name }) => ChannelsPageMessage.RequestedCreate({ name }),
					},
				}),
				NewChannelDialog(h, {
					open: c !== null,
					name: c?.name ?? "",
					private: c?.private ?? false,
					topic: c?.topic ?? "",
					problem,
					error: c?.error ?? null,
					busy: c?.busy ?? false,
					onName: (value) => ChannelsPageMessage.UpdatedName({ value }),
					onPrivate: (on) => ChannelsPageMessage.ToggledPrivate({ on }),
					onTopic: (value) => ChannelsPageMessage.UpdatedTopic({ value }),
					onConfirm: ChannelsPageMessage.ClickedConfirmCreate(),
					onClose: ChannelsPageMessage.ClosedCreate(),
				}),
			)
		)
	},
})

export const ChannelsPage = ChannelsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ChangeMembership.layer, CreateChannel.layer).pipe(Layer.provide(ChatLive)),
))
