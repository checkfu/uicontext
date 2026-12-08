import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Members } from "../../../../Members.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Menu } from "../../../../Menu.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { accessOptions, me, nameOf, people, roles, type Teamspace, TeamspaceAccess, TeamspaceRole, teamspaceRoles, TreeTag } from "../../domain/Doc.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { pageHref, SIDEBAR } from "../../routes.ts"
import { Docs, DocsLive } from "../../services/Docs.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"

// `/teamspaces/:id`: a teamspace's members and permissions. Who may find and join it (open, closed
// or private), what members may do with its pages by default, and its members with their roles.
// Teamspace owners change all of it; everyone else reads it.

export const TeamspacePageMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	PickedAccess: { access: TeamspaceAccess },
	PickedPageAccess: { role: Schema.String },
	ChangedMemberRole: { person: Schema.String, role: TeamspaceRole },
	RemovedMember: { person: Schema.String },
	AddedMember: { person: Schema.String },
})

const patchTeamspace = (id: string, change: (t: Teamspace) => Teamspace) =>
	GetWorkspace.patchAll((w) => ({ ...w, teamspaces: w.teamspaces.map((t) => (t.id === id ? change(t) : t)) }))

export class EditTeamspace extends Command.Service<EditTeamspace>()("doc-workspace/EditTeamspace", {
	args: {
		teamspace: Schema.String,
		access: Schema.optional(TeamspaceAccess),
		pageAccess: Schema.optional(Schema.String),
		role: Schema.optional(Schema.Struct({ person: Schema.String, role: TeamspaceRole })),
		remove: Schema.optional(Schema.String),
		add: Schema.optional(Schema.String),
	},
	mode: "queue",
	invalidates: () => [TreeTag],
	optimistic: ({ teamspace, access, pageAccess, role, remove, add }) => [patchTeamspace(teamspace, (t) => ({
		...t,
		...(access === undefined ? {} : { access }),
		...(pageAccess === undefined ? {} : { pageAccess }),
		members: [
			...t.members.filter((m) => m.person !== remove).map((m) => (role !== undefined && m.person === role.person ? { ...m, role: role.role } : m)),
			...(add === undefined || t.members.some((m) => m.person === add) ? [] : [{ person: add, role: "member" as const }]),
		],
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ teamspace, ...change }) => docs.editTeamspace(teamspace, {
		...(change.access === undefined ? {} : { access: change.access }),
		...(change.pageAccess === undefined ? {} : { pageAccess: change.pageAccess }),
		...(change.role === undefined ? {} : { role: change.role }),
		...(change.remove === undefined ? {} : { remove: change.remove }),
		...(change.add === undefined ? {} : { add: change.add }),
	})))
}

const TeamspacePageProps = Schema.Struct({ id: Schema.String })

const TeamspaceAgent = Agent.contract({
	component: "TeamspacePage",
	message: TeamspacePageMessage,
	id: (props: typeof TeamspacePageProps.Type) => `doc-workspace-teamspace:${props.id}`,
	label: () => "Teamspace settings",
	snapshot: { schema: Schema.Struct({ id: Schema.String }), from: (_m: Record<string, never>, props) => ({ id: props.id }) },
	actions: {
		PickedAccess: { description: "Set who may find and join the teamspace: open, closed or private" },
		AddedMember: { description: "Add a person to the teamspace by their id" },
		RemovedMember: { description: "Remove a person from the teamspace", consequential: true },
	},
})

const styles = stylex.create({
	body: { width: "100%", maxWidth: 760, marginInline: "auto", boxSizing: "border-box", paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingBlock: space.xl, display: "grid", gap: space.xxl },
	head: { display: "flex", alignItems: "center", gap: space.lg },
	icon: { fontSize: 40, lineHeight: 1 },
	title: { margin: 0, fontSize: font.xxl, fontWeight: weight.bold, letterSpacing: "-0.02em" },
	description: { margin: 0, color: color.muted, fontSize: font.base, lineHeight: 1.5 },
	section: { display: "grid", gap: space.md },
	sectionTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	options: { display: "grid", gap: space.xs, margin: 0, padding: 0, borderWidth: 0 },
	option: {
		display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.md, alignItems: "start", padding: space.md, borderRadius: corner.control,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, cursor: "pointer", minHeight: `calc(${density.control} + 12px)`, boxSizing: "border-box",
	},
	optionOn: { boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.focusRing}`, backgroundColor: color.raised },
	optionLabel: { fontSize: font.sm, fontWeight: weight.medium },
	optionHint: { gridColumn: "2", color: color.muted, fontSize: font.xs, lineHeight: 1.5 },
	radio: { marginTop: 3, accentColor: color.fg },
	membersHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
})

export const TeamspacePageNoDeps = Html.component({
	name: "TeamspacePage",
	props: TeamspacePageProps,
	model: Schema.Struct({}),
	message: TeamspacePageMessage,
	reads: { locale: localeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({}),
	subscriptions: ($) => [TeamspaceAgent($)],
	update: {
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		PickedAccess: ($, { access }) => $.run(EditTeamspace.make({ teamspace: $.props.id, access })),
		PickedPageAccess: ($, { role }) => $.run(EditTeamspace.make({ teamspace: $.props.id, pageAccess: role })),
		ChangedMemberRole: ($, { person, role }) => $.run(EditTeamspace.make({ teamspace: $.props.id, role: { person, role } })),
		RemovedMember: ($, { person }) => $.run(EditTeamspace.make({ teamspace: $.props.id, remove: person })),
		AddedMember: ($, { person }) => $.run(EditTeamspace.make({ teamspace: $.props.id, add: person })),
	},
	view: (h) => {
		const workspace = h.queries.workspace
		if (!AsyncResult.isSuccess(workspace)) {
			return h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Teamspace" }] }),
				QueryView(h, workspace, {
					label: "Loading teamspace",
					fill: true,
					loading: () => h.div.attrs(sx(styles.body)).children(SkeletonList(h, { label: "Loading teamspace", shape: "rows", count: 6 })),
					copy: { Unreachable: "Couldn’t load the teamspace." },
					retry: TeamspacePageMessage.ClickedRetry(),
					ready: () => null,
				}))
		}
		const teamspace = workspace.value.teamspaces.find((t) => t.id === h.props.id)
		if (teamspace === undefined) {
			return h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Teamspace" }] }),
				EmptyState(h, { headingLevel: 2, title: "No such teamspace", hint: "It may have been deleted, or the link is mistyped." }))
		}
		const owner = teamspace.members.some((m) => m.person === me.id && m.role === "owner")
		const memberIds = new Set(teamspace.members.map((m) => m.person))
		const outside = people.filter((p) => p.kind === "person" && !memberIds.has(p.id))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: `${teamspace.icon} ${teamspace.name}`, href: pageHref(teamspace.page) }, { label: "Members and permissions" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.head)).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(teamspace.icon),
					h.div.children(h.h1.attrs(sx(styles.title)).children(teamspace.name), h.p.attrs(sx(styles.description)).children(teamspace.description)),
				),
				!owner && h.p.attrs(sx(styles.hint)).children(`Only teamspace owners change these settings. Ask ${teamspace.members.filter((m) => m.role === "owner").map((m) => nameOf(m.person)).join(" or ")}.`),
				h.section.attrs({ "aria-labelledby": "ts-access", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "ts-access", ...sx(styles.sectionTitle) }).children("Who can find it"),
					h.fieldset.attrs({ "aria-labelledby": "ts-access", disabled: !owner ? "" : undefined, ...sx(styles.options) }).children(accessOptions.map((a) =>
						h.label.key(a.value).attrs(sx(styles.option, teamspace.access === a.value && styles.optionOn)).children(
							h.input.attrs({ type: "radio", name: `access-${teamspace.id}`, value: a.value, checked: teamspace.access === a.value ? "" : undefined, ...sx(styles.radio) })
								.on("change", TeamspacePageMessage.PickedAccess({ access: a.value })),
							h.span.attrs(sx(styles.optionLabel)).children(a.label),
							h.span.attrs(sx(styles.optionHint)).children(a.description),
						))),
				),
				h.section.attrs({ "aria-labelledby": "ts-pages", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "ts-pages", ...sx(styles.sectionTitle) }).children("What members can do with its pages"),
					h.p.attrs(sx(styles.hint)).children("A page’s own sharing can give someone more."),
					h.fieldset.attrs({ "aria-labelledby": "ts-pages", disabled: !owner ? "" : undefined, ...sx(styles.options) }).children(roles.map((r) =>
						h.label.key(r.value).attrs(sx(styles.option, teamspace.pageAccess === r.value && styles.optionOn)).children(
							h.input.attrs({ type: "radio", name: `pages-${teamspace.id}`, value: r.value, checked: teamspace.pageAccess === r.value ? "" : undefined, ...sx(styles.radio) })
								.on("change", TeamspacePageMessage.PickedPageAccess({ role: r.value })),
							h.span.attrs(sx(styles.optionLabel)).children(r.label),
							r.description !== undefined && h.span.attrs(sx(styles.optionHint)).children(r.description),
						))),
				),
				h.section.attrs({ "aria-labelledby": "ts-members", ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.membersHead)).children(
						h.h2.attrs({ id: "ts-members", ...sx(styles.sectionTitle) }).children(`Members (${teamspace.members.length})`),
						owner && outside.length > 0 && Menu(h, {
							key: "add",
							props: { label: "Add member", size: "sm", align: "end", entries: outside.map((p) => ({ _tag: "Item" as const, value: p.id, label: p.name })) },
							onEmit: only({ RequestedPick: ({ value }) => TeamspacePageMessage.AddedMember({ person: value }) }),
						}),
					),
					Members(h, {
						key: teamspace.id,
						props: {
							people: teamspace.members.map((m) => ({ id: m.person, name: nameOf(m.person), kind: "person" as const, email: `${m.person}@oakline.example`, role: m.role })),
							roles: teamspaceRoles,
							me: me.id,
							agentId: `doc-workspace-members:${teamspace.id}`,
							...(owner ? { editable: teamspace.members.map((m) => m.person).filter((p) => p !== me.id), removable: teamspace.members.map((m) => m.person).filter((p) => p !== me.id) } : {}),
							removeNote: "They keep access to pages shared with them directly.",
						},
						onEmit: only({
							RequestedRole: ({ person, role }) => (role === "owner" || role === "member" ? TeamspacePageMessage.ChangedMemberRole({ person, role }) : undefined),
							RequestedRemove: ({ person }) => TeamspacePageMessage.RemovedMember({ person }),
						}),
					}),
				),
			)),
		)
	},
})

export const TeamspacePage = TeamspacePageNoDeps.pipe(Component.provide(Layer.mergeAll(GetWorkspace.layer, EditTeamspace.layer).pipe(Layer.provide(DocsLive))))
