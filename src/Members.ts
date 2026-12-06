import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Redacted, Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Member as DomainMember } from "./domain/Actor.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { buttonStyle } from "./Button.ts"
import { field } from "./FormControls.ts"
import { Avatar } from "./Glyph.ts"
import { KeepFocus } from "./KeepFocus.ts"
import { sx, liveRegion } from "./Sx.ts"
import { formatNumber } from "./domain/Format.ts"
import { color, corner, density, elevation, font, space, stroke } from "./tokens.stylex.ts"
import { EmptyState } from "./States.ts"
import { SkeletonList } from "./Skeleton.ts"
import { countLabel, localeSource, t } from "./Locale.ts"

// Members: a workspace's people and invitations. Who is here with their role, searchable once the
// list is long and shown a page at a time; a role change (a native select) and removal (an inline
// Keep / Remove confirm) where the viewer may; invitations still waiting, with Resend and Revoke; and
// an invite form, an optional email and a role, that asks for a link. The app makes the link (each
// app has its own endpoint) and passes it back to be shown once, with Copy. Every change is a request.

/** A workspace member (the domain's Member: an Actor with an email and a role code; `roles` gives its label). */
export const Member = Schema.Struct({
	...DomainMember.fields,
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

/** An invitation nobody has accepted yet. */
export const PendingInvitation = Schema.Struct({
	id: Schema.String,
	/** who it was sent to; absent for a link anyone can use */
	email: Schema.optional(Schema.String),
	/** the role code it gives */
	role: Schema.String,
	/** when it was sent, formatted by the app: "Sent Nov 28 by Ben" */
	sent: Schema.optional(Schema.String),
	/** the link no longer works; Resend makes a new one */
	expired: Schema.optional(Schema.Boolean),
})
export type PendingInvitation = typeof PendingInvitation.Type

/** Show the search field above this many people. */
const SEARCH_FROM = 8
/** People shown at once; "Show more" adds this many. */
const PAGE = 50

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
	/** said in the remove confirm: "Their automations and connections go to you." */
	removeNote: Schema.optional(Schema.String),
	/** invitations nobody has accepted yet; Resend and Revoke show when `invite` is given */
	invitations: Schema.optional(Schema.Array(PendingInvitation)),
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
	/**
	 * the app's answer to the last request: its id is "invite" for `RequestedInvite`, the person's id
	 * for `RequestedRole` and `RequestedRemove`, and the invitation's id for `RequestedResend` and
	 * `RequestedRevoke`. Pending marks that row busy; a refusal shows its reason.
	 */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** the id agents know this list by; `members` by default */
	agentId: Schema.optional(Schema.String),
})
export type MembersProps = typeof MembersProps.Type

/** An invitation link is being made. */
const invitingOf = (props: MembersProps) => pendingOf(props.outcome) === "invite"

const MembersModel = Schema.Struct({
	email: Schema.String,
	/** the email the last invitation went to; the field empties once the app accepts it */
	sent: Schema.NullOr(Schema.String),
	role: Schema.NullOr(Schema.String),
	removing: Schema.NullOr(Schema.String),
	copied: Schema.NullOr(Schema.Boolean),
	/** the search text over people */
	query: Schema.String,
	/** how many matching people are shown */
	shown: Schema.Number,
})
type MembersModel = typeof MembersModel.Type

/** The invite field's text: empty once the invitation it holds is accepted, ready for the next one. */
const emailOf = (props: MembersProps, model: MembersModel) =>
	props.outcome?._tag === "Accepted" && props.outcome.request === "invite" && model.email === model.sent ? "" : model.email

export const MembersMessage = UiSchema.TaggedEnum({
	UpdatedEmail: { email: Schema.String },
	PickedInviteRole: { role: Schema.String },
	SubmittedInvite: {},
	PickedRole: { person: Schema.String, role: Schema.String },
	ClickedRemove: { person: Schema.String },
	ClickedKeep: {},
	PressedConfirmKey: { key: Schema.String },
	ConfirmedRemove: { person: Schema.String },
	ClickedCopy: {},
	CompletedCopy: { ok: Schema.Boolean },
	UpdatedQuery: { query: Schema.String },
	ClickedClearQuery: {},
	ClickedShowMore: {},
	ClickedResend: { invitation: Schema.String },
	ClickedRevoke: { invitation: Schema.String },
})

