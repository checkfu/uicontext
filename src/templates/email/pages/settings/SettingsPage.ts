import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { DatePicker } from "../../../../DatePicker.ts"
import { FormField, Input, Select, Textarea } from "../../../../FormControls.ts"
import { SettingsBody, SettingsSaveBar, SettingsSection } from "../../../../Settings.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { RadioGroup } from "../../../../RadioGroup.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { Switch } from "../../../../Switch.ts"
import { Checkbox } from "../../../../Checkbox.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { localDay } from "../../components/format.ts"
import { count, Filter, FilterAction, filterActions, inBox, matches, parseSearch, Settings, type Signature } from "../../domain/Mail.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListLabels } from "../../queries/ListLabels.ts"
import { ListThreads } from "../../queries/ListThreads.ts"
import { ReloadMail } from "../../queries/ReloadMail.ts"
import { href, MailRoute, SIDEBAR } from "../../routes.ts"
import { Mail, MailLive } from "../../services/Mail.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { SaveSettings } from "../../writes.ts"

// `/settings/:tab`: signatures, filters and the vacation reply. Each tab is a form saved together:
// edits wait in the page until Save, the bar counts them, and leaving with unsaved edits asks first.
// A filter shows how many conversations it matches as it's written, so it can be trusted before
// it's saved.

export const SettingsTab = Schema.Literals(["signatures", "filters", "vacation"])
export type SettingsTab = typeof SettingsTab.Type
const tabs: ReadonlyArray<{ readonly id: SettingsTab; readonly label: string }> = [
	{ id: "signatures", label: "Signatures" },
	{ id: "filters", label: "Filters" },
	{ id: "vacation", label: "Vacation reply" },
]

export const SettingsPageMessage = UiSchema.TaggedEnum({
	EditedSignature: { id: Schema.String, field: Schema.Literals(["name", "body"]), value: Schema.String },
	ClickedAddSignature: {},
	ClickedRemoveSignature: { id: Schema.String },
	PickedDefaultSignature: { id: Schema.String },
	EditedFilter: { id: Schema.String, field: Schema.Literals(["query", "action", "label"]), value: Schema.String },
	ClickedAddFilter: {},
	ClickedRemoveFilter: { id: Schema.String },
	ToggledVacation: { on: Schema.Boolean },
	PickedVacationStart: { value: Schema.NullOr(Schema.String) },
	PickedVacationEnd: { value: Schema.NullOr(Schema.String) },
	EditedVacation: { field: Schema.Literals(["subject", "body"]), value: Schema.String },
	ToggledContactsOnly: { on: Schema.Boolean },
	ClickedSave: {},
	ClickedDiscard: {},
	ClickedRetry: {},
	SucceededSave: {},
	FailedSave: { reason: Schema.String },
})
type SettingsPageMessage = typeof SettingsPageMessage.Type

const styles = stylex.create({
	// the settings' pages are pills, as every page's views
	tabs: { display: "flex", alignItems: "center", gap: space.xxs, minHeight: density.header, boxSizing: "border-box", paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingBlock: space.sm,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, overflowX: "auto" },
	tab: { display: "inline-flex", alignItems: "center", flexShrink: 0, height: density.control, paddingInline: space.md, borderRadius: corner.pill, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontSize: font.sm, fontWeight: weight.medium,
		textDecoration: "none", whiteSpace: "nowrap", backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})` },
	tabOn: { color: color.fg, backgroundColor: color.selected },
	list: { display: "grid", gap: space.lg },
	item: { display: "grid", gap: space.md, padding: space.lg, borderRadius: corner.control, backgroundColor: color.raised, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}` },
	itemHead: { display: "flex", alignItems: "end", gap: space.md, flexWrap: "wrap" },
	grow: { flexGrow: 1, minWidth: "12rem" },
	pair: { display: "grid", gridTemplateColumns: { default: "1fr 1fr", "@container (max-width: 560px)": "1fr" }, gap: space.lg },
	match: { margin: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	matchBad: { color: color.danger },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap" },
	fields: { display: "grid", gap: space.lg },
	body: { minHeight: "7rem", fontFamily: "inherit" },
	pad: { padding: space.xl },
})

