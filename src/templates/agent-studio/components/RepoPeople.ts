import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../Emit.ts"
import { BranchRules } from "../../../BranchRules.ts"
import { Members } from "../../../Members.ts"
import { Outcome } from "../../../domain/Outcome.ts"
import { sx } from "../../../Sx.ts"
import { color, font, leading, space, weight } from "../../../tokens.stylex.ts"
import { AccessChange, accessLine, INVITE_NOTE, INVITE_ROLES, inviteLinkOf, managedBy, managesAccess, REPO_ROLES, ACCESS_ADMIN_ONLY, RULES_ADMIN_ONLY } from "../domain/Access.ts"
import { me } from "../domain/Workspace.ts"
import { ChangeAccess } from "../queries/ChangeAccess.ts"
import { GetSettings } from "../queries/GetSettings.ts"
import { ListRepos } from "../queries/ListRepos.ts"
import { WorkspacesLive } from "../services/Workspaces.ts"

// Settings' "People": who works in each repository, their role, and its branch rules. Owners and
// admins invite, change roles, remove and set the rules; a member reads them. The kit's members list draws it; each change is a request
// the runner answers.

const Message = UiSchema.TaggedEnum({
	Asked: { repo: Schema.String, request: Schema.String, change: AccessChange },
	Answered: { repo: Schema.String, outcome: Outcome },
})

const styles = stylex.create({
	section: { display: "flex", flexDirection: "column", gap: space.lg },
	head: { display: "flex", flexDirection: "column", gap: space.xs },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	repo: { display: "flex", flexDirection: "column", gap: space.md },
	repoHead: { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: space.sm },
	repoName: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	subhead: { margin: 0, marginTop: space.sm, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	note: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
})

export const RepoPeopleNoDeps = Html.component({
	name: "RepoPeople",
	props: Schema.Struct({}),
	model: Schema.Struct({ outcomes: Schema.Record(Schema.String, Outcome) }),
	message: Message,
	queries: {
		settings: { query: GetSettings, args: () => ({}) },
		repos: { query: ListRepos, args: () => ({}) },
	},
	restore: false,
}).make({
	init: () => ({ outcomes: {} }),
	update: (($, message) => Message.match(message, {
		Asked: ({ repo, request, change }) => $.evolve({ outcomes: (o) => ({ ...o, [repo]: { _tag: "Pending" as const, request } }) }).run(ChangeAccess.make({ repo, change }).pipe(Command.match({
			onSuccess: () => Message.Answered({ repo, outcome: { _tag: "Accepted", request } }),
			onFailure: ({ reason }) => Message.Answered({ repo, outcome: { _tag: "Refused", request, reason } }),
		}))),
		Answered: ({ repo, outcome }) => $.evolve({ outcomes: (o) => ({ ...o, [repo]: outcome }) }),
	})),
	view: (h, model) => {
		if (!AsyncResult.isSuccess(h.queries.settings) || h.queries.settings.value.access === undefined) return h.section.attrs({ hidden: "" })
		const access = h.queries.settings.value.access
		const names = AsyncResult.getOrElse(h.queries.repos, () => [])
		return h.section.attrs({ "aria-labelledby": "settings-people", ...sx(styles.section) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h2.attrs({ id: "settings-people", ...sx(styles.heading) }).children("People"),
				h.p.attrs(sx(styles.note)).children("Who works in each repository, and what it takes to change its branches. Owners and admins change its setup and who’s here; members start workspaces and merge; readers follow along."),
			),
			access.map((a) => {
				const name = names.find((n) => n.id === a.repo)?.name ?? a.repo
				const others = managedBy(a, me.id)
				const outcome = model.outcomes[a.repo] ?? null
				const ask = (request: string, change: AccessChange) => Message.Asked({ repo: a.repo, request, change })
				return h.div.key(a.repo).attrs({ role: "group", "aria-label": `People in ${name}`, ...sx(styles.repo) }).children(
					access.length > 1 && h.div.attrs(sx(styles.repoHead)).children(
						h.h3.attrs(sx(styles.repoName)).children(name),
						h.span.attrs(sx(styles.note)).children(accessLine(a, me.id)),
					),
					Members(h, {
						key: `people-${a.repo}`,
						props: {
							people: a.members, roles: REPO_ROLES, me: me.id, editable: others, removable: others, invitations: a.invitations,
							...(managesAccess(a, me.id) ? { invite: { roles: INVITE_ROLES, note: INVITE_NOTE } } : { readOnly: ACCESS_ADMIN_ONLY }),
							removeNote: "Their workspaces stay; open ones move to you.",
							invitation: outcome?._tag === "Accepted" && outcome.request === "invite" && a.invitations.length > 0 ? Redacted.make(inviteLinkOf(a.invitations[a.invitations.length - 1]!.id)) : null,
							outcome,
							agentId: `agent-studio-people:${a.repo}`,
						},
						onEmit: only({
							RequestedInvite: ({ email, role }) => ask("invite", { _tag: "Invite", email, role }),
							RequestedRole: ({ person, role }) => ask(person, { _tag: "Role", person, role }),
							RequestedRemove: ({ person }) => ask(person, { _tag: "Remove", person }),
							RequestedResend: ({ invitation }) => ask(invitation, { _tag: "Resend", id: invitation }),
							RequestedRevoke: ({ invitation }) => ask(invitation, { _tag: "Revoke", id: invitation }),
						}),
					}),
					a.rules !== undefined && h.h4.attrs(sx(styles.subhead)).children("Branch rules"),
					a.rules !== undefined && BranchRules(h, {
						key: `rules-${a.repo}`,
						props: {
							label: `Branch rules for ${name}`, rules: a.rules, outcome,
							...(managesAccess(a, me.id) ? {} : { readOnly: RULES_ADMIN_ONLY }),
						},
						onEmit: only({
							RequestedSave: ({ rule }) => ask(rule.id, { _tag: "SaveRule", rule }),
							RequestedRemove: ({ id }) => ask(id, { _tag: "RemoveRule", id }),
						}),
					}),
				)
			}),
		)
	},
})

export const RepoPeople = RepoPeopleNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, ListRepos.layer, ChangeAccess.layer).pipe(Layer.provide(WorkspacesLive))))
