import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Renderer, UiSchema } from "effect/ui"
import { Effect, Option, Schema } from "effect"
import { allows } from "../domain/Permission.ts"
import { type Condition, FilterOperator, markOf, type Property, Value, type View, ViewLayout, ViewMark } from "../domain/Record.ts"
import { choicesOf, isEmptyFilter, takesValue, valueKind } from "../domain/RecordQuery.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { localeSource } from "../locale/key.ts"
import { filterLabels } from "../locale/en/filter.ts"
import { themeSource } from "../theme/key.ts"
import {
	activeViewOf,
	copyName,
	describeCondition,
	groupable,
	groupingLayouts,
	layoutNames,
	nestable,
	nestingLayouts,
	newCondition,
	offeredLayouts,
	operatorLabel,
	operatorsFor,
	operatorsOf,
	displayChanged,
	resetDisplay,
	showsEmptyGroups,
	sortable,
	suggestViewName,
	TITLE_FIELD,
	toolbarUnsaved,
	toolbarView,
	ViewToolbarEvents,
	ViewToolbarProps,
	withDisplay,
} from "../ViewToolbar.core.ts"
import { CompletedWindow, completedWindows } from "../domain/Completion.ts"
import { arrangeChoices, choiceCondition, choiceCounts, countWith, datePresets, findChoices, pickedOf, presetOf, typedDate, withoutCondition } from "../FilterValues.core.ts"
import { localToday } from "../Calendar.core.ts"
import { Button } from "./Button.ts"
import { Chip } from "./Chip.ts"
import { Icon } from "./Icon.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { Sheet } from "./Sheet.ts"
import { Switch } from "./Switch.ts"
import { TextField } from "./TextField.ts"
import { ViewMarkGlyph, ViewMarkPicker } from "./ViewMark.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { ViewToolbarEvents, ViewToolbarProps } from "../ViewToolbar.core.ts"

/** The Display sheet's names for which finished records show. */
const finishedLabel = {
	all: "filter.finishedAll",
	day: "filter.finishedDay",
	week: "filter.finishedWeek",
	month: "filter.finishedMonth",
	none: "filter.finishedNone",
} as const satisfies Record<CompletedWindow, string>

const { t } = labels(filterLabels)

// View Toolbar on a phone: the bar over a record view, as the browser's (../ViewToolbar.core.ts).
// Saved views sit in a row of chips, with Reset, Save and Save as new when the shown view has
// changed; a press on the shown view's chip opens its sheet, to rename, duplicate or delete it. Below,
// Display opens a sheet with the layout, grouping, order and the fields shown; each condition of
// the filter is a chip that opens its editor, and "+ Filter" adds one. Every change is
// `RequestedView` with the whole next View, so the app passes it back as `view`.
//
//   ViewToolbar(h, { props: { label: "Deals", fields, view: model.view, views, active: model.active, count },
//     onEmit: { RequestedView: ({ view }) => ..., RequestedSelectView: ({ view }) => ..., RequestedSaveView: ..., ... } })

/** display and filter edit the view; view renames, duplicates or deletes the shown saved view; naming saves a new one */
const Sheets = Schema.Literals(["display", "filter", "view", "naming"])

const ViewToolbarMessage = UiSchema.TaggedEnum({
	PressedView: { view: Schema.String },
	PressedSave: {},
	PressedReset: {},
	PressedSaveAs: {},
	TypedName: { text: Schema.String },
	SubmittedName: {},
	PressedDuplicate: {},
	/** an icon or color picked in the view sheet */
	PickedMark: { mark: ViewMark },
	PressedDelete: {},
	PressedKeep: {},
	ConfirmedDelete: {},
	Opened: { sheet: Sheets, condition: Schema.optional(Schema.Number) },
	Closed: {},
	PickedLayout: { layout: ViewLayout },
	PickedGroup: { key: Schema.NullOr(Schema.String) },
	PickedSubItems: { key: Schema.NullOr(Schema.String) },
	/** which finished records show */
	PickedFinished: { window: CompletedWindow },
	ToggledLatestFinishedFirst: { on: Schema.Boolean },
	ToggledEmptyGroups: { on: Schema.Boolean },
	/** the Display sheet's footer, while the view's display differs from `defaultView` */
	PressedResetDisplay: {},
	PressedMakeDefault: {},
	PickedSort: { key: Schema.NullOr(Schema.String) },
	PickedDirection: { direction: Schema.Literals(["asc", "desc"]) },
	ToggledField: { key: Schema.String, shown: Schema.Boolean },
	/** the shown view's chip laid out, at `x` in the row, so the row can bring it into sight */
	LaidOutActive: { x: Schema.Number, width: Schema.Number },
	LaidOutRow: { width: Schema.Number },
	/** a field to edit, or a new one (null): the sheet closes for the app's field editor */
	PressedEditField: { key: Schema.NullOr(Schema.String) },
	/** a field picked for a new condition */
	PickedFilterField: { key: Schema.String },
	RemovedCondition: { index: Schema.Number },
	PickedOperator: { op: FilterOperator },
	ToggledChoice: { value: Schema.String },
	TypedValue: { text: Schema.String },
	ToggledChecked: { on: Schema.Boolean },
	/** what's typed in a long value list's find field */
	TypedFind: { text: Schema.String },
	/** the value list's choices with no records were shown, or folded again */
	ToggledEmptyChoices: { shown: Schema.Boolean },
	/** a date field's quick pick: its operator and value at once */
	PickedPreset: { op: FilterOperator, value: Value },
	/** a date typed in words, submitted: "10 days ago", "last month", "Mar 3" */
	SubmittedDateText: { today: Schema.String },
	/** a choice found by name in the field list: "Labels › Bug" */
	PickedFoundChoice: { key: Schema.String, choice: Schema.String },
	/** the words typed in the field list, as a condition on the title */
	PickedTitleContains: {},
	/** the filter and display row brought out, or tucked away again */
	PressedControls: {},
})

