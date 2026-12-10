import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Share } from "@effect/ui-native/kit/Share"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Redacted, Schema } from "effect"
import { formatNumber } from "../domain/Format.ts"
import { pendingOf } from "../domain/Outcome.ts"
import { labels } from "../locale/labels.ts"
import { countLabels } from "../locale/en/count.ts"
import { membersLabels } from "../locale/en/members.ts"
import {
	emailOf,
	filterMembers,
	invitationOf,
	invitingOf,
	inviteRoleOf,
	type Member,
	MembersCoreMessage,
	MembersLogic,
	PAGE,
	personOf,
	removeProblem,
	suspendProblem,
	roleLabel,
	SEARCH_FROM,
} from "../Members.core.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { EmptyState } from "./EmptyState.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { Skeleton, SkeletonGroup } from "./Skeleton.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { Member, MemberRole, MembersEvents, MembersProps, PendingInvitation } from "../Members.core.ts"

const { t } = labels(membersLabels)
const count = labels(countLabels).t

// Members on a phone: the same people, roles, invitations and requests as the browser's
// (../Members.core.ts). Each person is a row; a role you may change opens a sheet of roles, and
// Remove asks Keep or Remove in the row. The invite form makes a link, which Share hands to the
// system's share sheet (Copy is there too).
//
//   Members(h, { props: { people, roles, me, editable, invite }, onEmit: { RequestedRole: ({ person, role }) => ... } })

const NativeMessage = UiSchema.TaggedEnum({
	/** a role button: the sheet of roles for this person, or "invite" for the form's */
	OpenedRoles: { for: Schema.String },
	ClosedRoles: {},
	ClickedKeep: {},
})

const styles = themed((t) => ({
	root: { gap: t.space.xl },
	section: { gap: t.space.md },
	// a list's heading sits on the group's text margin, as a settings section's does above it
	head: { flexDirection: "row", alignItems: "baseline", gap: t.space.md, paddingHorizontal: t.space.xl },
	title: { ...t.type.control, fontSize: t.font.base, fontWeight: t.weight.semibold, color: t.color.fg },
	count: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	field: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		color: t.color.fg,
		backgroundColor: t.color.panel,
		minHeight: t.density.control,
		paddingHorizontal: t.space.lg,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
	},
	label: { ...t.type.control, color: t.color.fg },
	card: {
		backgroundColor: t.color.panel,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		overflow: "hidden",
	},
	row: { gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	first: { borderTopWidth: 0 },
	line: { flexDirection: "row", alignItems: "center", gap: t.space.lg, minHeight: t.density.row },
	busy: { opacity: 0.6 },
	who: { flex: 1, minWidth: 0 },
	name: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg },
	gone: { color: t.color.faint },
	email: { ...t.type.meta, color: t.color.muted },
	tag: { ...t.type.meta, color: t.color.faint },
	expired: { ...t.type.meta, color: t.color.warning },
	role: { ...t.type.meta, color: t.color.muted, backgroundColor: t.color.selected, paddingHorizontal: t.space.md, paddingVertical: t.space.xxs, borderRadius: t.corner.pill, overflow: "hidden" },
	rolePick: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.control, paddingHorizontal: t.space.md, borderRadius: t.corner.control, borderWidth: t.stroke.control, borderColor: t.color.line },
	rolePickText: { ...t.type.control, color: t.color.fg },
	pressed: { backgroundColor: t.color.hover },
	invitee: { width: 28, height: 28, borderRadius: t.corner.pill, borderWidth: t.stroke.hairline, borderStyle: "dashed", borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	inviteeText: { ...t.type.meta, color: t.color.faint },
	// a ghost button's words start past its padding: pull the row back so they line up with the email above
	actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm, paddingStart: 28 + t.space.lg - t.space.md },
	confirm: { ...t.type.body, color: t.color.muted, flexBasis: "100%" },
	form: { padding: t.space.xl, gap: t.space.md },
	note: { ...t.type.body, color: t.color.muted },
	link: { ...t.type.code, color: t.color.fg, backgroundColor: t.color.raised, padding: t.space.md, borderRadius: t.corner.control },
	error: { ...t.type.body, color: t.color.danger },
	option: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control },
	optionText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	optionLabel: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg },
	optionNote: { ...t.type.meta, color: t.color.muted },
	options: { marginHorizontal: -t.space.md },
	skeletonRow: { flexDirection: "row", alignItems: "center", gap: t.space.lg, paddingHorizontal: t.space.lg, minHeight: t.density.row + t.space.lg },
} as const))

