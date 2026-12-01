import { Command, Component, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Redacted, Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { field } from "../Controls.ts"
import { Avatar } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, shadow, space } from "../tokens.stylex.ts"
import { Skeleton } from "./States.ts"

// K-MEMBERS: a workspace's people and invitations. Who is here with their role; a role change (a native
// select) and removal (an inline Keep / Remove confirm) where the viewer may; and an invite form, an
// optional email and a role, that asks for a link. The app makes the link (each app has its own
// endpoint) and passes it back to be shown once, with Copy. Every change is a request.

export const Member = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	email: Schema.optional(Schema.String),
	/** the app's role code; `roles` gives its label */
	role: Schema.String,
	/** an agent or a bot account */
	agent: Schema.optional(Schema.Boolean),
	/** no longer here: dimmed, with this word ("Removed", "Deactivated") */
	gone: Schema.optional(Schema.String),
})
export type Member = typeof Member.Type

export const MemberRole = Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** what it may do, under the select */
	description: Schema.optional(Schema.String),
})
export type MemberRole = typeof MemberRole.Type

export const MembersProps = Schema.Struct({
	/** null while loading */
	people: Schema.NullOr(Schema.Array(Member)),
	/** every role code people may have, with its label */
	roles: Schema.Array(MemberRole),
	/** the signed-in person's id: "(you)", and never removable from here */
	me: Schema.optional(Schema.String),
	/** people whose role the viewer may change */
	editable: Schema.optional(Schema.Array(Schema.String)),
	/** people the viewer may remove */
	removable: Schema.optional(Schema.Array(Schema.String)),
	/** said in the remove confirm: "Their Zaps and connections go to you." */
	removeNote: Schema.optional(Schema.String),
	/** the invite form; absent when the viewer can't invite */
	invite: Schema.optional(
		Schema.Struct({
			/** the roles an invitation may give (role codes), first is the default */
			roles: Schema.Array(Schema.String),
			/** a sentence about invitations: "A link works once, for a week." */
			note: Schema.optional(Schema.String),
		}),
	),
	/** the link the app made for the last invitation, shown once */
	invitation: Schema.optional(Schema.NullOr(Schema.Redacted(Schema.String))),
	/** an invitation is being made */
	inviting: Schema.optional(Schema.Boolean),
	/** why the last request was refused */
	error: Schema.optional(Schema.NullOr(Schema.String)),
	agentId: Schema.optional(Schema.String),
})
export type MembersProps = typeof MembersProps.Type

const MembersModel = Schema.Struct({
	email: Schema.String,
	role: Schema.NullOr(Schema.String),
	removing: Schema.NullOr(Schema.String),
	copied: Schema.NullOr(Schema.Boolean),
})
type MembersModel = typeof MembersModel.Type

export const MembersMessage = UiSchema.TaggedEnum({
	ChangedEmail: { email: Schema.String },
	ChoseInviteRole: { role: Schema.String },
	SubmittedInvite: {},
	ChangedRole: { person: Schema.String, role: Schema.String },
	ClickedRemove: { person: Schema.String },
	ClickedKeep: {},
	ConfirmedRemove: { person: Schema.String },
	ClickedCopy: {},
	CompletedCopy: { ok: Schema.Boolean },
})

export const MembersEvents = UiSchema.TaggedEnum({
	RequestedInvite: { email: Schema.String, role: Schema.String },
	RequestedRole: { person: Schema.String, role: Schema.String },
	RequestedRemove: { person: Schema.String },
})

const CopyLink = Command.make("Members.copy", { args: { text: Schema.Redacted(Schema.String) } }, ({ text }) =>
	Effect.tryPromise({ try: () => navigator.clipboard.writeText(Redacted.value(text)), catch: () => "unavailable" as const }).pipe(
		Effect.as(MembersMessage.CompletedCopy({ ok: true })),
		Effect.orElseSucceed(() => MembersMessage.CompletedCopy({ ok: false })),
	),
)

const KeepButton = Html.ref("Members.keep", "button")

