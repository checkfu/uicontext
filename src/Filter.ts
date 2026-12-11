import { Component, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { Outcome } from "./domain/Outcome.ts"
import {
	Condition,
	emptyFilter,
	Filter,
	FilterGroup,
	FilterOperator,
	Item,
	Property,
	SavedView,
	sameView,
	Value,
	View,
	ViewInput,
	ViewLayout,
	ViewIcon,
	ViewMark,
	markOf,
	viewOf,
} from "./domain/Record.ts"
import { OptionTone } from "./domain/OptionTone.ts"
import { allows } from "./domain/Permission.ts"
import { GlyphView } from "./Glyph.ts"
import { Menu, type MenuEntry } from "./Menu.ts"
import { Popover, PopoverTrigger } from "./Popover.ts"
import { anchorName, withAttr } from "./Anchor.ts"
import { ViewMarkGlyph, ViewMarkPicker } from "./ViewMark.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, density, elevation, font, icon, leading, motion, space, stroke, tracking, weight, state } from "./tokens.stylex.ts"
import { viewPill } from "./ViewPill.ts"
import {
	choicesOf,
	kindGlyph,
	ratingMax,
	valueKind,
} from "./Property.ts"
import { allConditions, filterItems, incomplete, isEmptyFilter, matches, takesValue } from "./domain/RecordQuery.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { only } from "./Emit.ts"
import { Rating } from "./Rating.ts"
import { given, labels, localeOf, localeSource } from "./Locale.ts"
import { formatNumber } from "./domain/Format.ts"
import { iconPaths } from "./icons/paths.ts"
import { filterLabels } from "./locale/en/filter.ts"
import { viewMarkLabels } from "./locale/en/viewMark.ts"
import {
	activeViewOf,
	copyName,
	describeCondition,
	describeFilter,
	groupable,
	groupingLayouts,
	layoutGlyph,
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
	valueText,
	ViewToolbarEvents,
	ViewToolbarProps,
	withDisplay,
} from "./ViewToolbar.core.ts"
import { CompletedWindow, completedWindows } from "./domain/Completion.ts"
import { Switch } from "./Switch.ts"
import {
	arrangeChoices,
	choiceCondition,
	choiceCounts,
	countWith,
	datePresets,
	findChoices,
	pickedOf,
	presetOf,
	typedDate,
	withoutCondition,
} from "./FilterValues.core.ts"
import { localToday } from "./Calendar.core.ts"

/** The Display panel's names for which finished records show. */
const finishedLabel = {
	all: "filter.finishedAll",
	day: "filter.finishedDay",
	week: "filter.finishedWeek",
	month: "filter.finishedMonth",
	none: "filter.finishedNone",
} as const satisfies Record<CompletedWindow, string>

const { t } = labels(filterLabels)
const markLabels = labels(viewMarkLabels)

export {
	copyName,
	suggestViewName,
	describeCondition,
	describeFilter,
	groupable,
	layoutGlyph,
	newCondition,
	operatorLabel,
	operatorsFor,
	operatorsOf,
	sortable,
	toolbarUnsaved,
	toolbarView,
	ViewToolbarAction,
	ViewToolbarEvents,
	ViewToolbarProps,
} from "./ViewToolbar.core.ts"

/** "48 deals", or "12 of 48 deals" while a filter hides some: a count says what it counts, in the app's word. */
const formatCount = (from: object, count: { readonly shown: number; readonly total: number; readonly noun?: { readonly one: string; readonly other: string } | undefined }, filtered: boolean, locale?: string) => {
	const n = new Intl.NumberFormat(locale)
	const words = count.noun ?? { one: t(from, "filter.record"), other: t(from, "filter.records") }
	const noun = new Intl.PluralRules(locale).select(count.total) === "one" ? words.one : words.other
	return filtered ? `${n.format(count.shown)} of ${n.format(count.total)} ${noun}` : `${n.format(count.total)} ${noun}`
}

// View Toolbar: a filter bar and saved views. A filter is plain data (conditions on properties, all or
// any), so the app can send it to its query or use `filterItems` on the client. The bar shows each
// condition as a chip that opens its editor in a native popover; "Filter" adds one. Saved views
// sit above as buttons; a view whose filter was changed here offers Save, Save as new and Reset.
// Changing the filter is view state: `RequestedChangeFilter` carries the new one, nothing is saved until
// the person asks. A saved view keeps a whole View: pass the rest of it as `current`, and a save
// asks for `config`, that view with this filter.
//
// The View Toolbar, further down, is the whole bar over a record view: saved views as tabs, the
// layout, this bar's chips, sort, grouping and the fields shown.

// The schemas live in the domain (a saved view keeps a whole View); these names stay for code
// written against this module.
export { Condition, emptyFilter, Filter, FilterGroup, FilterOperator, SavedView }
// testing records against a filter lives in the domain, with no host
export { allConditions, filterItems, incomplete, isEmptyFilter, matches }

// --- operators and matching: in ViewToolbar.core.ts, with no host -----------------------------------

const sameFilter = (a: Filter, b: Filter) => JSON.stringify(a) === JSON.stringify(b)

/** The filter without one group; a filter left with no groups drops the key, so it reads as before. */
const withoutGroup = (filter: Filter, group: number): Filter => {
	const rest = (filter.groups ?? []).filter((_, i) => i !== group)
	const { groups: _groups, ...base } = filter
	return rest.length === 0 ? base : { ...base, groups: rest }
}

/** The open popover's name for a condition's editor: its index, or `g<group>:<index>` inside a group. */
const popoverOf = (group: number | undefined, index: number) => (group === undefined ? String(index) : `g${group}:${index}`)

/** The condition an open popover edits, from its name; undefined for the field pickers and Save. */
const conditionOf = (filter: Filter, popover: string): Condition | undefined => {
	const top = /^\d+$/u.test(popover) ? filter.conditions[Number(popover)] : undefined
	const inner = /^g(\d+):(\d+)$/u.exec(popover)
	return top ?? (inner === null ? undefined : filter.groups?.[Number(inner[1])]?.conditions[Number(inner[2])])
}

/** A value list longer than this has a find field. */
const FIND_FROM = 8

// --- the component ---------------------------------------------------------------------------------

export const FilterBarProps = /* @__PURE__ */ Schema.Struct({
	/** what the bar filters, for its accessible name: "Issues" */
	label: Schema.String,
	/** this bar's id for agents, unique on the page; `filter:<label>` by default */
	agentId: Schema.optional(Schema.String),
	/** the properties a person can filter on */
	properties: Schema.Array(Property),
	/** the conditions applied now; every change comes back as `RequestedChangeFilter` */
	filter: Filter,
	/** the rest of the view this filter belongs to (layout, sort, grouping); a saved view keeps all of it */
	current: Schema.optional(ViewInput),
	/** the saved views the bar lists to switch between */
	views: Schema.optional(Schema.Array(SavedView)),
	/** the active view's id */
	view: Schema.optional(Schema.NullOr(Schema.String)),
	/** whether the bar offers "Save as view"; true by default (the View Toolbar saves whole views itself) */
	saveAs: Schema.optional(Schema.Boolean),
	/** on a narrow bar, under 560px: the chips scroll in one line and Clear is left to the caller's menu, as the View Toolbar's */
	oneLine: Schema.optional(Schema.Boolean),
	/** why views can't be changed here: "Views are locked" */
	locked: Schema.optional(Schema.String),
	/** Pass null before saving, then return the outcome for each new view request. */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** how many items pass, of how many: "12 of 340" */
	count: Schema.optional(Schema.Struct({
		shown: Schema.Number,
		total: Schema.Number,
		/** what it counts, in the app's word: { one: "deal", other: "deals" }; records by default */
		noun: Schema.optional(Schema.Struct({ one: Schema.String, other: Schema.String })),
	})),
	/**
	 * the records the filter runs over: each choice in a value list shows how many of them hold it
	 * (under the rest of the filter), and choices none hold fold away
	 */
	items: Schema.optional(Schema.Array(Item)),
	/** today in the reader's time zone, an ISO day, for a date field's quick picks; the device's by default */
	today: Schema.optional(Schema.String),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
})
export type FilterBarProps = typeof FilterBarProps.Type

export const FilterBarModel = /* @__PURE__ */ Schema.Struct({
	/** the open popover: "add", "save", or a condition's index */
	open: Schema.NullOr(Schema.String),
	query: Schema.String,
	/** the choices picked when a value list opened: they lead it until it closes */
	pinned: Schema.optional(Schema.Array(Schema.String)),
	/** the open value list shows the choices no record holds */
	unfolded: Schema.optional(Schema.Boolean),
	name: Schema.String,
	saving: Schema.optional(Schema.NullOr(Schema.String)),
	saveError: Schema.optional(Schema.NullOr(Schema.String)),
	/** a per-instance prefix for save requests, re-seeded on restore; `seq` counts requests under it */
	nonce: Schema.String,
	seq: Schema.Number,
})
export type FilterBarModel = typeof FilterBarModel.Type

export const FilterBarMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledPopover: { popover: Schema.String, open: Schema.Boolean },
	UpdatedQuery: { query: Schema.String },
	/** the value list's choices with no records were shown, or folded again */
	ToggledEmptyChoices: { shown: Schema.Boolean },
	/** a condition on `key`, at the top or in the group at `group` */
	AddedCondition: {
		key: Schema.String,
		op: Schema.optional(FilterOperator),
		value: Schema.optional(Value),
		group: Schema.optional(Schema.Number),
	},
	ChangedOperator: { index: Schema.Number, op: FilterOperator, group: Schema.optional(Schema.Number) },
	/** a date field's quick pick, or a whole condition found by name: its operator and value at once */
	PickedCondition: { index: Schema.Number, op: FilterOperator, value: Value, group: Schema.optional(Schema.Number) },
	/** Enter in a date field's words: "10 days ago", "last month", "Mar 3" */
	SubmittedDateText: { index: Schema.Number, today: Schema.String, group: Schema.optional(Schema.Number) },
	/** a choice found by name in the field picker: "Labels › Bug" */
	AddedChoice: { key: Schema.String, choice: Schema.String, group: Schema.optional(Schema.Number) },
	ChangedValue: { index: Schema.Number, value: Value, group: Schema.optional(Schema.Number) },
	ToggledChoice: { index: Schema.Number, choice: Schema.String, on: Schema.Boolean, group: Schema.optional(Schema.Number) },
	RemovedCondition: { index: Schema.Number, group: Schema.optional(Schema.Number) },
	ChangedMatch: { match: Schema.Literals(["all", "any"]), group: Schema.optional(Schema.Number) },
	/** a new, empty group, whose picker opens next */
	AddedGroup: {},
	RemovedGroup: { group: Schema.Number },
	UpdatedFilter: { filter: Filter },
	ClearedFilter: {},
	ClickedView: { view: Schema.String },
	ClickedSaveView: {},
	UpdatedViewName: { name: Schema.String },
	SubmittedNewView: { label: Schema.optional(Schema.String) },
	SettledNewView: { outcome: Outcome },
	ClickedResetView: {},
	ClickedDeleteView: { view: Schema.String },
})
export type FilterBarMessage = typeof FilterBarMessage.Type

export const FilterBarEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person changed the filter here; keep it as view state and pass it back as `filter` */
	RequestedChangeFilter: { filter: Filter },
	/** show this saved view; pass its id back as `view` */
	RequestedSelectView: { view: Schema.String },
	/** save `config` (the current view with this filter) to the view (null: a new view named `label`) */
	RequestedSaveView: {
		view: Schema.NullOr(Schema.String),
		label: Schema.String,
		config: View,
		/** Present for a new view when the app supplies `outcome`. */
		request: Schema.optional(Schema.String),
	},
	/** delete this saved view */
	RequestedDeleteView: { view: Schema.String },
})
export type FilterBarEvents = typeof FilterBarEvents.Type

const propertyIn = (props: FilterBarProps, key: string) => props.properties.find((p) => p.key === key)

const activeOf = (props: FilterBarProps) => (props.views ?? []).find((v) => v.id === props.view)

/** The whole view a save keeps: `current` (or the active view) with this filter. */
const configOf = (props: FilterBarProps, filter: Filter): View =>
	viewOf({ ...(props.current ?? activeOf(props)?.view ?? {}), filter }, activeOf(props)?.view.layout)

/** Whether the bar differs from the active saved view: its filter, or with `current` the whole view. */
const unsavedOf = (props: FilterBarProps): boolean => {
	const active = activeOf(props)
	if (active === undefined) return false
	return props.current === undefined
		? !sameFilter(active.view.filter, props.filter)
		: !sameView(active.view, { ...props.current, filter: props.filter })
}

const checkFilterOn = (properties: ReadonlyArray<Property>, filter: Filter): string | undefined => {
	for (const c of allConditions(filter)) {
		const property = properties.find((p) => p.key === c.key)
		if (property === undefined) return `There's no property ${c.key} to filter on.`
		if (!operatorsFor(property).includes(c.op)) {
			return `${property.label} takes ${operatorsFor(property).join(", ")}, not ${c.op}.`
		}
	}
	return undefined
}

