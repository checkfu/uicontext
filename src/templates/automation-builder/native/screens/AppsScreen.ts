import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { isAdmin } from "../../../../domain/WorkspaceAdmin.ts"
import { Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { LargeTitle, PageProp } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SettingList } from "../../../../native/SettingList.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { allowedAppItems, SHARING, sharingItem } from "../../allowedApps.ts"
import { isSharingPolicy } from "../../../../domain/ConnectionSharing.ts"
import { builder } from "../../domain/Workflow.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { GetMembers } from "../../queries/Members.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { GetWorkspace } from "../../queries/Workspace.ts"
import { SetAppBlocked, SetSharing } from "../../writes.ts"
import { styles as shared } from "../parts.ts"

// Allowed apps on a phone: the browser's page (../../pages/workspace/AppsPage.ts), who may share a
// connection and a switch per app.

const AppsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	RequestedSwitch: { app: Schema.String, on: Schema.Boolean },
	RequestedSharing: { value: Schema.String },
	Settled: { app: Schema.String, refusal: Schema.NullOr(Schema.String) },
})

export const AppsScreen = Native.component({
	name: "AppsScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ outcomes: Schema.Array(Outcome) }),
	message: AppsMessage,
	reads: { theme: themeSource },
	queries: {
		workspace: { query: GetWorkspace, args: () => ({}) },
		workflows: { query: ListWorkflows, args: () => ({}) },
		members: { query: GetMembers, args: () => ({}) },
	},
}).make({
	init: () => ({ outcomes: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		RequestedSwitch: ($, { app, on }) =>
			$.model.outcomes.some((o) => o.request === app && o._tag === "Pending") ? $.model
				: $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== app), pending(app)] }).run(SetAppBlocked.make({ app, blocked: !on }).pipe(Command.match({
					onSuccess: () => AppsMessage.Settled({ app, refusal: null }),
					onFailure: ({ reason }) => AppsMessage.Settled({ app, refusal: reason }),
				}))),
		RequestedSharing: ($, { value }) =>
			!isSharingPolicy(value) || $.model.outcomes.some((o) => o.request === SHARING && o._tag === "Pending") ? $.model
				: $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== SHARING), pending(SHARING)] }).run(SetSharing.make({ sharing: value }).pipe(Command.match({
					onSuccess: () => AppsMessage.Settled({ app: SHARING, refusal: null }),
					onFailure: ({ reason }) => AppsMessage.Settled({ app: SHARING, refusal: reason }),
				}))),
		Settled: ($, { app, refusal }) => $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== app), ...(refusal === null ? [] : [refused(app, refusal)])] }),
	},
	view: (h, model) => {
		const s = shared(themeOf(h))
		const result = h.queries.workspace
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading allowed apps", fill: true, retry: AppsMessage.PressedRetry(), ready: () => null }))
		const people = AsyncResult.getOrElse(h.queries.members, () => null)
		const admin = people !== null && isAdmin(people, builder.id)
		return h.view.style(s.screen).prop("testID", "allowed-apps").children(SettingsBody(h, {
			title: "Allowed apps",
			page: h.props.page,
			lead: "Turn an app off and no step that uses it runs, in any workflow, until it’s back on.",
			children: [
				SettingsSection(h, { title: "Connections", card: false, children: SettingList(h, {
					key: "sharing",
					props: { label: "Connections", items: [sharingItem(result.value.sharing, model.outcomes, admin)] },
					onEmit: only({ RequestedChoice: ({ value }) => AppsMessage.RequestedSharing({ value }) }),
				}) }),
				SettingsSection(h, { title: "Apps", card: false, children: SettingList(h, {
					key: "apps",
					props: { label: "Apps workflows may use", items: allowedAppItems(AsyncResult.getOrElse(h.queries.workflows, () => []), result.value.blocked ?? [], model.outcomes, admin) },
					onEmit: only({ RequestedSwitch: ({ id, on }) => AppsMessage.RequestedSwitch({ app: id, on }) }),
				}) }),
			],
		}))
	},
})
