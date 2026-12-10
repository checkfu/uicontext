import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Layer, Schema } from "effect"
import { Appearance } from "../../../Appearance.ts"
import { mayChange, standingOfRole } from "../../../domain/ChangePolicy.ts"
import { accepted, Outcome, pending, refused } from "../../../domain/Outcome.ts"
import { NotificationMatrix } from "../../../NotificationMatrix.ts"
import { QueryView } from "../../../QueryView.ts"
import { SettingsBody } from "../../../Settings.ts"
import { SettingsDialog } from "../../../SettingsDialog.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { me } from "../domain/Issue.ts"
import { notifyChannels, notifyGroups, preferencePages, SettingsChange } from "../domain/Settings.ts"
import { ReloadIssues } from "../queries/ReloadIssues.ts"
import { GetSettings } from "../queries/Settings.ts"
import { IssuesLive } from "../services/Issues.ts"
import { ChangeSettings } from "../writes.ts"

// Your own preferences, in a window over whatever you were doing: how the app looks and what you
// hear about. The workspace's settings stay on their page; these follow you.

const PreferencesMessage = UiSchema.TaggedEnum({
	OpenedPage: { page: Schema.String },
	Typed: { query: Schema.String },
	Requested: { request: Schema.String, change: SettingsChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
	Closed: {},
})

export const PreferencesEvents = UiSchema.TaggedEnum({ RequestedClose: {} })

const changed = (request: string, change: SettingsChange) =>
	ChangeSettings.make({ change }).pipe(Command.match({
		onSuccess: () => PreferencesMessage.Settled({ request }),
		onFailure: ({ reason }) => PreferencesMessage.Refused({ request, reason }),
	}))

export const PreferencesNoDeps = Html.component({
	name: "TrackerPreferences",
	props: Schema.Struct({ open: Schema.Boolean }),
	model: Schema.Struct({ page: Schema.String, query: Schema.String, outcome: Schema.NullOr(Outcome) }),
	message: PreferencesMessage,
	events: PreferencesEvents,
	queries: { settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ page: "appearance", query: "", outcome: null }),
	update: {
		OpenedPage: ($, { page }) => $.evolve({ page, outcome: null }),
		Typed: ($, { query }) => $.evolve({ query }),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
		Closed: ($) => $.evolve({ query: "", outcome: null }).emit(PreferencesEvents.RequestedClose()),
	},
	view: (h, model) => {
		const ask = (request: string, change: SettingsChange) => PreferencesMessage.Requested({ request, change })
		const page = model.page === "notifications" ? "notifications" : "appearance"
		return SettingsDialog(h, {
			open: h.props.open,
			onOpenChange: (open) => (open ? undefined : PreferencesMessage.Closed()),
			title: "Preferences",
			groups: preferencePages,
			value: page,
			onChange: (value) => PreferencesMessage.OpenedPage({ page: value }),
			query: model.query,
			onQuery: (query) => PreferencesMessage.Typed({ query }),
			children: QueryView(h, h.queries.settings, {
				label: "Loading preferences",
				loading: () => SkeletonList(h, { label: "Loading preferences", shape: "rows", count: 4 }),
				copy: { Unreachable: "Couldn’t load your preferences." },
				retry: PreferencesMessage.ClickedRetry(),
				ready: (w) => page === "notifications"
					? SettingsBody(h, { title: "Notifications", headingLevel: 2, lead: "What you hear about, and where. Changes save as you make them.", children: NotificationMatrix(h, {
						key: "notify",
						props: { label: "Events by channel", channels: notifyChannels, groups: notifyGroups, value: w.notify.value, cadence: w.notify.cadence },
						onEmit: { RequestedChange: ({ value, cadence }) => ask("notify", { _tag: "Notify", value, cadence }) },
					}) })
					: SettingsBody(h, { title: "Appearance", headingLevel: 2, children: Appearance(h, {
						key: "appearance",
						props: {
							workspace: w.appearance, personal: w.personal, outcome: model.outcome,
							...(mayChange("managers", standingOfRole(w.members.find((m) => m.id === me.id)?.role ?? "member")) ? {} : { readOnly: "Only owners and admins can change this." }),
						},
						onEmit: {
							RequestedWorkspace: ({ appearance }) => ask("workspace", { _tag: "Appearance", appearance }),
							RequestedPersonal: ({ personal }) => ask("personal", { _tag: "PersonalAppearance", personal }),
						},
					}) }),
			}),
		})
	},
})

export const Preferences = PreferencesNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, ChangeSettings.layer).pipe(Layer.provide(IssuesLive))))
