import * as Native from "@effect/ui-native/Native"
import { Command, Component, UiSchema } from "effect/ui"
import { Layer, Schema } from "effect"
import { mayChange, standingOfRole } from "../../../../domain/ChangePolicy.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Appearance } from "../../../../native/Appearance.ts"
import { NotificationMatrix } from "../../../../native/NotificationMatrix.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SettingsDialog } from "../../../../native/SettingsDialog.ts"
import { me } from "../../domain/Issue.ts"
import { notifyChannels, notifyGroups, preferencePages, SettingsChange } from "../../domain/Settings.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { GetSettings } from "../../queries/Settings.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ChangeSettings } from "../../writes.ts"

// Your own preferences on a phone, in a sheet over the app: how it looks and what you hear about.
// The browser's window has the same pages (components/Preferences.ts).

const PreferencesMessage = UiSchema.TaggedEnum({
	OpenedPage: { page: Schema.String },
	Typed: { query: Schema.String },
	Requested: { request: Schema.String, change: SettingsChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	PressedRetry: {},
	Closed: {},
})

export const PreferencesEvents = UiSchema.TaggedEnum({ RequestedClose: {} })

const changed = (request: string, change: SettingsChange) =>
	ChangeSettings.make({ change }).pipe(Command.match({
		onSuccess: () => PreferencesMessage.Settled({ request }),
		onFailure: ({ reason }) => PreferencesMessage.Refused({ request, reason }),
	}))

export const PreferencesNoDeps = Native.component({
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
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		Closed: ($) => $.evolve({ query: "", outcome: null }).emit(PreferencesEvents.RequestedClose()),
	},
	view: (h, model) => {
		const ask = (request: string, change: SettingsChange) => PreferencesMessage.Requested({ request, change })
		const page = model.page === "notifications" ? "notifications" : "appearance"
		// a component's view is a node: the sheet sits in an empty view while it's closed
		return h.view.children(SettingsDialog(h, {
			key: "preferences",
			open: h.props.open,
			onOpenChange: (open) => (open ? undefined : PreferencesMessage.Closed()),
			title: "Preferences",
			groups: preferencePages,
			value: page,
			onChange: (value) => PreferencesMessage.OpenedPage({ page: value }),
			query: model.query,
			onQuery: (query) => PreferencesMessage.Typed({ query }),
			children: h.view.children(QueryView(h, h.queries.settings, {
				label: "Loading preferences",
				retry: PreferencesMessage.PressedRetry(),
				ready: (w) => page === "notifications"
					? NotificationMatrix(h, {
						key: "notify",
						props: { label: "Events by channel", channels: notifyChannels, groups: notifyGroups, value: w.notify.value, cadence: w.notify.cadence },
						onEmit: { RequestedChange: ({ value, cadence }) => ask("notify", { _tag: "Notify", value, cadence }) },
					})
					: Appearance(h, {
						key: "appearance",
						props: {
							workspace: w.appearance, personal: w.personal,
							...(model.outcome === null ? {} : { outcome: model.outcome }),
							...(mayChange("managers", standingOfRole(w.members.find((m) => m.id === me.id)?.role ?? "member")) ? {} : { readOnly: "Only owners and admins can change this." }),
						},
						onEmit: {
							RequestedWorkspace: ({ appearance }) => ask("workspace", { _tag: "Appearance", appearance }),
							RequestedPersonal: ({ personal }) => ask("personal", { _tag: "PersonalAppearance", personal }),
						},
					}),
			})),
		}))
	},
})

export const Preferences = PreferencesNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, ChangeSettings.layer).pipe(Layer.provide(IssuesLive))))
