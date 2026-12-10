import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Badge } from "../../../../Badge.ts"
import { Button } from "../../../../Button.ts"
import { CopyButton } from "../../../../CopyButton.ts"
import { extract, type ParserTemplate } from "../../../../domain/EmailParser.ts"
import { Input, Textarea } from "../../../../FormControls.ts"
import { InlineNotice } from "../../../../InlineNotice.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SampleEmail } from "../../../../SampleEmail.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, family, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { since } from "../../../shared/clock.ts"
import { type Mailbox, type MailboxEmail, ParserTemplateSchema, parsedOf, readEmail } from "../../domain/Mailboxes.ts"
import { CreateMailbox, DeleteMailbox, ListMailboxes, PasteEmail, SaveTemplates } from "../../queries/Mailboxes.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { addTemplate, changeTemplate, emailOf, isDirty, markField, marksIn, openOf } from "../../parserEdits.ts"
import { homeHref, SIDEBAR, WorkflowRoute } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"

// `/parser`: the email parser. A mailbox has an address of its own and keeps what's sent to it. Its
// templates each read the emails whose sender and subject fit, and pull fields out of them: pick an
// email, select a value in it and Mark. A workflow starting from "New parsed email" on the mailbox
// runs for each email a template reads, with that template's fields as its data.

const Key = Schema.Literals(["name", "fromContains", "subjectContains"])
const PasteKey = Schema.Literals(["from", "subject", "body"])

export const ParserPageMessage = UiSchema.TaggedEnum({
	TypedNewName: { value: Schema.String },
	SubmittedNewMailbox: {},
	Created: { id: Schema.String },
	ClickedDelete: {},
	ClickedKeep: {},
	ConfirmedDelete: { name: Schema.String },
	Deleted: { name: Schema.String },
	PickedEmail: { id: Schema.String },
	PickedTemplate: { id: Schema.String },
	ClickedNewTemplate: {},
	ClickedRemoveTemplate: {},
	EditedTemplate: { key: Key, value: Schema.String },
	Marked: { label: Schema.String, part: Schema.Literals(["subject", "body"]), start: Schema.Number, end: Schema.Number },
	ClickedRemoveField: { name: Schema.String },
	ClickedSave: {},
	ClickedDiscard: {},
	Saved: {},
	TypedPaste: { key: PasteKey, value: Schema.String },
	SubmittedPaste: {},
	Pasted: {},
	Refused: { reason: Schema.String },
	ClickedRetry: {},
})
type Msg = typeof ParserPageMessage.Type

const refused = ({ reason }: { readonly reason: string }) => ParserPageMessage.Refused({ reason })

const Said = Schema.NullOr(Schema.Struct({ tone: Schema.Literals(["success", "danger"]), text: Schema.String }))

const ParserPageModel = Schema.Struct({
	newName: Schema.String,
	email: Schema.NullOr(Schema.String),
	tpl: Schema.NullOr(Schema.String),
	/** the templates as edited here, ahead of the saved ones; null until the first edit */
	draft: Schema.NullOr(Schema.Array(ParserTemplateSchema)),
	paste: Schema.Struct({ from: Schema.String, subject: Schema.String, body: Schema.String }),
	confirming: Schema.Boolean,
	busy: Schema.Boolean,
	said: Said,
})
type Model = typeof ParserPageModel.Type
type Props = { readonly mailbox?: string | undefined; readonly now: string }
type H = Html.H<Msg>

