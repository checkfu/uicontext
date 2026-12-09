import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { ParserTemplate } from "../../../../domain/EmailParser.ts"
import { only } from "../../../../Emit.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { CopyButton } from "../../../../native/CopyButton.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SampleEmail } from "../../../../native/SampleEmail.ts"
import { SettingsBody, SettingsSaveBar, SettingsSection } from "../../../../native/Settings.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import { ParserTemplateSchema, parsedOf, readEmail } from "../../domain/Mailboxes.ts"
import { CreateMailbox, DeleteMailbox, ListMailboxes, PasteEmail, SaveTemplates } from "../../queries/Mailboxes.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { addTemplate, changeTemplate, emailOf, isDirty, markField, marksIn, openOf } from "../../parserEdits.ts"
import { WorkflowRoute } from "../../routes.ts"
import { Row, styles as shared } from "../parts.ts"

// The email parser on a phone: the browser's /parser as one scrolling screen. Pick a mailbox, then
// an email it kept; tap a labelled value in it (or a line, to mark part of it) to add a field to the
// open template; Save. Templates and marking share their edits with the browser (parserEdits.ts).

const Key = Schema.Literals(["name", "fromContains", "subjectContains"])

const ParserScreenMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	TypedNewName: { value: Schema.String },
	PressedMake: {},
	Made: { id: Schema.String },
	PressedDelete: {},
	PressedKeep: {},
	ConfirmedDelete: {},
	Deleted: {},
	PickedEmail: { id: Schema.String },
	PickedTemplate: { id: Schema.String },
	PressedNewTemplate: {},
	EditedTemplate: { key: Key, value: Schema.String },
	Marked: { label: Schema.String, part: Schema.Literals(["subject", "body"]), start: Schema.Number, end: Schema.Number },
	PressedRemoveField: { name: Schema.String },
	PressedSave: {},
	PressedDiscard: {},
	Saved: {},
	Refused: { reason: Schema.String },
	PressedPaste: {},
	TypedPaste: { key: Schema.Literals(["from", "subject", "body"]), value: Schema.String },
	PressedAddSample: {},
	Pasted: {},
})
type Msg = typeof ParserScreenMessage.Type

const refused = ({ reason }: { readonly reason: string }) => ParserScreenMessage.Refused({ reason })

const styles = themed((t) => ({
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	address: { ...t.type.body, fontFamily: t.monospace, fontSize: t.font.sm, color: t.color.fg },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	stack: { gap: t.space.md },
} as const))

