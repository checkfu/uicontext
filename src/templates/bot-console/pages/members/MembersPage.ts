import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { SidebarButton } from "../../../../AppShell.ts"
import { Button } from "../../../../Button.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { AdminChange, cleanDomain, joinDomainProblem, mayManagePerson } from "../../../../domain/WorkspaceAdmin.ts"
import { only } from "../../../../Emit.ts"
import { FormField, Input } from "../../../../FormControls.ts"
import { Members } from "../../../../Members.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SettingsSection } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { me } from "../../domain/Bot.ts"
import { domainRole, inviteRoles, inviteUrl, managesPeople, roles } from "../../members.ts"
import { ChangeMembers, GetMembers, ReloadMembers } from "../../queries/Members.ts"
import { BotsLive } from "../../services/Bots.ts"

// `/members`: who's in the workspace. Everyone sees the people and their roles; owners and admins
// invite by email or with a link anyone can use once, change roles, suspend and remove people, and
// set the email domain anyone may join from.

const phone = "@container members (max-width: 639px)"

export const MembersPageMessage = UiSchema.TaggedEnum({
	Requested: { request: Schema.String, change: AdminChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	TypedDomain: { domain: Schema.String },
	SubmittedDomain: {},
	ClickedRetry: {},
})

const changed = (request: string, change: AdminChange) =>
	ChangeMembers.make({ change }).pipe(Command.match({
		onSuccess: () => MembersPageMessage.Settled({ request }),
		onFailure: ({ reason }) => MembersPageMessage.Refused({ request, reason }),
	}))

const styles = stylex.create({
	root: { containerName: "members", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.medium },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.xl, width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", padding: { default: space.xxl, [phone]: space.lg } },
	lead: { margin: 0, fontSize: font.sm, color: color.muted },
	domain: { display: "grid", gap: space.md, maxInlineSize: 420 },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
})

export const MembersPageNoDeps = Html.component({
	name: "MembersPage",
	props: Schema.Struct({ sidebarId: Schema.String }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), domain: Schema.NullOr(Schema.String) }),
	message: MembersPageMessage,
	queries: { members: { query: GetMembers, args: () => ({}) } },
	restore: (model) => ({ ...model, outcome: null }),
}).make({
	init: () => ({ outcome: null, domain: null }),
	update: {
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request), ...(request === "domain" ? { domain: null } : {}) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		TypedDomain: ($, { domain }) => $.evolve({ domain, outcome: $.model.outcome?.request === "domain" ? null : $.model.outcome }),
		SubmittedDomain: ($) => {
			const saved = AsyncResult.getOrElse($.queries.members, () => null)?.joinDomain ?? ""
			const domain = cleanDomain($.model.domain ?? saved)
			const problem = joinDomainProblem(domain)
			if (problem !== undefined) return $.evolve({ outcome: refused("domain", problem) })
			if (domain === saved) return $.evolve({ domain: null })
			return $.evolve({ outcome: pending("domain") }).run(changed("domain", { _tag: "JoinDomain", domain }))
		},
		ClickedRetry: ($) => $.run(ReloadMembers.make()),
	},
	view: (h, model) => {
		const outcome = model.outcome
		const ask = (request: string, change: AdminChange) => MembersPageMessage.Requested({ request, change })
		return h.section.attrs({ "aria-labelledby": "members-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.h1.attrs({ id: "members-title", ...sx(styles.title) }).children("Members"),
			),
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(QueryView(h, h.queries.members, {
				label: "Loading members",
				loading: () => SkeletonList(h, { label: "Loading members", shape: "rows", count: 6 }),
				copy: { Unreachable: "Couldn’t load the workspace’s people." },
				retry: MembersPageMessage.ClickedRetry(),
				ready: (w) => {
					const admin = managesPeople(w)
					// owners and admins manage people; only an owner manages an owner
					const others = w.members.filter((m) => mayManagePerson(w, me.id, m.id)).map((m) => m.id)
					const saved = w.joinDomain ?? ""
					const typed = model.domain ?? saved
					const busy = outcome?._tag === "Pending" && outcome.request === "domain"
					const domainError = outcome?._tag === "Refused" && outcome.request === "domain" ? outcome.reason : undefined
					const turningOff = cleanDomain(typed) === "" && saved !== ""
					const newest = w.invitations.at(-1)
					// a new invitation's link is the newest on the list
					const role = roles.find((r) => r.value === domainRole)?.label.toLowerCase() ?? domainRole
					return [
						h.p.key("lead").attrs(sx(styles.lead)).children(admin ? "Everyone here can make bots and use the ones shared with them. Owners and admins manage who’s in." : "Everyone here can make bots and use the ones shared with them. Ask an owner or admin to invite someone."),
						Members(h, {
							key: "members",
							props: {
								people: w.members, roles, me: me.id, editable: others, removable: others, suspendable: others, invitations: w.invitations,
								...(admin ? { invite: { roles: inviteRoles, note: "A link works once, for 7 days. With an email, only that person can use it." } } : { readOnly: "Only owners and admins change who’s here." }),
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
						SettingsSection(h, {
							title: "Allowed email domain",
							description: saved === "" ? "Off: people join only by invitation." : `Anyone with an @${saved} email can join as a ${role}.`,
							card: "padded",
							children: admin
								? h.form.attrs({ "aria-label": "Allowed email domain", ...sx(styles.domain) }).on("submit", MembersPageMessage.SubmittedDomain(), { preventDefault: true }).children(
									FormField(h, { id: "join-domain", label: "Domain", ...(domainError === undefined ? { description: "Leave it empty to let only invitations in." } : { error: domainError }) }, (attrs) =>
										Input(h).attrs({ ...attrs, placeholder: "example.com", autocomplete: "off", spellcheck: "false", inputmode: "url" }).value(typed)
											.on("input", ({ value }) => MembersPageMessage.TypedDomain({ domain: value }))),
									h.div.children(
										Button(h, { tone: turningOff ? "neutral" : "primary", size: "sm" })
											.attrs({ type: "submit" })
											.disabled(busy || cleanDomain(typed) === saved)
											.children(busy ? "Saving…" : turningOff ? "Turn off" : "Save"),
									),
								)
								: h.p.attrs(sx(styles.note)).children("Owners and admins set this."),
						}),
					]
				},
			}))),
		)
	},
})

export const MembersPage = MembersPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetMembers.layer, ChangeMembers.layer).pipe(Layer.provide(BotsLive))))