export const ParserPageNoDeps = Html.component({
	name: "ParserPage",
	props: Schema.Struct({ mailbox: Schema.optional(Schema.String), now: Schema.String }),
	model: ParserPageModel,
	message: ParserPageMessage,
	queries: { boxes: { query: ListMailboxes, args: () => ({}) } },
}).make({
	init: () => ({ newName: "", email: null, tpl: null, draft: null, paste: { from: "", subject: "", body: "" }, confirming: false, busy: false, said: null }),
	update: ($, m: Msg) => {
		const boxes = AsyncResult.isSuccess($.queries.boxes) ? $.queries.boxes.value : []
		const box = boxes.find((b) => b.id === $.props.mailbox) ?? boxes[0]
		const templates: ReadonlyArray<ParserTemplate> = $.model.draft ?? box?.templates ?? []
		const email = emailOf(box, $.model.email)
		const open = openOf(templates, $.model.tpl, email)
		const edited = (e: ReturnType<typeof markField>) => ("problem" in e ? $.evolve({ said: { tone: "danger", text: e.problem } }) : $.evolve({ draft: e.templates, tpl: e.open, said: null }))
		const change = (f: (t: ParserTemplate) => ParserTemplate) => (open === undefined ? $.model : $.evolve({ draft: changeTemplate(templates, open.id, f), said: null }))
		const go = (mailbox: string | undefined) => Router.push(WorkflowRoute, WorkflowRoute.Parser({ search: mailbox === undefined ? {} : { mailbox } })).pipe(Command.asNoop)
		return ParserPageMessage.match(m, {
			TypedNewName: ({ value }) => $.evolve({ newName: value }),
			SubmittedNewMailbox: () => $.model.busy ? $.model : $.evolve({ busy: true, said: null })
				.run(CreateMailbox.make({ name: $.model.newName }).pipe(Command.match({ onSuccess: (id) => ParserPageMessage.Created({ id }), onFailure: refused }))),
			Created: ({ id }) => $.evolve({ busy: false, newName: "", draft: null, email: null, tpl: null, said: { tone: "success", text: "Mailbox made. Send or paste an email to it." } }).run(go(id)),
			ClickedDelete: () => $.evolve({ confirming: true }),
			ClickedKeep: () => $.evolve({ confirming: false }),
			ConfirmedDelete: ({ name }) => box === undefined ? $.model : $.evolve({ busy: true, confirming: false })
				.run(DeleteMailbox.make({ id: box.id }).pipe(Command.match({ onSuccess: () => ParserPageMessage.Deleted({ name }), onFailure: refused }))),
			Deleted: ({ name }) => $.evolve({ busy: false, draft: null, email: null, tpl: null, said: { tone: "success", text: `Deleted ${name}.` } }).run(go(undefined)),
			PickedEmail: ({ id }) => $.evolve({ email: id, tpl: null }),
			PickedTemplate: ({ id }) => $.evolve({ tpl: id }),
			ClickedNewTemplate: () => edited(addTemplate(templates, email)),
			ClickedRemoveTemplate: () => (open === undefined ? $.model : $.evolve({ draft: templates.filter((t) => t.id !== open.id), tpl: null, said: null })),
			EditedTemplate: ({ key, value }) => change((t) => ({ ...t, [key]: value })),
			Marked: ({ label, part, start, end }) => (email === undefined ? $.model : edited(markField(templates, open, email, label, part, start, end))),
			ClickedRemoveField: ({ name }) => change((t) => ({ ...t, pulls: t.pulls.filter((p) => p.name !== name) })),
			ClickedSave: () => box === undefined || $.model.draft === null || $.model.busy ? $.model : $.evolve({ busy: true, said: null })
				.run(SaveTemplates.make({ id: box.id, templates: $.model.draft }).pipe(Command.match({ onSuccess: () => ParserPageMessage.Saved(), onFailure: refused }))),
			ClickedDiscard: () => $.evolve({ draft: null, tpl: null, said: null }),
			Saved: () => $.evolve({ busy: false, draft: null, said: { tone: "success", text: "Templates saved. New emails are read with them." } }),
			TypedPaste: ({ key, value }) => $.evolve({ paste: { ...$.model.paste, [key]: value } }),
			SubmittedPaste: () => box === undefined || $.model.busy ? $.model : $.evolve({ busy: true, said: null })
				.run(PasteEmail.make({ id: box.id, ...$.model.paste }).pipe(Command.match({ onSuccess: () => ParserPageMessage.Pasted(), onFailure: refused }))),
			Pasted: () => $.evolve({ busy: false, email: null, paste: { from: "", subject: "", body: "" }, said: { tone: "success", text: "Sample added." } }),
			Refused: ({ reason }) => $.evolve({ busy: false, said: { tone: "danger", text: reason } }),
			ClickedRetry: () => $.run(ReloadWorkflows.make()),
		})
	},
	view: (h, model) =>
		h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Email parser" }] }),
			// the title and what the page is for show at once; the mailboxes load under them
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.header.attrs(sx(styles.head)).children(
					h.h1.attrs(sx(styles.title)).children("Email parser"),
					h.p.attrs(sx(styles.lead)).children("Each mailbox has its own address. Its templates read the emails that fit their sender and subject, and pull fields out for workflows that start from New parsed email."),
				),
				QueryView(h, h.queries.boxes, {
					label: "Loading mailboxes",
					loading: () => SkeletonList(h, { label: "Loading mailboxes", shape: "rows", count: 3 }),
					copy: { Unreachable: "Couldn’t load the mailboxes." },
					retry: ParserPageMessage.ClickedRetry(),
					ready: (boxes) => body(h, model, boxes, h.props),
				}),
			)),
		),
})