const FilterAgent = Agent.contract({
	component: "FilterBar",
	message: FilterBarMessage,
	id: (props: FilterBarProps) => props.agentId ?? `filter:${props.label}`,
	label: (_model: FilterBarModel, props) => `Filter ${props.label}`,
	snapshot: {
		schema: Schema.Struct({
			filter: Filter,
			described: Schema.Array(Schema.String),
			view: Schema.NullOr(Schema.String),
			views: Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String, shared: Schema.Boolean })),
			unsaved: Schema.Boolean,
			fields: Schema.Array(
				Schema.Struct({
					key: Schema.String,
					label: Schema.String,
					kind: Schema.String,
					ops: Schema.Array(Schema.String),
				}),
			),
			count: Schema.NullOr(Schema.Struct({ shown: Schema.Number, total: Schema.Number })),
			locked: Schema.NullOr(Schema.String),
		}),
		from: (_model, props) => {
			return {
				filter: props.filter,
				described: describeFilter(props.properties, props.filter, props.locale),
				view: props.view ?? null,
				views: (props.views ?? []).map((v) => ({ id: v.id, label: v.label, shared: v.shared === true })),
				unsaved: unsavedOf(props),
				fields: props.properties.map((p) => ({ key: p.key, label: p.label, kind: p.kind, ops: [...operatorsFor(p)] })),
				count: props.count ?? null,
				locked: props.locked ?? null,
			}
		},
	},
	actions: {
		UpdatedFilter: {
			description:
				"Replace the whole filter. Each condition is { key, op, value }: op from the field's ops; value an option value list for choices, text, a number, an ISO date, true/false",
			check: (_model, props, message: { readonly filter: Filter }) => checkFilterOn(props.properties, message.filter),
			settled: (_model, props, message: { readonly filter: Filter }) => sameFilter(props.filter, message.filter),
		},
		AddedCondition: {
			description: "Add one condition: key, and optionally op, value, and group (a group's index, to add inside it)",
			check: (_model, props, message: { readonly key: string; readonly op?: FilterOperator }) => {
				const property = propertyIn(props, message.key)
				if (property === undefined) return `There's no property ${message.key} to filter on.`
				return message.op === undefined || operatorsFor(property).includes(message.op)
					? undefined
					: `${property.label} takes ${operatorsFor(property).join(", ")}.`
			},
		},
		RemovedCondition: {
			description: "Remove the condition at this index (in the group at group, when given)",
			enabled: (_model, props) => !isEmptyFilter(props.filter),
		},
		AddedGroup: {
			description: "Add an empty group: its conditions count as one, joined by its own match (any by default)",
		},
		RemovedGroup: {
			description: "Remove the group at this index, with its conditions",
			enabled: (_model, props) => (props.filter.groups ?? []).length > 0,
		},
		ClearedFilter: {
			description: "Remove every condition and group",
			enabled: (_model, props) => !isEmptyFilter(props.filter),
		},
		ClickedView: {
			description: "Switch to a saved view by id",
			enabled: (_model, props) => (props.views ?? []).length > 0,
			check: (_model, props, message: { readonly view: string }) =>
				(props.views ?? []).some((v) => v.id === message.view) ? undefined : `There's no view ${message.view}.`,
		},
		ClickedSaveView: {
			description: "Save the current filter to the active view (shared views change for everyone)",
			enabled: (_model, props) => props.locked === undefined && (props.views ?? []).some((v) => v.id === props.view),
			consequential: (_model, props) => (props.views ?? []).some((v) => v.id === props.view && v.shared === true),
			targetOf: (_model, props) => ({ view: props.view ?? null }),
		},
		SubmittedNewView: {
			description: "Save the current filter as a new view named label",
			enabled: (model, props) => props.locked === undefined && model.saving == null,
		},
		ClickedDeleteView: {
			description: "Delete a saved view",
			consequential: true,
			enabled: (_model, props) => props.locked === undefined && (props.views ?? []).length > 0,
			targetOf: (_model, _props, message: { readonly view: string }) => ({ view: message.view }),
		},
	},
})

