import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Option, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { formatCount } from "../../../../src/domain/Format.ts"
import { FormField, Input, Select } from "../../../../src/FormControls.ts"
import { addRow, fieldId, focusField, make, moveRow, removeRow } from "../../../../src/forms/Form.ts"
import { ErrorSummary, FormActions } from "../../../../src/forms/FormLayout.ts"
import { RepeatingFields, rowLabel } from "../../../../src/forms/RepeatingFields.ts"
import { sx, liveRegion } from "../../../../src/Sx.ts"
import { color, corner, font, space, tracking } from "../../../../src/tokens.stylex.ts"

// Invite teammates: an email and a role for each, up to ten at a time. Rows are added, removed and
// reordered; an address that's in the list twice is caught before sending, and one that's already
// in the workspace comes back from the server onto its row.

const Invite = Schema.Struct({
	id: Schema.String,
	email: Schema.Trim.check(
		Schema.isNonEmpty({ message: "Enter an email address" }),
		Schema.isPattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u, { message: "Enter an email address, like sam@northwind.example" }),
	).annotate({ title: "Email" }),
	role: Schema.Literals(["member", "admin", "guest"]).annotate({ title: "Role" }),
})

const Invites = make(
	Schema.Struct({
		invites: Schema.Array(Invite).check(
			Schema.isMinLength(1, { message: "Add someone to invite" }),
			Schema.makeFilter((rows) => {
				const seen = new Set<string>()
				return rows.flatMap((row, index) => {
					const email = row.email.toLowerCase()
					if (seen.has(email)) return [{ path: [index, "email"], issue: "This address is already in the list" }]
					seen.add(email)
					return []
				})
			}),
		),
	}),
)

const MAX = 10
const roles = [
	["member", "Member"],
	["admin", "Admin"],
	["guest", "Guest"],
] as const

const Message = UiSchema.TaggedEnum({
	UpdatedEmail: { id: Schema.String, value: Schema.String },
	PickedRole: { id: Schema.String, value: Schema.String },
	BlurredEmail: { id: Schema.String },
	ClickedAdd: {},
	ClickedRemove: { id: Schema.String },
	MovedInvite: { id: Schema.String, to: Schema.Number },
	Submitted: {},
	SucceededSendInvites: { count: Schema.Number },
	FailedSendInvites: { errors: Schema.Record(Schema.String, Schema.String) },
})

const members = new Set(["omar@northwind.example", "lena@northwind.example"])

class SendInvites extends Command.Service<SendInvites>()("example/SendInvites", {
	args: { invites: Schema.Array(Schema.Struct({ id: Schema.String, email: Schema.String, role: Schema.String })) },
	success: Message,
}) {
	// the server knows who's a member already, and says so per row
	static readonly layer = this.toLayer(({ invites }) =>
		Effect.sleep("900 millis").pipe(
			Effect.as(
				invites.some((i) => members.has(i.email.toLowerCase()))
					? Message.FailedSendInvites({
							errors: Object.fromEntries(
								invites.filter((i) => members.has(i.email.toLowerCase())).map((i) => [`invites.${i.id}.email`, `${i.email} is already in Northwind`]),
							),
						})
					: Message.SucceededSendInvites({ count: invites.length }),
			),
		))
}

const styles = stylex.create({
	form: { display: "grid", gap: space.xl, inlineSize: "min(100%, 40rem)" },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: tracking.title },
	lead: { margin: 0, marginBlockStart: space.xs, fontSize: font.sm, color: color.muted },
	sent: { margin: 0, paddingBlock: space.sm, paddingInline: space.md, borderRadius: corner.control, backgroundColor: `color-mix(in srgb, ${color.success} 10%, ${color.panel})`, color: color.success, fontSize: font.sm },
})

const FORM = "invite"

const blank = (id: string) => ({ id, email: "", role: "member" as const })