const body = (h: H, model: Model, boxes: ReadonlyArray<Mailbox>, props: Props) => {
	const box = boxes.find((b) => b.id === props.mailbox) ?? boxes[0]
	const templates: ReadonlyArray<ParserTemplate> = model.draft ?? box?.templates ?? []
	const dirty = isDirty(model.draft, box?.templates ?? [])
	const email = emailOf(box, model.email)
	const open = openOf(templates, model.tpl, email)
	const read = email === undefined ? null : readEmail({ templates }, email)
	return [
		h.div.attrs(sx(styles.bar)).children(
			h.nav.attrs({ "aria-label": "Mailboxes", ...sx(styles.tabs) }).children(
				...boxes.map((b) => h.a.key(b.id)
					.attrs({ href: WorkflowRoute.print(WorkflowRoute.Parser({ search: { mailbox: b.id } })), "aria-current": b.id === box?.id ? "page" : undefined, ...sx(styles.tab, b.id === box?.id && styles.tabOn) })
					.children(b.name, h.span.attrs(sx(styles.tabCount)).children(String(b.emails.length)))),
			),
			h.form.attrs({ novalidate: "", "aria-label": "New mailbox", ...sx(styles.newBox) })
				.on("submit", ParserPageMessage.SubmittedNewMailbox(), { preventDefault: true })
				.children(
					Input(h, { size: "sm" }).attrs({ "aria-label": "New mailbox name", placeholder: "New mailbox", maxlength: "80", autocomplete: "off" })
						.value(model.newName).on("input", ({ value }) => ParserPageMessage.TypedNewName({ value })),
					Button(h, { size: "sm", type: "submit" }).attrs({ "aria-disabled": model.busy ? "true" : undefined }).children("Make"),
				),
		),
		InlineNotice(h, { tone: model.said?.tone ?? "neutral", text: model.said?.text ?? "", size: "sm" }),
		box === undefined
			? EmptyState(h, { title: "No mailboxes yet", hint: "Make one above. It gets an address; forward it an email, mark the fields you want, and start workflows from each email it reads." })
			: h.div.attrs(sx(styles.box)).children(
				h.div.attrs(sx(styles.address)).children(
					h.code.attrs(sx(styles.code)).children(box.address),
					CopyButton(h, { key: `copy-${box.id}`, props: { value: box.address, label: "Copy", accessibleName: `Copy the address of ${box.name}` } }),
					h.span.attrs(sx(styles.muted)).children(`${count(box.emails.length, "email")} · ${count(templates.length, "template")}`),
					h.span.attrs(sx(styles.end)).children(
						model.confirming
							? [
								h.span.key("ask").attrs(sx(styles.muted)).children(`Delete ${box.name} and its emails?`),
								Button(h, { size: "sm", emphasis: "ghost" }).key("keep").on("click", ParserPageMessage.ClickedKeep()).children("Keep"),
								Button(h, { size: "sm", tone: "danger" }).key("delete").on("click", ParserPageMessage.ConfirmedDelete({ name: box.name })).children("Delete"),
							]
							: Button(h, { size: "sm", emphasis: "ghost", tone: "danger" }).key("ask").on("click", ParserPageMessage.ClickedDelete()).children("Delete mailbox"),
					),
				),
				h.div.attrs(sx(styles.columns)).children(
					emailsColumn(h, model, box, templates, email, props.now),
					h.section.attrs({ "aria-labelledby": "parser-templates", ...sx(styles.column) }).children(
						h.h2.attrs({ id: "parser-templates", ...sx(styles.h2) }).children("Templates"),
						h.div.attrs({ role: "group", "aria-label": "Templates", ...sx(styles.tabs) }).children(
							...templates.map((t) => h.button.key(t.id)
								.attrs({ type: "button", "aria-pressed": t.id === open?.id ? "true" : "false", ...sx(styles.tab, t.id === open?.id && styles.tabOn) })
								.on("click", ParserPageMessage.PickedTemplate({ id: t.id }))
								.children(t.name.trim() === "" ? "Untitled" : t.name)),
							Button(h, { size: "sm", emphasis: "ghost" }).on("click", ParserPageMessage.ClickedNewTemplate()).children("+ New template"),
						),
						open === undefined
							? h.p.attrs(sx(styles.muted)).children(templates.length === 0 ? "No templates yet. Mark a value in the email below and one is made for emails from its sender." : "No template reads this email. Mark a value in it to make one for emails like it, or pick a template above.")
							: templateEditor(h, open, email, read?.template?.id === open.id),
						email !== undefined && SampleEmail(h, {
							key: `sample-${email.id}`,
							props: { ...parsedOf(email), marked: marksIn(open, email) },
							onEmit: { RequestedMark: ({ label, part, start, end }) => ParserPageMessage.Marked({ label, part, start, end }) },
						}),
						h.div.attrs(sx(styles.save)).children(
							Button(h, { tone: "primary" }).attrs({ "aria-disabled": dirty && !model.busy ? undefined : "true" }).on("click", ParserPageMessage.ClickedSave()).children(model.busy ? "Saving…" : "Save templates"),
							dirty && Button(h, { emphasis: "ghost" }).on("click", ParserPageMessage.ClickedDiscard()).children("Discard"),
							h.span.attrs(sx(styles.muted)).children(dirty ? "Unsaved changes" : ""),
						),
					),
				),
			),
	]
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`

const emailsColumn = (h: H, model: Model, box: Mailbox, templates: ReadonlyArray<ParserTemplate>, email: MailboxEmail | undefined, now: string) =>
	h.section.attrs({ "aria-labelledby": "parser-emails", ...sx(styles.column) }).children(
		h.h2.attrs({ id: "parser-emails", ...sx(styles.h2) }).children("Emails"),
		box.emails.length === 0
			? h.p.attrs(sx(styles.muted)).children("Nothing yet. Forward an email to the address above, or paste one below.")
			: h.ul.attrs({ "aria-label": `Emails in ${box.name}`, ...sx(styles.list) }).children(...box.emails.map((e) => {
				const by = readEmail({ templates }, e).template
				return h.li.key(e.id).children(h.button
					.attrs({ type: "button", "aria-pressed": e.id === email?.id ? "true" : "false", ...sx(styles.row, e.id === email?.id && styles.rowOn) })
					.on("click", ParserPageMessage.PickedEmail({ id: e.id }))
					.children(
						h.span.attrs(sx(styles.subject)).children(e.subject === "" ? "(no subject)" : e.subject),
						h.span.attrs(sx(styles.meta)).children(`${e.from === "" ? "Unknown sender" : e.from} · ${since(e.received, now)}${e.pasted ? " · pasted" : ""}`),
						by === null ? Badge(h, { tone: "neutral" }).children("Not read") : Badge(h, { tone: "success" }).children(by.name),
					))
			})),
		h.details.attrs(sx(styles.paste)).children(
			h.summary.attrs(sx(styles.summary)).children("Paste a sample"),
			h.form.attrs({ novalidate: "", ...sx(styles.pasteForm) }).on("submit", ParserPageMessage.SubmittedPaste(), { preventDefault: true }).children(
				Input(h, { size: "sm" }).attrs({ "aria-label": "From", placeholder: "From: shop@store.example", type: "email", maxlength: "320" }).value(model.paste.from).on("input", ({ value }) => ParserPageMessage.TypedPaste({ key: "from", value })),
				Input(h, { size: "sm" }).attrs({ "aria-label": "Subject", placeholder: "Subject", maxlength: "500" }).value(model.paste.subject).on("input", ({ value }) => ParserPageMessage.TypedPaste({ key: "subject", value })),
				Textarea(h).attrs({ "aria-label": "Body", placeholder: "Body", rows: "6", maxlength: "50000" }).value(model.paste.body).on("input", ({ value }) => ParserPageMessage.TypedPaste({ key: "body", value })),
				h.div.children(Button(h, { size: "sm", type: "submit" }).children("Add sample")),
			),
		),
	)

/** The fields a template pulls, each with what it finds in the email on show. */
const fieldList = (h: H, open: ParserTemplate, email: MailboxEmail | undefined) =>
	open.pulls.length > 0 && h.ul.attrs({ "aria-label": `Fields of ${open.name}`, ...sx(styles.fields) }).children(...open.pulls.map((p) => {
		const found = email === undefined ? "" : extract(parsedOf(email)[p.part], p)
		return h.li.key(p.name).attrs(sx(styles.fieldRow)).children(
			h.span.attrs(sx(styles.fieldName)).children(p.label),
			h.code.attrs(sx(styles.token)).children(p.name),
			h.span.attrs(sx(styles.found, found === "" && styles.missing)).children(found === "" ? "not in this email" : found),
			Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Remove ${p.label}` }).on("click", ParserPageMessage.ClickedRemoveField({ name: p.name })).children("Remove"),
		)
	}))