export const Members = Native.component(MembersLogic, {
	message: NativeMessage,
	model: Schema.Struct({ roles: Schema.NullOr(Schema.String) }),
}).make({
	init: () => ({ roles: null }),
	update: {
		OpenedRoles: ($, { for: target }) => $.evolve({ roles: target }),
		ClosedRoles: ($) => $.evolve({ roles: null }),
		ClickedKeep: ($) => $.evolve({ removing: null }),
		// a pick closes the sheet; the core asked for the change
		PickedRole: ($) => $.evolve({ roles: null }),
		PickedInviteRole: ($) => $.evolve({ roles: null }),
		// the system's share sheet: Copy, Messages, Mail
		ClickedCopy: ($) =>
			$.props.invitation === undefined || $.props.invitation === null
				? $.model
				: $.run(Share.make({ message: Redacted.value($.props.invitation) }).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const people = props.people
		const pending = pendingOf(props.outcome)
		const refusal = props.outcome?._tag === "Refused" ? props.outcome : null
		const rowRefusal = refusal !== null && (personOf(props, refusal.request) !== undefined || invitationOf(props, refusal.request) !== undefined)
		const matching = people === null ? [] : filterMembers(people, props.roles, model.query)
		const visible = matching.slice(0, model.shown)
		const searching = model.query.trim() !== ""
		const total = people?.filter((p) => p.gone === undefined).length ?? 0
		const inviteRole = inviteRoleOf(props, model)
		const email = emailOf(props, model)

		const error = (request: string) =>
			refusal?.request === request && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(refusal.reason)

		const personRow = (p: Member, index: number) => {
			const you = p.id === props.me
			const busy = pending === p.id
			const gone = p.gone !== undefined
			const suspended = p.suspended === true && !gone
			const canEdit = props.editable?.includes(p.id) === true && !gone && !suspended
			const canRemove = removeProblem(props, p.id) === undefined && !gone
			const canSuspend = props.suspendable?.includes(p.id) === true && suspendProblem(props, p.id, suspended) === undefined
			const name = you ? t(h, "members.nameYou", { name: p.name }) : p.name
			return h.view
				.key(p.id)
				.style({ ...s.row, ...(index === 0 ? s.first : {}), ...(busy ? s.busy : {}) })
				.prop("accessibilityState", a11yState({ busy }))
				.prop("testID", `member-${p.id}`)
				.children(
					h.view.style(s.line).children(
						Avatar(h, { id: p.id, name: p.name, agent: p.kind !== "person", size: "sm", decorative: true }),
						h.view.style(s.who).children(
							h.text.style({ ...s.name, ...(gone || suspended ? s.gone : {}) }).prop("numberOfLines", 1).children(name),
							p.email !== undefined && h.text.style(s.email).prop("numberOfLines", 1).children(p.email),
						),
						gone && h.text.style(s.tag).children(p.gone),
						suspended && h.text.style(s.tag).children(t(h, "members.suspended")),
						busy && h.text.style(s.tag).prop("accessibilityLiveRegion", "polite").children(t(h, "members.saving")),
						canEdit
							? Pressable(h, { ...(busy ? {} : { onPress: NativeMessage.OpenedRoles({ for: p.id }) }), props: { disabled: busy, ...pressFeedback(s.pressed) } })
									.style(s.rolePick)
									.prop("role", "button")
									.prop("accessibilityLabel", `${t(h, "members.nameSRole", { name: p.name })}: ${roleLabel(props, p.role)}`)
									.children(
										h.text.style(s.rolePickText).prop("importantForAccessibility", "no").children(roleLabel(props, p.role)),
										Icon(h, "forward", { size: 14, color: theme.color.muted }),
									)
							: !gone && h.text.style(s.role).children(roleLabel(props, p.role)),
					),
					model.removing === p.id
						? h.view.style(s.actions).prop("accessibilityLabel", t(h, "members.removeName", { name: p.name })).children(
								h.text.style(s.confirm).children(props.removeNote ?? t(h, "members.removeName", { name: p.name })),
								Button(h, { label: t(h, "members.keep"), size: "sm", onPress: NativeMessage.ClickedKeep() }),
								Button(h, { label: t(h, "members.removeName2", { name: p.name }), size: "sm", tone: "danger", emphasis: "solid", onPress: MembersCoreMessage.ConfirmedRemove({ person: p.id }) }),
							)
						: (canRemove || canSuspend) &&
								h.view.style(s.actions).children(
									canSuspend &&
										Button(h, {
											label: t(h, suspended ? "members.restore" : "members.suspend"),
											size: "sm",
											emphasis: "ghost",
											disabled: busy,
											onPress: suspended ? MembersCoreMessage.ClickedRestore({ person: p.id }) : MembersCoreMessage.ClickedSuspend({ person: p.id }),
											testID: `${suspended ? "restore" : "suspend"}-${p.id}`,
										}),
									canRemove &&
										Button(h, { label: t(h, "members.remove"), size: "sm", emphasis: "ghost", disabled: busy, onPress: MembersCoreMessage.ClickedRemove({ person: p.id }), testID: `remove-${p.id}` }),
								),
					error(p.id),
				)
		}

		const list =
			people === null
				? SkeletonGroup(h, { label: t(h, "members.loadingPeople"), delay: false }).children(
						...[0, 1, 2].map((i) =>
							h.view.key(`${i}`).style(s.skeletonRow).children(Skeleton(h, { shape: "circle", width: 28, height: 28 }), Skeleton(h, { shape: "text", width: "50%" })),
						),
					)
				: h.view.style(s.section).children(
						people.length > SEARCH_FROM &&
							h.input
								.style(s.field)
								.value(model.query)
								.placeholder(t(h, "members.nameEmailOrRole"))
								.prop("placeholderTextColor", theme.color.faint)
								.prop("autoCapitalize", "none")
								.prop("autoCorrect", false)
								.prop("returnKeyType", "search")
								.prop("accessibilityLabel", t(h, "members.searchPeople"))
								.prop("testID", "member-search")
								.on("input", ({ value }) => MembersCoreMessage.UpdatedQuery({ query: value })),
						h.text
							.style(s.count)
							.prop("accessibilityLiveRegion", "polite")
							.children(
								searching
									? t(h, "members.lengthOfLengthMatch", { length: matching.length, length2: people.length })
									: count(h, total === 1 ? "count.member.one" : "count.member.other", { n: formatNumber(total) }),
							),
						matching.length === 0
							? EmptyState(h, {
									title: searching ? t(h, "members.noOneMatches") : t(h, "members.noMembersYet"),
									...(searching
										? {
												hint: t(h, "members.nobodySNameEmail", { query: model.query.trim() }),
												actions: Button(h, { label: t(h, "members.clearSearch"), size: "sm", onPress: MembersCoreMessage.ClickedClearQuery() }),
											}
										: {}),
								})
							: h.view.style(s.card).prop("role", "list").prop("accessibilityLabel", t(h, "members.members")).children(...visible.map(personRow)),
						matching.length > visible.length &&
							Button(h, {
								label: t(h, "members.showMinMoreOf", { min: Math.min(PAGE, matching.length - visible.length), value: matching.length - visible.length }),
								size: "sm",
								onPress: MembersCoreMessage.ClickedShowMore(),
							}),
					)

		const invitations = props.invitations ?? []
		const pendingList =
			invitations.length > 0 &&
			h.view.style(s.section).children(
				h.view.style(s.head).children(
					h.text.style(s.title).prop("role", "heading").children(t(h, "members.pendingInvitations")),
					h.text.style(s.count).children(formatNumber(invitations.length)),
				),
				h.view.style(s.card).children(
					...invitations.map((inv, index) => {
						const busy = pending === inv.id
						const who = inv.email ?? "Anyone with the link"
						return h.view
							.key(inv.id)
							.style({ ...s.row, ...(index === 0 ? s.first : {}), ...(busy ? s.busy : {}) })
							.prop("accessibilityState", a11yState({ busy }))
							.children(
								h.view.style(s.line).children(
									h.view.style(s.invitee).prop("importantForAccessibility", "no-hide-descendants").children(h.text.style(s.inviteeText).children("@")),
									h.view.style(s.who).children(
										h.text.style(s.name).prop("numberOfLines", 1).children(who),
										inv.expired === true
											? h.text.style(s.expired).children(t(h, "members.linkExpired"))
											: inv.sent !== undefined && h.text.style(s.email).children(inv.sent),
									),
									busy && h.text.style(s.tag).prop("accessibilityLiveRegion", "polite").children(t(h, "members.saving")),
									h.text.style(s.role).children(roleLabel(props, inv.role)),
								),
								props.invite !== undefined &&
									h.view.style(s.actions).children(
										props.invite.resend !== false &&
											Button(h, { label: t(h, "members.resend"), size: "sm", emphasis: "ghost", disabled: busy, onPress: MembersCoreMessage.ClickedResend({ invitation: inv.id }), testID: `resend-${inv.id}` }),
										Button(h, { label: t(h, "members.revoke"), size: "sm", emphasis: "ghost", tone: "danger", disabled: busy, onPress: MembersCoreMessage.ClickedRevoke({ invitation: inv.id }), testID: `revoke-${inv.id}` }),
									),
								error(inv.id),
							)
					}),
				),
			)

		const inviting = invitingOf(props)
		const invite =
			props.invite !== undefined &&
			h.view.style(s.card).prop("accessibilityLabel", t(h, "members.inviteSomeone")).children(
				h.view.style(s.form).children(
					h.text.style(s.label).children(t(h, "members.emailOptional")),
					h.input
						.style(s.field)
						.value(email)
						.placeholder(t(h, "members.nameExampleCom"))
						.prop("placeholderTextColor", theme.color.faint)
						.prop("keyboardType", "email-address")
						.prop("autoCapitalize", "none")
						.prop("autoCorrect", false)
						.prop("returnKeyType", "send")
						.prop("accessibilityLabel", t(h, "members.emailOptional"))
						.prop("testID", "invite-email")
						.on("input", ({ value }) => MembersCoreMessage.UpdatedEmail({ email: value }))
						.on("submit", () => MembersCoreMessage.SubmittedInvite()),
					props.invite.roles.length > 1 &&
						Pressable(h, { onPress: NativeMessage.OpenedRoles({ for: "invite" }), props: { ...pressFeedback(s.pressed) } })
							.style(s.rolePick)
							.prop("role", "button")
							.prop("accessibilityLabel", `${t(h, "members.role")}: ${roleLabel(props, inviteRole)}`)
							.children(
								h.text.style(s.rolePickText).prop("importantForAccessibility", "no").children(roleLabel(props, inviteRole)),
								Icon(h, "forward", { size: 14, color: theme.color.muted }),
							),
					props.invite.note !== undefined && h.text.style(s.note).children(props.invite.note),
					Button(h, {
						label: inviting ? t(h, "members.makingTheLink") : email.trim() === "" ? t(h, "members.makeInvitationLink") : t(h, "members.sendInvitation"),
						tone: "primary",
						emphasis: "solid",
						busy: inviting,
						onPress: MembersCoreMessage.SubmittedInvite(),
					}),
					props.invitation !== undefined &&
						props.invitation !== null &&
						h.view.style(s.section).prop("accessibilityLiveRegion", "polite").children(
							h.text.style(s.link).prop("selectable", true).children(Redacted.value(props.invitation)),
							Button(h, { label: t(h, "members.shareLink"), size: "sm", onPress: MembersCoreMessage.ClickedCopy() }),
						),
					error("invite"),
				),
			)

		// the roles sheet: a person's, or the invite form's
		const target = model.roles
		const forPerson = target === null || target === "invite" ? undefined : personOf(props, target)
		const roleChoices = target === "invite" ? (props.invite?.roles ?? []).map((value) => props.roles.find((r) => r.value === value) ?? { value, label: value }) : props.roles
		const current = target === "invite" ? inviteRole : forPerson?.role
		const roleSheet = Sheet(h, {
			key: "roles",
			open: target !== null && (target === "invite" || forPerson !== undefined),
			title: forPerson === undefined ? t(h, "members.role") : t(h, "members.nameSRole", { name: forPerson.name }),
			onOpenChange: (open) => (open ? undefined : NativeMessage.ClosedRoles()),
			children: h.view.style(s.options).prop("role", "radiogroup").children(
				...roleChoices.map((r) => {
					const checked = r.value === current
					return Pressable(h, {
						onPress: forPerson === undefined ? MembersCoreMessage.PickedInviteRole({ role: r.value }) : MembersCoreMessage.PickedRole({ person: forPerson.id, role: r.value }),
						props: { ...pressFeedback(s.pressed) },
					})
						.key(r.value)
						.style(s.option)
						.prop("role", "radio")
						.prop("accessibilityLabel", r.label)
						.prop("accessibilityState", a11yState({ checked }))
						.children(
							h.view.style(s.optionText).children(
								h.text.style(s.optionLabel).children(r.label),
								"description" in r && r.description !== undefined && h.text.style(s.optionNote).children(r.description),
							),
							checked && Icon(h, "check", { size: 18, color: theme.color.accent }),
						)
				}),
			),
		})

		return h.view.style(s.root).children(
			refusal !== null && !rowRefusal && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(refusal.reason),
			props.invite === undefined && props.readOnly !== undefined && h.text.style(s.note).children(props.readOnly),
			invite,
			pendingList,
			list,
			roleSheet,
		)
	},
})