export const ParserScreen = Native.component({
	name: "ParserScreen",
	props: Schema.Struct({ mailbox: Schema.optional(Schema.String), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		newName: Schema.String,
		email: Schema.NullOr(Schema.String),
		tpl: Schema.NullOr(Schema.String),
		draft: Schema.NullOr(Schema.Array(ParserTemplateSchema)),
		confirming: Schema.Boolean,
		busy: Schema.Boolean,
		saved: Schema.Boolean,
		said: Schema.NullOr(Schema.Struct({ danger: Schema.Boolean, text: Schema.String })),
		// a sample pasted in by hand, while its form is open
		paste: Schema.NullOr(Schema.Struct({ from: Schema.String, subject: Schema.String, body: Schema.String })),
	}),
	message: ParserScreenMessage,
	reads: { theme: themeSource },
	queries: { boxes: { query: ListMailboxes, args: () => ({}) } },
}).make({
	init: () => ({ newName: "", email: null, tpl: null, draft: null, confirming: false, busy: false, saved: false, said: null, paste: null }),
	update: ($, m: Msg) => {
		const boxes = AsyncResult.isSuccess($.queries.boxes) ? $.queries.boxes.value : []
		const box = boxes.find((b) => b.id === $.props.mailbox) ?? boxes[0]
		const templates: ReadonlyArray<ParserTemplate> = $.model.draft ?? box?.templates ?? []
		const email = emailOf(box, $.model.email)
		const open = openOf(templates, $.model.tpl, email)
		const edited = (e: ReturnType<typeof markField>) => ("problem" in e ? $.evolve({ said: { danger: true, text: e.problem } }) : $.evolve({ draft: e.templates, tpl: e.open, said: null, saved: false }))
		const go = (mailbox: string | undefined) => Router.replace(WorkflowRoute, WorkflowRoute.Parser({ search: mailbox === undefined ? {} : { mailbox } })).pipe(Command.asNoop)
		return ParserScreenMessage.match(m, {
			PressedRetry: () => $.run(ReloadWorkflows.make()),
			TypedNewName: ({ value }) => $.evolve({ newName: value }),
			PressedMake: () => $.model.busy ? $.model : $.evolve({ busy: true, said: null })
				.run(CreateMailbox.make({ name: $.model.newName }).pipe(Command.match({ onSuccess: (id) => ParserScreenMessage.Made({ id }), onFailure: refused }))),
			PressedPaste: () => $.evolve({ paste: $.model.paste === null ? { from: "", subject: "", body: "" } : null }),
			TypedPaste: ({ key, value }) => $.model.paste === null ? $.model : $.evolve({ paste: { ...$.model.paste, [key]: value } }),
			PressedAddSample: () => box === undefined || $.model.paste === null || $.model.busy ? $.model : $.evolve({ busy: true, said: null })
				.run(PasteEmail.make({ id: box.id, ...$.model.paste }).pipe(Command.match({ onSuccess: () => ParserScreenMessage.Pasted(), onFailure: refused }))),
			Pasted: () => $.evolve({ busy: false, email: null, paste: null, said: { danger: false, text: "Sample added." } }),
			Made: ({ id }) => $.evolve({ busy: false, newName: "", draft: null, email: null, tpl: null, said: { danger: false, text: "Mailbox made." } }).run(go(id)),
			PressedDelete: () => $.evolve({ confirming: true }),
			PressedKeep: () => $.evolve({ confirming: false }),
			ConfirmedDelete: () => box === undefined ? $.model : $.evolve({ busy: true, confirming: false })
				.run(DeleteMailbox.make({ id: box.id }).pipe(Command.match({ onSuccess: () => ParserScreenMessage.Deleted(), onFailure: refused }))),
			Deleted: () => $.evolve({ busy: false, draft: null, email: null, tpl: null, said: { danger: false, text: "Mailbox deleted." } }).run(go(undefined)),
			PickedEmail: ({ id }) => $.evolve({ email: id, tpl: null }),
			PickedTemplate: ({ id }) => $.evolve({ tpl: id }),
			PressedNewTemplate: () => edited(addTemplate(templates, email)),
			EditedTemplate: ({ key, value }) => (open === undefined ? $.model : $.evolve({ draft: changeTemplate(templates, open.id, (t) => ({ ...t, [key]: value })), saved: false })),
			Marked: ({ label, part, start, end }) => (email === undefined ? $.model : edited(markField(templates, open, email, label, part, start, end))),
			PressedRemoveField: ({ name }) => (open === undefined ? $.model : $.evolve({ draft: changeTemplate(templates, open.id, (t) => ({ ...t, pulls: t.pulls.filter((p) => p.name !== name) })), saved: false })),
			PressedSave: () => box === undefined || $.model.draft === null || $.model.busy ? $.model : $.evolve({ busy: true, said: null })
				.run(SaveTemplates.make({ id: box.id, templates: $.model.draft }).pipe(Command.match({ onSuccess: () => ParserScreenMessage.Saved(), onFailure: refused }))),
			PressedDiscard: () => $.evolve({ draft: null, tpl: null, said: null }),
			Saved: () => $.evolve({ busy: false, draft: null, saved: true }),
			Refused: ({ reason }) => $.evolve({ busy: false, said: { danger: true, text: reason } }),
		})
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.boxes
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading mailboxes", fill: true, retry: ParserScreenMessage.PressedRetry(), ready: () => null }))
		const boxes = result.value
		const box = boxes.find((b) => b.id === h.props.mailbox) ?? boxes[0]
		const templates: ReadonlyArray<ParserTemplate> = model.draft ?? box?.templates ?? []
		const email = emailOf(box, model.email)
		const open = openOf(templates, model.tpl, email)
		const dirty = isDirty(model.draft, box?.templates ?? [])
		const reads = email === undefined ? null : readEmail({ templates }, email).template
		return h.view.style(s.screen).prop("testID", "parser").children(SettingsBody(h, {
			title: "Email parser",
			page: h.props.page,
			lead: "A mailbox’s templates read the emails that fit their sender and subject, and pull fields out for New parsed email triggers.",
			children: [
				boxes.length > 0 && h.view.style(s.chips).children(...boxes.map((b) => Chip(h, {
					label: b.name, selected: b.id === box?.id, href: WorkflowRoute.print(WorkflowRoute.Parser({ search: { mailbox: b.id } })), testID: `parser-box-${b.id}`,
				}).key(b.id))),
				h.view.style(s.row).children(
					h.view.style({ flex: 1, minWidth: 160 }).children(TextField(h, { label: "New mailbox", hideLabel: true, placeholder: "New mailbox", value: model.newName, size: "sm", returnKey: "done", onChange: (value) => ParserScreenMessage.TypedNewName({ value }), onSubmit: ParserScreenMessage.PressedMake(), testID: "parser-new-name" })),
					Button(h, { label: "Make", size: "sm", disabled: model.busy, onPress: ParserScreenMessage.PressedMake(), testID: "parser-make" }),
				),
				model.said !== null && h.text.style(model.said.danger ? s.danger : s.note).prop("role", model.said.danger ? "alert" : "status").children(model.said.text),
				...(box === undefined
					? [EmptyState(h, { title: "No mailboxes yet", hint: "Make one. Forward it an email, mark the fields you want, and start workflows from each email it reads." })]
					: [
						SettingsSection(h, {
							title: box.name, description: `${box.emails.length} emails · ${templates.length} templates`,
							children: h.view.style(s.stack).children(
								h.text.style(s.address).prop("selectable", true).children(box.address),
								h.view.style(s.row).children(
									CopyButton(h, { key: "copy", props: { value: box.address, label: "Copy address" } }),
									...(model.confirming
										? [Button(h, { label: "Keep", size: "sm", emphasis: "ghost", onPress: ParserScreenMessage.PressedKeep() }), Button(h, { label: `Delete ${box.name}`, size: "sm", tone: "danger", onPress: ParserScreenMessage.ConfirmedDelete(), testID: "parser-delete-yes" })]
										: [Button(h, { label: "Delete mailbox", size: "sm", emphasis: "ghost", tone: "danger", onPress: ParserScreenMessage.PressedDelete(), testID: "parser-delete" })]),
								),
							),
						}),
						SettingsSection(h, {
							title: "Emails", card: "flush",
							children: box.emails.length === 0
								? h.text.style(s.note).children("Nothing yet. Forward an email to the address above, or paste one.")
								: box.emails.map((e) => {
									const by = readEmail({ templates }, e).template
									return Row(h, {
										title: `${e.id === email?.id ? "✓ " : ""}${e.subject === "" ? "(no subject)" : e.subject}`,
										meta: `${e.from} · ${since(e.received, h.props.now)}`,
										end: Badge(h, { label: by === null ? "Not read" : by.name, tone: by === null ? "neutral" : "success", size: "sm" }),
										onPress: ParserScreenMessage.PickedEmail({ id: e.id }),
										testID: `parser-email-${e.id}`,
									})
								}),
						}),
						SettingsSection(h, {
							title: "Paste a sample",
							description: "An email you have on hand, to mark before one arrives.",
							children: model.paste === null
								? h.view.style(s.row).children(Button(h, { label: "Paste a sample", size: "sm", onPress: ParserScreenMessage.PressedPaste(), testID: "parser-paste" }))
								: h.view.style(s.stack).children(
									TextField(h, { key: "paste-from", label: "From", placeholder: "shop@store.example", value: model.paste.from, autoCapitalize: "none", keyboard: "email-address", onChange: (value) => ParserScreenMessage.TypedPaste({ key: "from", value }), testID: "parser-paste-from" }),
									TextField(h, { key: "paste-subject", label: "Subject", value: model.paste.subject, onChange: (value) => ParserScreenMessage.TypedPaste({ key: "subject", value }), testID: "parser-paste-subject" }),
									TextField(h, { key: "paste-body", label: "Body", multiline: true, value: model.paste.body, onChange: (value) => ParserScreenMessage.TypedPaste({ key: "body", value }), testID: "parser-paste-body" }),
									h.view.style(s.row).children(
										Button(h, { label: "Cancel", size: "sm", emphasis: "ghost", onPress: ParserScreenMessage.PressedPaste() }),
										Button(h, { label: "Add sample", size: "sm", tone: "accent", busy: model.busy, busyLabel: "Adding…", onPress: ParserScreenMessage.PressedAddSample(), testID: "parser-paste-add" }),
									),
								),
						}),
						SettingsSection(h, {
							title: "Templates",
							description: open === undefined ? "Tap a value in the email below to make one." : reads?.id === open.id ? "Reads the email on show." : "Doesn’t read the email on show.",
							children: h.view.style(s.stack).children(
								h.view.style(s.chips).children(
									...templates.map((t) => Chip(h, { label: t.name.trim() === "" ? "Untitled" : t.name, selected: t.id === open?.id, onPress: ParserScreenMessage.PickedTemplate({ id: t.id }), testID: `parser-tpl-${t.id}` }).key(t.id)),
									Chip(h, { label: "+ New template", onPress: ParserScreenMessage.PressedNewTemplate(), testID: "parser-new-template" }).key("new"),
								),
								open !== undefined && [
									TextField(h, { key: "name", label: "Name", value: open.name, onChange: (value) => ParserScreenMessage.EditedTemplate({ key: "name", value }), testID: "parser-tpl-name" }),
									TextField(h, { key: "from", label: "Sender contains", placeholder: "Any sender", value: open.fromContains, autoCapitalize: "none", keyboard: "email-address", onChange: (value) => ParserScreenMessage.EditedTemplate({ key: "fromContains", value }) }),
									TextField(h, { key: "subject", label: "Subject contains", placeholder: "Any subject", value: open.subjectContains, onChange: (value) => ParserScreenMessage.EditedTemplate({ key: "subjectContains", value }) }),
									open.pulls.length > 0 && h.view.style(s.chips).children(...(email === undefined ? open.pulls.map((p) => ({ label: p.label, value: "" })) : marksIn(open, email)).map((mk, i) => Chip(h, {
										label: `${mk.label}: ${mk.value === "" ? "not in this email" : mk.value}`,
										onRemove: ParserScreenMessage.PressedRemoveField({ name: open.pulls[i]!.name }),
										removeLabel: `Remove ${mk.label}`,
									}).key(open.pulls[i]!.name))),
								],
								email !== undefined && SampleEmail(h, {
									key: `sample-${email.id}`,
									props: { ...parsedOf(email), marked: marksIn(open, email) },
									onEmit: only({ RequestedMark: ({ label, part, start, end }) => ParserScreenMessage.Marked({ label, part, start, end }) }),
								}),
							),
						}),
						SettingsSaveBar(h, {
							state: model.busy && dirty ? "saving" : dirty ? "dirty" : model.saved ? "saved" : "clean",
							onSave: ParserScreenMessage.PressedSave(), onDiscard: ParserScreenMessage.PressedDiscard(), saveLabel: "Save templates",
						}),
					]),
			],
		}))
	},
})