export const MembersEvents = UiSchema.TaggedEnum({
	/** invite someone by email with a role */
	RequestedInvite: { email: Schema.String, role: Schema.String },
	/** change a member's role */
	RequestedRole: { person: Schema.String, role: Schema.String },
	/** remove a member from the workspace, after the person confirmed */
	RequestedRemove: { person: Schema.String },
	/** send a pending invitation again, with a fresh link */
	RequestedResend: { invitation: Schema.String },
	/** cancel a pending invitation: its link stops working */
	RequestedRevoke: { invitation: Schema.String },
})

const CopyLink = Command.make("Members.copy", { args: { text: Schema.Redacted(Schema.String) } }, ({ text }) =>
	Effect.tryPromise({ try: () => navigator.clipboard.writeText(Redacted.value(text)), catch: () => "unavailable" as const }).pipe(
		Effect.as(MembersMessage.CompletedCopy({ ok: true })),
		Effect.orElseSucceed(() => MembersMessage.CompletedCopy({ ok: false })),
	),
)

const KeepButton = Html.ref("Members.keep", "button")
const RemoveButton = Html.ref("Members.remove", "button")
const silent = () => Component.noop

const personOf = (props: MembersProps, id: string) => props.people?.find((p) => p.id === id)
const invitationOf = (props: MembersProps, id: string) => props.invitations?.find((i) => i.id === id)
const roleLabel = (props: MembersProps, role: string) => props.roles.find((r) => r.value === role)?.label ?? role
const inviteRoleOf = (props: MembersProps, model: MembersModel) =>
	model.role !== null && props.invite?.roles.includes(model.role) === true ? model.role : (props.invite?.roles[0] ?? "")

/** The people a search leaves: every word in the name, email or role. */
export const filterMembers = (
	people: ReadonlyArray<Member>,
	roles: ReadonlyArray<MemberRole>,
	query: string,
): ReadonlyArray<Member> => {
	const words = query.trim().toLocaleLowerCase().split(/\s+/u).filter((w) => w !== "")
	if (words.length === 0) return people
	return people.filter((p) => {
		const text = [p.name, p.email, roles.find((r) => r.value === p.role)?.label ?? p.role].join(" ").toLocaleLowerCase()
		return words.every((w) => text.includes(w))
	})
}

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

const invitationProblem = (props: MembersProps, id: string) => {
	if (props.invite === undefined) return "You can't manage invitations here."
	return invitationOf(props, id) === undefined ? `There's no pending invitation ${id}.` : undefined
}