const ViewToolbarModel = Schema.Struct({
	sheet: Schema.NullOr(Sheets),
	/** the condition the filter sheet edits; null while it offers fields for a new one */
	condition: Schema.NullOr(Schema.Number),
	/** the name typed for a new view, or for the shown one */
	name: Schema.String,
	/** the view sheet asks before a delete */
	deleting: Schema.Boolean,
	/** the views row's width, and where the shown view's chip ends in it: past the width, it's out of sight */
	rowWidth: Schema.Number,
	activeEnd: Schema.Number,
	/** the choices picked when a value list opened: they lead it until it closes */
	pinned: Schema.optional(Schema.Array(Schema.String)),
	/** the open value list shows the choices no record holds */
	unfolded: Schema.optional(Schema.Boolean),
	/** what's typed in a long value list's find field */
	find: Schema.optional(Schema.String),
	/** the mark last picked in the view sheet: shown while the app saves, so a color picked next keeps the icon */
	marked: Schema.optional(Schema.NullOr(ViewMark)),
	/** the filter and display row is out, though no filter applies */
	controlsOpen: Schema.optional(Schema.Boolean),
})

/** A value list longer than this has a find field. */
const FIND_FROM = 8

const ViewsRow = Native.ref("ViewToolbar.views")

/** Scrolls the views row to `x`, where the shown view's chip ends in sight. */
const RevealView = Command.make("ViewToolbar.revealView", { args: { x: Schema.Number } }, ({ x }) =>
	Effect.gen(function* () {
		const node = yield* Renderer.Refs.use((refs) => refs.lookup(ViewsRow))
		const host = yield* Effect.serviceOption(Native.Host)
		if (Option.isSome(node) && Option.isSome(host)) host.value.scrollTo(node.value, x, 0, true)
		return Component.noop
	}))

const styles = themed((t) => ({
	root: { gap: t.space.xs, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	row: { flexGrow: 0 },
	// the views beside the filter button, which stays in reach while they scroll
	viewLine: { flexDirection: "row", alignItems: "center", paddingEnd: t.space.lg },
	viewScroll: { flexGrow: 1, flexShrink: 1 },
	rowContent: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.xl },
	count: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"], paddingStart: t.space.sm },
	section: { gap: t.space.xs, paddingBottom: t.space.md },
	heading: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted, paddingTop: t.space.sm },
	option: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.xs, borderRadius: t.corner.control, borderCurve: "continuous" },
	pressed: { backgroundColor: t.color.hover },
	viewSheet: { gap: t.space.md },
	optionLabel: { ...t.type.body, fontSize: t.font.lg, flex: 1, color: t.color.fg },
	wrap: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	input: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		minHeight: t.density.control,
		paddingHorizontal: t.space.md,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
		color: t.color.fg,
		backgroundColor: t.color.panel,
	},
	note: { ...t.type.body, color: t.color.muted },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, paddingTop: t.space.md, paddingBottom: t.space.md },
	changedDot: { position: "absolute", top: -3, end: -4, width: 8, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.accent, borderWidth: 2, borderColor: t.color.panel },
	footer: { flexDirection: "row", justifyContent: "flex-end", gap: t.space.sm },
	fieldRow: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	fieldSwitch: { flex: 1, minWidth: 0 },
	choiceCount: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	rule: { height: t.stroke.hairline, backgroundColor: t.color.line, marginVertical: t.space.xs },
} as const))

const fieldOf = (fields: ReadonlyArray<Property>, key: string) => (key === TITLE_FIELD.key ? TITLE_FIELD : fields.find((f) => f.key === key))

/** What a typed value means for the field: a number for numbers and ratings, else the text. */
const typed = (field: Property, text: string): Value => {
	if (text.trim() === "") return null
	const kind = valueKind(field)
	if (kind === "number" || kind === "rating") {
		const n = Number(text)
		return Number.isFinite(n) ? n : text
	}
	return text
}