const personOf = (props: MembersProps, id: string) => props.people?.find((p) => p.id === id)
const roleLabel = (props: MembersProps, role: string) => props.roles.find((r) => r.value === role)?.label ?? role
const inviteRoleOf = (props: MembersProps, model: MembersModel) =>
	model.role !== null && props.invite?.roles.includes(model.role) === true ? model.role : (props.invite?.roles[0] ?? "")

const roleProblem = (props: MembersProps, person: string, role: string) => {
	const found = personOf(props, person)
	if (found === undefined) return `There's no one with id ${person}.`
	if (props.editable?.includes(person) !== true) return `You can't change ${found.name}'s role here.`
	if (!props.roles.some((r) => r.value === role)) return `There's no role ${role}.`
	return undefined
}

const removeProblem = (props: MembersProps, person: string) => {
	const found = personOf(props, person)
	if (found === undefined) return `There's no one with id ${person}.`
	if (person === props.me || props.removable?.includes(person) !== true) return `You can't remove ${found.name} here.`
	return undefined
}

const MembersAgent = Agent.contract({
	component: "Members",
	message: MembersMessage,
	id: (props: MembersProps) => props.agentId ?? "members",
	label: () => "Members",
	snapshot: {
		schema: Schema.Struct({
			people: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, role: Schema.String })),
			more: Schema.Number,
			canInvite: Schema.Boolean,
			inviteRoles: Schema.Array(Schema.String),
			invitationMade: Schema.Boolean,
		}),
		from: (_model: MembersModel, props) => ({
			people: (props.people ?? []).slice(0, 30).map((p) => ({ id: p.id, name: p.name, role: p.role })),
			more: Math.max(0, (props.people?.length ?? 0) - 30),
			canInvite: props.invite !== undefined,
			inviteRoles: props.invite?.roles ?? [],
			// agents never read the link itself: it lets anyone in
			invitationMade: props.invitation !== undefined && props.invitation !== null,
		}),
	},
	choices: (_model, props) => (props.people ?? []).map((p) => ({ value: p.id, label: `${p.name} (${roleLabel(props, p.role)})` })),
	actions: {
		ChangedEmail: { description: "Type the email an invitation is for (optional)", enabled: (_m, p) => p.invite !== undefined },
		ChoseInviteRole: {
			description: "Choose the role an invitation gives (see inviteRoles)",
			enabled: (_m, p) => p.invite !== undefined,
			check: (_m, p, m: { readonly role: string }) =>
				p.invite?.roles.includes(m.role) === true ? undefined : `Invitations can't give ${m.role}.`,
		},
		SubmittedInvite: {
			description: "Make an invitation link with the chosen email and role. Target: { email, role }",
			consequential: true,
			target: (model, props) => ({ email: model.email.trim(), role: inviteRoleOf(props, model) }),
			enabled: (_m, p) => p.invite !== undefined && p.inviting !== true,
		},
		ChangedRole: {
			description: "Change a person's role, by id. Target: { person, role } as it is now",
			consequential: true,
			targetOf: (_m, props, m: { readonly person: string }) => ({
				person: m.person,
				role: personOf(props, m.person)?.role ?? null,
			}),
			enabled: (_m, p) => (p.editable ?? []).length > 0,
			check: (_m, props, m: { readonly person: string; readonly role: string }) => roleProblem(props, m.person, m.role),
			settled: (_m, props, m: { readonly person: string; readonly role: string }) =>
				personOf(props, m.person)?.role === m.role || (props.error ?? null) !== null,
		},
		ConfirmedRemove: {
			description: "Remove a person, by id. Target: { person, name }",
			consequential: true,
			targetOf: (_m, props, m: { readonly person: string }) => ({
				person: m.person,
				name: personOf(props, m.person)?.name ?? null,
			}),
			enabled: (_m, p) => (p.removable ?? []).length > 0,
			check: (_m, props, m: { readonly person: string }) => removeProblem(props, m.person),
		},
	},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.xl, minWidth: 0 },
	card: {
		display: "flex",
		flexDirection: "column",
		minWidth: 0,
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		overflow: "hidden",
	},
	person: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		minHeight: 52,
		paddingInline: space.lg,
		paddingBlock: space.sm,
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	gone: { opacity: 0.6 },
	who: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: 500, color: color.fg },
	email: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	tag: { fontSize: font.xs, color: color.faint },
	role: {
		display: "inline-flex",
		alignItems: "center",
		height: 20,
		paddingInline: space.sm,
		borderRadius: radius.full,
		fontSize: font.xs,
		fontWeight: 500,
		backgroundColor: color.selected,
		color: color.muted,
		whiteSpace: "nowrap",
	},
	select: { width: "auto", minWidth: 128, height: 28, borderRadius: radius.md },
	confirm: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	form: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: space.md, padding: space.xl },
	fieldBox: { display: "flex", flexDirection: "column", gap: space.xs, minWidth: 200, flexGrow: 1 },
	label: { fontSize: font.sm, fontWeight: 500, color: color.fg },
	heading: { margin: 0, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em", color: color.fg },
	note: { margin: 0, fontSize: font.sm, lineHeight: 1.5, color: color.muted },
	link: { display: "flex", alignItems: "center", gap: space.md, paddingInline: space.xl, paddingBottom: space.xl },
	linkText: {
		flexGrow: 1,
		minWidth: 0,
		padding: space.md,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontFamily: font.mono,
		fontSize: font.sm,
		overflowWrap: "anywhere",
		userSelect: "all",
	},
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	status: { margin: 0, fontSize: font.sm, color: color.muted },
})