const MembersAgent = Agent.contract({
	component: "Members",
	message: MembersMessage,
	id: (props: MembersProps) => props.agentId ?? "members",
	label: () => "Members",
	snapshot: {
		schema: Schema.Struct({
			query: Schema.String,
			people: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, role: Schema.String })),
			matching: Schema.Number,
			more: Schema.Number,
			invitations: Schema.Array(Schema.Struct({ id: Schema.String, email: Schema.NullOr(Schema.String), role: Schema.String, expired: Schema.Boolean })),
			canInvite: Schema.Boolean,
			inviteRoles: Schema.Array(Schema.String),
			invitationMade: Schema.Boolean,
		}),
		from: (model: MembersModel, props) => {
			const matching = filterMembers(props.people ?? [], props.roles, model.query)
			return {
				query: model.query,
				people: matching.slice(0, 30).map((p) => ({ id: p.id, name: p.name, role: p.role })),
				matching: matching.length,
				more: Math.max(0, matching.length - 30),
				invitations: (props.invitations ?? []).map((i) => ({ id: i.id, email: i.email ?? null, role: i.role, expired: i.expired === true })),
				canInvite: props.invite !== undefined,
				inviteRoles: props.invite?.roles ?? [],
				// agents never read the link itself: it lets anyone in
				invitationMade: props.invitation !== undefined && props.invitation !== null,
			}
		},
	},
	choices: (_model, props) => (props.people ?? []).slice(0, 200).map((p) => ({ value: p.id, label: `${p.name} (${roleLabel(props, p.role)})` })),
	actions: {
		UpdatedQuery: { description: "Search people by name, email or role; the snapshot lists who matches" },
		UpdatedEmail: { description: "Type the email an invitation is for (optional)", enabled: (_m, p) => p.invite !== undefined },
		PickedInviteRole: {
			description: "Choose the role an invitation gives (see inviteRoles)",
			enabled: (_m, p) => p.invite !== undefined,
			check: (_m, p, m: { readonly role: string }) =>
				p.invite?.roles.includes(m.role) === true ? undefined : `Invitations can't give ${m.role}.`,
		},
		SubmittedInvite: {
			description: "Make an invitation link with the chosen email and role. Target: { email, role }",
			consequential: true,
			target: (model, props) => ({ email: emailOf(props, model).trim(), role: inviteRoleOf(props, model) }),
			enabled: (_m, p) => p.invite !== undefined && !invitingOf(p),
		},
		PickedRole: {
			description: "Change a person's role, by id. Target: { person, role } as it is now",
			consequential: true,
			targetOf: (_m, props, m: { readonly person: string }) => ({
				person: m.person,
				role: personOf(props, m.person)?.role ?? null,
			}),
			enabled: (_m, p) => (p.editable ?? []).length > 0,
			check: (_m, props, m: { readonly person: string; readonly role: string }) => roleProblem(props, m.person, m.role),
			settled: (_m, props, m: { readonly person: string; readonly role: string }) =>
				personOf(props, m.person)?.role === m.role || refusalOf(props.outcome) !== null,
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
		ClickedResend: {
			description: "Send a pending invitation again, by id",
			enabled: (_m, p) => p.invite !== undefined && (p.invitations ?? []).length > 0,
			check: (_m, props, m: { readonly invitation: string }) => invitationProblem(props, m.invitation),
		},
		ClickedRevoke: {
			description: "Revoke a pending invitation, by id; its link stops working. Target: { invitation, email }",
			consequential: true,
			targetOf: (_m, props, m: { readonly invitation: string }) => ({
				invitation: m.invitation,
				email: invitationOf(props, m.invitation)?.email ?? null,
			}),
			enabled: (_m, p) => p.invite !== undefined && (p.invitations ?? []).length > 0,
			check: (_m, props, m: { readonly invitation: string }) => invitationProblem(props, m.invitation),
		},
	},
})

const styles = stylex.create({
	// a control whose change is saving: still focusable, visibly on hold
	held: { opacity: 0.5, cursor: "default" },
	root: { display: "flex", flexDirection: "column", gap: space.xl, minWidth: 0 },
	section: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	sectionHead: { display: "flex", alignItems: "baseline", gap: space.md, flexWrap: "wrap" },
	sectionTitle: { margin: 0, fontSize: font.sm, fontWeight: 600, color: color.fg },
	count: { margin: 0, fontSize: font.sm, color: color.faint, fontVariantNumeric: "tabular-nums" },
	search: { display: "flex", flexDirection: "column", gap: space.xs, minWidth: 0, flexGrow: 1, flexBasis: 220 },
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: space.md },
	card: {
		display: "flex",
		flexDirection: "column",
		minWidth: 0,
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		overflow: "clip",
	},
	person: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		flexWrap: "wrap",
		rowGap: space.sm,
		minHeight: 52,
		paddingInline: space.lg,
		paddingBlock: space.sm,
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	gone: { color: color.faint },
	busy: { opacity: 0.7 },
	// room for a name before the role and remove controls wrap under it
	who: { display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, minWidth: 140 },
	name: { fontSize: font.sm, fontWeight: 500, color: color.fg, overflowWrap: "anywhere" },
	// emails often share a long domain, so the whole address wraps rather than losing its end
	email: { fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	labels: { display: "grid" },
	stacked: { gridRow: "1", gridColumn: "1" },
	unseen: { visibility: "hidden" },
	tag: { fontSize: font.xs, color: color.faint },
	expired: { fontSize: font.xs, color: color.warning, fontWeight: 500 },
	role: {
		display: "inline-flex",
		alignItems: "center",
		height: 20,
		paddingInline: space.sm,
		borderRadius: corner.pill,
		fontSize: font.xs,
		fontWeight: 500,
		backgroundColor: color.selected,
		color: color.muted,
		whiteSpace: "nowrap",
	},
	controls: { display: "flex", alignItems: "center", gap: space.sm, marginInlineStart: "auto" },
	select: { width: "auto", minWidth: 128, height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control }, borderRadius: corner.control },
	invitee: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 28,
		height: 28,
		borderRadius: corner.pill,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		borderStyle: "dashed",
		color: color.faint,
		fontSize: font.sm,
	},
	confirm: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm, fontSize: font.sm, color: color.muted, marginInlineStart: "auto" },
	form: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: space.md, padding: space.xl },
	fieldBox: { display: "flex", flexDirection: "column", gap: space.xs, minWidth: 0, flexBasis: 200, flexGrow: 1 },
	label: { fontSize: font.sm, fontWeight: 500, color: color.fg },
	note: { margin: 0, fontSize: font.sm, lineHeight: 1.5, color: color.muted },
	more: { display: "flex", justifyContent: "center", paddingBlock: space.sm },
	link: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, paddingInline: space.xl, paddingBottom: space.xl },
	linkText: {
		flexGrow: 1,
		flexBasis: 200,
		minWidth: 0,
		padding: space.md,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		fontFamily: font.mono,
		fontVariantLigatures: "none",
		fontSize: font.sm,
		overflowWrap: "anywhere",
		userSelect: "all",
	},
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	// under the row it belongs to, across its full width
	rowError: { flexBasis: "100%", paddingInlineStart: `calc(28px + ${space.lg})` },

})