const templateEditor = (h: H, open: ParserTemplate, email: MailboxEmail | undefined, reads: boolean) =>
	h.div.attrs(sx(styles.editor)).children(
		h.label.attrs(sx(styles.field)).children(
			h.span.children("Name"),
			Input(h, { size: "sm" }).attrs({ maxlength: "80" }).value(open.name).on("input", ({ value }) => ParserPageMessage.EditedTemplate({ key: "name", value })),
		),
		h.div.attrs(sx(styles.pair)).children(
			h.label.attrs(sx(styles.field)).children(
				h.span.children("Sender contains"),
				Input(h, { size: "sm" }).attrs({ maxlength: "200", placeholder: "Any sender" }).value(open.fromContains).on("input", ({ value }) => ParserPageMessage.EditedTemplate({ key: "fromContains", value })),
			),
			h.label.attrs(sx(styles.field)).children(
				h.span.children("Subject contains"),
				Input(h, { size: "sm" }).attrs({ maxlength: "200", placeholder: "Any subject" }).value(open.subjectContains).on("input", ({ value }) => ParserPageMessage.EditedTemplate({ key: "subjectContains", value })),
			),
		),
		email !== undefined && h.p.attrs(sx(styles.muted)).children(reads ? "Reads the email on show." : open.pulls.length === 0 ? "Mark a field to read emails with it." : "Doesn’t read the email on show: another template does, or its sender or subject don’t fit."),
		fieldList(h, open, email),
		h.div.children(Button(h, { size: "sm", emphasis: "ghost", tone: "danger" }).on("click", ParserPageMessage.ClickedRemoveTemplate()).children("Delete template")),
	)