const barFade = stylex.keyframes({ from: { maskPosition: "-24px 0" }, to: { maskPosition: "0 0" } })

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.sm, color: color.fg, fontSize: font.sm },
	views: { display: "flex", alignItems: "center", gap: space.xxs, flexWrap: "wrap" },
	shared: { color: color.faint, fontSize: font.xs },
	dirty: { width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.info },
	bar: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", minHeight: 32 },
	// one line on a narrow bar: the chips scroll, and the end fades while more lie past it
	barOneLine: {
		flexWrap: { default: "wrap", "@container (max-width: 559px)": "nowrap" },
		overflowX: { default: "visible", "@container (max-width: 559px)": "auto" },
		overscrollBehaviorX: "contain",
		scrollbarWidth: "none",
		maskImage: { default: null, "@container (max-width: 559px)": "linear-gradient(to right, black calc(100% - 24px), transparent)" },
		maskSize: "calc(100% + 24px) 100%",
		maskRepeat: "no-repeat",
		animationName: { default: null, "@container (max-width: 559px)": barFade },
		animationTimingFunction: "linear",
		animationFillMode: "both",
		animationTimeline: "scroll(self inline)",
		// room for the focus ring inside the scroller
		padding: { default: 0, "@container (max-width: 559px)": space.xxs },
		margin: { default: 0, "@container (max-width: 559px)": `calc(-1 * ${space.xxs})` },
	},
	unshrunk: { flexShrink: 0 },
	// on a narrow bar Filter leads, so it stays in sight while the chips scroll
	leads: { flexShrink: 0, order: { default: null, "@container (max-width: 559px)": -1 } },
	wideOnly: { display: { default: null, "@container (max-width: 559px)": "none" } },
	chip: {
		display: "inline-flex",
		alignItems: "center",
		// on a touch screen its parts are 44px inside the border
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": `calc(${density.control} + 2px)` },
		boxSizing: "border-box",
		overflow: "hidden",
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.control,
	},
	chipIncomplete: { borderStyle: "dashed", borderColor: color.lineStrong, boxShadow: "none" },
	chipButton: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: "100%",
		paddingInline: space.sm,
		borderWidth: 0,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	chipKey: { color: color.muted },
	chipOp: { color: color.faint },
	chipRemove: {
		width: { default: 26, "@media (pointer: coarse)": density.control },
		height: "100%",
		padding: 0,
		borderWidth: 0,
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	count: { marginInlineStart: "auto", color: color.faint, fontVariantNumeric: "tabular-nums" },
	panel: { display: "flex", flexDirection: "column", gap: space.md, padding: space.md, minWidth: 240 },
	panelTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, letterSpacing: tracking.title },
	field: {
		boxSizing: "border-box",
		width: "100%",
		height: density.control,
		paddingInline: space.md,
		borderRadius: corner.control,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-visible": color.focusRing },
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: 0,
		transitionProperty: "border-color",
		transitionDuration: motion.fast,
	},
	choices: { display: "flex", flexDirection: "column", maxHeight: 240, overflowY: "auto", overscrollBehavior: "contain" },
	choice: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minHeight: density.menuRow,
		paddingInline: space.sm,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color",
		transitionDuration: { default: motion.base, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "0s" } },
		cursor: "pointer",
	},
	check: { margin: 0, flexShrink: 0, accentColor: color.accent },
	values: { display: "flex", flexDirection: "column", gap: space.xs },
	choiceLabel: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	choiceCount: { flexShrink: 0, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	preset: { width: "100%", borderWidth: 0, color: color.fg, fontFamily: "inherit", fontSize: font.sm, textAlign: "start", outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})` },
	tick: { flexShrink: 0, width: font.base, color: color.fg, fontSize: font.xs, textAlign: "center" },
	tickOff: { visibility: "hidden" },
	crumb: { display: "inline-flex", alignItems: "center", gap: space.xs, color: color.muted },
	crumbSep: { color: color.faint },
	rule: { width: "100%", marginBlock: space.xs, marginInline: 0, borderWidth: 0, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	fold: {
		alignSelf: "flex-start",
		height: density.control,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		transitionProperty: "background-color",
		transitionDuration: { default: motion.base, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "0s" } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	property: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		width: "100%",
		// a row in a scrolling list keeps its height rather than shrinking to fit
		flexShrink: 0,
		blockSize: density.menuRow,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":focus-visible": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	row: { display: "flex", alignItems: "center", gap: space.sm, justifyContent: "flex-end" },
	saveView: { display: "contents" },
	saveError: { margin: 0, color: color.danger, fontSize: font.sm },
	note: { color: color.faint, fontSize: font.xs },
	stars: { display: "flex", alignItems: "center", gap: space.sm },
	starCount: { width: 64, marginInlineStart: "auto" },
	match: {
		boxSizing: "border-box",
		height: { default: 28, "@media (pointer: coarse)": density.control },
		paddingInlineStart: space.sm,
		paddingInlineEnd: space.xs,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		backgroundColor: color.panel,
		color: color.muted,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	kindGlyph: { width: 18, flexShrink: 0, color: color.faint, fontSize: font.xs, textAlign: "center" },
	addGroup: {
		marginTop: space.xs,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		borderRadius: 0,
		color: color.muted,
	},
	// a group sits in a quiet tray, so its chips read as one condition beside the others
	group: {
		display: "inline-flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.xs,
		minHeight: 32,
		boxSizing: "border-box",
		paddingInline: space.xs,
		paddingBlock: space.xxs,
		borderRadius: `calc(${corner.control} + 4px)`,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
		backgroundColor: color.raised,
	},
	groupButton: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		minWidth: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
})

export const FilterBar = /* @__PURE__ */ Html.component({
	name: "FilterBar",
	props: FilterBarProps,
	model: FilterBarModel,
	message: FilterBarMessage,
	events: FilterBarEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, open: null, saving: null, nonce: makeRequestNonce(), seq: 0 }),
}).make({
	init: () => ({ open: null, query: "", name: "", nonce: makeRequestNonce(), seq: 0 }),
	subscriptions: ($) => {
		const outcome = $.props.outcome
		return [
			FilterAgent($),
			outcome != null &&
				outcome._tag !== "Pending" &&
				outcome.request === $.model.saving &&
				Subscription.make("save-view-outcome", outcome.request, () =>
					Stream.make(FilterBarMessage.SettledNewView({ outcome })),
				),
		]
	},
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const { filter } = props
		const change = (next: Filter) =>
			sameFilter(next, filter) ? $.model : $.emit(FilterBarEvents.RequestedChangeFilter({ filter: next }))
		const groups = filter.groups ?? []
		/** the filter with the conditions of the top level (no group) or of one group changed */
		const withConditions = (group: number | undefined, f: (cs: ReadonlyArray<Condition>) => ReadonlyArray<Condition>): Filter =>
			group === undefined
				? { ...filter, conditions: f(filter.conditions) }
				: { ...filter, groups: groups.map((g, i) => (i === group ? { ...g, conditions: f(g.conditions) } : g)) }
		const at = (index: number, group: number | undefined, f: (c: Condition) => Condition) =>
			change(withConditions(group, (cs) => cs.map((c, i) => (i === index ? f(c) : c))))
		const active = activeOf(props)

		return FilterBarMessage.match(message, {
			ToggledPopover: ({ popover, open }) =>
				open
					? $.evolve({ open: popover, query: "", pinned: pickedOf(conditionOf(filter, popover)), unfolded: false })
					: model.open === popover
						? $.evolve({ open: null })
						: $.model,
			UpdatedQuery: ({ query }) => $.evolve({ query }),
			ToggledEmptyChoices: ({ shown }) => $.evolve({ unfolded: shown }),
			AddedCondition: ({ key, op, value, group }) => {
				const property = propertyIn(props, key)
				if (property === undefined || (group !== undefined && groups[group] === undefined)) return $.model
				const base = newCondition(property)
				const condition = {
					key,
					op: op !== undefined && operatorsFor(property).includes(op) ? op : base.op,
					value: value ?? base.value,
				}
				const count = group === undefined ? filter.conditions.length : groups[group]!.conditions.length
				// the new chip opens, so its value is the next thing to set
				return $.evolve({ open: popoverOf(group, count), query: "", pinned: pickedOf(condition), unfolded: false }).emit(
					FilterBarEvents.RequestedChangeFilter({ filter: withConditions(group, (cs) => [...cs, condition]) }),
				)
			},
			ChangedOperator: ({ index, op, group }) => at(index, group, (c) => ({ ...c, op })),
			PickedCondition: ({ index, op, value, group }) => at(index, group, (c) => ({ ...c, op, value })),
			SubmittedDateText: ({ index, today, group }) => {
				const condition = group === undefined ? filter.conditions[index] : groups[group]?.conditions[index]
				const typed = condition === undefined ? null : typedDate(model.query, condition.op, { today, locale: props.locale })
				return typed === null ? $.model : $.evolve({ query: "" }).emit(
					FilterBarEvents.RequestedChangeFilter({ filter: withConditions(group, (cs) => cs.map((c, i) => (i === index ? { ...c, ...typed } : c))) }),
				)
			},
			AddedChoice: ({ key, choice, group }) => {
				const property = propertyIn(props, key)
				const option = property?.options?.find((o) => o.value === choice)
				if (property === undefined || option === undefined || (group !== undefined && groups[group] === undefined)) return $.model
				// the found choice is the whole condition, so the picker closes
				return $.evolve({ open: null, query: "" }).emit(
					FilterBarEvents.RequestedChangeFilter({ filter: withConditions(group, (cs) => [...cs, choiceCondition({ property, option })]) }),
				)
			},
			ChangedValue: ({ index, value, group }) => at(index, group, (c) => ({ ...c, value })),
			ToggledChoice: ({ index, choice, on, group }) =>
				at(index, group, (c) => {
					const list = Array.isArray(c.value) ? c.value : []
					return { ...c, value: on ? [...list.filter((v) => v !== choice), choice] : list.filter((v) => v !== choice) }
				}),
			RemovedCondition: ({ index, group }) => {
				const next = withConditions(group, (cs) => cs.filter((_, i) => i !== index))
				// a group left with nothing in it goes too
				return change(
					group === undefined || (next.groups?.[group]?.conditions.length ?? 0) > 0
						? next
						: withoutGroup(next, group),
				)
			},
			ChangedMatch: ({ match, group }) =>
				group === undefined
					? change({ ...filter, match })
					: change({ ...filter, groups: groups.map((g, i) => (i === group ? { ...g, match } : g)) }),
			AddedGroup: () =>
				$.evolve({ open: `gadd${groups.length}`, query: "" }).emit(
					FilterBarEvents.RequestedChangeFilter({ filter: { ...filter, groups: [...groups, { conditions: [], match: "any" }] } }),
				),
			RemovedGroup: ({ group }) => (groups[group] === undefined ? $.model : change(withoutGroup(filter, group))),
			UpdatedFilter: ({ filter: next }) => (checkFilterOn(props.properties, next) === undefined ? change(next) : $.model),
			ClearedFilter: () => change({ conditions: [], match: filter.match }),
			ClickedView: ({ view }) =>
				view === props.view || !(props.views ?? []).some((v) => v.id === view)
					? $.model
					: $.emit(FilterBarEvents.RequestedSelectView({ view })),
			ClickedSaveView: () =>
				active === undefined || props.locked !== undefined
					? $.model
					: $.emit(
							FilterBarEvents.RequestedSaveView({ view: active.id, label: active.label, config: configOf(props, filter) }),
						),
			UpdatedViewName: ({ name }) => (model.saving != null ? $.model : $.evolve({ name, saveError: null })),
			SubmittedNewView: ({ label }) => {
				const name = (label ?? model.name).trim()
				if (name === "" || props.locked !== undefined || model.saving != null) return $.model
				if (props.outcome === undefined) {
					return $.evolve({ open: null, name: "" }).emit(
						FilterBarEvents.RequestedSaveView({ view: null, label: name, config: configOf(props, filter) }),
					)
				}
				const request = `${model.nonce}.${model.seq}`
				return $.evolve({ name: label ?? model.name, saving: request, saveError: null, seq: model.seq + 1 }).emit(
					FilterBarEvents.RequestedSaveView({ view: null, label: name, config: configOf(props, filter), request }),
				)
			},
			SettledNewView: ({ outcome }) =>
				outcome.request !== model.saving || outcome._tag === "Pending"
					? $.model
					: outcome._tag === "Accepted"
						? $.evolve({ open: model.open === "save" ? null : model.open, name: "", saving: null, saveError: null })
						: $.evolve({ saving: null, saveError: outcome.reason }),
			ClickedResetView: () => (active === undefined ? $.model : change(active.view.filter)),
			ClickedDeleteView: ({ view }) =>
				props.locked !== undefined || !(props.views ?? []).some((v) => v.id === view)
					? $.model
					: $.emit(FilterBarEvents.RequestedDeleteView({ view })),
		})
	},
	view: (h, model) => {
		const props = h.props
		const { filter } = props
		const active = activeOf(props)
		const unsaved = unsavedOf(props)
		const addId = h.id("add")
		const saveId = h.id("save")
		const saving = model.saving != null
		const query = model.query.trim().toLowerCase()
		const addable = props.properties.filter((p) => query === "" || p.label.toLowerCase().includes(query))
		// typing finds values too: "bug" offers Labels › Bug, and the title holding the words
		const found = findChoices(props.properties, query)
		const titleSearch = props.properties.some((p) => p.key === TITLE_FIELD.key)

		const today = props.today ?? localToday()
		/** a date field's quick picks, each with how many records it keeps, then a day or words to type */
		const dateEditor = (index: number, property: Property, condition: Condition, group: number | undefined) => {
			const inGroup = group === undefined ? {} : { group }
			const presets = datePresets(today)
			const picked = presetOf(presets, condition)
			const others = withoutCondition(filter, { index, group })
			const number = new Intl.NumberFormat(localeOf(h, props.locale))
			return h.div.attrs(sx(styles.values)).children(
				h.div.attrs({ role: "group", "aria-label": t(h, "filter.quickPicks"), ...sx(styles.choices) }).children(
					...presets.map((preset) =>
						h.button
							.key(preset.id)
							.attrs({ type: "button", "aria-pressed": `${picked?.id === preset.id}`, ...sx(styles.choice, styles.preset) })
							.on("click", FilterBarMessage.PickedCondition({ index, op: preset.op, value: preset.value, ...inGroup }))
							.children(
								h.span.attrs(sx(styles.choiceLabel)).children(t(h, `filter.preset.${preset.id}`)),
								props.items !== undefined &&
									h.span
										.attrs(sx(styles.choiceCount))
										.children(number.format(countWith(props.items, others, props.properties, { key: property.key, op: preset.op, value: preset.value }))),
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.tick, picked?.id !== preset.id && styles.tickOff) }).children("✓"),
							),
					),
				),
				takesValue(condition.op) &&
					h.input
						.attrs({ type: "date", "aria-label": t(h, "filter.labelValue", { label: property.label }), ...sx(styles.field) })
						.value(typeof condition.value === "string" ? condition.value.slice(0, 10) : "")
						.on("input", ({ value }) => FilterBarMessage.ChangedValue({ index, value: value === "" ? null : value, ...inGroup })),
				h.input
					.attrs({ type: "text", placeholder: t(h, "filter.typeADate"), "aria-label": t(h, "filter.typeADateFor", { label: property.label }), enterkeyhint: "done", ...sx(styles.field) })
					.value(model.query)
					.on("input", ({ value }) => FilterBarMessage.UpdatedQuery({ query: value }))
					.on("keydown", ({ key, composing }) => (key === "Enter" && !composing ? FilterBarMessage.SubmittedDateText({ index, today, ...inGroup }) : undefined)),
			)
		}

		const valueEditor = (index: number, property: Property, condition: Condition, group: number | undefined) => {
			if (valueKind(property) === "date") return dateEditor(index, property, condition, group)
			if (!takesValue(condition.op)) return null
			const inGroup = group === undefined ? {} : { group }
			// a rollup or formula takes a value of its result kind
			switch (valueKind(property)) {
				case "select":
				case "person":
				case "multiSelect":
				case "relation": {
					const chosen = Array.isArray(condition.value) ? condition.value : []
					const options = property.options ?? []
					const counts =
						props.items === undefined
							? undefined
							: choiceCounts(props.items, property, withoutCondition(filter, { index, group }), props.properties)
					const list = arrangeChoices(options, model.pinned ?? [], counts, options.length >= FIND_FROM ? model.query : "")
					const number = new Intl.NumberFormat(localeOf(h, props.locale))
					const choice = (o: (typeof options)[number]) =>
						h.label
							.key(o.value)
							.attrs(sx(styles.choice))
							.children(
								h.input
									.attrs({ type: "checkbox", ...sx(styles.check) })
									.checked(chosen.includes(o.value))
									.on("change", ({ checked }) =>
										FilterBarMessage.ToggledChoice({ index, choice: o.value, on: checked, ...inGroup }),
									),
								o.glyph !== undefined && GlyphView(h, o.glyph),
								h.span.attrs(sx(styles.choiceLabel)).children(o.label),
								counts !== undefined && h.span.attrs(sx(styles.choiceCount)).children(number.format(counts.get(o.value) ?? 0)),
							)
					const shown = [...list.pinned, ...list.matching]
					return h.div.attrs(sx(styles.values)).children(
						options.length >= FIND_FROM &&
							h.input
								.attrs({
									type: "search",
									placeholder: t(h, "filter.findAValue"),
									"aria-label": t(h, "filter.findAValue"),
									...sx(styles.field),
								})
								.value(model.query)
								.on("input", ({ value }) => FilterBarMessage.UpdatedQuery({ query: value })),
						h.div.attrs({ role: "group", "aria-label": property.label, ...sx(styles.choices) }).children(
							...list.pinned.map(choice),
							list.pinned.length > 0 && list.matching.length > 0 && h.hr.key("pinned-rule").attrs(sx(styles.rule)),
							...list.matching.map(choice),
							...(model.unfolded === true ? list.empty.map(choice) : []),
							shown.length === 0 && list.empty.length === 0 && h.span.attrs(sx(styles.note)).children(t(h, "filter.noMatches")),
						),
						list.empty.length > 0 &&
							h.button
								.attrs({ type: "button", "aria-expanded": `${model.unfolded === true}`, ...sx(styles.fold) })
								.on("click", FilterBarMessage.ToggledEmptyChoices({ shown: model.unfolded !== true }))
								.children(
									model.unfolded === true
										? t(h, "filter.hideEmpty")
										: t(h, "filter.showEmpty", { n: number.format(list.empty.length) }),
								),
					)
				}
				case "checkbox":
					return h.select
						.attrs({ "aria-label": t(h, "filter.labelValue", { label: property.label }), ...sx(styles.field) })
						.value(condition.value === true ? "true" : "false")
						.on("change", ({ value }) => FilterBarMessage.ChangedValue({ index, value: value === "true", ...inGroup }))
						.children(
							h.option.attrs({ value: "true" }).children(t(h, "filter.checked")),
							h.option.attrs({ value: "false" }).children(t(h, "filter.unchecked")),
						)
				case "rating": {
					const picked = typeof condition.value === "number" ? condition.value : 0
					return h.div.attrs(sx(styles.stars)).children(
						// real radios: one Tab stop, and the arrow keys move and choose
						Rating(h, {
							name: h.id("stars", `${group ?? ""}-${index}`),
							label: t(h, "filter.labelStars", { label: property.label }),
							max: ratingMax(property),
							value: picked === 0 ? null : picked,
							onChange: (n) => FilterBarMessage.ChangedValue({ index, value: n ?? 0, ...inGroup }),
						}),
						h.input
							.attrs({
								type: "number",
								min: "0",
								max: String(ratingMax(property)),
								step: "1",
								"aria-label": t(h, "filter.labelValue", { label: property.label }),
								...sx(styles.field, styles.starCount),
							})
							.value(picked === 0 && condition.value === null ? "" : String(picked))
							.on("input", ({ value }) => {
								const n = Number(value)
								return FilterBarMessage.ChangedValue({
									index,
									value: value.trim() === "" || !Number.isFinite(n) ? null : Math.round(n),
									...inGroup,
								})
							}),
					)
				}
				case "number":
					return h.input
						.attrs({
							type: "text",
							inputmode: "decimal",
							"aria-label": t(h, "filter.labelValue", { label: property.label }),
							placeholder: t(h, "filter.value"),
							...sx(styles.field),
						})
						.value(typeof condition.value === "number" ? String(condition.value) : "")
						.on("input", ({ value }) => {
							const n = Number(value)
							return FilterBarMessage.ChangedValue({
								index,
								value: value.trim() === "" || !Number.isFinite(n) ? null : n,
								...inGroup,
							})
						})
				default:
					// text, URL, email, phone, and a file's name for attachments
					return h.input
						.attrs({
							type: property.kind === "email" ? "email" : property.kind === "phone" ? "tel" : "text",
							"aria-label": t(h, "filter.labelValue", { label: property.label }),
							placeholder: property.kind === "attachment" ? t(h, "filter.fileName") : t(h, "filter.value"),
							...sx(styles.field),
						})
						.value(typeof condition.value === "string" ? condition.value : "")
						.on("input", ({ value }) => FilterBarMessage.ChangedValue({ index, value: value === "" ? null : value, ...inGroup }))
			}
		}

		const chip = (condition: Condition, index: number, group?: number) => {
			const property = propertyIn(props, condition.key)
			if (property === undefined) return null
			const popover = popoverOf(group, index)
			const id = h.id("condition", popover)
			const inGroup = group === undefined ? {} : { group }
			const value = takesValue(condition.op) ? valueText(property, condition.value, localeOf(h, props.locale)) : ""
			return h.span
				.key(popover)
				.attrs(sx(styles.chip, incomplete(condition) && styles.chipIncomplete, props.oneLine === true && styles.unshrunk))
				.children(
					PopoverTrigger(h, { target: id, style: styles.chipButton })
						.attrs({ "aria-label": t(h, "filter.describeconditionEditFilter", { describeCondition: describeCondition(property, condition, localeOf(h, props.locale)) }) })
						.children(
							// word breaks between key, operator and value; the inline flex drops them
							h.span.attrs(sx(styles.chipKey)).children(property.label),
							" ",
							h.span.attrs(sx(styles.chipOp)).children(operatorLabel(property, condition.op, condition.value)),
							value !== "" && " ",
							value !== "" && h.span.children(value),
						),
					h.button
						.attrs({ type: "button", "aria-label": t(h, "filter.removeFilterLabel", { label: property.label }), ...sx(styles.chipRemove) })
						.on("click", FilterBarMessage.RemovedCondition({ index, ...inGroup }))
						.children("×"),
					Popover(h, {
						id,
						open: model.open === popover,
						onOpenChange: (open) => FilterBarMessage.ToggledPopover({ popover, open }),
						label: t(h, "filter.labelFilter", { label: property.label }),
						children: [
							h.div.attrs(sx(styles.panel)).children(
								h.p.attrs(sx(styles.panelTitle)).children(property.label),
								operatorsOf(property, condition).length > 1 &&
									h.select
										.attrs({ "aria-label": t(h, "filter.operator"), ...sx(styles.field) })
										.value(condition.op)
										.on("change", ({ value }) =>
											FilterBarMessage.ChangedOperator({ index, op: value as FilterOperator, ...inGroup }),
										)
										.children(
											...operatorsOf(property, condition).map((op) =>
												h.option.attrs({ value: op }).children(operatorLabel(property, op, condition.value)),
											),
										),
								valueEditor(index, property, condition, group),
								h.div.attrs(sx(styles.row)).children(
									h.button
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", tone: "danger" })) })
										.on("click", FilterBarMessage.RemovedCondition({ index, ...inGroup }))
										.children(t(h, "filter.remove")),
								),
							),
						],
					}),
				)
		}

		const groups = filter.groups ?? []
		/** what the top level joins: its conditions and its groups */
		const parts = filter.conditions.length + groups.length

		const matchSelect = (match: Filter["match"], group: number | undefined) =>
			h.select
				.attrs({
					"aria-label": group === undefined ? t(h, "filter.match") : t(h, "filter.groupGroupMatch", { group: group + 1 }),
					...sx(styles.match),
				})
				.value(match)
				.on("change", ({ value }) =>
					FilterBarMessage.ChangedMatch({ match: value === "any" ? "any" : "all", ...(group === undefined ? {} : { group }) }),
				)
				.children(
					h.option.attrs({ value: "all" }).children(group === undefined ? t(h, "filter.matchAll") : t(h, "filter.allOf")),
					h.option.attrs({ value: "any" }).children(group === undefined ? t(h, "filter.matchAny") : t(h, "filter.anyOf")),
				)

		/** what Enter in the field search adds: the first field listed, else the first found value, else a title search */
		const firstPick = (group: number | undefined) => {
			const inGroup = group === undefined ? {} : { group }
			const field = addable[0]
			if (field !== undefined) return FilterBarMessage.AddedCondition({ key: field.key, ...inGroup })
			const value = found[0]
			if (value !== undefined) return FilterBarMessage.AddedChoice({ key: value.property.key, choice: value.option.value, ...inGroup })
			return query !== "" && titleSearch ? FilterBarMessage.AddedCondition({ key: TITLE_FIELD.key, op: "contains", value: model.query.trim(), ...inGroup }) : undefined
		}

		/** the list of fields to filter on: a new condition at the top, or in a group */
		const propertyPicker = (group: number | undefined) =>
			h.div.attrs(sx(styles.panel)).children(
				h.input
					.attrs({
						type: "search",
						placeholder: t(h, "filter.filterBy"),
						"aria-label": t(h, "filter.findAField"),
						enterkeyhint: "done",
						// the menu opens with its search field ready to type in
						autofocus: "",
						...sx(styles.field),
					})
					.value(model.query)
					.on("input", ({ value }) => FilterBarMessage.UpdatedQuery({ query: value }))
					// Enter takes the first match: a field, then a found value, then "Title contains"
					.on("keydown", ({ key, composing }) => (key === "Enter" && !composing ? firstPick(group) : undefined)),
				h.div.attrs(sx(styles.choices)).children(
					...addable.map((p) =>
						h.button
							.key(p.key)
							.attrs({ type: "button", ...sx(styles.property) })
							.on("click", FilterBarMessage.AddedCondition({ key: p.key, ...(group === undefined ? {} : { group }) }))
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.kindGlyph) }).children(kindGlyph[p.kind]),
								p.label,
							),
					),
					...found.map((f) =>
						h.button
							.key(`found:${f.property.key}:${f.option.value}`)
							.attrs({ type: "button", ...sx(styles.property) })
							.on("click", FilterBarMessage.AddedChoice({ key: f.property.key, choice: f.option.value, ...(group === undefined ? {} : { group }) }))
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.kindGlyph) }).children(kindGlyph[f.property.kind]),
								h.span.attrs(sx(styles.crumb)).children(f.property.label, h.span.attrs({ "aria-hidden": "true", ...sx(styles.crumbSep) }).children("›")),
								f.option.glyph !== undefined && GlyphView(h, f.option.glyph),
								f.option.label,
							),
					),
					query !== "" &&
						titleSearch &&
						h.button
							.key("title-contains")
							.attrs({ type: "button", ...sx(styles.property) })
							.on("click", FilterBarMessage.AddedCondition({ key: TITLE_FIELD.key, op: "contains", value: model.query.trim(), ...(group === undefined ? {} : { group }) }))
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.kindGlyph) }).children(kindGlyph.text),
								t(h, "filter.titleContains", { text: model.query.trim() }),
							),
					addable.length === 0 && found.length === 0 && !titleSearch && h.span.attrs(sx(styles.note)).children(t(h, "filter.noMatches")),
				),
				group === undefined &&
					h.button
						.attrs({ type: "button", ...sx(styles.property, styles.addGroup) })
						.on("click", FilterBarMessage.AddedGroup())
						.children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.kindGlyph) }).children("( )"),
							t(h, "filter.addAGroup"),
						),
			)

		/** a group: its own any/all, its chips, a picker to add to it, and a button to remove it */
		const groupBox = (group: FilterGroup, g: number) => {
			const pickerId = h.id("group-add", String(g))
			const popover = `gadd${g}`
			return h.span
				.key(`group-${g}`)
				.attrs({ role: "group", "aria-label": t(h, "filter.filterGroupG", { g: g + 1 }), ...sx(styles.group) })
				.children(
					group.conditions.length > 1 && matchSelect(group.match, g),
					...group.conditions.map((condition, index) => chip(condition, index, g)),
					PopoverTrigger(h, { target: pickerId, style: styles.groupButton })
						.attrs({ "aria-label": t(h, "filter.addAFilterTo", { g: g + 1 }) })
						.children(group.conditions.length === 0 ? t(h, "filter.addAFilter") : "+"),
					Popover(h, {
						id: pickerId,
						open: model.open === popover,
						onOpenChange: (open) => FilterBarMessage.ToggledPopover({ popover, open }),
						label: t(h, "filter.addAFilterTo", { g: g + 1 }),
						children: [propertyPicker(g)],
					}),
					h.button
						.attrs({ type: "button", "aria-label": t(h, "filter.removeFilterGroupG", { g: g + 1 }), ...sx(styles.groupButton) })
						.on("click", FilterBarMessage.RemovedGroup({ group: g }))
						.children("×"),
				)
		}

		return h.div.attrs({ role: "search", "aria-label": t(h, "filter.filterLabel", { label: props.label }), ...sx(styles.root) }).children(
			(props.views ?? []).length > 0 &&
				h.nav.attrs({ "aria-label": t(h, "filter.labelViews", { label: props.label }), ...sx(styles.views) }).children(
					...(props.views ?? []).map((v) =>
						h.button
							.key(v.id)
							.attrs({
								type: "button",
								"aria-current": v.id === props.view ? "true" : undefined,
								...sx(viewPill.pill, v.id === props.view && viewPill.current),
							})
							.on("click", FilterBarMessage.ClickedView({ view: v.id }))
							.children(
								v.label,
								v.shared && h.span.attrs(sx(styles.shared)).children(t(h, "filter.shared")),
								v.id === props.view &&
									unsaved &&
									h.span.attrs({ role: "img", "aria-label": t(h, "filter.unsavedChanges"), ...sx(styles.dirty) }),
							),
					),
				),
			h.div.attrs(sx(styles.bar, props.oneLine === true && styles.barOneLine)).children(
				...filter.conditions.map((condition, index) => chip(condition, index)),
				...groups.map((group, g) => groupBox(group, g)),
				parts > 1 && matchSelect(filter.match, undefined),
				PopoverTrigger(h, { target: addId, style: [...buttonStyle({ size: "sm", emphasis: "ghost" }), props.oneLine === true && styles.leads] })
					.children(parts === 0 ? t(h, "filter.filter") : t(h, "filter.filter2")),
				Popover(h, {
					id: addId,
					open: model.open === "add",
					onOpenChange: (open) => FilterBarMessage.ToggledPopover({ popover: "add", open }),
					label: t(h, "filter.addAFilter2"),
					children: [propertyPicker(undefined)],
				}),
				parts > 0 &&
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), props.oneLine === true && styles.wideOnly) })
						.on("click", FilterBarMessage.ClearedFilter())
						.children(t(h, "filter.clear")),
				unsaved &&
					props.locked === undefined &&
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", FilterBarMessage.ClickedResetView())
						.children(t(h, "filter.reset")),
				unsaved &&
					props.locked === undefined &&
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary", emphasis: "soft" })) })
						.on("click", FilterBarMessage.ClickedSaveView())
						.children(active?.shared === true ? t(h, "filter.saveForEveryone") : t(h, "filter.save")),
				parts > 0 &&
					props.locked === undefined &&
					props.saveAs !== false &&
					h.div.key("save-view").attrs(sx(styles.saveView)).children(
						PopoverTrigger(h, { target: saveId, style: buttonStyle({ size: "sm", emphasis: "ghost" }) })
							.children(t(h, "filter.saveAsView")),
						Popover(h, {
							id: saveId,
							open: model.open === "save",
							onOpenChange: (open) => FilterBarMessage.ToggledPopover({ popover: "save", open }),
							label: t(h, "filter.saveAsANew"),
							children: [
								h.form
									.attrs({ "aria-busy": saving ? "true" : undefined, ...sx(styles.panel) })
									.on("submit", FilterBarMessage.SubmittedNewView({}))
									.children(
										h.input
											.attrs({
												type: "text",
												placeholder: t(h, "filter.viewName"),
												"aria-label": t(h, "filter.viewName"),
												required: "",
													readonly: saving ? "" : undefined,
												...sx(styles.field),
											})
											.value(model.name)
											.on("input", ({ value }) => FilterBarMessage.UpdatedViewName({ name: value })),
										model.saveError != null &&
											h.p.attrs({ role: "alert", ...sx(styles.saveError) }).children(model.saveError),
										h.div
											.attrs(sx(styles.row))
											.children(
												h.button
													.attrs({
														type: "submit",
														"aria-disabled": saving ? "true" : undefined,
														...sx(...buttonStyle({ size: "sm", tone: "primary" })),
													})
													.children(ButtonLabel(h, saving, t(h, "filter.saveView"), t(h, "filter.saving"))),
											),
									),
							],
						}),
					),
				props.locked !== undefined && h.span.attrs(sx(styles.note)).children(props.locked),
				h.span
						.attrs({ role: "status", ...sx(liveRegion.quiet, styles.count) })
						.children(
							props.count !== undefined ? formatCount(h, props.count, !isEmptyFilter(filter) || props.count.shown < props.count.total, localeOf(h, props.locale)) : null,
						),
			),
		)
	},
})

// --- the view toolbar --------------------------------------------------------------------------------

// View Toolbar: the bar over a record view. The first row holds the saved views as tabs (a dot marks
// unsaved changes; Reset, Save and Save as new appear beside them) and the layout switcher (a
// segmented control, a menu when the bar is narrow). The second row holds the filter chips, the
// Sort, Group and Fields menus, and the count. The toolbar owns nothing about the view: every change
// is `RequestedView` with the whole next View, so the app passes it back as `view`, and the same
// View goes to whichever record view `view.layout` names.
//
//   ViewToolbar(h, { props: { label: "Deals", fields, view: model.view, views, active: model.active,
//     layouts: ["table", "board", "calendar"], count: { shown: 12, total: 48 }, can: ["editFields"] },
//     onEmit: { RequestedView: ({ view }) => ..., RequestedSelectView: ({ view }) => ..., ... } })

export const ViewToolbarModel = /* @__PURE__ */ Schema.Struct({
	/** the Save as new popover is open */
	naming: Schema.Boolean,
	name: Schema.String,
	/** the saved view whose tab is a name field now, and what's typed in it */
	renaming: Schema.optional(Schema.NullOr(Schema.String)),
	rename: Schema.optional(Schema.String),
	/** the saved view waiting for its delete to be confirmed */
	deleting: Schema.optional(Schema.NullOr(Schema.String)),
	/** the saved view whose icon and color are open to change */
	marking: Schema.optional(Schema.NullOr(Schema.String)),
	/** the mark last picked there: the picker shows it while the app saves, so a color picked next keeps the icon */
	marked: Schema.optional(Schema.NullOr(ViewMark)),
	/** the sort panel is open */
	sorting: Schema.optional(Schema.Boolean),
	/** the Display panel is open */
	displaying: Schema.optional(Schema.Boolean),
	/** the filter and display row is out, though nothing is filtered */
	controlsOpen: Schema.optional(Schema.Boolean),
	saving: Schema.NullOr(Schema.String),
	saveError: Schema.NullOr(Schema.String),
	/** a per-instance prefix for save requests, re-seeded on restore; `seq` counts requests under it */
	nonce: Schema.String,
	seq: Schema.Number,
})
export type ViewToolbarModel = typeof ViewToolbarModel.Type

const SortDirection = /* @__PURE__ */ Schema.Literals(["asc", "desc"])

export const ViewToolbarMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedView: { view: Schema.String },
	PickedLayout: { layout: ViewLayout },
	PickedSortField: { key: Schema.String },
	PickedSortDirection: { direction: SortDirection },
	PickedClearSort: {},
	/** the sort panel opened or closed */
	ToggledSortPanel: { open: Schema.Boolean },
	/** a sort level's field or direction changed, it moved, or it went */
	ChangedSortField: { index: Schema.Number, key: Schema.String },
	ChangedSortDirection: { index: Schema.Number, direction: SortDirection },
	ClickedMoveSortUp: { index: Schema.Number },
	ClickedRemoveSort: { index: Schema.Number },
	/** a field added as the last sort level */
	PickedAddSort: { key: Schema.String },
	PickedGroup: { key: Schema.NullOr(Schema.String) },
	PickedSubGroup: { key: Schema.NullOr(Schema.String) },
	PickedSubItems: { key: Schema.NullOr(Schema.String) },
	/** which finished records show */
	PickedFinished: { window: CompletedWindow },
	ToggledLatestFinishedFirst: { on: Schema.Boolean },
	ToggledEmptyGroups: { on: Schema.Boolean },
	/** Display's footer, while the view's display differs from `defaultView` */
	ClickedResetDisplay: {},
	ClickedMakeDefault: {},
	/** the Display panel opened or closed */
	ToggledDisplayPanel: { open: Schema.Boolean },
	ToggledControls: {},
	ToggledField: { key: Schema.String, shown: Schema.Boolean },
	PickedShowAllFields: {},
	PickedHideAllFields: {},
	PickedEditField: { key: Schema.NullOr(Schema.String) },
	ChangedFilterChips: { filter: Filter },
	/** an agent's change to some parts of the view; the rest stays */
	RequestedView: { view: ViewInput },
	ClickedSaveView: {},
	ToggledSaveAs: { open: Schema.Boolean },
	UpdatedViewName: { name: Schema.String },
	SubmittedNewView: { label: Schema.optional(Schema.String) },
	SettledNewView: { outcome: Outcome },
	ClickedResetView: {},
	/** the delete itself: from the confirmation, or an agent a person approved */
	ClickedDeleteView: { view: Schema.String },
	/** "Delete view" in a view's menu: asks to confirm first */
	PickedDeleteView: { view: Schema.String },
	ClickedKeepView: {},
	ClickedRenameView: { view: Schema.String },
	UpdatedRename: { name: Schema.String },
	/** Enter or leaving the name field keeps the new name; an agent names the view and the name */
	SubmittedRename: { view: Schema.optional(Schema.String), label: Schema.optional(Schema.String) },
	/** Escape in the name field: keep the old name */
	CancelledRename: {},
	ClickedDuplicateView: { view: Schema.String },
	ClickedShareView: { view: Schema.String, shared: Schema.Boolean },
	/** "Icon and color" in a view's menu: opens the picker beside its tab */
	PickedMarkView: { view: Schema.String },
	/** the icon and color picker opened or closed */
	ToggledMarkPanel: { open: Schema.Boolean },
	/** a new icon or color for a saved view: from the picker, or an agent */
	PickedViewMark: { view: Schema.String, mark: ViewMark },
})
export type ViewToolbarMessage = typeof ViewToolbarMessage.Type

const fieldIn = (props: ViewToolbarProps, key: string) =>
	key === TITLE_FIELD.key ? TITLE_FIELD : props.fields.find((f) => f.key === key)

const checkView = (props: ViewToolbarProps, view: ViewInput): string | undefined => {
	if (view.layout !== undefined && !offeredLayouts(props).includes(view.layout)) {
		return `This view offers ${offeredLayouts(props).join(", ")}, not ${view.layout}.`
	}
	for (const sort of view.sort ?? []) {
		if (fieldIn(props, sort.key) === undefined) return `There's no field ${sort.key} to sort by.`
	}
	if (view.groupBy != null) {
		const field = props.fields.find((f) => f.key === view.groupBy)
		if (field === undefined || !groupable(field)) {
			return `${view.groupBy} can't group records; pick one of ${props.fields.filter(groupable).map((f) => f.key).join(", ")}.`
		}
	}
	for (const key of [...(view.hidden ?? []), ...(view.order ?? [])]) {
		if (props.fields.every((f) => f.key !== key)) return `There's no field ${key}.`
	}
	return view.filter === undefined ? undefined : checkFilterOn(props.fields, view.filter)
}

