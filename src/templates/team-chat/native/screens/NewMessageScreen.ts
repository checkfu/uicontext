import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeSource } from "../../../../locale/key.ts"
import { Button } from "../../../../native/Button.ts"
import { CheckboxGroup } from "../../../../native/CheckboxGroup.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { existingDm, MessagesTag, WorkspaceTag } from "../../domain/Chat.ts"
import { GetMe } from "../../queries/GetMe.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { TeamChatRoute } from "../../routes.ts"
import { Chat } from "../../services/Chat.ts"
import { Loaded } from "../Loaded.ts"

// A new DM on a phone: tick one person, or up to eight for a group, and open it. A conversation
// that already exists with exactly them opens with its history.

export const NewMessageScreenMessage = UiSchema.TaggedEnum({
	ChangedQuery: { value: Schema.String },
	PickedPeople: { people: Schema.Array(Schema.String) },
	PressedOpen: {},
	Opened: { id: Schema.String },
	Failed: { reason: Schema.String },
	PressedRetry: {},
})

/** The DM or group DM with these people: the one that exists, else a new one. */
export class OpenDm extends Command.Service<OpenDm>()("team-chat/native/OpenDm", {
	args: { people: Schema.Array(Schema.String) },
	success: NewMessageScreenMessage,
	invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ people }) =>
		chat.openDm(people).pipe(Effect.match({
			onSuccess: (id) => NewMessageScreenMessage.Opened({ id }),
			onFailure: ({ reason }) => NewMessageScreenMessage.Failed({ reason }),
		}))))
}

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	content: { padding: t.space.lg, gap: t.space.md },
	hint: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const NewMessageScreen = Native.component({
	name: "NewMessageScreen",
	props: Schema.Struct({}),
	model: Schema.Struct({ query: Schema.String, picked: Schema.Array(Schema.String), busy: Schema.Boolean, error: Schema.NullOr(Schema.String) }),
	message: NewMessageScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) }, me: { query: GetMe, args: () => ({}) } },
}).make({
	init: () => ({ query: "", picked: [], busy: false, error: null }),
	update: {
		ChangedQuery: ($, { value }) => $.evolve({ query: value }),
		PickedPeople: ($, { people }) => $.evolve({ picked: people, error: null }),
		PressedOpen: ($) => ($.model.busy || $.model.picked.length === 0 ? $.model : $.evolve({ busy: true, error: null }).run(OpenDm.make({ people: $.model.picked }))),
		Opened: ($, { id }) => $.evolve({ busy: false }).run(Router.replace(TeamChatRoute, TeamChatRoute.Conversation({ params: { id }, search: {} })).pipe(Command.asNoop)),
		Failed: ($, { reason }) => $.evolve({ busy: false, error: reason }),
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const me = AsyncResult.isSuccess(h.queries.me) ? h.queries.me.value.person.id : ""
		return h.view.style(s.screen).prop("testID", "new-message").children(
			Loaded(h, h.queries.workspace, {
				label: "Loading people",
				failed: "Couldn't load the people.",
				retry: NewMessageScreenMessage.PressedRetry(),
				ready: ({ people, conversations }) => {
					const q = model.query.trim().toLowerCase()
					// picked people stay listed while the search narrows the rest
					const shown = people.filter((p) => p.kind === "person" && p.id !== me && (q === "" || model.picked.includes(p.id) || p.name.toLowerCase().includes(q)))
					const n = model.picked.length
					const existing = existingDm(conversations, me, model.picked)
					return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
						TextField(h, { label: "Search people", value: model.query, onChange: (value) => NewMessageScreenMessage.ChangedQuery({ value }), autoCapitalize: "none", testID: "new-message-search" }),
						CheckboxGroup(h, {
							legend: "To",
							description: "One person, or up to eight for a group.",
							options: shown.map((p) => ({ value: p.id, label: p.name, ...(p.title === undefined ? {} : { description: p.title }) })),
							value: model.picked,
							max: 8,
							onChange: (value) => NewMessageScreenMessage.PickedPeople({ people: value }),
							testID: "new-message-to",
						}),
						n > 0 && h.text.style(s.hint).children(existing !== undefined ? "You already have this conversation. It opens with your history." : n === 1 ? "Starts a direct message." : `Starts a group of ${n + 1}, with you.`),
						model.error !== null && h.text.style(s.error).prop("role", "alert").children(model.error),
						Button(h, { label: existing !== undefined ? "Open conversation" : "Start conversation", tone: "primary", emphasis: "solid", busy: model.busy, disabled: n === 0, onPress: NewMessageScreenMessage.PressedOpen(), testID: "new-message-open" }),
					)
				},
			}),
		)
	},
})
