import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingList } from "../../../../native/SettingList.ts"
import { SettingsBody, SettingsSaveBar, SettingsSection } from "../../../../native/Settings.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { WebOnly, webUrl } from "../../../shared/native/WebOnly.ts"
import { filterActions, Settings } from "../../domain/Mail.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListLabels } from "../../queries/ListLabels.ts"
import { MailRoute } from "../../routes.ts"
import { SaveSettings } from "../../writes.ts"

// Mail settings on a phone: the vacation reply, signatures and filters, one tab at a time as in the
// browser. Changes collect in a draft and save together from the bar at the bottom. Filters are
// listed here; writing them stays on the web, where there's room for the search they match.

const tabs = [
	{ value: "vacation", label: "Vacation" },
	{ value: "signatures", label: "Signatures" },
	{ value: "filters", label: "Filters" },
] as const
type Tab = (typeof tabs)[number]["value"]
const tabOf = (tab: string | null): Tab => tabs.find((t) => t.value === tab)?.value ?? "vacation"

const SettingsProps = Schema.Struct({
	/** the tab in the route, or null for `/settings` */
	tab: Schema.NullOr(Schema.String),
})

const SettingsModel = Schema.Struct({
	/** the unsaved settings, or null while they match what's saved */
	edit: Schema.NullOr(Settings),
	saving: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
})

