import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { AdminChange, cleanDomain, joinDomainProblem, mayManagePerson } from "../../../../domain/WorkspaceAdmin.ts"
import { Button } from "../../../../native/Button.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Members } from "../../../../native/Members.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { me } from "../../domain/Bot.ts"
import { domainRole, inviteRoles, inviteUrl, managesPeople, roles } from "../../members.ts"
import { ChangeMembers, GetMembers, ReloadMembers } from "../../queries/Members.ts"

// Who's in the workspace, on a phone: the browser's people, roles and invitations. Owners and admins
// invite (Share sends a new link), change roles, suspend and remove people, and set the email
// domain anyone may join from.

const MembersMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	Requested: { request: Schema.String, change: AdminChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	TypedDomain: { domain: Schema.String },
	PressedSaveDomain: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	body: { padding: t.space.xl, gap: t.space.xl, paddingBottom: 0 },
	titled: { paddingTop: 0 },
	lead: { ...t.type.meta, color: t.color.muted },
	domain: { gap: t.space.sm, paddingTop: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	heading: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	save: { alignSelf: "flex-start" },
} as const))

const changed = (request: string, change: AdminChange) =>
	ChangeMembers.make({ change }).pipe(Command.match({
		onSuccess: () => MembersMessage.Settled({ request }),
		onFailure: ({ reason }) => MembersMessage.Refused({ request, reason }),
	}))

export const MembersScreen = Native.component({
	name: "MembersScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), domain: Schema.NullOr(Schema.String) }),
	message: MembersMessage,
	reads: { theme: themeSource },
	queries: { members: { query: GetMembers, args: () => ({}) } },
}).make({
	init: () => ({ outcome: null, domain: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadMembers.make()),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request), ...(request === "domain" ? { domain: null } : {}) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		TypedDomain: ($, { domain }) => $.evolve({ domain, outcome: $.model.outcome?.request === "domain" ? null : $.model.outcome }),
		PressedSaveDomain: ($) => {
			const saved = AsyncResult.getOrElse($.queries.members, () => null)?.joinDomain ?? ""
			const domain = cleanDomain($.model.domain ?? saved)
			const problem = joinDomainProblem(domain)
			if (problem !== undefined) return $.evolve({ outcome: refused("domain", problem) })
			if (domain === saved) return $.evolve({ domain: null })
			return $.evolve({ outcome: pending("domain") }).run(changed("domain", { _tag: "JoinDomain", domain }))
		},
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.members)) return h.view.style(s.screen).children(QueryView(h, h.queries.members, { label: "Loading members", fill: true, retry: MembersMessage.PressedRetry(), ready: () => null }))
		const w = h.queries.members.value
		const outcome = model.outcome
		const admin = managesPeople(w)
		const others = w.members.filter((m) => mayManagePerson(w, me.id, m.id)).map((m) => m.id)
		const ask = (request: string, change: AdminChange) => MembersMessage.Requested({ request, change })
		const saved = w.joinDomain ?? ""
		const typed = model.domain ?? saved
		const busy = outcome?._tag === "Pending" && outcome.request === "domain"
		const domainError = outcome?._tag === "Refused" && outcome.request === "domain" ? outcome.reason : undefined
		const newest = w.invitations.at(-1)
		const role = roles.find((r) => r.value === domainRole)?.label.toLowerCase() ?? domainRole
		const page = h.props.page
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.style({ ...s.body, ...(drawsLargeTitle(h, page) ? s.titled : {}) }).children(
				h.text.style(s.lead).children(admin ? "Owners and admins manage who’s in." : "Ask an owner or admin to invite someone."),
				Members(h, {
					key: "members",
					props: {
						people: w.members, roles, me: me.id, editable: others, removable: others, suspendable: others, invitations: w.invitations,
						...(admin ? { invite: { roles: inviteRoles, note: "A link works once, for 7 days." } } : { readOnly: "Only owners and admins change who’s here." }),
						// a new invitation's link is the newest on the list
						invitation: outcome?._tag === "Accepted" && outcome.request === "invite" && newest !== undefined ? Redacted.make(inviteUrl(newest.id)) : null,
						outcome,
						removeNote: "They lose access at once. Bots they made move to you.",
						agentId: "bot-members",
					},
					onEmit: only({
						RequestedInvite: ({ email, role }) => ask("invite", { _tag: "Invite", email, role }),
						RequestedRole: ({ person, role }) => ask(person, { _tag: "Role", person, role }),
						RequestedRemove: ({ person }) => ask(person, { _tag: "Remove", person }),
						RequestedSuspend: ({ person }) => ask(person, { _tag: "Suspend", person, suspended: true }),
						RequestedRestore: ({ person }) => ask(person, { _tag: "Suspend", person, suspended: false }),
						RequestedResend: ({ invitation }) => ask(invitation, { _tag: "Resend", id: invitation }),
						RequestedRevoke: ({ invitation }) => ask(invitation, { _tag: "Revoke", id: invitation }),
					}),
				}),
				h.view.style(s.domain).children(
					h.text.style(s.heading).prop("role", "heading").children("Allowed email domain"),
					h.text.style(s.lead).children(saved === "" ? "Off: people join only by invitation." : `Anyone with an @${saved} email can join as a ${role}.`),
					admin && [
						TextField(h, {
							key: "domain", label: "Domain", value: typed, placeholder: "example.com", keyboard: "url", autoCapitalize: "none",
							description: "Leave it empty to let only invitations in.", ...(domainError === undefined ? {} : { error: domainError }),
							onChange: (domain) => MembersMessage.TypedDomain({ domain }), onSubmit: MembersMessage.PressedSaveDomain(), returnKey: "done", testID: "join-domain",
						}),
						h.view.key("save").style(s.save).children(Button(h, {
							label: cleanDomain(typed) === "" && saved !== "" ? "Turn off" : "Save", size: "sm", emphasis: "outline",
							busy, disabled: cleanDomain(typed) === saved, onPress: MembersMessage.PressedSaveDomain(), testID: "save-domain",
						})),
					],
				),
			),
		)
	},
})