const describeSort = (props: ViewToolbarProps, view: View) =>
	view.sort.flatMap((s) => {
		const field = fieldIn(props, s.key)
		return field === undefined ? [] : [`${field.label} ${s.direction === "asc" ? "ascending" : "descending"}`]
	})

const ViewToolbarAgent = Agent.contract({
	component: "ViewToolbar",
	message: ViewToolbarMessage,
	id: (props: ViewToolbarProps) => props.agentId ?? `view:${props.label}`,
	label: (_model: ViewToolbarModel, props) => `${props.label} view`,
	snapshot: {
		schema: Schema.Struct({
			view: View,
			filter: Schema.Array(Schema.String),
			sort: Schema.Array(Schema.String),
			layouts: Schema.Array(Schema.String),
			active: Schema.NullOr(Schema.String),
			views: Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String, shared: Schema.Boolean })),
			unsaved: Schema.Boolean,
			fields: Schema.Array(
				Schema.Struct({
					key: Schema.String,
					label: Schema.String,
					kind: Schema.String,
					hidden: Schema.Boolean,
					groupable: Schema.Boolean,
					ops: Schema.Array(Schema.String),
				}),
			),
			count: Schema.NullOr(Schema.Struct({ shown: Schema.Number, total: Schema.Number })),
			locked: Schema.NullOr(Schema.String),
			canEditFields: Schema.Boolean,
		}),
		from: (_model, props) => {
			const view = toolbarView(props)
			return {
				view,
				filter: describeFilter([TITLE_FIELD, ...props.fields], view.filter, props.locale),
				sort: describeSort(props, view),
				layouts: [...offeredLayouts(props)],
				active: props.active ?? null,
				views: (props.views ?? []).map((v) => ({ id: v.id, label: v.label, shared: v.shared === true })),
				unsaved: toolbarUnsaved(props),
				fields: props.fields.map((f) => ({
					key: f.key,
					label: f.label,
					kind: f.kind,
					hidden: view.hidden.includes(f.key),
					groupable: groupable(f),
					ops: [...operatorsFor(f)],
				})),
				count: props.count ?? null,
				locked: props.locked ?? null,
				canEditFields: allows(props.can, "editFields"),
			}
		},
	},
	actions: {
		RequestedView: {
			description:
				"Change parts of the view; the rest stays. view: { layout?, filter?: { conditions: [{ key, op, value }], match }, sort?: [{ key, direction: asc|desc }], groupBy?: key|null, hidden?: [keys] }",
			check: (_model, props, message: { readonly view: ViewInput }) => checkView(props, message.view),
			settled: (_model, props, message: { readonly view: ViewInput }) =>
				sameView(toolbarView(props), { ...toolbarView(props), ...message.view }),
		},
		PickedLayout: {
			description: "Show the records in another layout",
			check: (_model, props, message: { readonly layout: ViewLayout }) =>
				offeredLayouts(props).includes(message.layout) ? undefined : `This view offers ${offeredLayouts(props).join(", ")}.`,
		},
		ClickedView: {
			description: "Switch to a saved view by id",
			enabled: (_model, props) => (props.views ?? []).length > 0,
			check: (_model, props, message: { readonly view: string }) =>
				(props.views ?? []).some((v) => v.id === message.view) ? undefined : `There's no view ${message.view}.`,
		},
		ClickedSaveView: {
			description: "Save the view as it is now to the active saved view (shared views change for everyone)",
			enabled: (_model, props) => props.locked === undefined && activeViewOf(props) !== undefined,
			consequential: (_model, props) => activeViewOf(props)?.shared === true,
			targetOf: (_model, props) => ({ view: props.active ?? null }),
		},
		SubmittedNewView: {
			description: "Save the view as it is now as a new view named label",
			enabled: (model, props) => props.locked === undefined && model.saving === null,
		},
		ClickedResetView: {
			description: "Undo the unsaved changes to the active view",
			enabled: (_model, props) => toolbarUnsaved(props),
		},
		ClickedDeleteView: {
			description: "Delete a saved view",
			consequential: true,
			enabled: (_model, props) => props.locked === undefined && (props.views ?? []).length > 0,
			targetOf: (_model, _props, message: { readonly view: string }) => ({ view: message.view }),
		},
		SubmittedRename: {
			description: "Rename a saved view: { view: its id, label: the new name }",
			enabled: (_model, props) => props.locked === undefined && (props.views ?? []).length > 0,
			check: (_model, props, message: { readonly view?: string | undefined; readonly label?: string | undefined }) =>
				message.view === undefined || !(props.views ?? []).some((v) => v.id === message.view)
					? `There's no view ${message.view ?? ""}.`
					: (message.label ?? "").trim() === ""
						? "Give the view a name."
						: undefined,
		},
		ClickedDuplicateView: {
			description: "Copy a saved view as a new view named after it",
			enabled: (_model, props) => props.locked === undefined && (props.views ?? []).length > 0,
			check: (_model, props, message: { readonly view: string }) =>
				(props.views ?? []).some((v) => v.id === message.view) ? undefined : `There's no view ${message.view}.`,
		},
		ClickedShareView: {
			description: "Share a saved view with everyone (shared: true), or make it private again (false)",
			consequential: true,
			enabled: (_model, props) => props.locked === undefined && allows(props.can, "shareViews"),
			check: (_model, props, message: { readonly view: string }) =>
				(props.views ?? []).some((v) => v.id === message.view) ? undefined : `There's no view ${message.view}.`,
			targetOf: (_model, _props, message: { readonly view: string }) => ({ view: message.view }),
		},
		PickedViewMark: {
			description: `Give a saved view an icon and a color: { view: its id, mark: { icon: one of ${ViewIcon.literals.join(", ")} or null, tone: one of ${OptionTone.literals.join(", ")} or null } }`,
			enabled: (_model, props) => props.locked === undefined && (props.views ?? []).length > 0,
			check: (_model, props, message: { readonly view: string }) =>
				(props.views ?? []).some((v) => v.id === message.view) ? undefined : `There's no view ${message.view}.`,
		},
		PickedEditField: {
			description: "Open the field editor on a field by key, or on a new field (null)",
			enabled: (_model, props) => allows(props.can, "editFields"),
			check: (_model, props, message: { readonly key: string | null }) =>
				message.key === null || props.fields.some((f) => f.key === message.key)
					? undefined
					: `There's no field ${message.key}.`,
		},
	},
})

