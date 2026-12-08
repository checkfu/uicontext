import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { describeZone, describeZones, instantMillis, type ZoneOption } from "../../../../dates/DateMath.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Members } from "../../../../native/Members.ts"
import { PageProp } from "../../../../native/LargeTitle.ts"
import { Picker } from "../../../../native/Picker.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingList } from "../../../../native/SettingList.ts"
import { SettingsBody, SettingsSaveBar, SettingsSection } from "../../../../native/Settings.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { channels, digestOptions, groups, me, roles } from "../../domain/Dashboard.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { DashboardRoute } from "../../routes.ts"
import { ChangeSettings, SettingsChange } from "../../writes.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { only } from "../../../../Emit.ts"

// Settings on a phone: your profile, what you're notified about, and the team, one tab at a time
// as in the browser. The profile saves from the bar at the bottom; a switch or a role saves at once.

const tabs = [
	{ value: "profile", label: "Profile" },
	{ value: "notifications", label: "Notifications" },
	{ value: "team", label: "Team" },
] as const
type Tab = (typeof tabs)[number]["value"]
const tabOf = (tab: string | null): Tab => tabs.find((t) => t.value === tab)?.value ?? "profile"

const Draft = Schema.Struct({ name: Schema.String, title: Schema.String, zone: Schema.String })
type Draft = typeof Draft.Type

const SettingsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedTab: { tab: Schema.String },
	Edited: { field: Schema.Literals(["name", "title", "zone"]), value: Schema.String },
	PressedSave: {},
	PressedDiscard: {},
	Requested: { request: Schema.String, change: SettingsChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	fields: { gap: t.space.md, padding: t.space.md },
	email: { gap: t.space.xxs },
	emailLabel: { ...t.type.control, color: t.color.fg },
	emailValue: { ...t.type.body, fontSize: t.font.lg, color: t.color.muted },
	emailNote: { ...t.type.meta, color: t.color.faint },
} as const))

/** Every zone at `now`, as the picker's options, with the saved one kept even if it's unusual. */
const zoneCache = new Map<string, ReadonlyArray<ZoneOption>>()
const zonesAt = (now: string) => {
	const hour = now.slice(0, 13)
	const known = zoneCache.get(hour)
	if (known !== undefined) return known
	const zones = describeZones(instantMillis(now) ?? 0)
	zoneCache.clear()
	zoneCache.set(hour, zones)
	return zones
}
const zoneLabel = (z: ZoneOption) => `${[z.city, z.region].filter((x) => x !== "").join(", ")} · ${z.offsetLabel}`