export const InviteTeammatesNoDeps = Html.component({
	name: "InviteTeammates",
	model: Schema.Struct({ form: Invites.State, nextId: Schema.Number, sending: Schema.Boolean, sent: Schema.Number }),
	message: Message,
}).make({
	init: () => ({
		form: Invites.init({ invites: [{ id: "r1", email: "maya@northwind.example", role: "admin" }, blank("r2")] }),
		nextId: 3,
		sending: false,
		sent: 0,
	}),
	update: {
		UpdatedEmail: ($, { id, value }) => ($.model.sending ? $.model : $.evolve({ form: (form) => Invites.change(form, `invites.${id}.email`, value), sent: 0 })),
		PickedRole: ($, { id, value }) => ($.model.sending ? $.model : $.evolve({ form: (form) => Invites.change(form, `invites.${id}.role`, value) })),
		BlurredEmail: ($, { id }) => $.evolve({ form: (form) => Invites.blur(form, `invites.${id}.email`) }),
		ClickedAdd: ($) =>
			$.model.sending || $.model.form.values.invites.length >= MAX
				? $.model
				: $.evolve({ form: (form) => addRow(form, "invites", blank(`r${$.model.nextId}`)), nextId: (n) => n + 1 }),
		ClickedRemove: ($, { id }) => ($.model.sending || $.model.form.values.invites.length <= 1 ? $.model : $.evolve({ form: (form) => removeRow(form, "invites", id) })),
		MovedInvite: ($, { id, to }) => $.evolve({ form: (form) => moveRow(form, "invites", id, to) }),
		Submitted: ($) => {
			if ($.model.sending) return $.model
			const form = Invites.submit($.model.form)
			const checked = Invites.validate(form)
			return Option.match(checked.value, {
				onNone: () => {
					const first = checked.firstError()
					return first === undefined ? $.evolve({ form }) : $.evolve({ form }).run(focusField(FORM, first))
				},
				onSome: ({ invites }) => $.evolve({ form, sending: true }).run(SendInvites.make({ invites })),
			})
		},
		SucceededSendInvites: ($, { count }) =>
			$.evolve({ sending: false, sent: count, form: Invites.init({ invites: [blank(`r${$.model.nextId}`)] }), nextId: (n) => n + 1 }),
		FailedSendInvites: ($, { errors }) => {
			const first = Object.keys(errors)[0]
			const next = $.evolve({ sending: false, form: (form) => Invites.reject(form, errors) })
			return first === undefined ? next : next.run(focusField(FORM, first))
		},
	},
	view: (h, model) => {
		const checked = Invites.validate(model.form)
		const rows = model.form.values.invites
		const list = checked.field("invites")
		return h.form
			.attrs({ id: FORM, novalidate: "", "aria-labelledby": `${FORM}-title`, ...sx(styles.form) })
			.on("submit", Message.Submitted())
			.children(
				h.div.children(
					h.h3.attrs({ id: `${FORM}-title`, ...sx(styles.title) }).children("Invite teammates"),
					h.p.attrs(sx(styles.lead)).children("They'll get an email with a link to join Northwind."),
				),
				ErrorSummary(h, { form: FORM, errors: checked.errors, submits: model.form.submits }),
				RepeatingFields(h, {
					id: `${FORM}-rows`,
					legend: "People to invite",
					rows,
					noun: "teammate",
					min: 1,
					max: MAX,
					columns: "minmax(0, 1fr) 9rem",
					headings: ["Email", "Role"],
					disabled: model.sending,
					onAdd: Message.ClickedAdd(),
					onRemove: (id) => Message.ClickedRemove({ id }),
					onMove: (id, to) => Message.MovedInvite({ id, to }),
					row: (row, index) => {
						const email = checked.field(`invites.${row.id}.email`)
						return [
							FormField(h, { id: fieldId(FORM, `invites.${row.id}.email`), label: "Email", labelStyle: rowLabel, ...(email.error === undefined ? {} : { error: email.error }) }, (attrs) =>
								Input(h, { invalid: email.error !== undefined })
									.attrs({ ...attrs, type: "email", autocomplete: "off", placeholder: "name@northwind.example", "aria-label": `Email, teammate ${index + 1}` })
									.value(row.email)
									.on("input", ({ value }) => Message.UpdatedEmail({ id: row.id, value }))
									.on("blur", Message.BlurredEmail({ id: row.id }))),
							FormField(h, { id: fieldId(FORM, `invites.${row.id}.role`), label: "Role", labelStyle: rowLabel }, (attrs) =>
								Select(h)
									.attrs({ ...attrs, "aria-label": `Role, teammate ${index + 1}` })
									.value(row.role)
									.on("change", ({ value }) => Message.PickedRole({ id: row.id, value }))
									.children(roles.map(([value, label]) => h.option.key(value).attrs({ value }).children(label)))),
						]
					},
				}),
				list.error === undefined ? null : h.p.attrs({ role: "alert", ...sx(styles.lead) }).children(list.error),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.sent) }).children(model.sent > 0 ? `Sent ${formatCount(model.sent, "invite")}.` : null),
				FormActions(h, [
					Button(h, { tone: "primary", type: "submit" })
						.attrs({ "aria-disabled": model.sending ? "true" : undefined })
						.children(model.sending ? "Sending…" : `Send ${formatCount(rows.length, "invite")}`),
				]),
			)
	},
})

export const InviteTeammates = InviteTeammatesNoDeps.pipe(Component.provide(SendInvites.layer))

export const example = {
	title: "Invite teammates",
	description: "Add up to ten people. Drag the handle, or focus it and press ↑ ↓, to reorder. Try omar@northwind.example to see the server refuse a row.",
	order: 1,
	uses: "form input form-layout",
}
