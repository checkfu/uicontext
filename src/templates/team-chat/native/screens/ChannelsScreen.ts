import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { localeSource } from "../../../../locale/key.ts"
import { Button } from "../../../../native/Button.ts"
import { ChannelBrowser } from "../../../../native/ChannelBrowser.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { channelNameOf, channelNameProblem, MessagesTag, WorkspaceTag } from "../../domain/Chat.ts"
import { GetMe } from "../../queries/GetMe.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { TeamChatRoute } from "../../routes.ts"
import { Chat } from "../../services/Chat.ts"
import { Loaded } from "../Loaded.ts"

// Every channel the reader may see, on a phone: the browser's Channel Browser, and a sheet for a new
// channel. Opening one pushes its conversation.

export const ChannelsScreenMessage = UiSchema.TaggedEnum({
	RequestedMembership: { request: Schema.String, channel: Schema.String, join: Schema.Boolean },
	AnsweredMembership: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	PressedChannel: { channel: Schema.String },
	RequestedCreate: { name: Schema.String },
	ChangedName: { value: Schema.String },
	ToggledPrivate: { on: Schema.Boolean },
	ChangedTopic: { value: Schema.String },
	PressedCreate: {},
	ClosedCreate: {},
	Created: { id: Schema.String },
	FailedCreate: { reason: Schema.String },
	PressedRetry: {},
})

/** Joins or leaves a channel. */
export class ChangeMembership extends Command.Service<ChangeMembership>()("team-chat/native/ChangeMembership", {
	args: { request: Schema.String, channel: Schema.String, join: Schema.Boolean },
	success: ChannelsScreenMessage,
	invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ request, channel, join }) =>
		(join ? chat.join(channel) : chat.leave(channel)).pipe(Effect.match({
			onSuccess: () => ChannelsScreenMessage.AnsweredMembership({ request, reason: null }),
			onFailure: ({ reason }) => ChannelsScreenMessage.AnsweredMembership({ request, reason }),
		}))))
}

/** Makes a new channel with the reader in it. */
export class CreateChannel extends Command.Service<CreateChannel>()("team-chat/native/CreateChannel", {
	args: { name: Schema.String, private: Schema.Boolean, topic: Schema.String },
	success: ChannelsScreenMessage,
	invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (channel) =>
		chat.createChannel(channel).pipe(Effect.match({
			onSuccess: (id) => ChannelsScreenMessage.Created({ id }),
			onFailure: ({ reason }) => ChannelsScreenMessage.FailedCreate({ reason }),
		}))))
}

const open = (id: string) => Router.push(TeamChatRoute, TeamChatRoute.Conversation({ params: { id }, search: {} })).pipe(Command.asNoop)