// a scrolling tab row's end fades while more tabs lie past it; a row that fits has no timeline, so no fade
const tabsFade = stylex.keyframes({ from: { maskPosition: "-32px 0" }, to: { maskPosition: "0 0" } })
const tabsFadeRtl = stylex.keyframes({ from: { maskPosition: "0 0" }, to: { maskPosition: "-32px 0" } })

const bar = stylex.create({
	root: {
		containerType: "inline-size",
		display: "flex",
		flexDirection: "column",
		color: color.fg,
		fontSize: font.sm,
		minWidth: 0,
	},
	// one line at every width: the tabs scroll, and the actions and the view menu stay at the end
	top: {
		display: "flex",
		flexWrap: "nowrap",
		alignItems: "center",
		columnGap: space.sm,
		rowGap: space.sm,
		minHeight: density.header,
		paddingBottom: space.sm,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	tabs: {
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
		minWidth: 0,
		flexGrow: 1,
		flexShrink: 1,
		flexBasis: "auto",
		overflowX: "auto",
		overscrollBehaviorX: "contain",
		scrollbarWidth: "none",
		// the end fades while more tabs lie past it, and stops fading once scrolled there
		maskImage: { default: "linear-gradient(to right, black calc(100% - 32px), transparent)", ":dir(rtl)": "linear-gradient(to left, black calc(100% - 32px), transparent)" },
		maskSize: "calc(100% + 32px) 100%",
		maskRepeat: "no-repeat",
		maskPosition: { default: "0 0", ":dir(rtl)": "-32px 0" },
		animationName: { default: tabsFade, ":dir(rtl)": tabsFadeRtl },
		animationTimingFunction: "linear",
		animationFillMode: "both",
		animationTimeline: "scroll(self inline)",
		// room for the focus ring inside the scroller
		padding: space.xxs,
		margin: `calc(-1 * ${space.xxs})`,
	},
	// a saved view's pill keeps its width in the scrolling row; renaming, its input reads at 16px on touch
	tab: { flexShrink: 0, boxSizing: "border-box", gap: space.sm },
	sharedMark: { flexShrink: 0, width: 14, height: 14, color: color.faint },
	sharedStroke: { fill: "none", stroke: "currentColor", strokeWidth: `calc(${icon.stroke} * 1.3 / 1.5)`, strokeLinecap: "round" },
	dirty: { width: 6, height: 6, flexShrink: 0, borderRadius: corner.pill, backgroundColor: color.info },
	actions: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0 },
	divider: { width: 1, height: 16, flexShrink: 0, backgroundColor: color.line, marginInline: space.xs },
	// the segmented layout switcher needs room; beside saved views it becomes a menu sooner
	wide: { display: { default: "flex", "@container (max-width: 1023px)": "none" }, flexShrink: 0 },
	narrow: { display: { default: "none", "@container (max-width: 1023px)": "flex" }, flexShrink: 0 },
	wideAlone: { display: { default: "flex", "@container (max-width: 559px)": "none" }, flexShrink: 0 },
	narrowAlone: { display: { default: "none", "@container (max-width: 559px)": "flex" }, flexShrink: 0 },
	// one row on a narrow bar: the chips scroll, Display shows its glyph, and More holds Clear and the count.
	// Menus too wide to sit beside Filter take a row of their own, wrapping if they must.
	controls: {
		display: "flex",
		alignItems: { default: "flex-start", "@container (max-width: 559px)": "center" },
		flexWrap: "wrap",
		columnGap: space.sm,
		rowGap: space.xs,
		paddingTop: space.sm,
	},
	controlsAlone: { paddingTop: 0 },
	tuckedCount: { flexShrink: 0, color: color.faint, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", display: { default: null, "@container (max-width: 559px)": "none" } },
	toggleIcon: { width: 16, height: 16, flexShrink: 0 },
	// on a narrow bar the chips scroll, so the filter asks only for room to show Filter
	filter: { flexGrow: 1, flexShrink: 1, flexBasis: { default: "auto", "@container (max-width: 559px)": 0 }, minWidth: { default: 0, "@container (max-width: 559px)": 64 } },
	menus: {
		display: "flex",
		alignItems: "center",
		justifyContent: "flex-end",
		gap: space.xs,
		flexWrap: "wrap",
		flexShrink: { default: 0, "@container (max-width: 559px)": 1 },
		minWidth: 0,
		minHeight: 32,
		marginInlineStart: "auto",
	},
	wideOnly: { display: { default: null, "@container (max-width: 559px)": "none" } },
	narrowOnly: { display: { default: "none", "@container (max-width: 559px)": "flex" } },
	count: {
		display: "inline-flex",
		alignItems: "center",
		height: 28,
		paddingInlineStart: space.sm,
		color: color.faint,
		fontVariantNumeric: "tabular-nums",
		whiteSpace: "nowrap",
	},
	// on a narrow bar More shows the count; it stays here, unseen, to be announced
	countNarrow: {
		position: { default: null, "@container (max-width: 559px)": "absolute" },
		width: { default: null, "@container (max-width: 559px)": 1 },
		height: { default: `calc(${density.row} - 8px)`, "@container (max-width: 559px)": 1 },
		overflow: { default: null, "@container (max-width: 559px)": "hidden" },
		clipPath: { default: null, "@container (max-width: 559px)": "inset(50%)" },
	},
	locked: { color: color.faint, fontSize: font.xs, whiteSpace: "nowrap" },
	panel: { display: "flex", flexDirection: "column", gap: space.md, padding: space.md, minWidth: 260 },
	panelTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, letterSpacing: tracking.title },
	panelHint: { margin: 0, color: color.muted, fontSize: font.xs, lineHeight: leading.body },
	input: {
		boxSizing: "border-box",
		width: "100%",
		height: density.control,
		paddingInline: space.md,
		borderRadius: corner.control,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-visible": color.focusRing },
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: 0,
	},
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	row: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.sm },
	saveAs: { display: "contents" },
	renameInput: {
		width: "14ch",
		fontSize: { default: font.meta, "@media (pointer: coarse)": "1rem" },
		cursor: "text",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	confirm: { flexWrap: "wrap" },
	// a delete confirmation takes its own line under the tabs
	topWrap: { flexWrap: "wrap" },
	confirmText: { color: color.fg, fontWeight: weight.medium, whiteSpace: "nowrap" },
	sortPopover: { maxWidth: "calc(100vw - 16px)" },
	displayPanel: { width: 340, maxWidth: "100%", boxSizing: "border-box", gap: space.lg },
	layoutTiles: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(84px, 1fr))", gap: space.sm },
	layoutTile: {
		display: "flex", flexDirection: "column", alignItems: "center", gap: space.xs, paddingBlock: space.md, paddingInline: space.sm,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, cursor: "pointer",
		transitionProperty: "background-color, color, border-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	layoutTileOn: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } }, color: color.fg, borderColor: color.controlLine },
	layoutTileGlyph: { fontSize: font.base, lineHeight: leading.solid },
	displayRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, minWidth: 0 },
	displayLabel: { color: color.muted, fontSize: font.sm, whiteSpace: "nowrap" },
	displaySelect: { width: "auto", minWidth: 0, maxWidth: 170, flexShrink: 1 },
	displayOrdering: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0 },
	displayProps: { display: "flex", flexDirection: "column", gap: space.sm, paddingTop: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	displayChips: { display: "flex", flexWrap: "wrap", gap: space.xs },
	displayChip: {
		height: `calc(${density.control} - 6px)`, paddingInline: space.md, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control,
		backgroundColor: "transparent", color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontFamily: "inherit", fontSize: font.xs, fontWeight: weight.medium, cursor: "pointer",
		transitionProperty: "background-color, color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	// a dot on Display while the view's display differs from the page's default
	displayTrigger: { position: "relative" },
	changedDot: {
		position: "absolute",
		insetBlockStart: -3,
		insetInlineEnd: -3,
		inlineSize: 8,
		blockSize: 8,
		borderRadius: corner.pill,
		backgroundColor: color.accent,
		boxShadow: `0 0 0 2px ${color.panel}`,
	},
	displayFoot: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.sm, paddingTop: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	displayChipOn: { backgroundColor: color.selected, color: color.fg, borderColor: color.controlLine },
	sortList: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	sortRow: {
		display: "grid",
		gridTemplateColumns: "56px minmax(0, 1fr) minmax(0, 0.8fr) auto auto",
		alignItems: "center",
		gap: space.xs,
		minWidth: { default: 380, "@media (max-width: 479px)": 0 },
	},
	sortRank: { color: color.faint, fontSize: font.xs, whiteSpace: "nowrap" },
	sortField: { minWidth: 0 },
	sortDirection: { minWidth: 0 },
	sortFoot: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm },
	sortAdd: { width: "auto", flexGrow: 1, maxWidth: 220, color: color.muted },
	iconButton: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover:not([aria-disabled])": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover:not([aria-disabled])": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: { default: "pointer", ":is([aria-disabled])": "default" },
		opacity: { default: 1, ":is([aria-disabled])": state.disabled },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
})

/** How a direction reads for a field: "A → Z" for text, "1 → 9" for numbers, "Old → new" for dates. */
const directionLabel = (field: Property | undefined, direction: "asc" | "desc") => {
	const kind = field === undefined ? "text" : valueKind(field)
	const [from, to] =
		kind === "number" || kind === "rating"
			? ["1", "9"]
			: kind === "date"
				? ["Old", "new"]
				: kind === "checkbox"
					? ["☐", "☑"]
					: kind === "select" || kind === "person"
						? ["First", "last"]
						: ["A", "Z"]
	return direction === "asc" ? `${from} → ${to}` : `${to.charAt(0).toUpperCase()}${to.slice(1)} → ${from.toLowerCase()}`
}


const RenameInput = /* @__PURE__ */ Html.ref("ViewToolbar.rename", "input")
const ViewTab = /* @__PURE__ */ Html.ref("ViewToolbar.tab", "button")
const ViewName = /* @__PURE__ */ Html.ref("ViewToolbar.name", "input")
const silent = () => Component.noop

/** the most saved views the bar shows as tabs; the rest are in a menu beside them */
const MAX_TABS = 4

