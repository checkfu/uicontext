import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { sx } from "../Sx.ts"
import { Approval } from "../Approval.ts"
import { Composer } from "../Composer.ts"
import { ConversationMessage, ConversationView } from "../Conversation.ts"
import { WorkspaceFrame, workspace } from "./WorkspaceFrame.ts"
import { only } from "../Emit.ts"
import { localeSource } from "../Locale.ts"

export const AgentWorkspaceEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedSend: { text: Schema.String, queued: Schema.Boolean },
	RequestedMessageAction: { message: Schema.String, action: Schema.String },
	RequestedAnswer: { id: Schema.String, digest: Schema.String, choice: Schema.String },
})

/** An agent conversation with a review pane. The app owns messages, sending, and approval outcomes. */
export const AgentWorkspace = /* @__PURE__ */ Html.component({
	name: "AgentWorkspace",
	props: Schema.Struct({
		workspace: Schema.String,
		title: Schema.String,
		messages: Schema.Array(ConversationMessage),
		me: Schema.String,
		busy: Schema.optional(Schema.Boolean),
		approval: Schema.optional(Approval.props),
		/** formats the messages' ISO times; the reader's own when left out */
		locale: Schema.optional(Schema.String),
		timeZone: Schema.optional(Schema.String),
	}),
	model: Schema.Struct({}),
	message: AgentWorkspaceEvents,
	events: AgentWorkspaceEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({}),
	update: ($, event) => $.emit(event),
	view: (h) => {
		const { workspace: name, title, messages, me, busy, approval, locale, timeZone } = h.props
		return WorkspaceFrame(h, name, title, h.div.attrs(approval === undefined ? {} : sx(workspace.columns, workspace.mainWide)).children(
			h.div.attrs(sx(workspace.pane)).children(
				messages.length === 0 ? h.p.attrs(sx(workspace.muted)).children("Start a conversation with your assistant.") :
					ConversationView(h, {
						props: { messages, me, label: "Conversation", locale, timeZone },
						onEmit: { RequestedAction: ({ message, action }) => AgentWorkspaceEvents.RequestedMessageAction({ message, action }) },
					}),
				Composer(h, {
					props: { label: "Message the assistant", busy },
					onEmit: only({ RequestedSend: ({ text, queued }) => AgentWorkspaceEvents.RequestedSend({ text, queued }) }),
				}),
			),
			approval !== undefined && h.aside.attrs({ "aria-label": "Review action", ...sx(workspace.pane, workspace.secondary) }).children(
				h.h3.attrs(sx(workspace.subtitle)).children("Review action"),
				Approval(h, {
					key: approval.id,
					props: approval,
					onEmit: { RequestedPick: ({ choice }) => AgentWorkspaceEvents.RequestedAnswer({ id: approval.id, digest: approval.digest, choice }) },
				}),
			),
		))
	},
})