export const Members = Html.component({
	name: "Members",
	props: MembersProps,
	model: MembersModel,
	message: MembersMessage,
	events: MembersEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, removing: null, copied: null }),
}).make({
	init: () => ({ email: "", sent: null, role: null, removing: null, copied: null, query: "", shown: PAGE }),
	subscriptions: ($) => [MembersAgent($)],
	update: {
		UpdatedEmail: ($, { email }) => $.evolve({ email, sent: null }),
		PickedInviteRole: ($, { role }) => ($.props.invite?.roles.includes(role) === true ? $.evolve({ role }) : $.model),
		SubmittedInvite: ($) =>
			$.props.invite === undefined || invitingOf($.props)
				? $.model
				: $.evolve({ copied: null, email: emailOf($.props, $.model), sent: emailOf($.props, $.model) }).emit(
						MembersEvents.RequestedInvite({ email: emailOf($.props, $.model).trim(), role: inviteRoleOf($.props, $.model) }),
					),
		PickedRole: ($, { person, role }) =>
			roleProblem($.props, person, role) === undefined && personOf($.props, person)?.role !== role && pendingOf($.props.outcome) !== person
				? $.emit(MembersEvents.RequestedRole({ person, role }))
				: $.model,
		ClickedRemove: ($, { person }) =>
			removeProblem($.props, person) === undefined && pendingOf($.props.outcome) !== person
				? $.evolve({ removing: person }).run(HtmlCommand.focus(KeepButton.at(person), silent))
				: $.model,
		ClickedKeep: ($) => {
			const person = $.model.removing
			return person === null ? $.model : $.evolve({ removing: null }).run(HtmlCommand.focus(RemoveButton.at(person), silent))
		},
		PressedConfirmKey: ($, { key }) => {
			const person = $.model.removing
			return key !== "Escape" || person === null
				? $.model
				: $.evolve({ removing: null }).run(HtmlCommand.focus(RemoveButton.at(person), silent))
		},
		ConfirmedRemove: ($, { person }) =>
			removeProblem($.props, person) === undefined
				? $.evolve({ removing: null }).emit(MembersEvents.RequestedRemove({ person }))
				: $.evolve({ removing: null }),
		ClickedCopy: ($) =>
			$.props.invitation === undefined || $.props.invitation === null
				? $.model
				: $.run(CopyLink.make({ text: $.props.invitation })),
		CompletedCopy: ($, { ok }) => $.evolve({ copied: ok }),
		UpdatedQuery: ($, { query }) => $.evolve({ query, shown: PAGE }),
		ClickedClearQuery: ($) => $.evolve({ query: "", shown: PAGE }),
		ClickedShowMore: ($) => $.evolve({ shown: (n) => n + PAGE }),
		ClickedResend: ($, { invitation }) =>
			invitationProblem($.props, invitation) === undefined && pendingOf($.props.outcome) !== invitation
				? $.emit(MembersEvents.RequestedResend({ invitation }))
				: $.model,
		ClickedRevoke: ($, { invitation }) =>
			invitationProblem($.props, invitation) === undefined && pendingOf($.props.outcome) !== invitation
				? $.emit(MembersEvents.RequestedRevoke({ invitation }))
				: $.model,
	},
	view: (h, model) => {
		const props = h.props
		const emailId = h.id("invite-email")
		const roleId = h.id("invite-role")
		const searchId = h.id("member-search")
		const inviteRole = inviteRoleOf(props, model)
		const people = props.people
		const pending = pendingOf(props.outcome)
		const refusal = props.outcome?._tag === "Refused" ? props.outcome : null
		const rowRefusal = refusal !== null && (personOf(props, refusal.request) !== undefined || invitationOf(props, refusal.request) !== undefined)
		const searchable = people !== null && people.length > SEARCH_FROM
		const matching = people === null ? [] : filterMembers(people, props.roles, model.query)
		const visible = matching.slice(0, model.shown)
		const searching = model.query.trim() !== ""
		const total = people?.filter((p) => p.gone === undefined).length ?? 0
		const roleDescription = props.roles.find((r) => r.value === inviteRole)?.description

		const personRow = (p: Member) => {
			const you = p.id === props.me
			const removing = model.removing === p.id
			const busy = pending === p.id
			const canEdit = props.editable?.includes(p.id) === true && p.gone === undefined
			const canRemove = removeProblem(props, p.id) === undefined && p.gone === undefined
			return h.li
				.key(p.id)
				.attrs({ "aria-busy": busy ? "true" : undefined, ...sx(styles.person, p.gone !== undefined && styles.gone, busy && styles.busy) })
				.children(
					Avatar(h, { id: p.id, name: p.name, agent: p.kind !== "person" }, 28),
					h.div
						.attrs(sx(styles.who))
						.children(
							h.span.attrs(sx(styles.name)).children(you ? t(h, "members.nameYou", { name: p.name }) : p.name),
							p.email !== undefined && h.span.attrs(sx(styles.email)).children(p.email),
						),
					p.gone !== undefined && h.span.attrs(sx(styles.tag)).children(p.gone),
					removing
						? h.div
								.attrs({ role: "group", "aria-label": t(h, "members.removeName", { name: p.name }), ...sx(styles.confirm) })
								.on("keydown", ({ key }) => (key === "Escape" ? MembersMessage.PressedConfirmKey({ key }) : undefined))
								.children(
									h.span.children(props.removeNote ?? t(h, "members.removeName", { name: p.name })),
									h.button
										.ref(KeepButton.at(p.id))
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
										.on("click", MembersMessage.ClickedKeep())
										.children(t(h, "members.keep")),
									h.button
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "danger", emphasis: "solid" })) })
										.on("click", MembersMessage.ConfirmedRemove({ person: p.id }))
										.children(`Remove ${p.name.split(" ")[0] ?? ""}`.trim()),
								)
						: h.div.attrs(sx(styles.controls)).children(
								h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.tag) }).children(busy ? t(h, "members.saving") : null),
								canEdit
									? h.select
											// held, not disabled, while it saves: disabling the focused control drops focus to the page
											.attrs({ "aria-label": t(h, "members.nameSRole", { name: p.name }), "aria-disabled": busy ? "true" : undefined, ...sx(field.input, styles.select, busy && styles.held) })
											.on("change", ({ value }) => MembersMessage.PickedRole({ person: p.id, role: value }))
											.children(
												...props.roles.map((r) =>
													h.option.key(r.value).attrs({ value: r.value }).selected(r.value === p.role).children(r.label),
												),
											)
									: h.span.attrs(sx(styles.role)).children(roleLabel(props, p.role)),
								canRemove &&
									h.button
										.ref(RemoveButton.at(p.id))
										.attrs({ type: "button", "aria-label": t(h, "members.removeName2", { name: p.name }), "aria-disabled": busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), busy && styles.held) })
										.on("click", MembersMessage.ClickedRemove({ person: p.id }))
										.children(t(h, "members.remove")),
							),
					refusal?.request === p.id && h.p.attrs({ role: "alert", ...sx(styles.error, styles.rowError) }).children(refusal.reason),
				)
		}

		const list =
			people === null
				? SkeletonList(h, { label: t(h, "members.loadingPeople"), shape: "rows" })
				: h.div.attrs(sx(styles.section)).children(
						searchable &&
							h.div.attrs({ role: "search", ...sx(styles.toolbar) }).children(
								h.div
									.attrs(sx(styles.search))
									.children(
										h.label.attrs({ for: searchId, ...sx(styles.label) }).children(t(h, "members.searchPeople")),
										h.input
											.attrs({
												id: searchId,
												type: "search",
												autocomplete: "off",
												placeholder: t(h, "members.nameEmailOrRole"),
												"aria-controls": `${searchId}-list`,
												...sx(field.input),
											})
											.value(model.query)
											.on("input", ({ value }) => MembersMessage.UpdatedQuery({ query: value })),
									),
							),
						h.p
							.attrs({ role: "status", ...sx(styles.count) })
							.children(
								searching ? t(h, "members.lengthOfLengthMatch", { length: matching.length, length2: people.length }) : countLabel(h, total, "member"),
							),
						matching.length === 0
							? EmptyState(h, {
									title: searching ? t(h, "members.noOneMatches") : t(h, "members.noMembersYet"),
									...(searching
										? {
												hint: t(h, "members.nobodySNameEmail", { query: model.query.trim() }),
												actions: [
													h.button
														.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
														.on("click", MembersMessage.ClickedClearQuery())
														.children(t(h, "members.clearSearch")),
												],
											}
										: {}),
								})
							: h.ul.attrs({ id: `${searchId}-list`, "aria-label": t(h, "members.members"), ...sx(styles.card) }).onMount(KeepFocus({})).children(...visible.map(personRow)),
						matching.length > visible.length &&
							h.div
								.attrs(sx(styles.more))
								.children(
									h.button
										.attrs({ type: "button", "aria-controls": `${searchId}-list`, ...sx(...buttonStyle({ size: "sm" })) })
										.on("click", MembersMessage.ClickedShowMore())
										.children(t(h, "members.showMinMoreOf", { min: Math.min(PAGE, matching.length - visible.length), value: matching.length - visible.length })),
								),
					)

		const invitations = props.invitations ?? []
		const pendingList =
			invitations.length > 0 &&
			h.section.attrs({ "aria-labelledby": `${searchId}-pending`, ...sx(styles.section) }).children(
				h.div
					.attrs(sx(styles.sectionHead))
					.children(
						h.h3.attrs({ id: `${searchId}-pending`, ...sx(styles.sectionTitle) }).children(t(h, "members.pendingInvitations")),
						h.p.attrs(sx(styles.count)).children(formatNumber(invitations.length)),
					),
				h.ul.attrs({ "aria-labelledby": `${searchId}-pending`, ...sx(styles.card) }).onMount(KeepFocus({})).children(
					...invitations.map((inv) => {
						const busy = pending === inv.id
						const who = inv.email ?? "Anyone with the link"
						return h.li
							.key(inv.id)
							.attrs({ "aria-busy": busy ? "true" : undefined, ...sx(styles.person, busy && styles.busy) })
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.invitee) }).children("@"),
								h.div
									.attrs(sx(styles.who))
									.children(
										h.span.attrs(sx(styles.name)).children(who),
										inv.expired === true
											? h.span.attrs(sx(styles.expired)).children(t(h, "members.linkExpired"))
											: inv.sent !== undefined && h.span.attrs(sx(styles.email)).children(inv.sent),
									),
								h.div.attrs(sx(styles.controls)).children(
									h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.tag) }).children(busy ? t(h, "members.saving") : null),
									h.span.attrs(sx(styles.role)).children(roleLabel(props, inv.role)),
									props.invite !== undefined &&
										h.button
											.attrs({ type: "button", "aria-label": t(h, "members.resendTheInvitationTo", { who }), "aria-disabled": busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), busy && styles.held) })
											.on("click", MembersMessage.ClickedResend({ invitation: inv.id }))
											.children(t(h, "members.resend")),
									props.invite !== undefined &&
										h.button
											.attrs({ type: "button", "aria-label": t(h, "members.revokeTheInvitationTo", { who }), "aria-disabled": busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", tone: "danger" }), busy && styles.held) })
											.on("click", MembersMessage.ClickedRevoke({ invitation: inv.id }))
											.children(t(h, "members.revoke")),
								),
								refusal?.request === inv.id && h.p.attrs({ role: "alert", ...sx(styles.error, styles.rowError) }).children(refusal.reason),
							)
					}),
				),
			)

		const email = emailOf(props, model)
		const invite =
			props.invite !== undefined &&
			h.form
				.attrs({ "aria-label": t(h, "members.inviteSomeone"), ...sx(styles.card) })
				.on("submit", MembersMessage.SubmittedInvite())
				.children(
					h.div.attrs(sx(styles.form)).children(
						h.div
							.attrs(sx(styles.fieldBox))
							.children(
								h.label.attrs({ for: emailId, ...sx(styles.label) }).children(t(h, "members.emailOptional")),
								h.input
									.attrs({ id: emailId, type: "email", autocomplete: "off", placeholder: t(h, "members.nameExampleCom"), ...sx(field.input) })
									.value(email)
									.on("input", ({ value }) => MembersMessage.UpdatedEmail({ email: value })),
							),
						props.invite.roles.length > 1 &&
							h.div
								.attrs(sx(styles.fieldBox))
								.children(
									h.label.attrs({ for: roleId, ...sx(styles.label) }).children(t(h, "members.role")),
									h.select
										.attrs({ id: roleId, "aria-describedby": roleDescription === undefined ? undefined : `${roleId}-d`, ...sx(field.input) })
										.on("change", ({ value }) => MembersMessage.PickedInviteRole({ role: value }))
										.children(
											...props.invite.roles.map((value) =>
												h.option.key(value).attrs({ value }).selected(value === inviteRole).children(roleLabel(props, value)),
											),
										),
								),
						h.button
							.attrs({ type: "submit", ...sx(...buttonStyle({ tone: "primary", emphasis: "solid" })) })
							.disabled(invitingOf(props))
							// every label in one cell, the current one shown: the button keeps the widest one's width
							.children(h.span.attrs(sx(styles.labels)).children(
								[
									["making", t(h, "members.makingTheLink")],
									["link", t(h, "members.makeInvitationLink")],
									["send", t(h, "members.sendInvitation")],
								].map(([key, text]) => {
									const shown = key === (invitingOf(props) ? "making" : email.trim() === "" ? "link" : "send")
									return h.span.key(key!).attrs({ "aria-hidden": shown ? undefined : "true", ...sx(styles.stacked, !shown && styles.unseen) }).children(text)
								}),
							)),
					),
					roleDescription !== undefined &&
						props.invite.roles.length > 1 &&
						h.p.attrs({ id: `${roleId}-d`, ...sx(styles.note, styles.link) }).children(roleDescription),
					props.invite.note !== undefined && h.p.attrs(sx(styles.note, styles.link)).children(props.invite.note),
					h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.link) }).children(
							(props.invitation !== undefined &&
						props.invitation !== null) ? [h.span.attrs(sx(styles.linkText)).children(Redacted.value(props.invitation)),
							h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
								.on("click", MembersMessage.ClickedCopy())
								.children(model.copied === true ? t(h, "members.copied") : t(h, "members.copyLink"))] : null,
						),
					model.copied === false &&
						h.p.attrs({ role: "alert", ...sx(styles.error, styles.link) }).children(t(h, "members.couldnTCopySelect")),
				)
		return h.div.attrs(sx(styles.root)).children(
			refusal !== null && !rowRefusal && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusal.reason),
			invite,
			pendingList,
			list,
		)
	},
})
