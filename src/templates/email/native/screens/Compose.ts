import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { fromMarkdown, toMarkdown } from "../../../../Blocks.ts"
import { Button } from "../../../../native/Button.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type Address, Draft, Outgoing, parseAddresses, validEmail } from "../../domain/Mail.ts"
import { SaveDraft, SendDraft } from "../../writes.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { laterPresets, laterTime, presetLabel } from "../../components/format.ts"
import { only } from "../../../../Emit.ts"
import { Menu } from "../../../../native/Menu.ts"

// A message being written, in a sheet over the screen that started it: To, Cc and Bcc when asked
// for, Subject, the text, and a signature from settings.
// A reply starts addressed, with "Re:" and the earlier message quoted below. Send queues it for the
// undo window and says so in a toast; Send later picks a time from a few. Closing keeps what was
// written in Drafts.

const ComposeMessage = UiSchema.TaggedEnum({
	ChangedTo: { value: Schema.String },
	ChangedCc: { value: Schema.String },
	ChangedBcc: { value: Schema.String },
	PressedShowCc: {},
	PressedShowBcc: {},
	PickedSignature: { value: Schema.String },
	ChangedSubject: { value: Schema.String },
	ChangedBody: { value: Schema.String },
	PressedSend: {},
	/** a time from Send later: a preset's id */
	PickedLater: { value: Schema.String },
	RequestedClose: {},
	SucceededSend: { outgoing: Outgoing, scheduled: Schema.Boolean },
	FailedSend: { reason: Schema.String },
})

export const ComposeEvents = UiSchema.TaggedEnum({
	/** the message is queued: it goes once the undo window passes, or at its time; the title says which */
	Sent: { outgoing: Outgoing, title: Schema.String },
	Closed: {},
})

const ComposeProps = Schema.Struct({
	/** what the message starts as: empty, or a reply */
	draft: Draft,
	title: Schema.String,
	now: Schema.String,
})

const ComposeModel = Schema.Struct({
	to: Schema.String,
	cc: Schema.String,
	bcc: Schema.String,
	showCc: Schema.Boolean,
	showBcc: Schema.Boolean,
	/** the signature's id, or none */
	signature: Schema.NullOr(Schema.String),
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
		cc: parseAddresses(model.cc),
		bcc: parseAddresses(model.bcc),
		signature: model.signature,
		subject: model.subject,
		body: fromMarkdown(model.body, () => `${start.id}-b${++n}`),
	}
}

const styles = themed((t) => ({
	quote: { ...t.type.body, color: t.color.muted, borderStartWidth: 2, borderColor: t.color.line, paddingStart: t.space.md },
	error: { ...t.type.meta, color: t.color.danger },
	signature: { ...t.type.body, color: t.color.muted },
	copies: { flexDirection: "row", gap: t.space.sm },
} as const))

const ComposeDef = Native.component({
	name: "Compose",
	props: ComposeProps,
	model: ComposeModel,
	message: ComposeMessage,
	events: ComposeEvents,
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
})

/** Checks the addresses, then queues the message: after the undo window, or at `at`. */
const send = (at: string | null) => ComposeDef.update(($) => {
	if ($.model.sending) return $.model
	const to = parseAddresses($.model.to)
	if (to.length === 0) return $.evolve({ error: "Add someone to send it to." })
	const bad = [...to, ...parseAddresses($.model.cc), ...parseAddresses($.model.bcc)].find((a) => !validEmail(a.email))
	if (bad !== undefined) return $.evolve({ error: `${bad.email} isn't an email address.` })
	return $.evolve({ sending: true, error: null }).run(
		SendDraft.make({ draft: draftOf($.props.draft, $.model), at }).pipe(Command.match({
			onSuccess: (outgoing) => ComposeMessage.SucceededSend({ outgoing, scheduled: at !== null }),
			onFailure: (e) => ComposeMessage.FailedSend({ reason: e.reason }),
		})),
	)
})