const SettingsMessage = UiSchema.TaggedEnum({
	PickedTab: { tab: Schema.String },
	Switched: { id: Schema.String, on: Schema.Boolean },
	PickedChoice: { id: Schema.String, value: Schema.String },
	EditedVacation: { field: Schema.Literals(["subject", "body"]), value: Schema.String },
	EditedSignature: { id: Schema.String, field: Schema.Literals(["name", "body"]), value: Schema.String },
	PressedSave: {},
	PressedDiscard: {},
	Saved: {},
	Refused: { reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	fields: { gap: t.space.md, padding: t.space.md },
	filter: { paddingVertical: t.space.md, gap: t.space.xxs, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	filterQuery: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	filterAction: { ...t.type.body, color: t.color.muted },
	loading: { gap: t.space.md },
} as const))

export const SettingsScreen = Native.component({
	name: "MailSettings",
	props: SettingsProps,
	model: SettingsModel,
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: {
		settings: { query: GetSettings, args: () => ({}) },
		labels: { query: ListLabels, args: () => ({}) },
	},
}).make({
	init: () => ({ edit: null, saving: false, error: null }),
	update: {
		PickedTab: ($, { tab }) => $.run(Router.replace(MailRoute, MailRoute.SettingsTab({ params: { tab } })).pipe(Command.asNoop)),
		Switched: ($, { id, on }) => $.evolve(editing($.model.edit, $.queries.settings, (s) => ({ ...s, vacation: id === "vacation-on" ? { ...s.vacation, on } : { ...s.vacation, contactsOnly: on } }))),
		PickedChoice: ($, { value }) => $.evolve(editing($.model.edit, $.queries.settings, (s) => ({ ...s, defaultSignature: value === "none" ? null : value }))),
		EditedVacation: ($, { field, value }) => $.evolve(editing($.model.edit, $.queries.settings, (s) => ({ ...s, vacation: { ...s.vacation, [field]: value } }))),
		EditedSignature: ($, { id, field, value }) =>
			$.evolve(editing($.model.edit, $.queries.settings, (s) => ({ ...s, signatures: s.signatures.map((sig) => (sig.id === id ? { ...sig, [field]: value } : sig)) }))),
		PressedSave: ($) =>
			$.model.edit === null || $.model.saving
				? $.model
				: $.evolve({ saving: true, error: null }).run(
					SaveSettings.make({ settings: $.model.edit }).pipe(Command.match({
						onSuccess: () => SettingsMessage.Saved(),
						onFailure: (e) => SettingsMessage.Refused({ reason: e.reason }),
					})),
				),
		PressedDiscard: ($) => $.evolve({ edit: null, error: null }),
		Saved: ($) => $.evolve({ edit: null, saving: false }).send(ToastProvider, showToast({ id: "settings-saved", title: "Settings saved", variant: "success" })),
		Refused: ($, { reason }) => $.evolve({ saving: false, error: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const tab = tabOf(h.props.tab)
		const result = h.queries.settings
		const labels = AsyncResult.getOrElse(h.queries.labels, () => [])
		// under the title, like the browser's tabs under its heading
		const header = SegmentedControl(h, { value: tab, label: "Settings", fullWidth: true, options: tabs, onChange: (value) => SettingsMessage.PickedTab({ tab: value }) })
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				SettingsBody(h, {
					title: "Settings",
					children: [
						header,
						AsyncResult.isFailure(result)
							? EmptyState(h, { title: "Settings didn't load", hint: "Check your connection and try again." })
							: h.view.style(s.loading).children([0, 1, 2].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 48 })))),
					],
				}),
			)
		}
		const settings = model.edit ?? result.value
		const v = settings.vacation

		const section =
			tab === "vacation"
				? SettingsSection(h, {
					title: "Vacation reply",
					description: "Answers new mail while you're away.",
					children: [
						SettingList(h, {
							key: "vacation",
							props: {
								label: "Vacation reply",
								items: [
									{ id: "vacation-on", label: "Reply while away", on: v.on },
									{ id: "vacation-contacts", label: "Only people I know", description: "Skip senders who aren't in your contacts.", on: v.contactsOnly },
								],
							},
							onEmit: { RequestedSwitch: ({ id, on }) => SettingsMessage.Switched({ id, on }), RequestedChoice: ({ id, value }) => SettingsMessage.PickedChoice({ id, value }) },
						}),
						h.view.key("fields").style(s.fields).children(
							TextField(h, { key: "subject", label: "Subject", value: v.subject, disabled: !v.on, onChange: (value) => SettingsMessage.EditedVacation({ field: "subject", value }), testID: "vacation-subject" }),
							TextField(h, { key: "body", label: "Message", value: v.body, multiline: true, disabled: !v.on, onChange: (value) => SettingsMessage.EditedVacation({ field: "body", value }), testID: "vacation-body" }),
						),
					],
				})
				: tab === "signatures"
					? SettingsSection(h, {
						title: "Signatures",
						description: "Added to the end of what you write.",
						children: [
							SettingList(h, {
								key: "default",
								props: {
									label: "Default signature",
									items: [{
										id: "default-signature",
										label: "New messages start with",
										options: [...settings.signatures.map((x) => ({ value: x.id, label: x.name || "Untitled" })), { value: "none", label: "None" }],
										value: settings.defaultSignature ?? "none",
									}],
								},
								onEmit: { RequestedSwitch: ({ id, on }) => SettingsMessage.Switched({ id, on }), RequestedChoice: ({ id, value }) => SettingsMessage.PickedChoice({ id, value }) },
							}),
							...settings.signatures.map((sig) =>
								h.view.key(sig.id).style(s.fields).children(
									TextField(h, {
										key: "name", label: "Name", value: sig.name,
										...(sig.name.trim() === "" ? { error: "Name it, as Work or Personal." } : {}),
										onChange: (value) => SettingsMessage.EditedSignature({ id: sig.id, field: "name", value }),
									}),
									TextField(h, { key: "body", label: "Signature", value: sig.body, multiline: true, onChange: (value) => SettingsMessage.EditedSignature({ id: sig.id, field: "body", value }) }),
								),
							),
						],
					})
					: SettingsSection(h, {
						title: "Filters",
						description: "What happens to mail that matches a search.",
						children: [
							...settings.filters.map((f) =>
								h.view.key(f.id).style(s.filter).children(
									h.text.style(s.filterQuery).prop("numberOfLines", 1).children(f.query),
									h.text.style(s.filterAction).children(
										f.action === "label"
											? `Label ${labels.find((l) => l.id === f.label)?.name ?? "it"}`
											: (filterActions.find((a) => a.value === f.action)?.label ?? f.action),
									),
								),
							),
							h.view.key("web").children(WebOnly(h, { title: "Edit filters", href: webUrl("email", MailRoute.print(MailRoute.SettingsTab({ params: { tab: "filters" } }))) })),
						],
					})

		return h.view.style(s.screen).children(
			SettingsBody(h, { title: "Settings", children: [header, section] }),
			SettingsSaveBar(h, {
				state: model.saving ? "saving" : model.error !== null ? "failed" : model.edit !== null ? "dirty" : "clean",
				...(model.error === null ? {} : { error: model.error }),
				onSave: SettingsMessage.PressedSave(),
				onDiscard: SettingsMessage.PressedDiscard(),
			}),
		)
	},
})

/** The draft with `change` applied, starting from what's saved. */
const editing = (edit: Settings | null, saved: AsyncResult.AsyncResult<Settings, unknown>, change: (s: Settings) => Settings) => {
	const base = edit ?? AsyncResult.getOrElse(saved, () => null)
	return { edit: base === null ? edit : change(base), error: null }
}
