import { Command, Component, UiSchema } from "effect/ui"
import { browserClipboardLayer } from "./BrowserClipboard.ts"
import { writeClipboard } from "./Clipboard.ts"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Redacted, Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { pendingOf, refusalOf } from "./domain/Outcome.ts"
import {
	emailOf,
	filterMembers,
	invitationOf,
	invitationProblem,
	invitingOf,
	inviteRoleOf,
	type Member,
	MembersLogic,
	MembersMessageFields,
	type MembersModel,
	type MembersProps,
	PAGE,
	personOf,
	removeProblem,
	suspendProblem,
	roleLabel,
	roleProblem,
	SEARCH_FROM,
} from "./Members.core.ts"
import { buttonStyle } from "./Button.ts"
import { field } from "./FormControls.ts"
import { Avatar } from "./Glyph.ts"
import { KeepFocus } from "./KeepFocus.ts"
import { sx, liveRegion } from "./Sx.ts"
import { formatNumber } from "./domain/Format.ts"
import { color, corner, density, elevation, font, leading, space, stroke, weight, family, state } from "./tokens.stylex.ts"
import { EmptyState } from "./EmptyState.ts"
import { SkeletonList } from "./Skeleton.ts"
import { countLabel, labels } from "./Locale.ts"
import { membersLabels } from "./locale/en/members.ts"

export { filterMembers, Member, MemberRole, MembersEvents, MembersProps, PendingInvitation } from "./Members.core.ts"

const { t } = labels(membersLabels)

// Members: a workspace's people and invitations. Who is here with their role, searchable once the
// list is long and shown a page at a time; a role change (a native select) and removal (an inline
// Keep / Remove confirm) where the viewer may; invitations still waiting, with Resend and Revoke; and
// an invite form, an optional email and a role, that asks for a link. The app makes the link (each
// app has its own endpoint) and passes it back to be shown once, with Copy. Every change is a request.
// The rules live in ./Members.core.ts, shared with the phone's view.

/** Keep and Escape in the remove confirm: the browser's own, since they move focus back to Remove. */
const MembersBrowserFields = {
	ClickedKeep: {},
	PressedConfirmKey: { key: Schema.String },
} as const
const MembersBrowserMessage = /* @__PURE__ */ UiSchema.TaggedEnum(MembersBrowserFields)

export const MembersMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ...MembersMessageFields, ...MembersBrowserFields })

const CopyLink = /* @__PURE__ */ Command.make("Members.copy", { args: { text: Schema.Redacted(Schema.String) } }, ({ text }) =>
	writeClipboard(Redacted.value(text)).pipe(
		Effect.as(MembersMessage.CompletedCopy({ ok: true })),
		Effect.orElseSucceed(() => MembersMessage.CompletedCopy({ ok: false })),
	),
)

const KeepButton = /* @__PURE__ */ Html.ref("Members.keep", "button")
const RemoveButton = /* @__PURE__ */ Html.ref("Members.remove", "button")
const silent = () => Component.noop

