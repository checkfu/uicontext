import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { Icon } from "../../../../native/Icon.ts"
import { PageProp } from "../../../../native/LargeTitle.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingList } from "../../../../native/SettingList.ts"
import { SettingsBody, SettingsSaveBar, SettingsSection } from "../../../../native/Settings.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { localDay } from "../../components/format.ts"
import { count, type Filter, FilterAction, filterActions, inBox, matches, parseSearch, Settings } from "../../domain/Mail.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListLabels } from "../../queries/ListLabels.ts"
import { ListThreads } from "../../queries/ListThreads.ts"
import { MailRoute } from "../../routes.ts"
import { ReloadMail } from "../../queries/ReloadMail.ts"
import { SaveSettings } from "../../writes.ts"

// Mail settings on a phone: the vacation reply, signatures and filters, one tab at a time as in the
// browser. Changes collect in a draft and save together from the bar at the bottom. A filter opens
// in a sheet: the search it matches, how much mail that is now, and what happens to it.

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
	now: Schema.String,
	page: Schema.optional(PageProp),
})

const SettingsModel = Schema.Struct({
	/** the unsaved settings, or null while they match what's saved */
	edit: Schema.NullOr(Settings),
	saving: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	/** the filter open in the sheet */
	filter: Schema.NullOr(Schema.String),
	seq: Schema.Number,
})

const SettingsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedTab: { tab: Schema.String },
	Switched: { id: Schema.String, on: Schema.Boolean },
	PickedChoice: { id: Schema.String, value: Schema.String },
	EditedVacation: { field: Schema.Literals(["subject", "body"]), value: Schema.String },
	EditedSignature: { id: Schema.String, field: Schema.Literals(["name", "body"]), value: Schema.String },
	PressedFilter: { id: Schema.String },
	PressedAddFilter: {},
	EditedFilter: { id: Schema.String, field: Schema.Literals(["query", "action", "label"]), value: Schema.String },
	PressedRemoveFilter: { id: Schema.String },
	ClosedFilter: {},
	PressedSave: {},
	PressedDiscard: {},
	Saved: {},
	Refused: { reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	fields: { gap: t.space.md, padding: t.space.md },
	filter: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
	filterPressed: { backgroundColor: t.color.hover },
	filterText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	add: { padding: t.space.md, alignItems: "flex-start" },
	empty: { ...t.type.body, color: t.color.muted, padding: t.space.md },
	sheet: { gap: t.space.lg },
	match: { ...t.type.meta, color: t.color.muted },
	matchNone: { color: t.color.caution },
	footer: { flexDirection: "row", justifyContent: "space-between", gap: t.space.sm },
	filterQuery: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	filterAction: { ...t.type.body, color: t.color.muted },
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
		threads: { query: ListThreads, args: () => ({}) },
	},
}).make({
	init: () => ({ edit: null, saving: false, error: null, filter: null, seq: 0 }),
	update: {
		PressedRetry: ($) => $.run(ReloadMail.make()),
		PickedTab: ($, { tab }) => $.run(Router.replace(MailRoute, MailRoute.SettingsTab({ params: { tab } })).pipe(Command.asNoop)),
		Switched: ($, { id, on }) => $.evolve(editing($.model.edit, $.queries.settings, (s) => ({ ...s, vacation: id === "vacation-on" ? { ...s.vacation, on } : { ...s.vacation, contactsOnly: on } }))),
		PickedChoice: ($, { value }) => $.evolve(editing($.model.edit, $.queries.settings, (s) => ({ ...s, defaultSignature: value === "none" ? null : value }))),
		EditedVacation: ($, { field, value }) => $.evolve(editing($.model.edit, $.queries.settings, (s) => ({ ...s, vacation: { ...s.vacation, [field]: value } }))),
		EditedSignature: ($, { id, field, value }) =>
			$.evolve(editing($.model.edit, $.queries.settings, (s) => ({ ...s, signatures: s.signatures.map((sig) => (sig.id === id ? { ...sig, [field]: value } : sig)) }))),
		PressedFilter: ($, { id }) => $.evolve({ filter: id }),
		PressedAddFilter: ($) => {
			const id = `fl-${Date.parse($.props.now).toString(36)}-${$.model.seq}`
			return $.evolve({ ...editing($.model.edit, $.queries.settings, (s) => ({ ...s, filters: [...s.filters, { id, query: "", action: "skipInbox", label: null }] })), filter: id, seq: $.model.seq + 1 })
		},
		EditedFilter: ($, { id, field, value }) => $.evolve(editing($.model.edit, $.queries.settings, (s) => ({
			...s,
			filters: s.filters.map((f) => (f.id !== id ? f
				: field === "action" ? { ...f, action: Schema.is(FilterAction)(value) ? value : f.action, label: value === "label" ? f.label : null }
					: field === "label" ? { ...f, label: value }
						: { ...f, query: value })),
		}))),
		PressedRemoveFilter: ($, { id }) => $.evolve({ ...editing($.model.edit, $.queries.settings, (s) => ({ ...s, filters: s.filters.filter((f) => f.id !== id) })), filter: null }),
		// a filter closed with no search matches nothing, so it goes
		ClosedFilter: ($) => {
			const open = ($.model.edit ?? AsyncResult.getOrElse($.queries.settings, () => null))?.filters.find((f) => f.id === $.model.filter)
			return open !== undefined && open.query.trim() === ""
				? $.evolve({ ...editing($.model.edit, $.queries.settings, (s) => ({ ...s, filters: s.filters.filter((f) => f.id !== open.id) })), filter: null })
				: $.evolve({ filter: null })
		},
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
		const theme = themeOf(h)
		const s = styles(theme)
		const tab = tabOf(h.props.tab)
		const result = h.queries.settings
		const labels = AsyncResult.getOrElse(h.queries.labels, () => [])
		const actionText = (f: Filter) =>
			f.action === "label" ? `Label ${labels.find((l) => l.id === f.label)?.name ?? "it"}` : (filterActions.find((a) => a.value === f.action)?.label ?? f.action)
		// under the title, like the browser's tabs under its heading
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
							onEmit: { RequestedSwitch: ({ id, on }) => SettingsMessage.Switched({ id, on }), RequestedOpen: () => undefined, RequestedChoice: ({ id, value }) => SettingsMessage.PickedChoice({ id, value }) },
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
								onEmit: { RequestedSwitch: ({ id, on }) => SettingsMessage.Switched({ id, on }), RequestedOpen: () => undefined, RequestedChoice: ({ id, value }) => SettingsMessage.PickedChoice({ id, value }) },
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
						description: "What happens to new mail that matches a search.",
						card: "flush",
						children: h.view.children(
							settings.filters.length === 0 && h.text.key("none").style(s.empty).children("No filters. Add one to label, star or file mail as it arrives."),
							...settings.filters.map((f, i) =>
								Pressable(h, { onPress: SettingsMessage.PressedFilter({ id: f.id }), props: { ...pressFeedback(s.filterPressed) } })
									.key(f.id)
									.style(s.filter)
									.prop("role", "button")
									.prop("accessibilityLabel", `${f.query || "New filter"}, ${actionText(f)}`)
									.prop("testID", `filter-${f.id}`)
									.children(
										h.view.style(s.filterText).children(
											h.text.style(s.filterQuery).prop("numberOfLines", 1).children(f.query || "New filter"),
											h.text.style(s.filterAction).prop("numberOfLines", 1).children(actionText(f)),
										),
										Icon(h, "forward", { size: 16, color: theme.color.faint }),
										i < settings.filters.length - 1 && RowSeparator(h, { inset: theme.space.md }),
									)),
							h.view.key("add").style(s.add).children(Button(h, { label: "Add a filter", size: "sm", icon: Icon(h, "plus", 16), onPress: SettingsMessage.PressedAddFilter(), testID: "add-filter" })),
						),
					})

		const open = settings.filters.find((f) => f.id === model.filter)
		const matching = open === undefined || open.query.trim() === "" ? null : (() => {
			const parsed = parseSearch(open.query)
			const names = new Map(labels.map((l) => [l.id, l.name]))
			const now = h.props.now
			return AsyncResult.getOrElse(h.queries.threads, () => []).filter((t) => inBox(t, "all", now) && matches(t, parsed, { now, labels: names, localDay })).length
		})()
		const sheet = Sheet(h, {
			key: "filter",
			open: open !== undefined && tab === "filters",
			title: open === undefined || open.query === "" ? "New filter" : "Filter",
			onOpenChange: (on) => (on ? undefined : SettingsMessage.ClosedFilter()),
			children: open === undefined ? [] : [h.view.style(s.sheet).children(
				TextField(h, {
					label: "Matches",
					value: open.query,
					placeholder: "from:newsletter@example.com",
					autoCapitalize: "none",
					keyboard: "email-address",
					...(open.query.trim() === "" ? { hint: "A search, as from:billing@example.com" } : {}),
					onChange: (value) => SettingsMessage.EditedFilter({ id: open.id, field: "query", value }),
					testID: "filter-query",
				}),
				matching !== null && h.text.style({ ...s.match, ...(matching === 0 ? s.matchNone : {}) }).prop("accessibilityLiveRegion", "polite").children(
					matching === 0 ? "Matches nothing in your mail yet." : `Matches ${count(matching, "conversation")} in your mail now.`,
				),
				RadioGroup(h, { label: "Then", value: open.action, options: filterActions, onChange: (value) => SettingsMessage.EditedFilter({ id: open.id, field: "action", value }) }),
				open.action === "label" && RadioGroup(h, {
					label: "Label",
					value: open.label,
					options: labels.map((l) => ({ value: l.id, label: l.name })),
					onChange: (value) => SettingsMessage.EditedFilter({ id: open.id, field: "label", value }),
				}),
			)],
			footer: open === undefined ? undefined : h.view.style(s.footer).children(
				Button(h, { label: "Remove filter", emphasis: "ghost", tone: "danger", onPress: SettingsMessage.PressedRemoveFilter({ id: open.id }), testID: "remove-filter" }),
				Button(h, { label: "Done", tone: "primary", onPress: SettingsMessage.ClosedFilter(), testID: "filter-done" }),
			),
		})

		return h.view.style(s.screen).children(
			SettingsBody(h, { title: "Settings", titleInBar: true, page: h.props.page, children: [header, section] }),
			sheet,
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