export const ViewToolbar = Native.component({
	name: "ViewToolbar",
	props: ViewToolbarProps,
	model: ViewToolbarModel,
	message: ViewToolbarMessage,
	events: ViewToolbarEvents,
	reads: { locale: localeSource, theme: themeSource },
}).make({
	init: () => ({ sheet: null, condition: null, name: "", deleting: false, rowWidth: 0, activeEnd: 0, pinned: [], unfolded: false, find: "" }),
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const view = toolbarView(props)
		const active = activeViewOf(props)
		const change = (next: View) => $.emit(ViewToolbarEvents.RequestedView({ view: next }))
		const conditions = view.filter.conditions
		const editing = model.condition === null ? undefined : conditions[model.condition]
		const field = editing === undefined ? undefined : fieldOf(props.fields, editing.key)
		const setCondition = (next: Condition) =>
			model.condition === null ? $.model : change({ ...view, filter: { ...view.filter, conditions: conditions.map((c, i) => (i === model.condition ? next : c)) } })

		const theme = themeOf($)
		// a chip past the row's end scrolls into sight, as when a view is saved as new at the end
		const reveal = (rowWidth: number, activeEnd: number) => {
			const next = $.evolve({ rowWidth, activeEnd })
			return rowWidth === 0 || activeEnd <= rowWidth ? next : next.run(RevealView.make({ x: activeEnd - rowWidth + theme.space.lg }))
		}
		const editable = props.locked === undefined
		const closed = () => $.evolve({ sheet: null, condition: null, name: "", deleting: false, marked: null })

		return ViewToolbarMessage.match(message, {
			// a press on the shown view opens its sheet; on another, shows that one
			PressedView: ({ view: id }) =>
				id === props.active
					? active === undefined || !editable ? $.model : $.evolve({ sheet: "view", condition: null, name: active.label, deleting: false, marked: null })
					: !(props.views ?? []).some((v) => v.id === id) ? $.model : $.emit(ViewToolbarEvents.RequestedSelectView({ view: id })),
			PressedSave: () =>
				active === undefined || props.locked !== undefined ? $.model : $.emit(ViewToolbarEvents.RequestedSaveView({ view: active.id, label: active.label, config: view })),
			PressedReset: () => (active === undefined ? $.model : change(active.view)),
			// the sheet opens with a name drawn from what the view shows, ready to keep or type over
			PressedSaveAs: () => (editable ? $.evolve({ sheet: "naming", condition: null, name: suggestViewName(props.fields, view, (props.views ?? []).map((v) => v.label)), deleting: false }) : $.model),
			TypedName: ({ text }) => $.evolve({ name: text }),
			SubmittedName: () => {
				const name = model.name.trim()
				if (!editable || name === "") return $.model
				if (model.sheet === "naming") return closed().emit(ViewToolbarEvents.RequestedSaveView({ view: null, label: name, config: view }))
				// an unchanged name keeps the view as it is
				if (model.sheet === "view" && active !== undefined) return name === active.label ? closed() : closed().emit(ViewToolbarEvents.RequestedRenameView({ view: active.id, label: name }))
				return $.model
			},
			// the shown view copies as shown, unsaved changes included
			PressedDuplicate: () =>
				active === undefined || !editable
					? $.model
					: closed().emit(ViewToolbarEvents.RequestedSaveView({ view: null, label: copyName(active.label, (props.views ?? []).map((v) => v.label)), config: view })),
			// the sheet stays open, so a color can follow the icon
			PickedMark: ({ mark }) => {
				if (active === undefined || !editable) return $.model
				const before = model.marked ?? markOf(active)
				return before.icon === mark.icon && before.tone === mark.tone
					? $.model
					: $.evolve({ marked: mark }).emit(ViewToolbarEvents.RequestedMarkView({ view: active.id, mark }))
			},
			PressedDelete: () => (active === undefined || !editable ? $.model : $.evolve({ deleting: true })),
			PressedKeep: () => $.evolve({ deleting: false }),
			ConfirmedDelete: () => (active === undefined || !editable ? closed() : closed().emit(ViewToolbarEvents.RequestedDeleteView({ view: active.id }))),
			Opened: ({ sheet, condition }) => {
				const at = condition !== undefined && conditions[condition] !== undefined ? condition : null
				return $.evolve({ sheet, condition: at, pinned: pickedOf(at === null ? undefined : conditions[at]), unfolded: false, find: "" })
			},
			Closed: () => closed(),
			PickedLayout: ({ layout }) => (offeredLayouts(props).includes(layout) && layout !== view.layout ? change({ ...view, layout }) : $.model),
			PickedGroup: ({ key }) => {
				if (key === null) return change({ ...view, groupBy: null })
				const f = props.fields.find((x) => x.key === key)
				return f === undefined || !groupable(f) ? $.model : change({ ...view, groupBy: key })
			},
			PickedSubItems: ({ key }) => {
				if (key === null) {
					const { subItems: _, ...flat } = view
					return change(flat)
				}
				const f = props.fields.find((x) => x.key === key)
				return f === undefined || !nestable(f) ? $.model : change({ ...view, subItems: key })
			},
			PickedSort: ({ key }) => {
				if (key === null) return change({ ...view, sort: [] })
				const f = fieldOf(props.fields, key)
				return f === undefined || !sortable(f) ? $.model : change({ ...view, sort: [{ key, direction: view.sort[0]?.direction ?? "asc" }] })
			},
			PickedDirection: ({ direction }) => {
				const primary = view.sort[0]
				return primary === undefined ? $.model : change({ ...view, sort: [{ ...primary, direction }, ...view.sort.slice(1)] })
			},
			LaidOutRow: ({ width }) => reveal(width, model.activeEnd),
			LaidOutActive: ({ x, width }) => reveal(model.rowWidth, x + width),
			PressedEditField: ({ key }) =>
				!allows(props.can, "editFields") || (key !== null && props.fields.every((f) => f.key !== key))
					? $.model
					: closed().emit(ViewToolbarEvents.RequestedEditField({ key })),
			ToggledField: ({ key, shown }) =>
				props.fields.every((f) => f.key !== key) ? $.model : change({ ...view, hidden: shown ? view.hidden.filter((k) => k !== key) : [...view.hidden.filter((k) => k !== key), key] }),
			PickedFilterField: ({ key }) => {
				const f = props.fields.find((x) => x.key === key)
				if (f === undefined || operatorsFor(f).length === 0) return $.model
				return $.evolve({ condition: conditions.length, pinned: [], unfolded: false, find: "" }).emit(ViewToolbarEvents.RequestedView({ view: { ...view, filter: { ...view.filter, conditions: [...conditions, newCondition(f)] } } }))
			},
			RemovedCondition: ({ index }) =>
				conditions[index] === undefined
					? $.model
					: $.evolve({ sheet: model.condition === index ? null : model.sheet, condition: model.condition === index ? null : model.condition }).emit(
							ViewToolbarEvents.RequestedView({ view: { ...view, filter: { ...view.filter, conditions: conditions.filter((_, i) => i !== index) } } }),
						),
			PickedOperator: ({ op }) => (editing === undefined || field === undefined || !operatorsOf(field, editing).includes(op) ? $.model : setCondition({ ...editing, op })),
			ToggledChoice: ({ value }) => {
				if (editing === undefined) return $.model
				const now = Array.isArray(editing.value) ? editing.value : []
				return setCondition({ ...editing, value: now.includes(value) ? now.filter((v) => v !== value) : [...now, value] })
			},
			TypedValue: ({ text }) => (editing === undefined || field === undefined ? $.model : setCondition({ ...editing, value: typed(field, text) })),
			ToggledChecked: ({ on }) => (editing === undefined ? $.model : setCondition({ ...editing, value: on })),
			TypedFind: ({ text }) => $.evolve({ find: text }),
			PickedPreset: ({ op, value }) => (editing === undefined ? $.model : setCondition({ ...editing, op, value })),
			SubmittedDateText: ({ today }) => {
				const typed = editing === undefined ? null : typedDate(model.find ?? "", editing.op, { today, locale: props.locale })
				return editing === undefined || typed === null ? $.model : $.evolve({ find: "" }).emit(ViewToolbarEvents.RequestedView({ view: { ...view, filter: { ...view.filter, conditions: conditions.map((c, i) => (i === model.condition ? { ...c, ...typed } : c)) } } }))
			},
			// a found choice is the whole condition, so the sheet closes
			PickedFoundChoice: ({ key, choice }) => {
				const f = props.fields.find((x) => x.key === key)
				const option = f?.options?.find((o) => o.value === choice)
				return f === undefined || option === undefined ? $.model : closed().emit(ViewToolbarEvents.RequestedView({ view: { ...view, filter: { ...view.filter, conditions: [...conditions, choiceCondition({ property: f, option })] } } }))
			},
			PickedTitleContains: () => {
				const text = (model.find ?? "").trim()
				return text === "" ? $.model : closed().emit(ViewToolbarEvents.RequestedView({ view: { ...view, filter: { ...view.filter, conditions: [...conditions, { key: TITLE_FIELD.key, op: "contains", value: text }] } } }))
			},
			ToggledEmptyChoices: ({ shown }) => $.evolve({ unfolded: shown }),
			PressedControls: () => $.evolve({ controlsOpen: model.controlsOpen !== true }),
			PickedFinished: ({ window }) => change(withDisplay(view, { completed: window })),
			ToggledLatestFinishedFirst: ({ on }) => change(withDisplay(view, { completedByRecency: on })),
			ToggledEmptyGroups: ({ on }) => change(withDisplay(view, { emptyGroups: on })),
			PressedResetDisplay: () => change(resetDisplay(props)),
			PressedMakeDefault: () =>
				allows(props.can, "makeDefault") && displayChanged(props) ? $.emit(ViewToolbarEvents.RequestedMakeDefault({ view })) : $.model,
		})
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		const view = toolbarView(props)
		const views = props.views ?? []
		const unsaved = toolbarUnsaved(props)
		const conditions = view.filter.conditions
		const hscroll = (label: string) => h.scroll.horizontal().style(s.row).contentContainerStyle(s.rowContent).keyboardShouldPersistTaps("handled").prop("role", "toolbar").prop("accessibilityLabel", label)

		const option = (key: string, label: string, checked: boolean, onPress: typeof ViewToolbarMessage.Type) =>
			Pressable(h, { onPress, props: { ...pressFeedback(s.pressed) } })
				.key(key)
				.style(s.option)
				.prop("role", "radio")
				.prop("accessibilityLabel", label)
				.prop("accessibilityState", a11yState({ checked }))
				.children(h.text.style(s.optionLabel).prop("numberOfLines", 1).children(label), checked && Icon(h, "check", { size: 18, color: theme.color.accent }))

		const editable = props.locked === undefined
		const active = activeViewOf(props)
		const chip = (v: (typeof views)[number]) => {
			const shown = v.id === props.active
			const mark = ViewMarkGlyph(h, v)
			const drawn = Chip(h, { label: shown && unsaved ? `${v.label} •` : v.label, selected: shown, ...(mark === null ? {} : { icon: mark }), onPress: ViewToolbarMessage.PressedView({ view: v.id }) })
				.prop("accessibilityHint", shown && editable ? t(h, "filter.labelOptions", { label: v.label }) : undefined)
			// the shown chip draws anew when it changes, so its layout says where it is
			return shown ? drawn.key(`${v.id}:shown`).on("layout", ({ layout }) => ViewToolbarMessage.LaidOutActive({ x: layout.x, width: layout.width })) : drawn.key(v.id)
		}
		const filtered = !isEmptyFilter(view.filter)
		const changedDisplay = displayChanged(props)
		// calm by default, as in the browser: with saved views, the filter and display row waits behind a
		// button at the end of the views, and comes out by itself while a filter applies
		const tuckable = views.length > 0 && props.controls !== "shown" && !filtered
		const tucked = tuckable && model.controlsOpen !== true
		const viewScroll =
			hscroll(t(h, "filter.labelViews", { label: props.label }))
				.ref(ViewsRow)
				.on("layout", ({ layout }) => ViewToolbarMessage.LaidOutRow({ width: layout.width }))
				.children(
				views.map(chip),
				unsaved && Button(h, { label: t(h, "filter.reset"), size: "sm", emphasis: "ghost", onPress: ViewToolbarMessage.PressedReset() }),
				unsaved && Button(h, { label: t(h, "filter.save"), size: "sm", emphasis: "outline", ...(editable ? { onPress: ViewToolbarMessage.PressedSave() } : { disabled: true }) }),
				unsaved && editable && Button(h, { label: t(h, "filter.saveAsNew"), size: "sm", emphasis: "ghost", onPress: ViewToolbarMessage.PressedSaveAs() }),
			)
		const viewRow =
			views.length > 0 &&
			(!tuckable
				? viewScroll
				: h.view.style(s.viewLine).children(
					viewScroll.style({ ...s.row, ...s.viewScroll }),
					Button(h, {
						label: t(h, "filter.filterAndDisplay"),
						iconOnly: true,
						size: "sm",
						emphasis: tucked ? "ghost" : "outline",
						icon: h.view.children(Icon(h, "filter", { size: 16, color: theme.color.muted }), changedDisplay && h.view.style(s.changedDot)),
						onPress: ViewToolbarMessage.PressedControls(),
					}).key("controls").prop("accessibilityState", a11yState({ expanded: !tucked })),
				))

		const shown = props.count
		const countText = (() => {
			if (shown === undefined) return null
			const n = new Intl.NumberFormat(locale)
			const words = shown.noun ?? { one: t(h, "filter.record"), other: t(h, "filter.records") }
			const noun = new Intl.PluralRules(locale).select(shown.total) === "one" ? words.one : words.other
			return filtered ? `${n.format(shown.shown)} of ${n.format(shown.total)} ${noun}` : `${n.format(shown.total)} ${noun}`
		})()

		const filterRow = !tucked && hscroll(t(h, "filter.labelFilter", { label: props.label })).children(
			Chip(h, {
				label: t(h, "filter.display"),
				// a dot on the icon while the view's display differs from the page's default
				icon: h.view.children(Icon(h, "filter", { size: 14, color: theme.color.muted }), changedDisplay && h.view.style(s.changedDot).prop("testID", "display-changed")),
				onPress: ViewToolbarMessage.Opened({ sheet: "display" }),
			}).key("display"),
			conditions.map((c, index) => {
				const f = fieldOf(props.fields, c.key)
				if (f === undefined) return null
				const said = describeCondition(f, c, locale)
				// a condition's chip opens its editor, where Remove sits too
				return Chip(h, { label: said, onPress: ViewToolbarMessage.Opened({ sheet: "filter", condition: index }) }).key(`${index}:${c.key}`)
			}),
			Chip(h, { label: t(h, "filter.filter2"), onPress: ViewToolbarMessage.Opened({ sheet: "filter" }) }).key("add"),
			countText !== null && h.text.style(s.count).prop("accessibilityLiveRegion", "polite").children(countText),
		)

		// --- the Display sheet: layout, grouping, order and fields
		const layouts = offeredLayouts(props)
		const editFields = allows(props.can, "editFields")
		const groupFields = props.fields.filter(groupable)
		const nestFields = props.fields.filter(nestable)
		const sortFields = [TITLE_FIELD, ...props.fields.filter(sortable)]
		const primary = view.sort[0]
		const display = h.view.children(
			layouts.length > 1 &&
				h.view.style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children(t(h, "filter.layout")),
					// a few layouts fit a segmented row on a phone; more wrap as chips, so each name reads whole
					layouts.length <= 4
						? SegmentedControl(h, {
							label: t(h, "filter.layout"),
							value: view.layout,
							options: layouts.map((l) => ({ value: l, label: layoutNames[l] })),
							fullWidth: true,
							onChange: (value) => ViewToolbarMessage.PickedLayout({ layout: layouts.find((l) => l === value) ?? view.layout }),
						})
						: h.view.style(s.wrap).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "filter.layout")).children(
							layouts.map((l) => Chip(h, { label: layoutNames[l], selected: l === view.layout, onPress: ViewToolbarMessage.PickedLayout({ layout: l }) }).key(l)),
						),
				),
			groupingLayouts.includes(view.layout) &&
				groupFields.length > 0 &&
				h.view.style(s.section).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "filter.groupBy")).children(
					h.text.style(s.heading).prop("role", "heading").children(t(h, "filter.groupBy")),
					option("none", t(h, "filter.noGrouping"), view.groupBy === null, ViewToolbarMessage.PickedGroup({ key: null })),
					groupFields.map((f) => option(f.key, f.label, view.groupBy === f.key, ViewToolbarMessage.PickedGroup({ key: f.key }))),
				),
			nestingLayouts.includes(view.layout) &&
				nestFields.length > 0 &&
				h.view.style(s.section).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "filter.subItems")).children(
					h.text.style(s.heading).prop("role", "heading").children(t(h, "filter.subItems")),
					option("flat", t(h, "filter.noSubItems"), view.subItems === undefined, ViewToolbarMessage.PickedSubItems({ key: null })),
					nestFields.map((f) => option(`nest-${f.key}`, f.label, view.subItems === f.key, ViewToolbarMessage.PickedSubItems({ key: f.key }))),
				),
			h.view.style(s.section).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "filter.orderBy")).children(
				h.text.style(s.heading).prop("role", "heading").children(t(h, "filter.orderBy")),
				option("manual", t(h, "filter.manual"), primary === undefined, ViewToolbarMessage.PickedSort({ key: null })),
				sortFields.map((f) => option(f.key, f.label, primary?.key === f.key, ViewToolbarMessage.PickedSort({ key: f.key }))),
				primary !== undefined &&
					SegmentedControl(h, {
						label: t(h, "filter.order"),
						value: primary.direction,
						options: [
							{ value: "asc", label: t(h, "filter.ascending") },
							{ value: "desc", label: t(h, "filter.descending") },
						],
						fullWidth: true,
						onChange: (value) => ViewToolbarMessage.PickedDirection({ direction: value === "desc" ? "desc" : "asc" }),
					}),
			),
			props.completion !== undefined &&
				h.view.style(s.section).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "filter.finished")).children(
					h.text.style(s.heading).prop("role", "heading").children(t(h, "filter.finished")),
					completedWindows.map((w) => option(`finished-${w}`, t(h, finishedLabel[w]), (view.completed ?? "all") === w, ViewToolbarMessage.PickedFinished({ window: w }))),
					Switch(h, { key: "latest-first", label: t(h, "filter.latestFinishedFirst"), checked: view.completedByRecency === true, onToggle: (on) => ViewToolbarMessage.ToggledLatestFinishedFirst({ on }) }),
				),
			(view.layout === "list" || view.layout === "board") &&
				view.groupBy !== null &&
				h.view.style(s.section).children(
					Switch(h, {
						key: "empty-groups",
						label: t(h, view.layout === "board" ? "filter.emptyColumns" : "filter.emptyGroups"),
						checked: showsEmptyGroups(view),
						onToggle: (on) => ViewToolbarMessage.ToggledEmptyGroups({ on }),
					}),
				),
			(props.fields.length > 0 || editFields) &&
				h.view.style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children(t(h, "filter.fields")),
					props.fields.map((f) => {
						const shown = Switch(h, { key: f.key, label: f.label, checked: !view.hidden.includes(f.key), onToggle: (on) => ViewToolbarMessage.ToggledField({ key: f.key, shown: on }) })
						// where the app edits fields, each has its own Edit
						return editFields
							? h.view.key(f.key).style(s.fieldRow).children(
									h.view.style(s.fieldSwitch).children(shown),
									Button(h, { label: `${t(h, "filter.editField")}: ${f.label}`, iconOnly: true, size: "sm", emphasis: "ghost", icon: Icon(h, "pencil", 16), onPress: ViewToolbarMessage.PressedEditField({ key: f.key }) }),
								)
							: shown
					}),
					editFields && h.view.style(s.wrap).children(Button(h, { label: t(h, "filter.newField"), size: "sm", emphasis: "outline", onPress: ViewToolbarMessage.PressedEditField({ key: null }) })),
				),
		)

		// --- the filter sheet: fields to add a condition on, or one condition's editor
		const editing = model.condition === null ? undefined : conditions[model.condition]
		const field = editing === undefined ? undefined : fieldOf(props.fields, editing.key)
		const editor = () => {
			if (editing === undefined || field === undefined) return null
			const kind = valueKind(field)
			const ops = operatorsOf(field, editing)
			const choices = ["select", "person", "multiSelect", "relation"].includes(kind) ? choicesOf(field) : []
			const picked = Array.isArray(editing.value) ? editing.value : []
			const counts =
				props.items === undefined || model.condition === null
					? undefined
					: choiceCounts(props.items, field, withoutCondition(view.filter, { index: model.condition }), props.fields)
			const list = arrangeChoices(choices, model.pinned ?? [], counts, choices.length >= FIND_FROM ? (model.find ?? "") : "")
			const number = new Intl.NumberFormat(locale)
			// a choice is a row: its label, how many records hold it, and a check while it's picked
			const choiceRow = (c: (typeof choices)[number]) => {
				const on = picked.includes(c.value)
				const count = counts === undefined ? undefined : number.format(counts.get(c.value) ?? 0)
				return Pressable(h, { onPress: ViewToolbarMessage.ToggledChoice({ value: c.value }), props: { ...pressFeedback(s.pressed) } })
					.key(c.value)
					.style(s.option)
					.prop("role", "checkbox")
					.prop("accessibilityLabel", count === undefined ? c.label : `${c.label}, ${count}`)
					.prop("accessibilityState", a11yState({ checked: on }))
					.children(
						h.text.style(s.optionLabel).prop("numberOfLines", 1).children(c.label),
						count !== undefined && h.text.style(s.choiceCount).children(count),
						Icon(h, "check", { size: 18, color: on ? theme.color.accent : "transparent" }),
					)
			}
			const choiceList = h.view.prop("accessibilityLabel", t(h, "filter.labelValue", { label: field.label })).children(
				choices.length >= FIND_FROM &&
					TextField(h, {
						label: t(h, "filter.findAValue"),
						value: model.find ?? "",
						onChange: (text) => ViewToolbarMessage.TypedFind({ text }),
						returnKey: "search",
						autoCapitalize: "none",
						testID: "filter-find",
					}),
				list.pinned.map(choiceRow),
				list.pinned.length > 0 && list.matching.length > 0 && h.view.key("pinned-rule").style(s.rule),
				list.matching.map(choiceRow),
				model.unfolded === true && list.empty.map(choiceRow),
				list.pinned.length + list.matching.length + list.empty.length === 0 && h.text.style(s.note).children(t(h, "filter.noMatches")),
				list.empty.length > 0 &&
					h.view.style(s.wrap).children(
						Button(h, {
							label: model.unfolded === true ? t(h, "filter.hideEmpty") : t(h, "filter.showEmpty", { n: number.format(list.empty.length) }),
							size: "sm",
							emphasis: "ghost",
							onPress: ViewToolbarMessage.ToggledEmptyChoices({ shown: model.unfolded !== true }),
						}),
					),
			)
			// a date field: quick picks with how many records each keeps, then a day or words to type
			const today = props.today ?? localToday()
			const presets = kind === "date" ? datePresets(today) : []
			const preset = presetOf(presets, editing)
			const others = model.condition === null ? view.filter : withoutCondition(view.filter, { index: model.condition })
			const dates =
				kind === "date" &&
				h.view.style(s.section).children(
					h.view.prop("role", "radiogroup").prop("accessibilityLabel", t(h, "filter.quickPicks")).children(
						presets.map((p) => {
							const count = props.items === undefined ? undefined : number.format(countWith(props.items, others, props.fields, { key: field.key, op: p.op, value: p.value }))
							const label = t(h, `filter.preset.${p.id}`)
							return Pressable(h, { onPress: ViewToolbarMessage.PickedPreset({ op: p.op, value: p.value }), props: { ...pressFeedback(s.pressed) } })
								.key(p.id)
								.style(s.option)
								.prop("role", "radio")
								.prop("accessibilityLabel", count === undefined ? label : `${label}, ${count}`)
								.prop("accessibilityState", a11yState({ checked: preset?.id === p.id }))
								.children(
									h.text.style(s.optionLabel).prop("numberOfLines", 1).children(label),
									count !== undefined && h.text.style(s.choiceCount).children(count),
									Icon(h, "check", { size: 18, color: preset?.id === p.id ? theme.color.accent : "transparent" }),
								)
						}),
					),
					TextField(h, {
						label: t(h, "filter.typeADateFor", { label: field.label }),
						placeholder: t(h, "filter.typeADate"),
						value: model.find ?? "",
						onChange: (text) => ViewToolbarMessage.TypedFind({ text }),
						onSubmit: ViewToolbarMessage.SubmittedDateText({ today }),
						returnKey: "done",
						autoCapitalize: "none",
						testID: "filter-date-words",
					}),
				)
			return h.view.children(
				ops.length > 1 &&
					h.view.style(s.section).children(
						h.text.style(s.heading).prop("role", "heading").children(t(h, "filter.operator")),
						h.view.style(s.wrap).children(ops.map((op) => Chip(h, { label: operatorLabel(field, op, editing.value), selected: op === editing.op, onPress: ViewToolbarMessage.PickedOperator({ op }) }).key(op))),
					),
				dates,
				kind !== "date" &&
					takesValue(editing.op) &&
					h.view.style(s.section).children(
						kind === "checkbox"
							? Switch(h, { label: t(h, "filter.checked"), checked: editing.value === true, onToggle: (on) => ViewToolbarMessage.ToggledChecked({ on }) })
							: choices.length > 0
								? choiceList
								: h.input
										.style(s.input)
										.value(editing.value === null || Array.isArray(editing.value) ? "" : String(editing.value))
										.placeholder(field.label)
										.prop("placeholderTextColor", theme.color.faint)
										.prop("selectionColor", theme.color.accent)
										.prop("autoCapitalize", "none")
										.prop("keyboardType", kind === "number" || kind === "rating" ? "decimal-pad" : "default")
										.prop("accessibilityLabel", t(h, "filter.labelValue", { label: field.label }))
										.on("input", ({ value }) => ViewToolbarMessage.TypedValue({ text: value })),
					),
			)
		}
		// typing finds fields, choices across fields ("Labels › Bug"), and the title holding the words
		const query = (model.find ?? "").trim()
		const filterable = props.fields.filter((f) => operatorsFor(f).length > 0 && (query === "" || f.label.toLowerCase().includes(query.toLowerCase())))
		const found = findChoices(props.fields, query)
		const filterSheet =
			editing !== undefined
				? editor()
				: h.view.children(
						TextField(h, {
							label: t(h, "filter.findAField"),
							placeholder: t(h, "filter.filterBy"),
							value: model.find ?? "",
							onChange: (text) => ViewToolbarMessage.TypedFind({ text }),
							returnKey: "search",
							autoCapitalize: "none",
							testID: "filter-find-field",
						}),
						h.view.style(s.section).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "filter.filterBy")).children(
							filterable.map((f) => option(f.key, f.label, false, ViewToolbarMessage.PickedFilterField({ key: f.key }))),
							found.map((f) => option(`found:${f.property.key}:${f.option.value}`, `${f.property.label} › ${f.option.label}`, false, ViewToolbarMessage.PickedFoundChoice({ key: f.property.key, choice: f.option.value }))),
							query !== "" && option("title-contains", t(h, "filter.titleContains", { text: query }), false, ViewToolbarMessage.PickedTitleContains()),
						),
					)

		// --- the view sheet: the shown view's name, Duplicate and Delete; and the name of a new view
		const nameField = (label: string) =>
			TextField(h, {
				label,
				value: model.name,
				onChange: (text) => ViewToolbarMessage.TypedName({ text }),
				onSubmit: ViewToolbarMessage.SubmittedName(),
				returnKey: "done",
				autoCapitalize: "sentences",
				testID: "view-name",
			})
		const named = model.name.trim() !== ""
		const viewSheet =
			model.sheet === "naming"
				? {
					title: t(h, "filter.saveAsANew"),
					children: h.view.children(
						nameField(t(h, "filter.viewName")),
						h.text.style(s.note).children(t(h, "filter.keepsTheTolowercaseLayout", { toLowerCase: layoutNames[view.layout].toLowerCase() })),
					),
					footer: Button(h, { label: t(h, "filter.saveView"), disabled: !named, onPress: ViewToolbarMessage.SubmittedName() }) }
				: active === undefined
					? undefined
					: model.deleting
						? {
							title: active.shared === true ? t(h, "filter.deleteLabelForEveryone", { label: active.label }) : t(h, "filter.deleteLabel", { label: active.label }),
							children: null,
							footer: h.view.style(s.footer).children(
								Button(h, { label: t(h, "filter.keep"), emphasis: "ghost", onPress: ViewToolbarMessage.PressedKeep() }),
								Button(h, { label: t(h, "filter.deleteView"), tone: "danger", onPress: ViewToolbarMessage.ConfirmedDelete() }),
							),
						}
						: {
							title: active.label,
							children: h.view.style(s.viewSheet).children(
								nameField(t(h, "filter.viewName")),
								ViewMarkPicker(h, { mark: model.marked ?? markOf(active), onChange: (mark) => ViewToolbarMessage.PickedMark({ mark }) }),
								h.view.style(s.actions).children(
									Button(h, { label: t(h, "filter.duplicate"), emphasis: "outline", onPress: ViewToolbarMessage.PressedDuplicate() }),
									Button(h, { label: t(h, "filter.deleteView"), emphasis: "ghost", tone: "danger", icon: Icon(h, "trash", 16), onPress: ViewToolbarMessage.PressedDelete() }),
								),
							),
							footer: Button(h, { label: t(h, "filter.rename"), disabled: !named || model.name.trim() === active.label, onPress: ViewToolbarMessage.SubmittedName() }),
						}

		const sheet = model.sheet === "view" || model.sheet === "naming"
			? viewSheet
			: {
				title: model.sheet === "display" ? t(h, "filter.displayOptions") : field !== undefined ? field.label : t(h, "filter.filterBy"),
				children: model.sheet === "display" ? display : filterSheet,
				...(model.sheet === "display" && changedDisplay
					? {
						footer: h.view.style(s.actions).children(
							Button(h, { label: t(h, "filter.resetDisplay"), emphasis: "ghost", onPress: ViewToolbarMessage.PressedResetDisplay() }),
							allows(props.can, "makeDefault") && Button(h, { label: t(h, "filter.makeDefault"), emphasis: "outline", onPress: ViewToolbarMessage.PressedMakeDefault() }),
						),
					}
					: {}),
				...(editing === undefined || model.condition === null
					? {}
					: { footer: Button(h, { label: t(h, "filter.remove"), emphasis: "ghost", tone: "danger", onPress: ViewToolbarMessage.RemovedCondition({ index: model.condition }) }) }),
			}

		return h.view.style(s.root).children(
			viewRow,
			filterRow,
			Sheet(h, {
				key: "sheet",
				open: model.sheet !== null && sheet !== undefined,
				title: sheet?.title ?? "",
				onOpenChange: (open) => (open ? undefined : ViewToolbarMessage.Closed()),
				children: sheet?.children ?? null,
				...(sheet?.footer === undefined ? {} : { footer: sheet.footer }),
			}),
		)
	},
})
