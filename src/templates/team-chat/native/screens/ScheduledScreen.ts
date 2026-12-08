import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Effect, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { Item } from "../../../../domain/Record.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../locale/key.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { RecordList } from "../../../../native/RecordList.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { MessagesTag, type ScheduledMessage, ScheduledTag, WorkspaceTag } from "../../domain/Chat.ts"
import { whenLabel } from "../../domain/Schedule.ts"
import { GetScheduled } from "../../queries/GetScheduled.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { conversationHref, TeamChatRoute, threadHref } from "../../routes.ts"
import { Chat } from "../../services/Chat.ts"
import { plain } from "../../../shared/plain.ts"
import { Loaded } from "../Loaded.ts"
import { conversationTitle } from "./ConversationScreen.ts"

// Scheduled on a phone: the reader's messages waiting to send, soonest first. A tap opens where it
// goes; a long press picks some, to send now or cancel. A send that fails says why.

export const ScheduledScreenMessage = UiSchema.TaggedEnum({
	PressedItem: { id: Schema.String },
	PressedAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	Settled: { id: Schema.String },
	Failed: { id: Schema.String, reason: Schema.String },
	PressedRetry: {},
})

export class SendScheduledNow extends Command.Service<SendScheduledNow>()("team-chat/native/SendScheduledNow", {
	args: { id: Schema.String, at: Schema.String }, success: ScheduledScreenMessage, invalidates: () => [ScheduledTag, MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (send) => chat.sendScheduled(send).pipe(Effect.match({
		onSuccess: () => ScheduledScreenMessage.Settled({ id: send.id }),
		onFailure: ({ reason }) => ScheduledScreenMessage.Failed({ id: send.id, reason }),
	}))))
}

export class CancelScheduled extends Command.Service<CancelScheduled>()("team-chat/native/CancelScheduled", {
	args: { id: Schema.String }, invalidates: () => [ScheduledTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ id }) => chat.cancelScheduled(id)))
}

const actions = [
	{ id: "send", label: "Send now", tone: "accent" as const },
	{ id: "cancel", label: "Cancel", tone: "danger" as const },
]

const hrefOf = (message: ScheduledMessage) => (message.parent === null ? conversationHref(message.conversation) : threadHref(message.conversation, message.parent))

const styles = themed((t) => ({ screen: { flex: 1, backgroundColor: t.color.panel } } as const))

export const ScheduledScreen = Native.component({
	name: "ScheduledScreen",
	props: Schema.Struct({ now: Schema.String }),
	// sent or cancelled here, hidden before the refetch; `round` clears the selection after an action
	model: Schema.Struct({ gone: Schema.Array(Schema.String), failed: Schema.NullOr(Schema.String), round: Schema.Number }),
	message: ScheduledScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { scheduled: { query: GetScheduled, args: () => ({}) }, workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({ gone: [], failed: null, round: 0 }),
	update: {
		PressedItem: ($, { id }) => {
			const message = AsyncResult.getOrElse($.queries.scheduled, () => []).find((m) => m.id === id)
			const route = message === undefined ? Option.none() : TeamChatRoute.parse(hrefOf(message))
			return Option.match(route, { onNone: () => $.model, onSome: (r) => $.run(Router.push(TeamChatRoute, r).pipe(Command.asNoop)) })
		},
		PressedAction: ($, { action, items }) =>
			$.evolve({ gone: (all) => [...all, ...items], failed: () => null, round: (n) => n + 1 }).run(
				...items.map((id) => (action === "send" ? SendScheduledNow.make({ id, at: $.props.now }) : CancelScheduled.make({ id }))),
			),
		Settled: ($) => $.model,
		Failed: ($, { id, reason }) => $.evolve({ gone: (all) => all.filter((g) => g !== id), failed: () => reason }),
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const gone = new Set(model.gone)
		const conversations = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.conversations : []
		const where = (id: string) => {
			const found = conversations.find((c) => c.id === id)
			return found === undefined ? id : conversationTitle(found)
		}
		const locale = localeRead(h)?.locale
		// when it goes, as the browser says it: "Tomorrow at 8:00 AM"
		const itemOf = (message: ScheduledMessage): Item => ({
			id: message.id,
			title: plain(message.body).split("\n")[0] ?? "",
			href: hrefOf(message),
			note: `${whenLabel(message.at, h.props.now, locale)} · ${message.parent === null ? "To" : "Reply in"} ${where(message.conversation)}`,
			values: {},
		})
		return h.view.style(s.screen).prop("testID", "scheduled").children(
			Loaded(h, h.queries.scheduled, {
				label: "Loading scheduled messages",
				failed: "Couldn't load your scheduled messages.",
				retry: ScheduledScreenMessage.PressedRetry(),
				ready: (scheduled) =>
					RecordList(h, {
						key: `scheduled-${model.round}`,
						props: {
							label: "Scheduled",
							records: scheduled.filter((m) => !gone.has(m.id)).toSorted((a, b) => a.at.localeCompare(b.at)).map(itemOf),
							fields: [],
							actions,
							notice: model.failed === null ? null : `Not sent: ${model.failed}`,
							empty: { title: "Nothing scheduled", hint: "Messages you schedule wait here until they send." },
						},
						onEmit: only({
							RequestedOpen: ({ item }) => ScheduledScreenMessage.PressedItem({ id: item }),
							RequestedAction: ({ action, items }) => ScheduledScreenMessage.PressedAction({ action, items }),
						}),
					}),
			}),
		)
	},
})
