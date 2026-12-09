import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Button } from "../../../../Button.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { cleanDomain, joinDomainProblem, mayManagePerson } from "../../../../domain/WorkspaceAdmin.ts"
import { only } from "../../../../Emit.ts"
import { FormField, Input } from "../../../../FormControls.ts"
import { Members } from "../../../../Members.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SettingsBody, SettingsSection } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space } from "../../../../tokens.stylex.ts"
import { AdminChange, inviteRoles, isAdmin, roles } from "../../domain/Members.ts"
import { builder } from "../../domain/Workflow.ts"
import { ChangeMembers, GetMembers } from "../../queries/Members.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { homeHref, SIDEBAR } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"

// `/members`: who's in the workspace. Everyone sees the people and their roles; owners and admins
// invite (by email, or a link anyone can use once), change roles, suspend and remove people, and set
// the email domain anyone may join from. Every change goes in the audit log.

export const MembersPageMessage = UiSchema.TaggedEnum({
	Requested: { request: Schema.String, change: AdminChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	TypedDomain: { domain: Schema.String },
	SubmittedDomain: {},
	ClickedRetry: {},
})
type MembersPageMessage = typeof MembersPageMessage.Type

/** The link a new invitation makes; a real app gets it back from its server. */
const inviteLink = Redacted.make("https://relay.example/join/7Qm2-x9Lp")

const changed = (request: string, change: AdminChange) =>
	ChangeMembers.make({ change }).pipe(Command.match({
		onSuccess: () => MembersPageMessage.Settled({ request }),
		onFailure: ({ reason }) => MembersPageMessage.Refused({ request, reason }),
	}))

export const MembersPageNoDeps = Html.component({
	name: "MembersPage",
	props: Schema.Struct({}),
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
			const admin = AsyncResult.getOrElse($.queries.members, () => null)
			const saved = admin?.joinDomain ?? ""
			const domain = cleanDomain($.model.domain ?? saved)
			const problem = joinDomainProblem(domain, admin?.publicMail)
			if (problem !== undefined) return $.evolve({ outcome: refused("domain", problem) })
			if (domain === saved) return $.evolve({ domain: null })
			return $.evolve({ outcome: pending("domain") }).run(changed("domain", { _tag: "JoinDomain", domain }))
		},
		ClickedRetry: ($) => $.run(ReloadWorkflows.make()),
	},
	view: (h, model) => {
		const outcome = model.outcome
		const ask = (request: string, change: AdminChange) => MembersPageMessage.Requested({ request, change })
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Members" }] }),
			// the title shows at once; who's here loads under it, and then the lead says who manages them
			h.div.attrs(sx(styles.scroll)).children(SettingsBody(h, {
				title: "Members",
				lead: !AsyncResult.isSuccess(h.queries.members) ? "Everyone here shares this workspace."
					: isAdmin(h.queries.members.value, builder.id) ? "Everyone here shares this workspace. Owners and admins manage who’s in it." : "Everyone here shares this workspace. Ask an owner or admin to invite someone.",
				children: QueryView(h, h.queries.members, {
					label: "Loading members",
					loading: () => SkeletonList(h, { label: "Loading members", shape: "rows", count: 6 }),
					copy: { Unreachable: "Couldn’t load the workspace’s people." },
					retry: MembersPageMessage.ClickedRetry(),
					ready: (w) => {
						const admin = isAdmin(w, builder.id)
						// owners and admins manage people; only an owner manages an owner
						const others = w.members.filter((m) => mayManagePerson(w, builder.id, m.id)).map((m) => m.id)
						const saved = w.joinDomain ?? ""
						const typed = model.domain ?? saved
						const busy = outcome?._tag === "Pending" && outcome.request === "domain"
						const domainError = outcome?._tag === "Refused" && outcome.request === "domain" ? outcome.reason : undefined
						const turningOff = cleanDomain(typed) === "" && saved !== ""
						return [
							Members(h, {
								key: "members",
								props: {
									people: w.members, roles, me: builder.id, editable: others, removable: others, suspendable: others, invitations: w.invitations,
									...(admin ? { invite: { roles: inviteRoles, note: "An invitation link works once, for 7 days. With an email, only that person can use it." } } : { readOnly: "Only owners and admins can change who’s here." }),
									invitation: outcome?._tag === "Accepted" && outcome.request === "invite" ? inviteLink : null,
									outcome,
									removeNote: "They lose access at once. Their workflows keep running and move to you.",
									agentId: "workflow-members",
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
								description: saved === "" ? "Off: people join only by invitation." : `Anyone with an @${saved} email can join as a viewer.`,
								card: "padded",
								children: admin
									? h.form.attrs({ "aria-label": "Allowed email domain", ...sx(styles.domain) }).on("submit", MembersPageMessage.SubmittedDomain(), { preventDefault: true }).children(
										FormField(h, { id: "join-domain", label: "Domain", ...(domainError === undefined ? { description: "Leave it empty to let only invitations in." } : { error: domainError }) }, (attrs) =>
											Input(h).attrs({ ...attrs, placeholder: "example.com", autocomplete: "off", spellcheck: "false", inputmode: "url" }).value(typed)
												.on("input", ({ value }) => MembersPageMessage.TypedDomain({ domain: value }))),
										h.div.attrs(sx(styles.row)).children(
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
				}),
			})),
		)
	},
})

const styles = stylex.create({
	scroll: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", containerType: "inline-size" },
	domain: { display: "grid", gap: space.md, maxInlineSize: 420 },
	row: { display: "flex", gap: space.sm },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
})

export const MembersPage = MembersPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetMembers.layer, ChangeMembers.layer).pipe(Layer.provide(WorkflowsLive))))
