import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Member as DomainMember } from "./domain/Actor.ts"
import { Outcome, pendingOf } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The members list's core: people and their roles, search and paging, role changes, removal after a
// confirm, invitations and the invite form, every change a request. It runs on any host. The browser
// draws it as a card list with selects (./Members.ts) and a phone as rows with sheets
// (./native/Members.ts); each adds what only it can do, such as moving focus or copying the link.

/** A workspace member (the domain's Member: an Actor with an email and a role code; `roles` gives its label). */
export const Member = /* @__PURE__ */ Schema.Struct({
	...DomainMember.fields,
	/** no longer here: dimmed, with this word ("Removed", "Deactivated") */
	gone: Schema.optional(Schema.String),
	/** can't sign in until restored; keeps their role and their work */
	suspended: Schema.optional(Schema.Boolean),
})
export type Member = typeof Member.Type

export const MemberRole = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** what it may do, under the select */
	description: Schema.optional(Schema.String),
})
export type MemberRole = typeof MemberRole.Type

/** An invitation nobody has accepted yet. */
export const PendingInvitation = /* @__PURE__ */ Schema.Struct({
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
export const SEARCH_FROM = 8
/** People shown at once; "Show more" adds this many. */
export const PAGE = 50

export const MembersProps = /* @__PURE__ */ Schema.Struct({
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
	/** people the viewer may suspend, and restore once suspended */
	suspendable: Schema.optional(Schema.Array(Schema.String)),
	/** said in the remove confirm: "Their automations and connections go to you." */
	removeNote: Schema.optional(Schema.String),
	/** invitations nobody has accepted yet; Resend and Revoke show when `invite` is given */
	invitations: Schema.optional(Schema.Array(PendingInvitation)),
	/** why the viewer can't change who's here, said where the invite form would be: "Only owners and managers change seats." */
	readOnly: Schema.optional(Schema.String),
	/** the invite form; absent when the viewer can't invite */
	invite: Schema.optional(
		Schema.Struct({
			/** the roles an invitation may give (role codes), first is the default */
			roles: Schema.Array(Schema.String),
			/** a sentence about invitations: "A link works once, for a week." */
			note: Schema.optional(Schema.String),
			/** false when an invitation can't be sent again: Resend doesn't show */
			resend: Schema.optional(Schema.Boolean),
		}),
	),
	/** the link the app made for the last invitation, shown once */
	invitation: Schema.optional(Schema.NullOr(Schema.Redacted(Schema.String))),
	/**
	 * the app's answer to the last request: its id is "invite" for `RequestedInvite`, the person's id
	 * for `RequestedRole`, `RequestedRemove`, `RequestedSuspend` and `RequestedRestore`, and the invitation's id for `RequestedResend` and
	 * `RequestedRevoke`. Pending marks that row busy; a refusal shows its reason.
	 */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** the id agents know this list by; `members` by default */
	agentId: Schema.optional(Schema.String),
})
export type MembersProps = typeof MembersProps.Type

/** An invitation link is being made. */
export const invitingOf = (props: MembersProps) => pendingOf(props.outcome) === "invite"

export const MembersModel = /* @__PURE__ */ Schema.Struct({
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
export type MembersModel = typeof MembersModel.Type

/** The invite field's text: empty once the invitation it holds is accepted, ready for the next one. */
export const emailOf = (props: MembersProps, model: MembersModel) =>
	props.outcome?._tag === "Accepted" && props.outcome.request === "invite" && model.email === model.sent ? "" : model.email

/** The messages every host shares. The browser adds its own: Keep and Escape in the remove confirm, which move focus. */
export const MembersMessageFields = {
	UpdatedEmail: { email: Schema.String },
	PickedInviteRole: { role: Schema.String },
	SubmittedInvite: {},
	PickedRole: { person: Schema.String, role: Schema.String },
	ClickedRemove: { person: Schema.String },
	ConfirmedRemove: { person: Schema.String },
	ClickedCopy: {},
	CompletedCopy: { ok: Schema.Boolean },
	UpdatedQuery: { query: Schema.String },
	ClickedClearQuery: {},
	ClickedShowMore: {},
	ClickedResend: { invitation: Schema.String },
	ClickedRevoke: { invitation: Schema.String },
	ClickedSuspend: { person: Schema.String },
	ClickedRestore: { person: Schema.String },
} as const

export const MembersCoreMessage = /* @__PURE__ */ UiSchema.TaggedEnum(MembersMessageFields)
export type MembersCoreMessage = typeof MembersCoreMessage.Type

export const MembersEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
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
	/** stop a member signing in, keeping their role and work */
	RequestedSuspend: { person: Schema.String },
	/** let a suspended member sign in again */
	RequestedRestore: { person: Schema.String },
})

export const personOf = (props: MembersProps, id: string) => props.people?.find((p) => p.id === id)
export const invitationOf = (props: MembersProps, id: string) => props.invitations?.find((i) => i.id === id)
export const roleLabel = (props: MembersProps, role: string) => props.roles.find((r) => r.value === role)?.label ?? role
export const inviteRoleOf = (props: MembersProps, model: MembersModel) =>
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

export const roleProblem = (props: MembersProps, person: string, role: string) => {
	const found = personOf(props, person)
	if (found === undefined) return `There's no one with id ${person}.`
	if (props.editable?.includes(person) !== true) return `You can't change ${found.name}'s role here.`
	if (!props.roles.some((r) => r.value === role)) return `There's no role ${role}.`
	return undefined
}

export const removeProblem = (props: MembersProps, person: string) => {
	const found = personOf(props, person)
	if (found === undefined) return `There's no one with id ${person}.`
	if (person === props.me || props.removable?.includes(person) !== true) return `You can't remove ${found.name} here.`
	return undefined
}

/** Why the viewer can't suspend this person (or restore them, with `restore`), or undefined when they can. */
export const suspendProblem = (props: MembersProps, person: string, restore = false) => {
	const found = personOf(props, person)
	if (found === undefined) return `There's no one with id ${person}.`
	if (person === props.me || props.suspendable?.includes(person) !== true || found.gone !== undefined) return `You can't ${restore ? "restore" : "suspend"} ${found.name} here.`
	if ((found.suspended === true) !== restore) return restore ? `${found.name} isn't suspended.` : `${found.name} is already suspended.`
	return undefined
}

export const invitationProblem = (props: MembersProps, id: string) => {
	if (props.invite === undefined) return "You can't manage invitations here."
	return invitationOf(props, id) === undefined ? `There's no pending invitation ${id}.` : undefined
}

const MembersDefinition = /* @__PURE__ */ Component.define({
	name: "Members",
	props: MembersProps,
	model: MembersModel,
	message: MembersCoreMessage,
	events: MembersEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, removing: null, copied: null }),
})

/** The members list with no view: `Html.component(MembersLogic)` and `Native.component(MembersLogic)` draw it. */
export const MembersLogic = MembersDefinition.logic({
	init: () => ({ email: "", sent: null, role: null, removing: null, copied: null, query: "", shown: PAGE }),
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
				? $.evolve({ removing: person })
				: $.model,
		ConfirmedRemove: ($, { person }) =>
			removeProblem($.props, person) === undefined
				? $.evolve({ removing: null }).emit(MembersEvents.RequestedRemove({ person }))
				: $.evolve({ removing: null }),
		// each host copies or shares the link its own way
		ClickedCopy: ($) => $.model,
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
		ClickedSuspend: ($, { person }) =>
			suspendProblem($.props, person) === undefined && pendingOf($.props.outcome) !== person
				? $.evolve({ removing: null }).emit(MembersEvents.RequestedSuspend({ person }))
				: $.model,
		ClickedRestore: ($, { person }) =>
			suspendProblem($.props, person, true) === undefined && pendingOf($.props.outcome) !== person
				? $.emit(MembersEvents.RequestedRestore({ person }))
				: $.model,
	},
})
