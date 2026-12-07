import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { fromMarkdown, toMarkdown } from "../../../../Blocks.ts"
import { Button } from "../../../../native/Button.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { layoutSource } from "../../../../native/Layout.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type Address, Draft, Outgoing, parseAddresses, validEmail } from "../../domain/Mail.ts"
import { SaveDraft, SendDraft } from "../commands.ts"

// A message being written, in a sheet over the screen that started it: To, Subject and the text.
// A reply starts addressed, with "Re:" and the earlier message quoted below. Send queues it for the
// undo window and says so in a toast; closing keeps what was written in Drafts.

const ComposeMessage = UiSchema.TaggedEnum({
	ChangedTo: { value: Schema.String },
	ChangedSubject: { value: Schema.String },
	ChangedBody: { value: Schema.String },
	PressedSend: {},
	RequestedClose: {},
	SucceededSend: { outgoing: Outgoing },
	FailedSend: { reason: Schema.String },
})

export const ComposeEvents = UiSchema.TaggedEnum({
	/** the message is queued; it goes once the undo window passes */
	Sent: { outgoing: Outgoing },
	Closed: {},
})

const ComposeProps = Schema.Struct({
	/** what the message starts as: empty, or a reply */
	draft: Draft,
	title: Schema.String,
})

const ComposeModel = Schema.Struct({
	to: Schema.String,
	subject: Schema.String,
	body: Schema.String,
	error: Schema.NullOr(Schema.String),
	sending: Schema.Boolean,
})
type ComposeModel = typeof ComposeModel.Type

const addressText = (list: ReadonlyArray<Address>) => list.map((a) => a.email).join(", ")

/** The draft as written; its text becomes blocks with ids from the draft's own. */
const draftOf = (start: Draft, model: ComposeModel): Draft => {
	let n = 0
	return {
		...start,
		to: parseAddresses(model.to),
		subject: model.subject,
		body: fromMarkdown(model.body, () => `${start.id}-b${++n}`),
	}
}

const styles = themed((t) => ({
	quote: { ...t.type.body, color: t.color.muted, borderStartWidth: 2, borderColor: t.color.line, paddingStart: t.space.md },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const Compose = Native.component({
	name: "Compose",
	props: ComposeProps,
	model: ComposeModel,
	message: ComposeMessage,
	events: ComposeEvents,
	reads: { theme: themeSource, layout: layoutSource },
}).make({
	init: ($) => ({ to: addressText($.props.draft.to), subject: $.props.draft.subject, body: toMarkdown($.props.draft.body), error: null, sending: false }),
	update: {
		ChangedTo: ($, { value }) => $.evolve({ to: value, error: null }),
		ChangedSubject: ($, { value }) => $.evolve({ subject: value }),
		ChangedBody: ($, { value }) => $.evolve({ body: value }),
		PressedSend: ($) => {
			if ($.model.sending) return $.model
			const to = parseAddresses($.model.to)
			if (to.length === 0) return $.evolve({ error: "Add someone to send it to." })
			const bad = to.find((a) => !validEmail(a.email))
			if (bad !== undefined) return $.evolve({ error: `${bad.email} isn't an email address.` })
			return $.evolve({ sending: true, error: null }).run(
				SendDraft.make({ draft: draftOf($.props.draft, $.model) }).pipe(Command.match({
					onSuccess: (outgoing) => ComposeMessage.SucceededSend({ outgoing }),
					onFailure: (e) => ComposeMessage.FailedSend({ reason: e.reason }),
				})),
			)
		},
		RequestedClose: ($) => {
			const written = $.model.to.trim() !== "" || $.model.subject.trim() !== "" || $.model.body.trim() !== ""
			const closed = $.emit(ComposeEvents.Closed())
			return written ? closed.run(SaveDraft.make({ draft: draftOf($.props.draft, $.model) })) : closed
		},
		SucceededSend: ($, { outgoing }) => $.emit(ComposeEvents.Sent({ outgoing })),
		FailedSend: ($, { reason }) => $.evolve({ sending: false, error: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const quoted = h.props.draft.quoted
		return h.view.children(Sheet(h, {
			open: true,
			title: h.props.title,
			onOpenChange: (open) => (open ? undefined : ComposeMessage.RequestedClose()),
			children: [
				TextField(h, { key: "to", label: "To", value: model.to, onChange: (value) => ComposeMessage.ChangedTo({ value }), keyboard: "email-address", autoCapitalize: "none", returnKey: "next", testID: "compose-to", ...(model.error === null ? {} : { error: model.error }) }),
				TextField(h, { key: "subject", label: "Subject", value: model.subject, onChange: (value) => ComposeMessage.ChangedSubject({ value }), returnKey: "next", testID: "compose-subject" }),
				TextField(h, { key: "body", label: "Message", value: model.body, onChange: (value) => ComposeMessage.ChangedBody({ value }), multiline: true, testID: "compose-body" }),
				quoted !== null && h.text.style(s.quote).prop("numberOfLines", 6).children(quoted),
			],
			footer: [
				Button(h, { label: "Send", tone: "accent", busy: model.sending, busyLabel: "Sending…", onPress: ComposeMessage.PressedSend(), testID: "compose-send" }),
			],
		}))
	},
})