const Creating = Schema.Struct({ name: Schema.String, private: Schema.Boolean, topic: Schema.String, tried: Schema.Boolean, busy: Schema.Boolean, error: Schema.NullOr(Schema.String) })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	content: { padding: t.space.lg },
	form: { gap: t.space.md },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const ChannelsScreen = Native.component({
	name: "ChannelsScreen",
	props: Schema.Struct({ create: Schema.optional(Schema.String) }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), creating: Schema.NullOr(Creating) }),
	message: ChannelsScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) }, me: { query: GetMe, args: () => ({}) } },
}).make({
	init: ($) => ({ outcome: null, creating: $.props.create === undefined ? null : { name: $.props.create, private: false, topic: "", tried: false, busy: false, error: null } }),
	update: {
		RequestedMembership: ($, args) => $.evolve({ outcome: pending(args.request) }).run(ChangeMembership.make(args)),
		AnsweredMembership: ($, { request, reason }) => $.evolve({ outcome: reason === null ? accepted(request) : refused(request, reason) }),
		PressedChannel: ($, { channel }) => $.run(open(channel)),
		RequestedCreate: ($, { name }) => $.evolve({ creating: { name, private: false, topic: "", tried: false, busy: false, error: null } }),
		ChangedName: ($, { value }) => $.evolve({ creating: (c) => (c === null ? null : { ...c, name: value, error: null }) }),
		ToggledPrivate: ($, { on }) => $.evolve({ creating: (c) => (c === null ? null : { ...c, private: on }) }),
		ChangedTopic: ($, { value }) => $.evolve({ creating: (c) => (c === null ? null : { ...c, topic: value }) }),
		PressedCreate: ($) => {
			const c = $.model.creating
			if (c === null || c.busy) return $.model
			const conversations = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.conversations : []
			if (channelNameProblem(channelNameOf(c.name), conversations) !== null) return $.evolve({ creating: { ...c, tried: true } })
			return $.evolve({ creating: { ...c, tried: true, busy: true, error: null } }).run(CreateChannel.make({ name: c.name, private: c.private, topic: c.topic }))
		},
		ClosedCreate: ($) => ($.model.creating?.busy === true ? $.model : $.evolve({ creating: null })),
		Created: ($, { id }) => $.evolve({ creating: null }).run(open(id)),
		FailedCreate: ($, { reason }) => $.evolve({ creating: (c) => (c === null ? null : { ...c, busy: false, error: reason }) }),
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const me = AsyncResult.isSuccess(h.queries.me) ? h.queries.me.value.person.id : ""
		const c = model.creating
		return h.view.style(s.screen).prop("testID", "channels").children(
			Loaded(h, h.queries.workspace, {
				label: "Loading channels",
				failed: "Couldn't load the channels.",
				retry: ChannelsScreenMessage.PressedRetry(),
				ready: ({ conversations }) => {
					const problem = c === null || !c.tried ? null : channelNameProblem(channelNameOf(c.name), conversations)
					const clean = channelNameOf(c?.name ?? "")
					return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
						ChannelBrowser(h, {
							key: "browse",
							props: {
								id: "team-chat-channels",
								can: ["join", "leave", "create"],
								outcome: model.outcome,
								channels: conversations
									.filter((x) => x.kind === "public" || (x.kind === "private" && x.members.includes(me)))
									.map((x) => ({
										id: x.id, name: x.name, members: x.memberCount, joined: x.members.includes(me),
										...(x.topic === undefined ? {} : { topic: x.topic }),
										...(x.kind === "private" ? { private: true } : {}),
										...(x.id === "general" ? { stays: "Everyone is in #general." } : {}),
										...(x.archived === true ? { archived: true } : {}),
									})),
							},
							onEmit: {
								RequestedJoin: ({ request, channel }) => ChannelsScreenMessage.RequestedMembership({ request, channel, join: true }),
								RequestedLeave: ({ request, channel }) => ChannelsScreenMessage.RequestedMembership({ request, channel, join: false }),
								RequestedOpen: ({ channel }) => ChannelsScreenMessage.PressedChannel({ channel }),
								RequestedCreate: ({ name }) => ChannelsScreenMessage.RequestedCreate({ name }),
							},
						}),
						Sheet(h, {
							key: "new-channel",
							open: c !== null,
							title: "Create a channel",
							onOpenChange: (isOpen) => (isOpen ? undefined : ChannelsScreenMessage.ClosedCreate()),
							children: h.view.style(s.form).children(
								TextField(h, {
									label: "Name",
									value: c?.name ?? "",
									onChange: (value) => ChannelsScreenMessage.ChangedName({ value }),
									autoCapitalize: "none",
									placeholder: "launch-q4",
									hint: clean === "" ? "Lowercase, with hyphens: #launch-q4" : `It will be #${clean}`,
									testID: "new-channel-name",
									...(problem === null ? {} : { error: problem }),
								}),
								Switch(h, { checked: c?.private ?? false, label: "Private", description: "Only people you invite can see it.", onToggle: (on) => ChannelsScreenMessage.ToggledPrivate({ on }) }),
								TextField(h, { label: "What it's for", value: c?.topic ?? "", optional: true, multiline: true, onChange: (value) => ChannelsScreenMessage.ChangedTopic({ value }) }),
								c?.error != null && h.text.style(s.error).prop("role", "alert").children(c.error),
								Button(h, { label: "Create", tone: "primary", emphasis: "solid", busy: c?.busy === true, onPress: ChannelsScreenMessage.PressedCreate() }),
							),
						}),
					)
				},
			}),
		)
	},
})