export const Compose = ComposeDef.make({
	init: ($) => ({
		to: addressText($.props.draft.to),
		cc: addressText($.props.draft.cc),
		bcc: addressText($.props.draft.bcc),
		showCc: $.props.draft.cc.length > 0,
		showBcc: $.props.draft.bcc.length > 0,
		signature: $.props.draft.signature,
		subject: $.props.draft.subject, body: toMarkdown($.props.draft.body), error: null, sending: false }),
	update: {
		ChangedTo: ($, { value }) => $.evolve({ to: value, error: null }),
		ChangedCc: ($, { value }) => $.evolve({ cc: value, error: null }),
		ChangedBcc: ($, { value }) => $.evolve({ bcc: value, error: null }),
		PressedShowCc: ($) => $.evolve({ showCc: true }),
		PressedShowBcc: ($) => $.evolve({ showBcc: true }),
		PickedSignature: ($, { value }) => $.evolve({ signature: value === "none" ? null : value }),
		ChangedSubject: ($, { value }) => $.evolve({ subject: value }),
		ChangedBody: ($, { value }) => $.evolve({ body: value }),
		PressedSend: ($) => $.combine(send(null)),
		PickedLater: ($, { value }) => {
			const preset = laterPresets($.props.now).find((p) => p.id === value)
			return preset === undefined ? $.model : $.combine(send(preset.at))
		},
		RequestedClose: ($) => {
			const written = $.model.to.trim() !== "" || $.model.cc.trim() !== "" || $.model.bcc.trim() !== "" || $.model.subject.trim() !== "" || $.model.body.trim() !== ""
			const closed = $.emit(ComposeEvents.Closed())
			return written ? closed.run(SaveDraft.make({ draft: draftOf($.props.draft, $.model) }).pipe(Command.asNoop)) : closed
		},
		SucceededSend: ($, { outgoing, scheduled }) =>
			$.emit(ComposeEvents.Sent({ outgoing, title: scheduled ? `Scheduled for ${laterTime(outgoing.at, $.props.now)}` : "Sending…" })),
		FailedSend: ($, { reason }) => $.evolve({ sending: false, error: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const quoted = h.props.draft.quoted
		const signatures = AsyncResult.getOrElse(h.queries.settings, () => undefined)?.signatures ?? []
		const signature = signatures.find((x) => x.id === model.signature)
		const addresses = (key: "cc" | "bcc", label: string, value: string, change: (value: string) => typeof ComposeMessage.Type) =>
			TextField(h, { key, label, value, onChange: change, keyboard: "email-address", autoCapitalize: "none", returnKey: "next", testID: `compose-${key}` })
		return h.view.children(Sheet(h, {
			open: true,
			title: h.props.title,
			onOpenChange: (open) => (open ? undefined : ComposeMessage.RequestedClose()),
			children: [
				TextField(h, { key: "to", label: "To", value: model.to, onChange: (value) => ComposeMessage.ChangedTo({ value }), keyboard: "email-address", autoCapitalize: "none", returnKey: "next", testID: "compose-to", ...(model.error === null ? {} : { error: model.error }) }),
				model.showCc && addresses("cc", "Cc", model.cc, (value) => ComposeMessage.ChangedCc({ value })),
				model.showBcc && addresses("bcc", "Bcc", model.bcc, (value) => ComposeMessage.ChangedBcc({ value })),
				(!model.showCc || !model.showBcc) && h.view.key("copies").style(s.copies).children(
					!model.showCc && Button(h, { label: "Cc", size: "sm", emphasis: "ghost", onPress: ComposeMessage.PressedShowCc() }),
					!model.showBcc && Button(h, { label: "Bcc", size: "sm", emphasis: "ghost", onPress: ComposeMessage.PressedShowBcc() }),
				),
				TextField(h, { key: "subject", label: "Subject", value: model.subject, onChange: (value) => ComposeMessage.ChangedSubject({ value }), returnKey: "next", testID: "compose-subject" }),
				TextField(h, { key: "body", label: "Message", value: model.body, onChange: (value) => ComposeMessage.ChangedBody({ value }), multiline: true, testID: "compose-body" }),
				signature !== undefined && h.text.key("signature").style(s.signature).prop("accessibilityLabel", `Signature: ${signature.body}`).children(`--\n${signature.body}`),
				quoted !== null && h.text.style(s.quote).prop("numberOfLines", 6).children(quoted),
			],
			footer: [
				signatures.length > 0 && Menu(h, {
					key: "signature",
					props: {
						label: "Signature",
						emphasis: "ghost",
						entries: [{ _tag: "Radio", group: "signature", label: "Signature", value: model.signature ?? "none", options: [...signatures.map((x) => ({ value: x.id, label: x.name })), { value: "none", label: "No signature" }] }],
					},
					onEmit: only({ RequestedPickRadio: ({ value }) => ComposeMessage.PickedSignature({ value }) }),
				}),
				Menu(h, {
					key: "later",
					props: {
						label: "Send later",
						emphasis: "ghost",
						disabled: model.sending,
						entries: laterPresets(h.props.now).map((p) => ({ _tag: "Item" as const, value: p.id, label: presetLabel(p, h.props.now) })),
					},
					onEmit: only({ RequestedPick: ({ value }) => ComposeMessage.PickedLater({ value }) }),
				}),
				Button(h, { label: "Send", tone: "accent", busy: model.sending, busyLabel: "Sending…", onPress: ComposeMessage.PressedSend(), testID: "compose-send" }),
			],
		}))
	},
})