export const SettingsScreen = Native.component({
	name: "DashboardSettings",
	props: Schema.Struct({ tab: Schema.NullOr(Schema.String), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ draft: Schema.NullOr(Draft), outcome: Schema.NullOr(Outcome) }),
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ draft: null, outcome: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadDashboard.make()),
		PickedTab: ($, { tab }) =>
			$.evolve({ outcome: null }).run(Router.replace(DashboardRoute, tab === "profile" ? DashboardRoute.Settings() : DashboardRoute.SettingsTab({ params: { tab } })).pipe(Command.asNoop)),
		Edited: ($, { field, value }) => {
			const saved = AsyncResult.getOrElse($.queries.settings, () => null)
			const base = $.model.draft ?? (saved === null ? null : { name: saved.profile.name, title: saved.profile.title, zone: saved.profile.zone })
			return base === null ? $.model : $.evolve({ draft: { ...base, [field]: value }, outcome: null })
		},
		PressedSave: ($) => {
			const draft = $.model.draft
			if (draft === null || pendingSave($.model.outcome)) return $.model
			if (draft.name.trim() === "") return $.evolve({ outcome: refused("save", "Add your name.") })
			return $.evolve({ outcome: pending("save") }).run(changed("save", { _tag: "Profile", name: draft.name.trim(), title: draft.title.trim(), zone: draft.zone }))
		},
		PressedDiscard: ($) => $.evolve({ draft: null, outcome: null }),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		Settled: ($, { request }) =>
			request === "save"
				? $.evolve({ draft: null, outcome: accepted(request) }).send(ToastProvider, showToast({ id: "profile-saved", title: "Profile saved", variant: "success" }))
				: $.evolve({ outcome: accepted(request) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const tab = tabOf(h.props.tab)
		const result = h.queries.settings
		const header = SegmentedControl(h, { value: tab, label: "Settings", fullWidth: true, options: tabs, onChange: (value) => SettingsMessage.PickedTab({ tab: value }) })
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				SettingsBody(h, {
					title: "Settings",
					titleInBar: true,
					page: h.props.page,
					children: [
						header,
						h.view.children(QueryView(h, result, { label: "Loading settings", retry: SettingsMessage.PressedRetry(), ready: () => null })),
					],
				}),
			)
		}
		const settings = result.value
		const outcome = model.outcome
		const ask = (request: string, change: SettingsChange) => SettingsMessage.Requested({ request, change })

		if (tab === "profile") {
			const p = settings.profile
			const draft = model.draft ?? { name: p.name, title: p.title, zone: p.zone }
			const at = instantMillis(h.props.now) ?? 0
			const zones = zonesAt(h.props.now)
			// the picked zone first, where the sheet opens
			const options = [zones.find((z) => z.zone === draft.zone) ?? describeZone(draft.zone, at), ...zones.filter((z) => z.zone !== draft.zone)]
				.map((z) => ({ value: z.zone, label: zoneLabel(z), glyph: { _tag: "Text" as const, text: "" } }))
			const failed = outcome?._tag === "Refused" && outcome.request === "save" ? outcome.reason : null
			return h.view.style(s.screen).children(
				SettingsBody(h, {
					title: "Settings",
					titleInBar: true,
					page: h.props.page,
					children: [
						header,
						SettingsSection(h, {
							title: "Profile",
							description: "What teammates see next to your notes.",
							children: h.view.style(s.fields).children(
								TextField(h, { key: "name", label: "Name", value: draft.name, onChange: (value) => SettingsMessage.Edited({ field: "name", value }), testID: "profile-name" }),
								TextField(h, { key: "title", label: "Title", value: draft.title, placeholder: "Product designer", onChange: (value) => SettingsMessage.Edited({ field: "title", value }), testID: "profile-title" }),
								h.view.key("email").style(s.email).children(
									h.text.style(s.emailLabel).children("Email"),
									h.text.style(s.emailValue).prop("selectable", true).children(p.email),
									h.text.style(s.emailNote).children("Change it in the browser, where we can confirm the new address."),
								),
							),
						}),
						SettingsSection(h, {
							title: "Time zone",
							description: "Dates, times and reminders follow this zone.",
							children: Picker(h, {
								key: "zone",
								props: { name: "Time zone", options, selected: draft.zone, empty: { value: "", label: "Pick a zone", glyph: { _tag: "Text", text: "" } } },
								onEmit: { RequestedChange: ({ value }) => SettingsMessage.Edited({ field: "zone", value }) },
							}),
						}),
					],
				}),
				SettingsSaveBar(h, {
					state: pendingSave(outcome) ? "saving" : failed !== null ? "failed" : model.draft !== null ? "dirty" : "clean",
					...(failed === null ? {} : { error: failed }),
					onSave: SettingsMessage.PressedSave(),
					onDiscard: SettingsMessage.PressedDiscard(),
				}),
			)
		}

		if (tab === "notifications") {
			const on = new Set(settings.notify)
			const itemOutcome = (id: string) => (outcome !== null && outcome.request === id ? { outcome } : {})
			return h.view.style(s.screen).children(
				SettingsBody(h, {
					title: "Settings",
					titleInBar: true,
					page: h.props.page,
					children: [
						header,
						...channels.map((channel, c) =>
							SettingsSection(h, {
								title: channel.label,
								children: SettingList(h, {
									key: channel.id,
									props: {
										label: channel.label,
										items: groups.flatMap((g) => g.events).map((event) => {
											const id = `${event.id}:${channel.id}`
											const locked = event.locked?.channels.includes(channel.id) === true ? event.locked.reason : undefined
											return {
												id,
												label: event.label,
												// said once, in the first list
												...(c === 0 && event.description !== undefined ? { description: event.description } : {}),
												on: locked !== undefined || on.has(id),
												...(locked === undefined ? {} : { readOnly: locked }),
												...itemOutcome(id),
											}
										}),
									},
									onEmit: only({ RequestedSwitch: ({ id, on }) => ask(id, { _tag: "Notify", keys: [id], on }) }),
								}),
							})),
						SettingsSection(h, {
							title: "Digest",
							description: "A summary of what changed, by email.",
							children: SettingList(h, {
								key: "digest",
								props: { label: "Digest", items: [{ id: "digest", label: "Send a digest", options: digestOptions, value: settings.digest, ...itemOutcome("digest") }] },
								onEmit: only({ RequestedChoice: ({ value }) => ask("digest", { _tag: "Digest", digest: value }) }),
							}),
						}),
					],
				}),
			)
		}

		const others = settings.members.filter((m) => m.id !== me.id).map((m) => m.id)
		return h.view.style(s.screen).children(
			SettingsBody(h, {
				title: "Settings",
				titleInBar: true,
				page: h.props.page,
				children: [
					header,
					SettingsSection(h, {
						title: "Members",
						description: `${settings.members.length + settings.invitations.length} of 10 seats used.`,
						card: false,
						children: Members(h, {
							key: "members",
							props: {
								people: settings.members,
								roles,
								me: me.id,
								editable: others,
								removable: others,
								invitations: settings.invitations,
								removeNote: "Their notes stay. Accounts they own go to you.",
								invite: { roles: ["member", "admin"], note: "An invitation link works once, for 7 days." },
								...(outcome === null ? {} : { outcome }),
							},
							onEmit: only({
								RequestedInvite: ({ email, role }) => ask("invite", { _tag: "Invite", email, role }),
								RequestedRole: ({ person, role }) => ask(person, { _tag: "Role", person, role }),
								RequestedRemove: ({ person }) => ask(person, { _tag: "Remove", person }),
								RequestedResend: ({ invitation }) => ask(invitation, { _tag: "ResendInvitation", id: invitation }),
								RequestedRevoke: ({ invitation }) => ask(invitation, { _tag: "RevokeInvitation", id: invitation }),
							}),
						}),
					}),
				],
			}),
		)
	},
})

const pendingSave = (outcome: Outcome | null) => outcome?._tag === "Pending" && outcome.request === "save"

/** A change, answering its request once settled. */
const changed = (request: string, change: SettingsChange) =>
	ChangeSettings.make({ change }).pipe(Command.match({
		onSuccess: () => SettingsMessage.Settled({ request }),
		onFailure: (error) => SettingsMessage.Refused({ request, reason: error.reason }),
	}))