const SettingsPageModel = Schema.Struct({
	/** the edits, over what's saved; null when there are none */
	edit: Schema.NullOr(Settings),
	saving: Schema.Boolean,
	saved: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	seq: Schema.Number,
})
type SettingsPageModel = typeof SettingsPageModel.Type
const SettingsPageProps = Schema.Struct({ tab: SettingsTab, now: Schema.String })

const SettingsAgent = Agent.contract({
	component: "SettingsPage",
	message: SettingsPageMessage,
	id: () => "email-settings",
	label: () => "Mail settings",
	snapshot: {
		schema: Schema.Struct({ tab: Schema.String, unsaved: Schema.Boolean }),
		from: (model: SettingsPageModel, props: typeof SettingsPageProps.Type) => ({ tab: props.tab, unsaved: model.edit !== null }),
	},
	actions: {
		ToggledVacation: { description: "Turn the vacation reply on or off; save to keep it" },
		EditedVacation: { description: "Write the vacation reply's subject or body" },
		ClickedSave: { description: "Save the settings" },
	},
})

const SettingsPageDef = Html.component({
	name: "SettingsPage",
	props: SettingsPageProps,
	model: SettingsPageModel,
	message: SettingsPageMessage,
	queries: {
		settings: { query: GetSettings, args: () => ({}) },
		labels: { query: ListLabels, args: () => ({}) },
		threads: { query: ListThreads, args: () => ({}) },
	},
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true } },
	restore: (model) => ({ ...model, saving: false }),
})

/** Edits the settings: the saved ones, or the edits already made. */
const editing = (f: (s: Settings) => Settings) => SettingsPageDef.update(($) => {
	const base = $.model.edit ?? AsyncResult.getOrElse($.queries.settings, () => null)
	return base === null ? $.model : $.evolve({ edit: f(base), saved: false, error: null })
})

const changesOf = (saved: Settings, edit: Settings) => {
	let n = 0
	const sigs = new Map(saved.signatures.map((s) => [s.id, s]))
	for (const s of edit.signatures) if (JSON.stringify(sigs.get(s.id)) !== JSON.stringify(s)) n++
	n += saved.signatures.filter((s) => !edit.signatures.some((e) => e.id === s.id)).length
	if (saved.defaultSignature !== edit.defaultSignature) n++
	const filters = new Map(saved.filters.map((f) => [f.id, f]))
	for (const f of edit.filters) if (JSON.stringify(filters.get(f.id)) !== JSON.stringify(f)) n++
	n += saved.filters.filter((f) => !edit.filters.some((e) => e.id === f.id)).length
	for (const key of Object.keys(edit.vacation) as Array<keyof Settings["vacation"]>) if (saved.vacation[key] !== edit.vacation[key]) n++
	return n
}

