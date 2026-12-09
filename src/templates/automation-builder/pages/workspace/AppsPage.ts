import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { isAdmin } from "../../../../domain/WorkspaceAdmin.ts"
import { Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SettingList } from "../../../../SettingList.ts"
import { SettingsBody } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { allowedAppItems } from "../../allowedApps.ts"
import { builder } from "../../domain/Workflow.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { GetMembers } from "../../queries/Members.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { GetWorkspace } from "../../queries/Workspace.ts"
import { homeHref, SIDEBAR } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"
import { SetAppBlocked } from "../../writes.ts"

// `/apps`: which apps workflows may use. Turn one off and no step that uses it runs, in any workflow,
// until it's turned back on; runs stop at that step and say why. Owners and admins choose.

export const AppsPageMessage = UiSchema.TaggedEnum({
	RequestedSwitch: { app: Schema.String, on: Schema.Boolean },
	Settled: { app: Schema.String, refusal: Schema.NullOr(Schema.String) },
	ClickedRetry: {},
})

export const AppsPageNoDeps = Html.component({
	name: "AppsPage",
	props: Schema.Struct({}),
	model: Schema.Struct({ outcomes: Schema.Array(Outcome) }),
	message: AppsPageMessage,
	queries: {
		workspace: { query: GetWorkspace, args: () => ({}) },
		workflows: { query: ListWorkflows, args: () => ({}) },
		members: { query: GetMembers, args: () => ({}) },
	},
	restore: () => ({ outcomes: [] }),
}).make({
	init: () => ({ outcomes: [] }),
	update: {
		RequestedSwitch: ($, { app, on }) =>
			$.model.outcomes.some((o) => o.request === app && o._tag === "Pending") ? $.model
				: $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== app), pending(app)] }).run(SetAppBlocked.make({ app, blocked: !on }).pipe(Command.match({
					onSuccess: () => AppsPageMessage.Settled({ app, refusal: null }),
					onFailure: ({ reason }) => AppsPageMessage.Settled({ app, refusal: reason }),
				}))),
		Settled: ($, { app, refusal }) => $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== app), ...(refusal === null ? [] : [refused(app, refusal)])] }),
		ClickedRetry: ($) => $.run(ReloadWorkflows.make()),
	},
	view: (h, model) => {
		const workflows = AsyncResult.getOrElse(h.queries.workflows, () => [])
		const admin = AsyncResult.getOrElse(h.queries.members, () => null)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Allowed apps" }] }),
			h.div.attrs(sx(styles.scroll)).children(QueryView(h, h.queries.workspace, {
				label: "Loading allowed apps",
				loading: () => SkeletonList(h, { label: "Loading allowed apps", shape: "rows", count: 6 }),
				copy: { Unreachable: "Couldn’t load allowed apps." },
				retry: AppsPageMessage.ClickedRetry(),
				ready: (workspace) => SettingsBody(h, {
					title: "Allowed apps",
					lead: "Turn an app off and no step that uses it runs, in any workflow, until you turn it back on. Runs stop at that step and say why.",
					children: [SettingList(h, {
							key: "apps",
							props: {
								label: "Apps workflows may use",
								agentId: "allowed-apps",
								items: allowedAppItems(workflows, workspace.blocked ?? [], model.outcomes, admin !== null && isAdmin(admin, builder.id)),
							},
							onEmit: only({ RequestedSwitch: ({ id, on }) => AppsPageMessage.RequestedSwitch({ app: id, on }) }),
						})],
				}),
			})),
		)
	},
})

const styles = stylex.create({
	scroll: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", containerType: "inline-size" },
})

export const AppsPage = AppsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetWorkspace.layer, ListWorkflows.layer, GetMembers.layer, SetAppBlocked.layer).pipe(Layer.provide(WorkflowsLive)),
))
