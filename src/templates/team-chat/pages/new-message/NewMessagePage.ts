import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { Button } from "../../../../Button.ts"
import { MultiSelect } from "../../../../MultiSelect.ts"
import { PageBar } from "../../../../AppFrame.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space } from "../../../../tokens.stylex.ts"
import { Conversation, existingDm, MessagesTag, Person, WorkspaceTag } from "../../domain/Chat.ts"
import { TeamChatRoute } from "../../routes.ts"
import { Chat, ChatLive } from "../../services/Chat.ts"

// `/new-message`: pick one person for a DM, or up to eight for a group DM. If that conversation
// exists it opens; otherwise it starts empty.

export const NewMessagePageMessage = UiSchema.TaggedEnum({
	PickedPeople: { people: Schema.Array(Schema.String) },
	ClickedOpen: {},
	Opened: { id: Schema.String },
	Failed: { reason: Schema.String },
})

/** The DM or group DM with these people: the one that exists, else a new one. */
export class OpenDm extends Command.Service<OpenDm>()("team-chat/OpenDm", {
	args: { people: Schema.Array(Schema.String) },
	success: NewMessagePageMessage,
	invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ people }) =>
		chat.openDm(people).pipe(Effect.match({
			onSuccess: (id) => NewMessagePageMessage.Opened({ id }),
			onFailure: ({ reason }) => NewMessagePageMessage.Failed({ reason }),
		}))))
}

const styles = stylex.create({
	// the page's header row over its scrolling body
	column: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0 },
	page: { display: "grid", alignContent: "start", gap: space.lg, padding: { default: space.xl, "@container (max-width: 639px)": space.md }, minWidth: 0, maxWidth: 560, overflowY: "auto", overscrollBehavior: "contain", flexGrow: 1 },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	actions: { display: "flex", gap: space.sm },
})

export const NewMessagePageNoDeps = Html.component({
	name: "NewMessagePage",
	props: Schema.Struct({ me: Schema.String, people: Schema.Array(Person), conversations: Schema.Array(Conversation) }),
	model: Schema.Struct({ picked: Schema.Array(Schema.String), busy: Schema.Boolean, error: Schema.NullOr(Schema.String) }),
	message: NewMessagePageMessage,
}).make({
	init: () => ({ picked: [], busy: false, error: null }),
	update: {
		PickedPeople: ($, { people }) => $.evolve({ picked: people, error: null }),
		ClickedOpen: ($) => ($.model.busy || $.model.picked.length === 0 ? $.model : $.evolve({ busy: true, error: null }).run(OpenDm.make({ people: $.model.picked }))),
		Opened: ($, { id }) => $.evolve({ busy: false }).run(Router.push(TeamChatRoute, TeamChatRoute.Conversation({ params: { id }, search: {} })).pipe(Command.asNoop)),
		Failed: ($, { reason }) => $.evolve({ busy: false, error: reason }),
	},
	view: (h, model) => {
		const { me, people, conversations } = h.props
		const existing = existingDm(conversations, me, model.picked)
		const n = model.picked.length
		return h.div.attrs(sx(styles.column)).children(
			PageBar(h, { trail: [{ label: "New message" }] }),
			h.div.attrs(sx(styles.page)).children(
				MultiSelect(h, {
					key: "to",
					props: {
						label: "To",
						placeholder: "Search by name",
						options: people.filter((p) => p.kind === "person" && p.id !== me).map((p) => ({
							value: p.id, label: p.name, glyph: { _tag: "Person" as const, id: p.id, name: p.name, agent: false, presence: p.presence },
							...(p.title === undefined ? {} : { description: p.title }),
						})),
						selected: model.picked,
						max: 8,
						description: "One person for a direct message, or up to eight for a group.",
					},
					onEmit: { RequestedChange: ({ selected }) => NewMessagePageMessage.PickedPeople({ people: selected }) },
				}),
				h.p.attrs({ role: "status", ...sx(styles.hint) }).children(
					n === 0 ? null : existing !== undefined ? `You already have a conversation with ${n === 1 ? "them" : "these people"}. It opens with your history.` : n === 1 ? "Starts a direct message." : `Starts a group of ${n + 1}, with you.`,
				),
				model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
				h.div.attrs(sx(styles.actions)).children(
					Button(h, { tone: "primary" }).disabled(n === 0 || model.busy).on("click", NewMessagePageMessage.ClickedOpen()).children(model.busy ? "Opening…" : existing !== undefined ? "Open conversation" : "Start conversation"),
				),
			)
		)
	},
})

export const NewMessagePage = NewMessagePageNoDeps.pipe(Component.provide(OpenDm.layer.pipe(Layer.provide(ChatLive))))