export const SettingsPageNoDeps = SettingsPageDef.make({
	init: () => ({ edit: null, saving: false, saved: false, error: null, seq: 0 }),
	subscriptions: ($) => [SettingsAgent($)],
	update: {
		EditedSignature: ($, { id, field, value }) => $.combine(editing((s) => ({ ...s, signatures: s.signatures.map((x) => (x.id === id ? { ...x, [field]: value } : x)) }))),
		ClickedAddSignature: ($) => $.combine(editing((s) => ({ ...s, signatures: [...s.signatures, { id: `sig-${Date.parse($.props.now).toString(36)}-${$.model.seq}`, name: "", body: "" }] })))
			.evolve({ seq: (n) => n + 1 }),
		ClickedRemoveSignature: ($, { id }) => $.combine(editing((s) => ({ ...s, signatures: s.signatures.filter((x) => x.id !== id), defaultSignature: s.defaultSignature === id ? null : s.defaultSignature }))),
		PickedDefaultSignature: ($, { id }) => $.combine(editing((s) => ({ ...s, defaultSignature: id === "none" ? null : id }))),
		EditedFilter: ($, { id, field, value }) => $.combine(editing((s) => ({
			...s,
			filters: s.filters.map((f) => (f.id !== id ? f
				: field === "action" ? { ...f, action: Schema.is(FilterAction)(value) ? value : f.action, label: value === "label" ? f.label : null }
				: field === "label" ? { ...f, label: value === "" ? null : value }
				: { ...f, query: value })),
		}))),
		ClickedAddFilter: ($) => $.combine(editing((s) => ({ ...s, filters: [...s.filters, { id: `fl-${Date.parse($.props.now).toString(36)}-${$.model.seq}`, query: "", action: "skipInbox", label: null }] })))
			.evolve({ seq: (n) => n + 1 }),
		ClickedRemoveFilter: ($, { id }) => $.combine(editing((s) => ({ ...s, filters: s.filters.filter((f) => f.id !== id) }))),
		ToggledVacation: ($, { on }) => $.combine(editing((s) => ({ ...s, vacation: { ...s.vacation, on } }))),
		PickedVacationStart: ($, { value }) => $.combine(editing((s) => ({ ...s, vacation: { ...s.vacation, start: value ?? s.vacation.start } }))),
		PickedVacationEnd: ($, { value }) => $.combine(editing((s) => ({ ...s, vacation: { ...s.vacation, end: value } }))),
		EditedVacation: ($, { field, value }) => $.combine(editing((s) => ({ ...s, vacation: { ...s.vacation, [field]: value } }))),
		ToggledContactsOnly: ($, { on }) => $.combine(editing((s) => ({ ...s, vacation: { ...s.vacation, contactsOnly: on } }))),
		ClickedSave: ($) => ($.model.edit === null || $.model.saving ? $.model : $.evolve({ saving: true, error: null }).run(SaveSettings.make({ settings: $.model.edit }).pipe(Command.match({ onSuccess: () => SettingsPageMessage.SucceededSave(), onFailure: (e) => SettingsPageMessage.FailedSave({ reason: e.reason }) }), Command.afterRefetch("3 seconds")))),
		ClickedDiscard: ($) => $.evolve({ edit: null, error: null, saved: false }),
		ClickedRetry: ($) => $.run(ReloadMail.make()),
		SucceededSave: ($) => $.evolve({ edit: null, saving: false, saved: true, seq: (n) => n + 1 }).send(ToastProvider, showToast({ id: `settings-saved:${$.model.seq}`, title: "Settings saved", variant: "success" })),
		FailedSave: ($, { reason }) => $.evolve({ saving: false, error: reason }),
	},
	view: (h, model) => {
		const { tab, now } = h.props
		const crumbs = [{ label: "Mail", href: href(MailRoute.Inbox()) }, { label: "Settings" }]
		const nav = h.nav.attrs({ "aria-label": "Settings", ...sx(styles.tabs) }).children(tabs.map((t) => h.a.key(t.id).attrs({
			href: href(MailRoute.SettingsTab({ params: { tab: t.id } })), "aria-current": t.id === tab ? "page" : undefined, ...sx(styles.tab, t.id === tab && styles.tabOn),
		}).children(t.label)))
		const body = QueryView(h, h.queries.settings, {
			label: "Loading settings",
			fill: true,
			loading: () => h.div.attrs(sx(styles.pad)).children(SkeletonList(h, { label: "Loading settings", shape: "text", count: 6 })),
			copy: { Unreachable: "Couldn’t load your settings." },
			retry: SettingsPageMessage.ClickedRetry(),
			ready: (saved) => {
				const s = model.edit ?? saved
				const changes = model.edit === null ? 0 : changesOf(saved, model.edit)
				const state = model.saving ? "saving" : model.error !== null ? "failed" : changes > 0 ? "dirty" : model.saved ? "saved" : "clean"
				const labels = AsyncResult.getOrElse(h.queries.labels, () => [])
				const threads = AsyncResult.getOrElse(h.queries.threads, () => [])
				const content = tab === "signatures" ? Signatures(h, s)
					: tab === "filters" ? Filters(h, s, labels, (q) => {
						const parsed = parseSearch(q)
						const names = new Map(labels.map((l) => [l.id, l.name]))
						return threads.filter((t) => inBox(t, "all", now) && matches(t, parsed, { now, labels: names, localDay })).length
					})
					: Vacation(h, s, localDay(now))
				return SettingsBody(h, {
					title: tabs.find((t) => t.id === tab)!.label,
					children: [...content, SettingsSaveBar(h, { state, changes, ...(model.error === null ? {} : { error: model.error }), onSave: SettingsPageMessage.ClickedSave(), onDiscard: SettingsPageMessage.ClickedDiscard() })],
				})
			},
		})
		// each tab scrolls from its top
		return h.div.attrs(sx(frame.page)).children(PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: crumbs }), nav, h.div.key(tab).attrs(sx(frame.scroll)).children(body))
	},
})