export const Members = Html.component({
	name: "Members",
	props: MembersProps,
	model: MembersModel,
	message: MembersMessage,
	events: MembersEvents,
}).make({
	init: () => ({ email: "", role: null, removing: null, copied: null }),
	subscriptions: ($) => [MembersAgent($)],
	update: {
		ChangedEmail: ($, { email }) => $.evolve({ email }),
		ChoseInviteRole: ($, { role }) => ($.props.invite?.roles.includes(role) === true ? $.evolve({ role }) : $.model),
		SubmittedInvite: ($) =>
			$.props.invite === undefined || $.props.inviting === true
				? $.model
				: $.evolve({ copied: null }).emit(
						MembersEvents.RequestedInvite({ email: $.model.email.trim(), role: inviteRoleOf($.props, $.model) }),
					),
		ChangedRole: ($, { person, role }) =>
			roleProblem($.props, person, role) === undefined && personOf($.props, person)?.role !== role
				? $.emit(MembersEvents.RequestedRole({ person, role }))
				: $.model,
		ClickedRemove: ($, { person }) =>
			removeProblem($.props, person) === undefined
				? $.evolve({ removing: person }).run(HtmlCommand.focus(KeepButton.at(person), () => Component.noop))
				: $.model,
		ClickedKeep: ($) => ($.model.removing === null ? $.model : $.evolve({ removing: null })),
		ConfirmedRemove: ($, { person }) =>
			removeProblem($.props, person) === undefined
				? $.evolve({ removing: null }).emit(MembersEvents.RequestedRemove({ person }))
				: $.evolve({ removing: null }),
		ClickedCopy: ($) =>
			$.props.invitation === undefined || $.props.invitation === null
				? $.model
				: $.run(CopyLink.make({ text: $.props.invitation })),
		CompletedCopy: ($, { ok }) => $.evolve({ copied: ok }),
	},
	view: (h, model) => {
		const props = h.props
		const emailId = h.id("invite-email")
		const roleId = h.id("invite-role")
		const inviteRole = inviteRoleOf(props, model)
		const people = props.people
		const list =
			people === null
				? Skeleton(h, { label: "Loading people", shape: "rows" })
				: h.ul.attrs({ "aria-label": "Members", ...sx(styles.card) }).children(
						...people.map((p) => {
							const you = p.id === props.me
							const removing = model.removing === p.id
							const canEdit = props.editable?.includes(p.id) === true && p.gone === undefined
							const canRemove = removeProblem(props, p.id) === undefined && p.gone === undefined
							return h.li
								.key(p.id)
								.attrs(sx(styles.person, p.gone !== undefined && styles.gone))
								.children(
									Avatar(h, { id: p.id, name: p.name, agent: p.agent === true }, 28),
									h.div
										.attrs(sx(styles.who))
										.children(
											h.span.attrs(sx(styles.name)).children(you ? `${p.name} (you)` : p.name),
											p.email !== undefined && h.span.attrs(sx(styles.email)).children(p.email),
										),
									p.gone !== undefined && h.span.attrs(sx(styles.tag)).children(p.gone),
									removing
										? h.div.attrs({ role: "group", "aria-label": `Remove ${p.name}?`, ...sx(styles.confirm) }).children(
												h.span.children(props.removeNote ?? `Remove ${p.name}?`),
												h.button
													.ref(KeepButton.at(p.id))
													.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
													.on("click", MembersMessage.ClickedKeep())
													.children("Keep"),
												h.button
													.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "danger", emphasis: "solid" })) })
													.on("click", MembersMessage.ConfirmedRemove({ person: p.id }))
													.children("Remove"),
											)
										: [
												canEdit
													? h.select
															.attrs({ "aria-label": `${p.name}'s role`, ...sx(field.input, styles.select) })
															.on("change", ({ value }) => MembersMessage.ChangedRole({ person: p.id, role: value }))
															.children(
																...props.roles.map((r) =>
																	h.option
																		.key(r.value)
																		.attrs({ value: r.value })
																		.selected(r.value === p.role)
																		.children(r.label),
																),
															)
													: h.span.attrs(sx(styles.role)).children(roleLabel(props, p.role)),
												canRemove &&
													h.button
														.attrs({
															type: "button",
															"aria-label": `Remove ${p.name}`,
															...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })),
														})
														.on("click", MembersMessage.ClickedRemove({ person: p.id }))
														.children("Remove"),
											],
								)
						}),
					)
		const invite =
			props.invite !== undefined &&
			h.form
				.attrs({ "aria-label": "Invite someone", ...sx(styles.card) })
				.on("submit", MembersMessage.SubmittedInvite())
				.children(
					h.div.attrs(sx(styles.form)).children(
						h.div
							.attrs(sx(styles.fieldBox))
							.children(
								h.label.attrs({ for: emailId, ...sx(styles.label) }).children("Email (optional)"),
								h.input
									.attrs({ id: emailId, type: "email", autocomplete: "off", placeholder: "name@example.com", ...sx(field.input) })
									.value(model.email)
									.on("input", ({ value }) => MembersMessage.ChangedEmail({ email: value })),
							),
						props.invite.roles.length > 1 &&
							h.div
								.attrs(sx(styles.fieldBox))
								.children(
									h.label.attrs({ for: roleId, ...sx(styles.label) }).children("Role"),
									h.select
										.attrs({ id: roleId, ...sx(field.input) })
										.on("change", ({ value }) => MembersMessage.ChoseInviteRole({ role: value }))
										.children(
											...props.invite.roles.map((value) =>
												h.option
													.key(value)
													.attrs({ value })
													.selected(value === inviteRole)
													.children(roleLabel(props, value)),
											),
										),
								),
						h.button
							.attrs({ type: "submit", ...sx(...buttonStyle({ tone: "primary", emphasis: "solid" })) })
							.disabled(props.inviting === true)
							.children(props.inviting === true ? "Making the link…" : "Make invitation link"),
					),
					props.invite.note !== undefined &&
						h.p.attrs(sx(styles.note, styles.link)).children(props.invite.note),
					props.invitation !== undefined &&
						props.invitation !== null &&
						h.div.attrs({ role: "status", ...sx(styles.link) }).children(
							h.span.attrs(sx(styles.linkText)).children(Redacted.value(props.invitation)),
							h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
								.on("click", MembersMessage.ClickedCopy())
								.children(model.copied === true ? "Copied" : "Copy"),
						),
					model.copied === false &&
						h.p.attrs({ role: "alert", ...sx(styles.error, styles.link) }).children("Couldn't copy. Select the link and copy it yourself."),
				)
		return h.div.attrs(sx(styles.root)).children(
			(props.error ?? null) !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(props.error ?? ""),
			list,
			invite,
		)
	},
})
