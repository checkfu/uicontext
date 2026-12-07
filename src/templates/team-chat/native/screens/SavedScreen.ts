import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { Item, Property } from "../../../../domain/Record.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../locale/key.ts"
import { RecordList } from "../../../../native/RecordList.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { MessagesTag, type SavedItem, SavedTag, WorkspaceTag } from "../../domain/Chat.ts"
import { GetSaved } from "../../queries/GetSaved.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { conversationHref, TeamChatRoute, threadHref } from "../../routes.ts"
import { Chat } from "../../services/Chat.ts"
import { plain } from "../../../shared/plain.ts"
import { Loaded } from "../Loaded.ts"

// Saved on a phone: messages the reader kept for later, In progress above Done, the soonest
// reminder first. A tap opens the message; a long press picks some, to mark done or unsave.

export const SavedScreenMessage = UiSchema.TaggedEnum({
	PressedItem: { id: Schema.String },
	PressedAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	PressedRetry: {},
})

export class CompleteSaved extends Command.Service<CompleteSaved>()("team-chat/native/CompleteSaved", {
	args: { message: Schema.String, done: Schema.Boolean }, invalidates: () => [SavedTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (done) => chat.completeSaved(done)))
}

export class Unsave extends Command.Service<Unsave>()("team-chat/native/Unsave", {
	args: { message: Schema.String }, invalidates: () => [SavedTag, MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ message }) => chat.save({ message, on: false })))
}

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "open", label: "In progress" }, { value: "done", label: "Done" }] },
	{ key: "remind", label: "Remind", kind: "date" },
]

const actions = [
	{ id: "done", label: "Mark done" },
	{ id: "open", label: "Not done" },
	{ id: "unsave", label: "Unsave", tone: "danger" as const },
]

const hrefOf = (item: SavedItem) => (item.parent === null ? conversationHref(item.conversation) : threadHref(item.conversation, item.parent))

const itemOf = (saved: SavedItem): Item => ({
	id: saved.message.id,
	title: saved.message.deleted === true ? "This message was deleted." : plain(saved.message.body).split("\n")[0] ?? "",
	href: hrefOf(saved),
	note: `${saved.message.actor.name} in ${saved.where}`,
	values: { status: saved.done ? "done" : "open", remind: saved.remindAt },
})

const styles = themed((t) => ({ screen: { flex: 1, backgroundColor: t.color.panel } } as const))

export const SavedScreen = Native.component({
	name: "SavedScreen",
	props: Schema.Struct({}),
	// what the reader changed here, shown before the refetch; `round` clears the selection after an action
	model: Schema.Struct({ done: Schema.Record(Schema.String, Schema.Boolean), gone: Schema.Array(Schema.String), round: Schema.Number }),
	message: SavedScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { saved: { query: GetSaved, args: () => ({}) } },
}).make({
	init: () => ({ done: {}, gone: [], round: 0 }),
	update: {
		PressedItem: ($, { id }) => {
			const saved = AsyncResult.getOrElse($.queries.saved, () => []).find((s) => s.message.id === id)
			const route = saved === undefined ? Option.none() : TeamChatRoute.parse(hrefOf(saved))
			return Option.match(route, { onNone: () => $.model, onSome: (r) => $.run(Router.push(TeamChatRoute, r).pipe(Command.asNoop)) })
		},
		PressedAction: ($, { action, items }) => {
			if (action === "unsave") {
				return $.evolve({ gone: (all) => [...all, ...items], round: (n) => n + 1 }).run(...items.map((message) => Unsave.make({ message })))
			}
			const done = action === "done"
			return $.evolve({ done: (all) => ({ ...all, ...Object.fromEntries(items.map((id) => [id, done])) }), round: (n) => n + 1 }).run(
				...items.map((message) => CompleteSaved.make({ message, done })),
			)
		},
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const gone = new Set(model.gone)
		return h.view.style(s.screen).prop("testID", "saved").children(
			Loaded(h, h.queries.saved, {
				label: "Loading saved messages",
				failed: "Couldn't load your saved messages.",
				retry: SavedScreenMessage.PressedRetry(),
				ready: (saved) =>
					RecordList(h, {
						key: `saved-${model.round}`,
						props: {
							label: "Saved",
							records: saved
								.filter((item) => !gone.has(item.message.id))
								.map((item) => itemOf(model.done[item.message.id] === undefined ? item : { ...item, done: model.done[item.message.id]! })),
							fields,
							view: { groupBy: "status", sort: [{ key: "remind", direction: "asc" }] },
							actions,
							empty: { title: "Nothing saved", hint: "Save a message to come back to it." },
						},
						onEmit: only({
							RequestedOpen: ({ item }) => SavedScreenMessage.PressedItem({ id: item }),
							RequestedAction: ({ action, items }) => SavedScreenMessage.PressedAction({ action, items }),
						}),
					}),
			}),
		)
	},
})