const Signatures = (h: Html.H<SettingsPageMessage>, s: Settings) => [
	SettingsSection(h, {
		title: "Your signatures",
		description: "Added under what you write. Pick another in any message.",
		card: false,
		children: [h.div.attrs(sx(styles.list)).children(
			s.signatures.length === 0
				? EmptyState(h, { title: "No signatures", hint: "Add one to sign your messages without typing it." })
				: s.signatures.map((sig: Signature) => h.div.key(sig.id).attrs({ role: "group", "aria-label": sig.name || "New signature", ...sx(styles.item) }).children(
					h.div.attrs(sx(styles.itemHead)).children(
						h.div.attrs(sx(styles.grow)).children(FormField(h, { id: `sig-name-${sig.id}`, label: "Name", ...(sig.name.trim() === "" ? { error: "Name it, as Work or Personal." } : {}) }, (attrs) =>
							Input(h, { invalid: sig.name.trim() === "" }).attrs(attrs).value(sig.name).on("input", ({ value }) => SettingsPageMessage.EditedSignature({ id: sig.id, field: "name", value })))),
						Button(h, { size: "md", tone: "danger", emphasis: "ghost" }).on("click", SettingsPageMessage.ClickedRemoveSignature({ id: sig.id })).children("Remove"),
					),
					FormField(h, { id: `sig-body-${sig.id}`, label: "Signature" }, (attrs) =>
						Textarea(h, { style: styles.body }).attrs({ ...attrs, rows: "3" }).value(sig.body).on("input", ({ value }) => SettingsPageMessage.EditedSignature({ id: sig.id, field: "body", value }))),
				)),
			h.div.attrs(sx(styles.actions)).children(Button(h).on("click", SettingsPageMessage.ClickedAddSignature()).children("Add a signature")),
		)],
	}),
	s.signatures.length > 0 && SettingsSection(h, {
		title: "For new messages",
		description: "The signature a new message, reply or forward starts with.",
		children: [FormField(h, { id: "default-signature", label: "Signature", group: true }, (field) => RadioGroup(h, {
			id: "default-signature", value: s.defaultSignature ?? "none", field,
			options: [...s.signatures.map((x) => ({ value: x.id, label: x.name || "Untitled" })), { value: "none", label: "None" }],
			onChange: (id) => SettingsPageMessage.PickedDefaultSignature({ id }),
		}))],
	}),
]