export const ViewToolbar = /* @__PURE__ */ Html.component({
	name: "ViewToolbar",
	props: ViewToolbarProps,
	model: ViewToolbarModel,
	message: ViewToolbarMessage,
	events: ViewToolbarEvents,
	reads: { locale: localeSource },
	restore: (model) => ({
		...model,
		naming: false,
		saving: null,
		renaming: null,
		deleting: null,
		marking: null,
		marked: null,
		sorting: false,
		displaying: false,
		nonce: makeRequestNonce(),
		seq: 0,
	}),
}).make({
	init: () => ({
		naming: false,
		name: "",
		saving: null,
		saveError: null,
		renaming: null,
		rename: "",
		deleting: null,
		sorting: false,
		nonce: makeRequestNonce(),
		seq: 0,
	}),
	subscriptions: ($) => {
		const outcome = $.props.outcome
		return [
			ViewToolbarAgent($),
			outcome != null &&
				outcome._tag !== "Pending" &&
				outcome.request === $.model.saving &&
				Subscription.make("save-view-outcome", outcome.request, () =>
					Stream.make(ViewToolbarMessage.SettledNewView({ outcome })),
				),
		]
	},
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const view = toolbarView(props)
		const active = activeViewOf(props)
		const change = (next: View) => (sameView(next, view) ? $.model : $.emit(ViewToolbarEvents.RequestedView({ view: next })))
		const primary = view.sort[0]

		return ViewToolbarMessage.match(message, {
			ClickedView: ({ view: id }) =>
				id === props.active || !(props.views ?? []).some((v) => v.id === id)
					? $.model
					: $.emit(ViewToolbarEvents.RequestedSelectView({ view: id })),
			PickedLayout: ({ layout }) =>
				offeredLayouts(props).includes(layout) ? change({ ...view, layout }) : $.model,
			PickedSortField: ({ key }) =>
				fieldIn(props, key) === undefined
					? $.model
					: change({
							...view,
							sort: [
								{ key, direction: view.sort.find((s) => s.key === key)?.direction ?? primary?.direction ?? "asc" },
								...view.sort.filter((s) => s.key !== key),
							],
						}),
			PickedSortDirection: ({ direction }) =>
				primary === undefined ? $.model : change({ ...view, sort: [{ ...primary, direction }, ...view.sort.slice(1)] }),
			PickedClearSort: () => change({ ...view, sort: [] }),
			ToggledSortPanel: ({ open }) => (open === (model.sorting === true) ? $.model : $.evolve({ sorting: open })),
			ChangedSortField: ({ index, key }) => {
				const level = view.sort[index]
				if (level === undefined || fieldIn(props, key) === undefined) return $.model
				// a field sorts once: picking one already in the stack moves it here
				const rest = view.sort.filter((s, i) => i === index || s.key !== key)
				return change({ ...view, sort: rest.map((s) => (s === level ? { ...s, key } : s)) })
			},
			ChangedSortDirection: ({ index, direction }) =>
				view.sort[index] === undefined
					? $.model
					: change({ ...view, sort: view.sort.map((s, i) => (i === index ? { ...s, direction } : s)) }),
			ClickedMoveSortUp: ({ index }) => {
				if (index <= 0 || index >= view.sort.length) return $.model
				const next = [...view.sort]
				const [moved] = next.splice(index, 1)
				next.splice(index - 1, 0, moved!)
				return change({ ...view, sort: next })
			},
			ClickedRemoveSort: ({ index }) => change({ ...view, sort: view.sort.filter((_, i) => i !== index) }),
			PickedAddSort: ({ key }) =>
				fieldIn(props, key) === undefined || view.sort.some((s) => s.key === key)
					? $.model
					: change({ ...view, sort: [...view.sort, { key, direction: "asc" }] }),
			PickedGroup: ({ key }) => {
				if (key === null) return change({ ...view, groupBy: null })
				const field = props.fields.find((f) => f.key === key)
				return field === undefined || !groupable(field) ? $.model : change({ ...view, groupBy: key })
			},
			PickedSubGroup: ({ key }) => {
				if (key === null) return change({ ...view, subGroupBy: null })
				const field = props.fields.find((f) => f.key === key)
				return field === undefined || !groupable(field) || key === view.groupBy ? $.model : change({ ...view, subGroupBy: key })
			},
			PickedSubItems: ({ key }) => {
				if (key === null) {
					const { subItems: _, ...flat } = view
					return change(flat)
				}
				const field = props.fields.find((f) => f.key === key)
				return field === undefined || !nestable(field) ? $.model : change({ ...view, subItems: key })
			},
			PickedFinished: ({ window }) => change(withDisplay(view, { completed: window })),
			ToggledLatestFinishedFirst: ({ on }) => change(withDisplay(view, { completedByRecency: on })),
			ToggledEmptyGroups: ({ on }) => change(withDisplay(view, { emptyGroups: on })),
			ClickedResetDisplay: () => change(resetDisplay(props)),
			ClickedMakeDefault: () =>
				allows(props.can, "makeDefault") && displayChanged(props) ? $.emit(ViewToolbarEvents.RequestedMakeDefault({ view })) : $.model,
			ToggledDisplayPanel: ({ open }) => (open === (model.displaying === true) ? $.model : $.evolve({ displaying: open })),
			ToggledControls: () => $.evolve({ controlsOpen: model.controlsOpen !== true }),
			ToggledField: ({ key, shown }) =>
				props.fields.every((f) => f.key !== key)
					? $.model
					: change({ ...view, hidden: shown ? view.hidden.filter((k) => k !== key) : [...view.hidden.filter((k) => k !== key), key] }),
			PickedShowAllFields: () => change({ ...view, hidden: [] }),
			PickedHideAllFields: () => change({ ...view, hidden: props.fields.map((f) => f.key) }),
			PickedEditField: ({ key }) =>
				!allows(props.can, "editFields") || (key !== null && props.fields.every((f) => f.key !== key))
					? $.model
					: $.emit(ViewToolbarEvents.RequestedEditField({ key })),
			ChangedFilterChips: ({ filter }) => change({ ...view, filter }),
			RequestedView: ({ view: parts }) =>
				checkView(props, parts) === undefined ? change(viewOf({ ...view, ...parts }, view.layout)) : $.model,
			ClickedSaveView: () =>
				active === undefined || props.locked !== undefined
					? $.model
					: $.emit(ViewToolbarEvents.RequestedSaveView({ view: active.id, label: active.label, config: view })),
			// opens with a name drawn from what the view shows, ready to keep or type over
			ToggledSaveAs: ({ open }) => {
				if (open === model.naming) return $.model
				if (!open || model.name !== "") return $.evolve({ naming: open })
				const name = suggestViewName(props.fields, view, (props.views ?? []).map((v) => v.label))
				return $.evolve({ naming: true, name }).run(HtmlCommand.focus(ViewName, silent)).run(HtmlCommand.select(ViewName, silent, { start: 0, end: name.length }))
			},
			UpdatedViewName: ({ name }) => (model.saving !== null ? $.model : $.evolve({ name, saveError: null })),
			SubmittedNewView: ({ label }) => {
				const name = (label ?? model.name).trim()
				if (name === "" || props.locked !== undefined || model.saving !== null) return $.model
				if (props.outcome === undefined) {
					return $.evolve({ naming: false, name: "" }).emit(
						ViewToolbarEvents.RequestedSaveView({ view: null, label: name, config: view }),
					)
				}
				const request = `${model.nonce}.${model.seq}`
				return $.evolve({ name: label ?? model.name, saving: request, saveError: null, seq: model.seq + 1 }).emit(
					ViewToolbarEvents.RequestedSaveView({ view: null, label: name, config: view, request }),
				)
			},
			SettledNewView: ({ outcome }) =>
				outcome.request !== model.saving || outcome._tag === "Pending"
					? $.model
					: outcome._tag === "Accepted"
						? $.evolve({ naming: false, name: "", saving: null, saveError: null })
						: $.evolve({ saving: null, saveError: outcome.reason }),
			ClickedResetView: () => (active === undefined ? $.model : change(viewOf(active.view, active.view.layout))),
			ClickedDeleteView: ({ view: id }) =>
				props.locked !== undefined || !(props.views ?? []).some((v) => v.id === id)
					? $.evolve({ deleting: null })
					: $.evolve({ deleting: null }).emit(ViewToolbarEvents.RequestedDeleteView({ view: id })),
			// a saved view can't come back, so the menu asks first
			PickedDeleteView: ({ view: id }) =>
				props.locked !== undefined || !(props.views ?? []).some((v) => v.id === id)
					? $.model
					: $.evolve({ deleting: id, renaming: null }),
			ClickedKeepView: () => $.evolve({ deleting: null }),
			ClickedRenameView: ({ view: id }) => {
				const saved = (props.views ?? []).find((v) => v.id === id)
				if (saved === undefined || props.locked !== undefined) return $.model
				return $.evolve({ renaming: id, rename: saved.label, deleting: null }).run(
					HtmlCommand.focus(RenameInput, silent),
				)
			},
			UpdatedRename: ({ name }) => (model.renaming == null ? $.model : $.evolve({ rename: name })),
			SubmittedRename: ({ view: named, label: typed }) => {
				const id = named ?? model.renaming
				if (id == null) return $.model
				const saved = (props.views ?? []).find((v) => v.id === id)
				const label = (typed ?? model.rename ?? "").trim()
				// focus goes back to the tab the name field stood in; an agent's rename moves no focus
				const closed = $.evolve({ renaming: null, rename: "" })
				const done = model.renaming === id ? closed.run(HtmlCommand.focus(ViewTab.at(id), silent)) : closed
				// an empty or unchanged name keeps the old one
				return saved === undefined || label === "" || label === saved.label || props.locked !== undefined
					? done
					: done.emit(ViewToolbarEvents.RequestedRenameView({ view: id, label }))
			},
			CancelledRename: () => {
				const id = model.renaming
				if (id == null) return $.model
				return $.evolve({ renaming: null, rename: "" }).run(HtmlCommand.focus(ViewTab.at(id), silent))
			},
			ClickedDuplicateView: ({ view: id }) => {
				const saved = (props.views ?? []).find((v) => v.id === id)
				if (saved === undefined || props.locked !== undefined) return $.model
				const label = copyName(saved.label, (props.views ?? []).map((v) => v.label))
				// the active view duplicates as shown, unsaved changes included; another as it was saved
				const config = id === props.active ? view : viewOf(saved.view, saved.view.layout)
				return $.emit(ViewToolbarEvents.RequestedSaveView({ view: null, label, config }))
			},
			ClickedShareView: ({ view: id, shared }) => {
				const saved = (props.views ?? []).find((v) => v.id === id)
				if (saved === undefined || props.locked !== undefined || !allows(props.can, "shareViews")) return $.model
				return (saved.shared === true) === shared ? $.model : $.emit(ViewToolbarEvents.RequestedShareView({ view: id, shared }))
			},
			PickedMarkView: ({ view: id }) =>
				props.locked !== undefined || id !== props.active ? $.model : $.evolve({ marking: id, marked: null, deleting: null, renaming: null }),
			ToggledMarkPanel: ({ open }) => (open || model.marking == null ? $.model : $.evolve({ marking: null, marked: null })),
			PickedViewMark: ({ view: id, mark }) => {
				const saved = (props.views ?? []).find((v) => v.id === id)
				if (saved === undefined || props.locked !== undefined) return $.model
				const before = model.marking === id ? (model.marked ?? markOf(saved)) : markOf(saved)
				if (before.icon === mark.icon && before.tone === mark.tone) return $.model
				const asked = ViewToolbarEvents.RequestedMarkView({ view: id, mark })
				return model.marking === id ? $.evolve({ marked: mark }).emit(asked) : $.emit(asked)
			},
		})
	},
	view: (h, model) => {
		const props = h.props
		const view = toolbarView(props)
		const active = activeViewOf(props)
		const unsaved = toolbarUnsaved(props)
		const layouts = offeredLayouts(props)
		const editable = props.locked === undefined
		const saving = model.saving !== null
		const saveAsId = h.id("save-as")
		const markId = h.id("mark")
		const canEditFields = allows(props.can, "editFields")
		const primary = view.sort[0]
		const sortField = primary === undefined ? undefined : fieldIn(props, primary.key)
		const groupField = view.groupBy === null ? undefined : props.fields.find((f) => f.key === view.groupBy)
		const groupFields = props.fields.filter(groupable)
		const nestFields = props.fields.filter(nestable)
		const hiddenCount = view.hidden.filter((key) => props.fields.some((f) => f.key === key)).length
		// a fresh view with nothing to keep offers no save
		const worthSaving = active === undefined && !sameView(view, viewOf({ layout: view.layout }))
		// saving needs somewhere to keep views: a toolbar given no `views` offers none
		const offerSaveAs = editable && props.views !== undefined && (unsaved || worthSaving)
		const deleting = model.deleting == null ? undefined : (props.views ?? []).find((v) => v.id === model.deleting)
		const sortId = h.id("sort")
		const sortable_ = [TITLE_FIELD, ...props.fields.filter(sortable)]
		const unsorted = sortable_.filter((f) => !view.sort.some((s) => s.key === f.key))

		const menuEvents = (handlers: {
			readonly RequestedPick?: (value: string) => ViewToolbarMessage | undefined
			readonly RequestedToggle?: (value: string, checked: boolean) => ViewToolbarMessage | undefined
			readonly RequestedPickRadio?: (group: string, value: string) => ViewToolbarMessage | undefined
		}) => ({
			RequestedPick: ({ value }: { readonly value: string }) => handlers.RequestedPick?.(value),
			RequestedToggle: ({ value, checked }: { readonly value: string; readonly checked: boolean }) =>
				handlers.RequestedToggle?.(value, checked),
			RequestedPickRadio: ({ group, value }: { readonly group: string; readonly value: string }) =>
				handlers.RequestedPickRadio?.(group, value),
		})

		const sortEntries: ReadonlyArray<MenuEntry> = [
			{
				_tag: "Radio",
				group: "sort-field",
				label: t(h, "filter.sortBy"),
				value: primary?.key ?? null,
				options: [TITLE_FIELD, ...props.fields.filter(sortable)].map((f) => ({ value: f.key, label: f.label })),
			},
			{ _tag: "Separator" },
			{
				_tag: "Radio",
				group: "sort-direction",
				label: t(h, "filter.order"),
				value: primary?.direction ?? null,
				options: [
					{ value: "asc", label: t(h, "filter.ascending"), disabled: primary === undefined },
					{ value: "desc", label: t(h, "filter.descending"), disabled: primary === undefined },
				],
			},
			{ _tag: "Separator" },
			{ _tag: "Item", value: "clear-sort", label: t(h, "filter.clearSort"), disabled: view.sort.length === 0 },
		]

		const groupEntries: ReadonlyArray<MenuEntry> = [
			{
				_tag: "Radio",
				group: "group",
				label: t(h, "filter.groupBy"),
				value: view.groupBy ?? "none",
				options: [{ value: "none", label: t(h, "filter.none") }, ...groupFields.map((f) => ({ value: f.key, label: f.label }))],
			},
		]

		const fieldEntries: ReadonlyArray<MenuEntry> = [
			{ _tag: "Label", label: t(h, "filter.shownInThisView") },
			...props.fields.map(
				(f): MenuEntry => ({
					_tag: "Checkbox",
					value: `field:${f.key}`,
					label: `${kindGlyph[f.kind]}  ${f.label}`,
					checked: !view.hidden.includes(f.key),
				}),
			),
			{ _tag: "Separator" },
			{ _tag: "Item", value: "show-all", label: t(h, "filter.showAll"), disabled: hiddenCount === 0 },
			{ _tag: "Item", value: "hide-all", label: t(h, "filter.hideAll"), disabled: hiddenCount === props.fields.length },
			...(canEditFields
				? ([
						{ _tag: "Separator" },
						{
							_tag: "Submenu",
							value: "edit-field",
							label: t(h, "filter.editField"),
							entries: props.fields.map((f) => ({
								_tag: "Item" as const,
								value: `edit:${f.key}`,
								label: `${kindGlyph[f.kind]}  ${f.label}`,
							})),
						},
						{ _tag: "Item", value: "new-field", label: t(h, "filter.newField") },
					] satisfies ReadonlyArray<MenuEntry>)
				: []),
		]

		const saveActions = () => [
			unsaved &&
				editable &&
				h.button
					.key("reset")
					.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
					.on("click", ViewToolbarMessage.ClickedResetView())
					.children(t(h, "filter.reset")),
			unsaved &&
				editable &&
				h.button
					.key("save")
					.attrs({
						type: "button",
						title: active?.shared === true ? t(h, "filter.everyoneWithAccessSees") : undefined,
						...sx(...buttonStyle({ size: "sm", tone: "primary", emphasis: "soft" })),
					})
					.on("click", ViewToolbarMessage.ClickedSaveView())
					.children(active?.shared === true ? t(h, "filter.saveForEveryone") : t(h, "filter.save")),
		]

		const saveAs =
			offerSaveAs &&
			h.div.key("save-as").attrs(sx(bar.saveAs)).children(
				PopoverTrigger(h, { target: saveAsId, style: buttonStyle({ size: "sm", emphasis: "ghost" }) })
					.children(active === undefined ? t(h, "filter.saveView") : t(h, "filter.saveAsNew")),
				Popover(h, {
					id: saveAsId,
					open: model.naming,
					side: "bottom", align: "end",
					onOpenChange: (open) => ViewToolbarMessage.ToggledSaveAs({ open }),
					label: t(h, "filter.saveAsANew"),
					children: [
						h.form
							.attrs({ "aria-busy": saving ? "true" : undefined, ...sx(bar.panel) })
							.on("submit", ViewToolbarMessage.SubmittedNewView({}))
							.children(
								h.p.attrs(sx(bar.panelTitle)).children(t(h, "filter.newView")),
								h.p
									.attrs(sx(bar.panelHint))
									.children(t(h, "filter.keepsTheTolowercaseLayout", { toLowerCase: layoutNames[view.layout].toLowerCase() })),
								h.input
									.ref(ViewName)
									.attrs({
										type: "text",
										placeholder: t(h, "filter.viewName"),
										"aria-label": t(h, "filter.viewName"),
										required: "",
										readonly: saving ? "" : undefined,
										...sx(bar.input),
									})
									.value(model.name)
									.on("input", ({ value }) => ViewToolbarMessage.UpdatedViewName({ name: value })),
								model.saveError !== null && h.p.attrs({ role: "alert", ...sx(bar.error) }).children(model.saveError),
								h.div.attrs(sx(bar.row)).children(
									h.button
										.attrs({
											type: "submit",
											"aria-disabled": saving ? "true" : undefined,
											...sx(...buttonStyle({ size: "sm", tone: "primary" })),
										})
										.children(ButtonLabel(h, saving, t(h, "filter.saveView"), t(h, "filter.saving"))),
								),
							),
					],
				}),
			)

		const viewMenu =
			active !== undefined &&
			editable &&
			Menu(h, {
				key: "view-options",
				props: {
					label: t(h, "filter.labelOptions", { label: active.label }),
					iconOnly: true,
					emphasis: "ghost",
					size: "sm",
					align: "end",
					entries: [
						{ _tag: "Item", value: "rename-view", label: t(h, "filter.rename") },
						{ _tag: "Item", value: "duplicate-view", label: t(h, "filter.duplicate") },
						{ _tag: "Item", value: "mark-view", label: markLabels.t(h, "viewMark.title") },
						...(allows(props.can, "shareViews")
							? [
									active.shared === true
										? ({ _tag: "Item", value: "unshare-view", label: t(h, "filter.makePrivate") } as const)
										: ({ _tag: "Item", value: "share-view", label: t(h, "filter.shareWithEveryone") } as const),
								]
							: []),
						{ _tag: "Separator" },
						{ _tag: "Item", value: "delete-view", label: t(h, "filter.deleteView"), tone: "danger" },
					],
				},
				onEmit: menuEvents({
					RequestedPick: (value) =>
						value === "delete-view"
							? ViewToolbarMessage.PickedDeleteView({ view: active.id })
							: value === "rename-view"
								? ViewToolbarMessage.ClickedRenameView({ view: active.id })
								: value === "duplicate-view"
									? ViewToolbarMessage.ClickedDuplicateView({ view: active.id })
									: value === "mark-view"
										? ViewToolbarMessage.PickedMarkView({ view: active.id })
									: value === "share-view" || value === "unshare-view"
										? ViewToolbarMessage.ClickedShareView({ view: active.id, shared: value === "share-view" })
										: undefined,
				}),
			})

		const marking = model.marking == null ? undefined : (props.views ?? []).find((v) => v.id === model.marking && v.id === props.active)
		const markPanel =
			editable &&
			active !== undefined &&
			Popover(h, {
				id: markId,
				open: marking !== undefined,
				anchor: withAttr("data-mark-anchor", markId),
				onOpenChange: (open) => ViewToolbarMessage.ToggledMarkPanel({ open }),
				label: markLabels.t(h, "viewMark.title"),
				children: [
					ViewMarkPicker(h, {
						name: markId,
						mark: model.marked ?? markOf(active),
						onChange: (mark) => ViewToolbarMessage.PickedViewMark({ view: active.id, mark }),
					}),
				],
			})

		// with no saved views the switcher has the first row to itself
		const alone = (props.views ?? []).length === 0
		const displayId = h.id("display")
		const displayRow = (label: string, control: unknown) => h.label.attrs(sx(bar.displayRow)).children(h.span.attrs(sx(bar.displayLabel)).children(label), control as never)
		const switchRow = (label: string, on: boolean, onToggle: (on: boolean) => ViewToolbarMessage) =>
			h.div.key(label).attrs(sx(bar.displayRow)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(bar.displayLabel) }).children(label),
				Switch(h, { checked: on, size: "sm", ariaLabel: label, onToggle }),
			)
		const groupSelect = (id: string, value: string | null, exclude: string | null, onPick: (key: string | null) => ViewToolbarMessage) =>
			h.select
				.attrs({ id, ...sx(bar.input, bar.displaySelect) })
				.value(value ?? "")
				.on("change", ({ value: picked }) => onPick(picked === "" ? null : picked))
				.children(
					h.option.attrs({ value: "" }).children(t(h, "filter.noGrouping")),
					...groupFields.filter((f) => f.key !== exclude).map((f) => h.option.key(f.key).attrs({ value: f.key }).children(f.label)),
				)
		const changedDisplay = displayChanged(props)
		const displayPanel =
			props.display === true &&
			h.div.key("display").attrs(sx(bar.saveAs)).children(
				PopoverTrigger(h, { target: displayId, style: [...buttonStyle({ size: "sm", emphasis: "outline" }), bar.displayTrigger] })
					.attrs({ "aria-label": changedDisplay ? t(h, "filter.displayChanged") : t(h, "filter.displayOptions") })
					.children(
						h.span.attrs({ "aria-hidden": "true" }).children("☰"),
						h.span.attrs(sx(bar.wideOnly)).children(t(h, "filter.display")),
						// the view's display differs from the page's default
						changedDisplay && h.span.attrs({ "aria-hidden": "true", "data-changed": "", ...sx(bar.changedDot) }),
					),
				Popover(h, {
					id: displayId,
					open: model.displaying === true,
					side: "bottom", align: "end",
					onOpenChange: (open) => ViewToolbarMessage.ToggledDisplayPanel({ open }),
					label: t(h, "filter.displayOptions"),
					style: bar.sortPopover,
					children: [
						h.div.attrs(sx(bar.panel, bar.displayPanel)).children(
							layouts.length > 1 &&
								h.div.attrs({ role: "group", "aria-label": t(h, "filter.layout"), ...sx(bar.layoutTiles) }).children(
									...layouts.map((layout) =>
										h.button
											.key(layout)
											.attrs({ type: "button", "aria-pressed": `${layout === view.layout}`, ...sx(bar.layoutTile, layout === view.layout && bar.layoutTileOn) })
											.on("click", ViewToolbarMessage.PickedLayout({ layout }))
											.children(h.span.attrs({ "aria-hidden": "true", ...sx(bar.layoutTileGlyph) }).children(layoutGlyph[layout]), layoutNames[layout]),
									),
								),
							groupingLayouts.includes(view.layout) &&
								groupFields.length > 0 &&
								displayRow(view.layout === "board" ? "Columns" : "Grouping", groupSelect(`${displayId}-group`, view.groupBy, null, (key) => ViewToolbarMessage.PickedGroup({ key }))),
							view.layout === "list" &&
								view.groupBy !== null &&
								displayRow("Sub-grouping", groupSelect(`${displayId}-sub`, view.subGroupBy ?? null, view.groupBy, (key) => ViewToolbarMessage.PickedSubGroup({ key }))),
							nestingLayouts.includes(view.layout) &&
								nestFields.length > 0 &&
								displayRow(
									t(h, "filter.subItems"),
									h.select
										.attrs({ id: `${displayId}-nest`, ...sx(bar.input, bar.displaySelect) })
										.value(view.subItems ?? "")
										.on("change", ({ value: picked }) => ViewToolbarMessage.PickedSubItems({ key: picked === "" ? null : picked }))
										.children(
											h.option.attrs({ value: "" }).children(t(h, "filter.noSubItems")),
											...nestFields.map((f) => h.option.key(f.key).attrs({ value: f.key }).children(f.label)),
										),
								),
							displayRow(
								"Ordering",
								h.span.attrs(sx(bar.displayOrdering)).children(
									h.select
										.attrs({ "aria-label": t(h, "filter.orderBy"), ...sx(bar.input, bar.displaySelect) })
										.value(primary?.key ?? "")
										.on("change", ({ value }) => (value === "" ? ViewToolbarMessage.PickedClearSort() : ViewToolbarMessage.PickedSortField({ key: value })))
										.children(
											h.option.attrs({ value: "" }).children(t(h, "filter.manual")),
											...sortable_.map((f) => h.option.key(f.key).attrs({ value: f.key }).children(f.label)),
										),
									h.button
										.attrs({
											type: "button",
											"aria-label": primary?.direction === "desc" ? t(h, "filter.descendingSwitchToAscending") : t(h, "filter.ascendingSwitchToDescending"),
											"aria-disabled": primary === undefined ? "true" : undefined,
											title: primary === undefined ? undefined : directionLabel(sortField, primary.direction),
											...sx(bar.iconButton),
										})
										.on("click", () =>
											primary === undefined
												? undefined
												: ViewToolbarMessage.PickedSortDirection({ direction: primary.direction === "asc" ? "desc" : "asc" }),
										)
										.children(primary?.direction === "desc" ? "↓" : "↑"),
								),
							),
							props.completion !== undefined &&
								displayRow(
									t(h, "filter.finished"),
									h.select
										.attrs({ id: `${displayId}-finished`, ...sx(bar.input, bar.displaySelect) })
										.value(view.completed ?? "all")
										.on("change", ({ value }) => {
											const window = completedWindows.find((w) => w === value)
											return window === undefined ? undefined : ViewToolbarMessage.PickedFinished({ window })
										})
										.children(...completedWindows.map((w) => h.option.key(w).attrs({ value: w }).children(t(h, finishedLabel[w])))),
								),
							props.completion !== undefined &&
								switchRow(t(h, "filter.latestFinishedFirst"), view.completedByRecency === true, (on) => ViewToolbarMessage.ToggledLatestFinishedFirst({ on })),
							(view.layout === "list" || view.layout === "board") &&
								view.groupBy !== null &&
								switchRow(
									t(h, view.layout === "board" ? "filter.emptyColumns" : "filter.emptyGroups"),
									showsEmptyGroups(view),
									(on) => ViewToolbarMessage.ToggledEmptyGroups({ on }),
								),
							h.div.attrs({ role: "group", "aria-labelledby": `${displayId}-props`, ...sx(bar.displayProps) }).children(
								h.span.attrs({ id: `${displayId}-props`, ...sx(bar.displayLabel) }).children(t(h, "filter.displayProperties")),
								h.div.attrs(sx(bar.displayChips)).children(
									...props.fields.map((f) => {
										const shown = !view.hidden.includes(f.key)
										return h.button
											.key(f.key)
											.attrs({ type: "button", "aria-pressed": `${shown}`, ...sx(bar.displayChip, shown && bar.displayChipOn) })
											.on("click", ViewToolbarMessage.ToggledField({ key: f.key, shown: !shown }))
											.children(f.label)
									}),
								),
							),
							changedDisplay &&
								h.div.attrs(sx(bar.displayFoot)).children(
									h.button
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
										.on("click", ViewToolbarMessage.ClickedResetDisplay())
										.children(t(h, "filter.resetDisplay")),
									allows(props.can, "makeDefault") &&
										h.button
											.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
											.on("click", ViewToolbarMessage.ClickedMakeDefault())
											.children(t(h, "filter.makeDefault")),
								),
						),
					],
				}),
			)
		const layoutSwitch =
			props.display !== true &&
			layouts.length > 1 && [
				h.div.key("layout-wide").attrs(sx(alone ? bar.wideAlone : bar.wide)).children(
					SegmentedControl(h, {
						key: "layout",
						label: t(h, "filter.layout"),
						size: "sm",
						value: view.layout,
						options: layouts.map((layout) => ({ value: layout, label: layoutNames[layout], icon: layoutGlyph[layout] })),
						onChange: (value) => ViewToolbarMessage.PickedLayout({ layout: value as ViewLayout }),
					}),
				),
				h.div.key("layout-narrow").attrs(sx(alone ? bar.narrowAlone : bar.narrow)).children(
					Menu(h, {
						key: "layout",
						props: {
							label: `${layoutGlyph[view.layout]}  ${layoutNames[view.layout]}`,
							emphasis: "outline",
							size: "sm",
							align: "end",
							entries: [
								{
									_tag: "Radio",
									group: "layout",
									label: t(h, "filter.layout"),
									value: view.layout,
									options: layouts.map((layout) => ({ value: layout, label: `${layoutGlyph[layout]}  ${layoutNames[layout]}` })),
								},
							],
						},
						onEmit: menuEvents({
							RequestedPickRadio: (_group, value) => ViewToolbarMessage.PickedLayout({ layout: value as ViewLayout }),
						}),
					}),
				),
			]

		// at most four views as tabs, the shown one always among them; the rest wait in a menu
		const allViews = props.views ?? []
		const shownAt = allViews.findIndex((v) => v.id === props.active)
		const tabbed = allViews.length <= MAX_TABS ? allViews : shownAt < MAX_TABS ? allViews.slice(0, MAX_TABS) : [...allViews.slice(0, MAX_TABS - 1), allViews[shownAt]!]
		const overflow = allViews.filter((v) => !tabbed.includes(v))
		// no saved views, no layout switch and no lock: the top row would be an empty band
		const top = props.views !== undefined || props.locked !== undefined || layoutSwitch !== false
		// calm by default: the filter and display row waits behind a button in the top row, and comes out
		// by itself while a filter applies
		const tuckable = top && props.controls !== "shown" && isEmptyFilter(view.filter)
		const tucked = tuckable && model.controlsOpen !== true
		const controlsId = h.id("controls")
		const controlsToggle =
			tuckable &&
			h.button
				.key("controls")
				.attrs({
					type: "button",
					"aria-label": t(h, "filter.filterAndDisplay"),
					title: t(h, "filter.filterAndDisplay"),
					"aria-expanded": tucked ? "false" : "true",
					"aria-controls": tucked ? undefined : controlsId,
					...sx(...buttonStyle({ size: "sm", emphasis: tucked ? "ghost" : "outline", iconOnly: true })),
				})
				.on("click", ViewToolbarMessage.ToggledControls())
				.children(
					h.svg
						.attrs({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(bar.toggleIcon) })
						.children(h.path.attr("d", iconPaths.filter)),
				)
		const countText = props.count !== undefined ? formatCount(h, props.count, !isEmptyFilter(view.filter) || props.count.shown < props.count.total, localeOf(h, props.locale)) : null
		return h.div.attrs({ role: "group", "aria-label": t(h, "filter.labelView", { label: props.label }), ...sx(bar.root) }).children(
			top && h.div.attrs(sx(bar.top, deleting !== undefined && bar.topWrap)).children(
				tabbed.length > 0
					? h.nav.attrs({ "aria-label": t(h, "filter.labelViews", { label: props.label }), ...sx(bar.tabs) }).children(
							...tabbed.map((v) =>
								model.renaming === v.id
									? h.input
											.key(`rename-${v.id}`)
											.ref(RenameInput)
											.attrs({
												type: "text",
												"aria-label": t(h, "filter.renameLabel", { label: v.label }),
												enterkeyhint: "done",
												...sx(viewPill.pill, viewPill.current, bar.tab, bar.renameInput),
											})
											.value(model.rename ?? v.label)
											.on("input", ({ value }) => ViewToolbarMessage.UpdatedRename({ name: value }))
											.on(
												"keydown",
												({ key, composing }) =>
													composing
														? undefined
														: key === "Enter"
															? ViewToolbarMessage.SubmittedRename({})
															: key === "Escape"
																? ViewToolbarMessage.CancelledRename()
																: undefined,
												{ preventDefault: true },
											)
											.on("blur", ViewToolbarMessage.SubmittedRename({}))
									: h.button
									.key(v.id)
									.ref(ViewTab.at(v.id))
									.attrs({
										type: "button",
										"aria-current": v.id === props.active ? "true" : undefined,
										title: v.id === props.active && editable ? t(h, "filter.doubleClickToRename") : undefined,
										// the icon and color picker opens against the shown view's tab
										"data-mark-anchor": v.id === props.active ? markId : undefined,
										...sx(viewPill.pill, bar.tab, v.id === props.active && viewPill.current, v.id === props.active && anchorName(markId)),
									})
									.on("click", ViewToolbarMessage.ClickedView({ view: v.id }))
									.on("dblclick", () => (v.id === props.active && editable ? ViewToolbarMessage.ClickedRenameView({ view: v.id }) : undefined))
									.children(
										ViewMarkGlyph(h, v),
										v.label,
										v.shared === true &&
											h.svg
												.attrs({ viewBox: "0 0 16 16", role: "img", "aria-label": t(h, "filter.shared"), ...sx(bar.sharedMark) })
												.children(
													h.circle.attrs({ cx: "6", cy: "5.5", r: "2.25", ...sx(bar.sharedStroke) }),
													h.path.attrs({ d: "M2 13c.4-2.3 2-3.5 4-3.5s3.6 1.2 4 3.5", ...sx(bar.sharedStroke) }),
													h.path.attrs({ d: "M10.5 3.6a2.2 2.2 0 0 1 0 4.1M12 9.8c1.2.4 1.9 1.5 2.1 3.2", ...sx(bar.sharedStroke) }),
												),
										v.id === props.active &&
											unsaved &&
											h.span.attrs({ role: "img", "aria-label": t(h, "filter.unsavedChanges"), ...sx(bar.dirty) }),
									),
							),
							overflow.length > 0 &&
								Menu(h, {
									key: "more-views",
									props: { label: t(h, "filter.moreViews", { n: formatNumber(overflow.length, localeOf(h, props.locale)) }), entries: overflow.map((v): MenuEntry => ({ _tag: "Item", value: v.id, label: v.label })), emphasis: "ghost", size: "sm" },
									onEmit: menuEvents({ RequestedPick: (value) => ViewToolbarMessage.ClickedView({ view: value }) }),
								}),
						)
					: h.span.attrs(sx(bar.tabs)),
				deleting !== undefined
					? h.div.key("confirm-delete").attrs({ role: "alert", ...sx(bar.actions, bar.confirm) }).children(
							h.span.attrs(sx(bar.confirmText)).children(
								deleting.shared === true ? t(h, "filter.deleteLabelForEveryone", { label: deleting.label }) : t(h, "filter.deleteLabel", { label: deleting.label }),
							),
							h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
								.on("click", ViewToolbarMessage.ClickedKeepView())
								.children(t(h, "filter.keep")),
							h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "danger" })) })
								.on("click", ViewToolbarMessage.ClickedDeleteView({ view: deleting.id }))
								.children(t(h, "filter.deleteView")),
						)
					: h.div.attrs(sx(bar.actions)).children(...saveActions(), saveAs),
				// the count and Display stay in reach while the row is tucked away
				tucked && countText !== null && h.span.attrs({ role: "status", ...sx(liveRegion.quiet, bar.tuckedCount) }).children(countText),
				controlsToggle,
				tucked && displayPanel,
				viewMenu,
				markPanel,
				props.locked !== undefined && h.span.attrs(sx(bar.locked)).children(props.locked),
				layouts.length > 1 && !alone && h.span.attrs({ "aria-hidden": "true", ...sx(bar.divider, bar.wide) }),
				...(layoutSwitch || []),
			),
			!tucked && h.div.attrs({ id: controlsId, ...sx(bar.controls, !top && bar.controlsAlone) }).children(
				h.div.attrs(sx(bar.filter)).children(
					FilterBar(h, {
						props: {
							label: props.label,
							agentId: `${props.agentId ?? `view:${props.label}`}:filter`,
							// the title filters like any text field, as it sorts
							properties: props.fields.some((f) => f.key === TITLE_FIELD.key) ? props.fields : [TITLE_FIELD, ...props.fields],
							filter: view.filter,
							saveAs: false,
							oneLine: true,
							...given("items", props.items),
							...given("today", props.today),
							...given("locale", localeOf(h, props.locale)),
						},
						onEmit: only({
							RequestedChangeFilter: ({ filter }) => ViewToolbarMessage.ChangedFilterChips({ filter }),
						}),
					}),
				),
				h.div.attrs(sx(bar.menus)).children(
					!tucked && displayPanel,
					props.display !== true &&
					h.div.key("sort").attrs(sx(bar.saveAs)).children(
						PopoverTrigger(h, { target: sortId, style: buttonStyle({ size: "sm", emphasis: primary === undefined ? "ghost" : "outline" }) })
							.children(
							sortField === undefined || primary === undefined ? t(h, "filter.sort") : t(h, "filter.sortLabelValueValue", { label: sortField.label, value: (primary.direction === "asc" ? "↑" : "↓"), value2: (view.sort.length > 1 ? ` +${view.sort.length - 1}` : "") }),
						),
						Popover(h, {
							id: sortId,
							open: model.sorting === true,
							side: "bottom", align: "end",
							onOpenChange: (open) => ViewToolbarMessage.ToggledSortPanel({ open }),
							label: t(h, "filter.sort"),
							style: bar.sortPopover,
							children: [
								h.div.attrs(sx(bar.panel)).children(
									h.p.attrs(sx(bar.panelTitle)).children(t(h, "filter.sort")),
									view.sort.length === 0
										? h.p.attrs(sx(bar.panelHint)).children(t(h, "filter.recordsShowInThe"))
										: h.ol.attrs({ "aria-label": t(h, "filter.sortOrder"), ...sx(bar.sortList) }).children(
												...view.sort.map((level, index) => {
													const field = fieldIn(props, level.key)
													const name = field?.label ?? level.key
													return h.li.key(`${index}:${level.key}`).attrs(sx(bar.sortRow)).children(
														h.span.attrs({ "aria-hidden": "true", ...sx(bar.sortRank) }).children(index === 0 ? t(h, "filter.sortBy") : t(h, "filter.thenBy")),
														h.select
															.attrs({ "aria-label": t(h, "filter.sortLevelNField", { n: index + 1 }), ...sx(bar.input, bar.sortField) })
															.value(level.key)
															.on("change", ({ value }) => ViewToolbarMessage.ChangedSortField({ index, key: value }))
															.children(
																...sortable_
																	.filter((f) => f.key === level.key || !view.sort.some((s) => s.key === f.key))
																	.map((f) => h.option.key(f.key).attrs({ value: f.key }).children(f.label)),
															),
														h.select
															.attrs({ "aria-label": t(h, "filter.nameOrder", { name }), ...sx(bar.input, bar.sortDirection) })
															.value(level.direction)
															.on("change", ({ value }) =>
																ViewToolbarMessage.ChangedSortDirection({ index, direction: value === "desc" ? "desc" : "asc" }),
															)
															.children(
																h.option.attrs({ value: "asc" }).children(directionLabel(field, "asc")),
																h.option.attrs({ value: "desc" }).children(directionLabel(field, "desc")),
															),
														h.button
															.attrs({
																type: "button",
																"aria-label": t(h, "filter.sortByNameFirst", { name }),
																"aria-disabled": index === 0 ? "true" : undefined,
																...sx(bar.iconButton),
															})
															.on("click", () => (index === 0 ? undefined : ViewToolbarMessage.ClickedMoveSortUp({ index })))
															.children("↑"),
														h.button
															.attrs({ type: "button", "aria-label": t(h, "filter.stopSortingByName", { name }), ...sx(bar.iconButton) })
															.on("click", ViewToolbarMessage.ClickedRemoveSort({ index }))
															.children("×"),
													)
												}),
											),
									h.div.attrs(sx(bar.sortFoot)).children(
										unsorted.length > 0 &&
											h.select
												.attrs({ "aria-label": t(h, "filter.addASort"), ...sx(bar.input, bar.sortAdd) })
												.value("")
												.on("change", ({ value }) => (value === "" ? undefined : ViewToolbarMessage.PickedAddSort({ key: value })))
												.children(
													h.option.attrs({ value: "" }).children(view.sort.length === 0 ? t(h, "filter.addASort2") : t(h, "filter.thenBy2")),
													...unsorted.map((f) => h.option.key(f.key).attrs({ value: f.key }).children(f.label)),
												),
										view.sort.length > 0 &&
											h.button
												.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
												.on("click", ViewToolbarMessage.PickedClearSort())
												.children(t(h, "filter.clearSort")),
									),
								),
							],
						}),
					),
					props.display !== true &&
					groupingLayouts.includes(view.layout) &&
						groupFields.length > 0 &&
						Menu(h, {
							key: "group",
							props: {
								label: groupField === undefined ? t(h, "filter.group") : t(h, "filter.groupLabel", { label: groupField.label }),
								emphasis: groupField === undefined ? "ghost" : "outline",
								size: "sm",
								align: "end",
								entries: groupEntries,
							},
							onEmit: menuEvents({
								RequestedPickRadio: (_group, value) => ViewToolbarMessage.PickedGroup({ key: value === "none" ? null : value }),
							}),
						}),
					props.display !== true &&
					Menu(h, {
						key: "fields",
						props: {
							label: hiddenCount === 0 ? t(h, "filter.fields") : t(h, "filter.fieldsHiddencountHidden", { hiddenCount }),
							emphasis: hiddenCount === 0 ? "ghost" : "outline",
							size: "sm",
							align: "end",
							entries: fieldEntries,
						},
						onEmit: menuEvents({
							RequestedToggle: (value, checked) =>
								value.startsWith("field:")
									? ViewToolbarMessage.ToggledField({ key: value.slice("field:".length), shown: checked })
									: undefined,
							RequestedPick: (value) =>
								value === "show-all"
									? ViewToolbarMessage.PickedShowAllFields()
									: value === "hide-all"
										? ViewToolbarMessage.PickedHideAllFields()
										: value === "new-field"
											? ViewToolbarMessage.PickedEditField({ key: null })
											: value.startsWith("edit:")
												? ViewToolbarMessage.PickedEditField({ key: value.slice("edit:".length) })
												: undefined,
						}),
					}),
					h.span
							.attrs({ role: "status", ...sx(liveRegion.quiet, bar.count, bar.countNarrow) })
							.children(countText),
					(countText !== null || !isEmptyFilter(view.filter)) &&
						h.div.key("more").attrs(sx(bar.narrowOnly)).children(
							Menu(h, {
								key: "more",
								props: {
									label: t(h, "filter.more"),
									iconOnly: true,
									emphasis: "ghost",
									size: "sm",
									align: "end",
									entries: [
										...(countText === null ? [] : [{ _tag: "Label", label: countText } as const]),
										...(isEmptyFilter(view.filter) ? [] : [{ _tag: "Item", value: "clear-filters", label: t(h, "filter.clearFilters") } as const]),
									],
								},
								onEmit: menuEvents({
									RequestedPick: (value) => (value === "clear-filters" ? ViewToolbarMessage.ChangedFilterChips({ filter: { conditions: [], match: view.filter.match } }) : undefined),
								}),
							}),
						),
				),
			),
		)
	},
})
