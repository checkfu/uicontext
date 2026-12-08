import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted, Schema } from "effect"
import { Button } from "../../Button.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { Member, MemberRole, Members, PendingInvitation } from "../../Members.ts"
import { SettingsBody, SettingsSection, sectionLevel } from "../../Settings.ts"
import { UsageMeter } from "../../Usage.ts"
import { sx } from "../../Sx.ts"
import { space } from "../../tokens.stylex.ts"
import { localeSource } from "../../Locale.ts"

// The team page: seats used against the plan, then the kit's Members list, which searches, pages,
// changes roles, removes people after an inline confirm, and invites by email or link. Inviting past
// the seat count is the app's call (add a seat, or refuse with a reason); the page says what happens.

export const TeamSettingsProps = /* @__PURE__ */ Schema.Struct({
	/** 2 when the block is part of a page with its own `h1`, such as one Settings page holding several */
	headingLevel: Schema.optional(Schema.Literals([1, 2])),
	people: Schema.NullOr(Schema.Array(Member)),
	roles: Schema.Array(MemberRole),
	me: Schema.String,
	/** people whose role the viewer may change, and may remove */
	editable: Schema.Array(Schema.String),
	removable: Schema.Array(Schema.String),
	invitations: Schema.Array(PendingInvitation),
	/** roles the viewer may invite with, first is the default; empty when they can't invite */
	inviteRoles: Schema.Array(Schema.String),
	/** false when an invitation can't be sent again */
	resend: Schema.optional(Schema.Boolean),
	seats: Schema.Struct({ used: Schema.Number, limit: Schema.NullOr(Schema.Number) }),
	invitation: Schema.optional(Schema.NullOr(Schema.Redacted(Schema.String))),
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type TeamSettingsProps = typeof TeamSettingsProps.Type

export const TeamSettingsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedInviteMembers: { email: Schema.String, role: Schema.String },
	RequestedRoleMembers: { person: Schema.String, role: Schema.String },
	RequestedRemoveMembers: { person: Schema.String },
	RequestedResendMembers: { invitation: Schema.String },
	RequestedRevokeMembers: { invitation: Schema.String },
	ClickedAddSeats: {},
})

export const TeamSettingsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedInvite: { email: Schema.String, role: Schema.String },
	RequestedRole: { person: Schema.String, role: Schema.String },
	RequestedRemove: { person: Schema.String },
	RequestedResend: { invitation: Schema.String },
	RequestedRevoke: { invitation: Schema.String },
	RequestedAddSeats: {},
})

const styles = stylex.create({ seats: { display: "grid", gap: space.md, paddingBlock: space.xl } })

export const TeamSettings = /* @__PURE__ */ Html.component({
	name: "TeamSettings",
	props: TeamSettingsProps,
	model: Schema.Null,
	message: TeamSettingsMessage,
	events: TeamSettingsEvents,
	reads: { locale: localeSource },
}).make({
	init: () => null,
	update: {
		RequestedInviteMembers: ($, { email, role }) => $.emit(TeamSettingsEvents.RequestedInvite({ email, role })),
		RequestedRoleMembers: ($, { person, role }) => $.emit(TeamSettingsEvents.RequestedRole({ person, role })),
		RequestedRemoveMembers: ($, { person }) => $.emit(TeamSettingsEvents.RequestedRemove({ person })),
		RequestedResendMembers: ($, { invitation }) => $.emit(TeamSettingsEvents.RequestedResend({ invitation })),
		RequestedRevokeMembers: ($, { invitation }) => $.emit(TeamSettingsEvents.RequestedRevoke({ invitation })),
		ClickedAddSeats: ($) => $.emit(TeamSettingsEvents.RequestedAddSeats()),
	},
	view: (h) => {
		const props = h.props
		const { seats } = props
		const full = seats.limit !== null && seats.used >= seats.limit
		return SettingsBody(h, {
				headingLevel: props.headingLevel ?? 1,
			title: "Team",
			lead: "Who’s in this workspace, and what they can do.",
			children: [
				SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
					title: "Seats",
					aside: [seats.limit !== null && Button(h, { size: "sm" }).on("click", TeamSettingsMessage.ClickedAddSeats()).children("Add seats")],
					children: [h.div.attrs(sx(styles.seats)).children(
						UsageMeter(h, {
							label: "Seats used",
							used: seats.used,
							limit: seats.limit,
							unit: "seats",
							warnAt: 0.9,
							atLimit: full ? "Each new person adds a seat to your next invoice." : "Pending invitations take a seat once they’re accepted.",
						}),
					)],
				}),
				SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
					title: "Members",
					card: false,
					children: [Members(h, {
						props: {
							people: props.people,
							roles: props.roles,
							me: props.me,
							editable: props.editable,
							removable: props.removable,
							invitations: props.invitations,
							removeNote: "Their projects and tasks stay. Anything assigned to them becomes unassigned.",
							...(props.inviteRoles.length > 0 ? { invite: { roles: props.inviteRoles, note: "An invitation link works once, for 7 days.", ...(props.resend === false ? { resend: false } : {}) } } : {}),
							...(props.invitation === undefined ? {} : { invitation: props.invitation }),
							...(props.outcome === undefined ? {} : { outcome: props.outcome }),
						},
						onEmit: {
							RequestedInvite: ({ email, role }) => TeamSettingsMessage.RequestedInviteMembers({ email, role }),
							RequestedRole: ({ person, role }) => TeamSettingsMessage.RequestedRoleMembers({ person, role }),
							RequestedRemove: ({ person }) => TeamSettingsMessage.RequestedRemoveMembers({ person }),
							RequestedResend: ({ invitation }) => TeamSettingsMessage.RequestedResendMembers({ invitation }),
							RequestedRevoke: ({ invitation }) => TeamSettingsMessage.RequestedRevokeMembers({ invitation }),
							RequestedSuspend: () => undefined,
							RequestedRestore: () => undefined,
						},
					})],
				}),
			],
		})
	},
})

/** An invitation link, for `invitation`, from the app's own. */
export const invitationLink = (url: string) => Redacted.make(url)