const Filters = (h: Html.H<SettingsPageMessage>, s: Settings, labels: ReadonlyArray<{ readonly id: string; readonly name: string }>, matching: (q: string) => number) => [
	SettingsSection(h, {
		title: "Your filters",
		description: "Each new message that matches a search gets the filter’s action, before it reaches the inbox. Searches use the same operators as the search field.",
		card: false,
		children: [h.div.attrs(sx(styles.list)).children(
			s.filters.length === 0
				? EmptyState(h, { title: "No filters", hint: "Add one to label, star or file mail as it arrives." })
				: s.filters.map((f: Filter) => {
					const n = f.query.trim() === "" ? null : matching(f.query)
					return h.div.key(f.id).attrs({ role: "group", "aria-label": f.query || "New filter", ...sx(styles.item) }).children(
						FormField(h, { id: `filter-query-${f.id}`, label: "Matches", ...(f.query.trim() === "" ? { error: "Write a search, as from:billing@example.com" } : {}) }, (attrs) =>
							Input(h, { invalid: f.query.trim() === "" }).attrs({ ...attrs, placeholder: "from:newsletter@example.com has:attachment", spellcheck: "false" }).value(f.query)
								.on("input", ({ value }) => SettingsPageMessage.EditedFilter({ id: f.id, field: "query", value }))),
						h.p.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.match, n === 0 && styles.matchBad) }).children(n !== null ? n === 0 ? "Matches nothing in your mail yet." : `Matches ${count(n, "conversation", "conversations", localeOf(h, undefined) ?? "en-US")} in your mail now.` : null),
						h.div.attrs(sx(styles.pair)).children(
							FormField(h, { id: `filter-action-${f.id}`, label: "Then" }, (attrs) =>
								Select(h).attrs(attrs).value(f.action).on("change", ({ value }) => SettingsPageMessage.EditedFilter({ id: f.id, field: "action", value }))
									.children(filterActions.map((a) => h.option.key(a.value).attrs({ value: a.value }).children(a.label)))),
							f.action === "label" && FormField(h, { id: `filter-label-${f.id}`, label: "Label", ...(f.label === null ? { error: "Pick a label." } : {}) }, (attrs) =>
								Select(h, { invalid: f.label === null }).attrs(attrs).value(f.label ?? "").on("change", ({ value }) => SettingsPageMessage.EditedFilter({ id: f.id, field: "label", value }))
									.children(h.option.attrs({ value: "" }).children("Pick a label"), labels.map((l) => h.option.key(l.id).attrs({ value: l.id }).children(l.name)))),
						),
						h.div.attrs(sx(styles.actions)).children(Button(h, { size: "sm", tone: "danger", emphasis: "ghost" }).on("click", SettingsPageMessage.ClickedRemoveFilter({ id: f.id })).children("Remove filter")),
					)
				}),
			h.div.attrs(sx(styles.actions)).children(Button(h).on("click", SettingsPageMessage.ClickedAddFilter()).children("Add a filter")),
		)],
	}),
]

const Vacation = (h: Html.H<SettingsPageMessage>, s: Settings, today: string) => {
	const v = s.vacation
	return [
		SettingsSection(h, {
			title: "Automatic reply",
			description: "While it’s on, people who write to you get this reply once every four days.",
			aside: [Switch(h, { checked: v.on, ariaLabel: "Vacation reply", onToggle: (on) => SettingsPageMessage.ToggledVacation({ on }) })],
			children: [h.div.attrs(sx(styles.fields)).children(
				h.div.attrs(sx(styles.pair)).children(
					DatePicker(h, { key: "start", props: { label: "First day", value: v.start as never, today: today as never, id: "vacation-start", clearable: false }, onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => SettingsPageMessage.PickedVacationStart({ value }) } }),
					DatePicker(h, { key: "end", props: { label: "Last day", value: v.end as never, today: today as never, id: "vacation-end", min: v.start as never, description: "Leave it empty to reply until you turn it off.",
						...(v.end !== null && v.end < v.start ? { error: "The last day is before the first day." } : {}) }, onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => SettingsPageMessage.PickedVacationEnd({ value }) } }),
				),
				FormField(h, { id: "vacation-subject", label: "Subject" }, (attrs) =>
					Input(h).attrs(attrs).value(v.subject).on("input", ({ value }) => SettingsPageMessage.EditedVacation({ field: "subject", value }))),
				FormField(h, { id: "vacation-body", label: "Message", ...(v.on && v.body.trim() === "" ? { error: "Write the reply people get while you’re away." } : {}) }, (attrs) =>
					Textarea(h, { style: styles.body, invalid: v.on && v.body.trim() === "" }).attrs({ ...attrs, rows: "5" }).value(v.body).on("input", ({ value }) => SettingsPageMessage.EditedVacation({ field: "body", value }))),
				Checkbox(h, { checked: v.contactsOnly, label: "Only reply to people in my contacts", onToggle: (on) => SettingsPageMessage.ToggledContactsOnly({ on }) }),
			)],
		}),
	]
}

/** The page with its query and Command, over the root's `Mail`. */
export const SettingsPage = SettingsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetSettings.layer, ListLabels.layer, ListThreads.layer, SaveSettings.layer).pipe(Layer.provide(MailLive)),
))