const styles = stylex.create({
	scroll: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", containerType: "inline-size" },
	body: { display: "grid", gap: space.lg, inlineSize: "100%", maxInlineSize: "72rem", marginInline: "auto", padding: { default: space.xl, "@container (max-width: 560px)": space.md }, boxSizing: "border-box" },
	head: { display: "grid", gap: space.xs },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, color: color.fg, textWrap: "balance" },
	lead: { margin: 0, maxInlineSize: "60ch", fontSize: font.sm, color: color.muted, textWrap: "pretty" },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md },
	tabs: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs, minWidth: 0 },
	tab: {
		display: "inline-flex", alignItems: "center", gap: space.xs, minBlockSize: density.control, paddingInline: space.md, borderRadius: corner.pill,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.lineStrong, backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg, font: "inherit", fontSize: font.sm, textDecoration: "none", cursor: "pointer", maxInlineSize: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
	},
	tabOn: { backgroundColor: color.selected, borderColor: color.controlLine, fontWeight: weight.medium },
	tabCount: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	newBox: { display: "flex", gap: space.xs, alignItems: "center" },
	box: { display: "grid", gap: space.lg, minWidth: 0 },
	address: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minWidth: 0 },
	code: { fontFamily: family.mono, fontSize: font.sm, overflowWrap: "anywhere", minWidth: 0 },
	end: { display: "flex", alignItems: "center", gap: space.xs, marginInlineStart: "auto", flexWrap: "wrap" },
	muted: { margin: 0, fontSize: font.sm, color: color.muted },
	columns: { display: "grid", gap: space.xl, alignItems: "start", gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 900px)": "minmax(16rem, 2fr) minmax(0, 3fr)" } },
	column: { display: "grid", gap: space.md, minWidth: 0 },
	h2: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.xxs },
	row: {
		display: "grid", gap: space.xxs, justifyItems: "start", inlineSize: "100%", textAlign: "start", padding: space.sm, borderRadius: corner.control,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: "transparent", backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg, font: "inherit", cursor: "pointer", minWidth: 0,
		// a wide row presses half as far as a button
		transform: { default: "none", ":active": `scale(calc((1 + ${motion.press}) / 2))` },
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
	},
	rowOn: { backgroundColor: color.selected, borderColor: color.line },
	subject: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxInlineSize: "100%" },
	meta: { fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	paste: { borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, paddingBlockStart: space.sm },
	summary: { cursor: "pointer", fontSize: font.sm, color: color.fg, paddingBlock: space.xs },
	pasteForm: { display: "grid", gap: space.sm, paddingBlockStart: space.sm },
	editor: { display: "grid", gap: space.sm, minWidth: 0 },
	field: { display: "grid", gap: space.xxs, fontSize: font.xs, color: color.muted, minWidth: 0 },
	pair: { display: "grid", gap: space.sm, gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 560px)": "repeat(2, minmax(0, 1fr))" } },
	fields: { listStyle: "none", margin: 0, padding: 0, display: "grid", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden" },
	fieldRow: {
		display: "grid", gridTemplateColumns: "minmax(6rem, auto) auto minmax(0, 1fr) auto", alignItems: "center", gap: space.sm, paddingBlock: space.xs, paddingInline: space.sm,
		borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line, fontSize: font.sm,
	},
	fieldName: { fontWeight: weight.medium, overflowWrap: "anywhere" },
	token: { fontFamily: family.mono, fontSize: font.xs, color: color.muted },
	found: { fontFamily: family.mono, fontSize: font.xs, overflowWrap: "anywhere", minWidth: 0 },
	missing: { color: color.warning, fontFamily: "inherit" },
	save: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
})

export const ParserPage = ParserPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListMailboxes.layer, CreateMailbox.layer, DeleteMailbox.layer, SaveTemplates.layer, PasteEmail.layer).pipe(Layer.provide(WorkflowsLive))))