const MembersAgent = Agent.contract({
	component: "Members",
	message: MembersMessage,
	id: (props: MembersProps) => props.agentId ?? "members",
	label: () => "Members",
	snapshot: {
		schema: Schema.Struct({
			query: Schema.String,
			people: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, role: Schema.String, suspended: Schema.Boolean })),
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
				people: matching.slice(0, 30).map((p) => ({ id: p.id, name: p.name, role: p.role, suspended: p.suspended === true })),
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
		ClickedSuspend: {
			description: "Suspend a person, by id: they can't sign in until restored, and keep their role and work. Target: { person, name }",
			consequential: true,
			targetOf: (_m, props, m: { readonly person: string }) => ({ person: m.person, name: personOf(props, m.person)?.name ?? null }),
			enabled: (_m, p) => (p.suspendable ?? []).length > 0,
			check: (_m, props, m: { readonly person: string }) => suspendProblem(props, m.person),
			settled: (_m, props, m: { readonly person: string }) => personOf(props, m.person)?.suspended === true || refusalOf(props.outcome) !== null,
		},
		ClickedRestore: {
			description: "Restore a suspended person, by id, so they can sign in again",
			enabled: (_m, p) => (p.people ?? []).some((x) => x.suspended === true && (p.suspendable ?? []).includes(x.id)),
			check: (_m, props, m: { readonly person: string }) => suspendProblem(props, m.person, true),
			settled: (_m, props, m: { readonly person: string }) => personOf(props, m.person)?.suspended !== true || refusalOf(props.outcome) !== null,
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
	held: { opacity: state.disabled, cursor: "default" },
	root: { display: "flex", flexDirection: "column", gap: space.xl, minWidth: 0 },
	section: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	sectionHead: { display: "flex", alignItems: "baseline", gap: space.md, flexWrap: "wrap" },
	sectionTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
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
	name: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflowWrap: "anywhere" },
	// emails often share a long domain, so the whole address wraps rather than losing its end
	email: { fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	labels: { display: "grid" },
	stacked: { gridRow: "1", gridColumn: "1" },
	unseen: { visibility: "hidden" },
	tag: { fontSize: font.xs, color: color.faint },
	expired: { fontSize: font.xs, color: color.warning, fontWeight: weight.medium },
	role: {
		display: "inline-flex",
		alignItems: "center",
		height: 20,
		paddingInline: space.sm,
		borderRadius: corner.pill,
		fontSize: font.xs,
		fontWeight: weight.medium,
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
	label: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	note: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted },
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
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: font.sm,
		overflowWrap: "anywhere",
		userSelect: "all",
	},
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	// under the row it belongs to, across its full width
	rowError: { flexBasis: "100%", paddingInlineStart: `calc(28px + ${space.lg})` },

})

export const Members = /* @__PURE__ */ Html.component(MembersLogic, { message: MembersBrowserMessage }).make({
	subscriptions: ($) => [MembersAgent($)],
	update: {
		ClickedRemove: ($, { person }) => ($.model.removing === person ? $.run(HtmlCommand.focus(KeepButton.at(person), silent)) : $.model),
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
		ClickedCopy: ($) =>
			$.props.invitation === undefined || $.props.invitation === null
				? $.model
				: $.run(CopyLink.make({ text: $.props.invitation })),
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
			const suspended = p.suspended === true && p.gone === undefined
			const canEdit = props.editable?.includes(p.id) === true && p.gone === undefined && !suspended
			const canRemove = removeProblem(props, p.id) === undefined && p.gone === undefined
			const canSuspend = suspendProblem(props, p.id, suspended) === undefined
			return h.li
				.key(p.id)
				.attrs({ "aria-busy": busy ? "true" : undefined, ...sx(styles.person, (p.gone !== undefined || suspended) && styles.gone, busy && styles.busy) })
				.children(
					Avatar(h, { id: p.id, name: p.name, image: p.image, agent: p.kind !== "person" }, 28),
					h.div
						.attrs(sx(styles.who))
						.children(
							h.span.attrs(sx(styles.name)).children(you ? t(h, "members.nameYou", { name: p.name }) : p.name),
							p.email !== undefined && h.span.attrs(sx(styles.email)).children(p.email),
						),
					p.gone !== undefined && h.span.attrs(sx(styles.tag)).children(p.gone),
					suspended && h.span.attrs(sx(styles.tag)).children(t(h, "members.suspended")),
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
								canSuspend &&
									h.button
										.attrs({ type: "button", "aria-label": t(h, suspended ? "members.restoreName" : "members.suspendName", { name: p.name }), "aria-disabled": busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), busy && styles.held) })
										.on("click", suspended ? MembersMessage.ClickedRestore({ person: p.id }) : MembersMessage.ClickedSuspend({ person: p.id }))
										.children(t(h, suspended ? "members.restore" : "members.suspend")),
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
									props.invite !== undefined && props.invite.resend !== false &&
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
			props.invite === undefined && props.readOnly !== undefined && h.p.attrs(sx(styles.note)).children(props.readOnly),
			invite,
			pendingList,
			list,
		)
	},
}).pipe(Component.provide(browserClipboardLayer))
