import { Component, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { Dialog, DialogBody } from "./Dialog.ts"
import { Outcome } from "./domain/Outcome.ts"
import { allows, Can } from "./domain/Permission.ts"
import {
	fieldKinds,
	isComputedKind,
	NumberFormat,
	OptionTone,
	Property,
	PropertyKind,
	PropertyOption,
	ResultKind,
	RollupAggregate,
} from "./domain/Record.ts"
import { FormField, Input, Select, Textarea } from "./FormControls.ts"
import { Menu, type MenuEntry } from "./Menu.ts"
import { Popover, PopoverTrigger } from "./Popover.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { sx, liveRegion } from "./Sx.ts"
import { Switch } from "./Switch.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { formatDate, formatNumber, kindGlyph, kindLabel, Pill, ratingMax } from "./Property.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { direction, inlineKey } from "./Direction.ts"
import { only } from "./Emit.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { fieldEditorLabels } from "./locale/en/fieldEditor.ts"

const english = fieldEditorLabels
const { t } = labels(english)
type LabelKey = keyof typeof english

// Field Editor: a dialog to create a field or change one: its name, kind, description, and what the
// kind needs: choices and their colors for a select, the format of a number (with a live preview),
// a rating's most stars, what a relation links to, what a rollup reads and how it folds it, a
// formula and the kind of value it gives. The editor keeps the draft; nothing changes until Save,
// which asks for the whole field as `RequestedSaveField`. The app answers through `outcome`: while
// it's pending the dialog is busy, accepted closes it (`RequestedClose`), refused shows the reason.
//
//   FieldEditor(h, { props: { open: model.editing !== null, field: stage, fields, targets, outcome },
//     onEmit: { RequestedSaveField: ({ request, field }) => ..., RequestedDeleteField: ({ request, key }) => ...,
//       RequestedClose: () => ... } })

export const FieldTarget = /* @__PURE__ */ Schema.Struct({
	/** the collection's id, as a relation's `target` keeps it */
	value: Schema.String,
	label: Schema.String,
	/** its fields, for a rollup to read through a relation to it */
	fields: Schema.optional(Schema.Array(Property)),
})
export type FieldTarget = typeof FieldTarget.Type

export const FieldEditorProps = /* @__PURE__ */ Schema.Struct({
	/** whether the editor is showing; closing it comes back as `RequestedClose` */
	open: Schema.Boolean,
	/** the field to change; null makes a new one */
	field: Schema.NullOr(Property),
	/** every field of the collection: names must differ, and rollups and formulas refer to them */
	fields: Schema.Array(Property),
	/** what a relation can link to */
	targets: Schema.optional(Schema.Array(FieldTarget)),
	/** the app's answer to the latest save or delete request */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** "delete" offers Delete field when editing */
	can: Schema.optional(Can(["delete"])),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
	/** this editor's id for agents, unique on the page; `field-editor` by default */
	agentId: Schema.optional(Schema.String),
	/**
	 * draw the editor in place, as a panel in the page, instead of in a dialog: for a settings page
	 * or a side panel. `open` still decides whether it shows.
	 */
	inline: Schema.optional(Schema.Boolean),
})
export type FieldEditorProps = typeof FieldEditorProps.Type

/** The field as it's being edited: every kind's settings, so switching kinds back and forth keeps them. */
export const FieldDraft = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	kind: PropertyKind,
	description: Schema.String,
	options: Schema.Array(PropertyOption),
	format: NumberFormat,
	max: Schema.Number,
	target: Schema.String,
	multiple: Schema.Boolean,
	rollupRelation: Schema.String,
	rollupField: Schema.String,
	aggregate: RollupAggregate,
	formula: Schema.String,
	result: ResultKind,
})
export type FieldDraft = typeof FieldDraft.Type

export const FieldEditorModel = /* @__PURE__ */ Schema.Struct({
	draft: FieldDraft,
	/** which field the draft was made from ("" for a new one) */
	seed: Schema.NullOr(Schema.String),
	/** a save was tried, so every problem shows */
	tried: Schema.Boolean,
	/** the request in flight */
	saving: Schema.NullOr(Schema.String),
	/** what the app said when it refused */
	refused: Schema.NullOr(Schema.String),
	confirmingDelete: Schema.Boolean,
	/** the choice whose color picker is open */
	toneOpen: Schema.NullOr(Schema.Number),
	nonce: Schema.String,
	seq: Schema.Number,
})
export type FieldEditorModel = typeof FieldEditorModel.Type

export const FieldEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	OpenedEditor: {},
	UpdatedName: { name: Schema.String },
	PickedKind: { kind: PropertyKind },
	UpdatedDescription: { description: Schema.String },
	ClickedAddChoice: {},
	UpdatedChoiceLabel: { index: Schema.Number, label: Schema.String },
	ToggledTonePicker: { index: Schema.Number, open: Schema.Boolean },
	PickedChoiceTone: { index: Schema.Number, tone: OptionTone },
	/** an arrow, Home or End on a choice's color swatches: moves the pick and the focus with it */
	PressedSwatchKey: { index: Schema.Number, key: Schema.String },
	ClickedMoveChoiceUp: { index: Schema.Number },
	ClickedMoveChoiceDown: { index: Schema.Number },
	ClickedRemoveChoice: { index: Schema.Number },
	/** Enter adds a choice below, Backspace on an empty one removes it, Alt+Up/Down moves it */
	PressedChoiceKey: { index: Schema.Number, key: Schema.String, alt: Schema.Boolean },
	/** a choice dragged by its handle onto another's row: before it, or after it in its lower half */
	DroppedChoice: { from: Schema.Number, to: Schema.Number, after: Schema.Boolean },
	PickedNumberStyle: { style: NumberFormat.fields.style },
	PickedCurrency: { currency: Schema.String },
	PickedDecimals: { decimals: Schema.NullOr(Schema.Number) },
	PickedRatingMax: { max: Schema.Number },
	PickedTarget: { target: Schema.String },
	ToggledMultiple: { multiple: Schema.Boolean },
	PickedRollupRelation: { relation: Schema.String },
	PickedRollupField: { field: Schema.String },
	PickedAggregate: { aggregate: RollupAggregate },
	UpdatedFormula: { formula: Schema.String },
	ClickedInsertField: { key: Schema.String },
	PickedResult: { result: ResultKind },
	/** an agent filled in the whole field */
	ProposedField: { field: Schema.Struct({ ...Property.fields, key: Schema.optional(Schema.String) }) },
	SubmittedField: {},
	ClickedDeleteField: {},
	ClickedKeepField: {},
	ClickedConfirmDelete: {},
	ClickedCancel: {},
	DismissedDialog: {},
	SettledRequest: { outcome: Outcome },
})
export type FieldEditorMessage = typeof FieldEditorMessage.Type

export const FieldEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** save this field (a new one when its key is new); answer through `outcome` with the same `request` */
	RequestedSaveField: { request: Schema.String, field: Property },
	/** delete the field; answer through `outcome` with the same `request` */
	RequestedDeleteField: { request: Schema.String, key: Schema.String },
	/** close the editor: cancelled, dismissed, or the app accepted the change */
	RequestedClose: {},
})
export type FieldEditorEvents = typeof FieldEditorEvents.Type

// --- the draft ---------------------------------------------------------------------------------------

/** Every choice color, in the order the picker offers them. */
export const optionTones: ReadonlyArray<OptionTone> = OptionTone.literals

const toneNames: Record<OptionTone, string> = {
	gray: "Gray",
	red: "Red",
	orange: "Orange",
	yellow: "Yellow",
	green: "Green",
	blue: "Blue",
	indigo: "Indigo",
	purple: "Purple",
}

export const aggregateLabels: Record<RollupAggregate, string> = {
	count: "Count",
	sum: "Sum",
	average: "Average",
	min: "Min",
	max: "Max",
	earliest: "Earliest date",
	latest: "Latest date",
	showAll: "Show all values",
}

const resultLabels: Record<ResultKind, LabelKey> = { text: "fieldEditor.text", number: "fieldEditor.number", date: "fieldEditor.date", checkbox: "fieldEditor.checkbox" }

const currencies = ["USD", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "INR", "BRL"]

const kindGroups: ReadonlyArray<{ readonly group: string; readonly label: LabelKey; readonly kinds: ReadonlyArray<PropertyKind> }> = [
	{ group: "basic", label: "fieldEditor.basic", kinds: ["text", "number", "date", "checkbox", "url", "email", "phone"] },
	{ group: "choice", label: "fieldEditor.choices", kinds: ["select", "multiSelect", "person", "rating"] },
	{ group: "linked", label: "fieldEditor.filesAndLinks", kinds: ["attachment", "relation"] },
	{ group: "computed", label: "fieldEditor.computed", kinds: ["rollup", "formula"] },
]

/** A fresh draft for a new field, or one made from an existing field. */
export const draftOf = (field: Property | null, targets: ReadonlyArray<FieldTarget> = []): FieldDraft => ({
	name: field?.label ?? "",
	kind: field?.kind ?? "text",
	description: field?.description ?? "",
	options: field !== null && (field.kind === "select" || field.kind === "multiSelect") ? (field.options ?? []) : [],
	format: field?.format ?? { style: "number" },
	max: field?.max ?? 5,
	target: field?.relation?.target ?? targets[0]?.value ?? "",
	multiple: field?.relation?.multiple ?? true,
	rollupRelation: field?.rollup?.relation ?? "",
	rollupField: field?.rollup?.field ?? "",
	aggregate: field?.rollup?.aggregate ?? "count",
	formula: field?.formula ?? "",
	result: field?.result ?? "number",
})

const slug = (text: string) =>
	text
		.normalize("NFKD")
		.replace(/[̀-ͯ]/gu, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/gu, " ")
		.trim()
		.split(" ")
		.map((word, i) => (i === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
		.join("") || "field"

const unique = (base: string, taken: ReadonlySet<string>) => {
	if (!taken.has(base)) return base
	let n = 2
	while (taken.has(`${base}${n}`)) n++
	return `${base}${n}`
}

/** What a rollup gives for an aggregate over a field: numbers for count, sum and average, dates for earliest and latest. */
export const rollupResult = (aggregate: RollupAggregate, read: Property | undefined): ResultKind => {
	switch (aggregate) {
		case "count":
		case "sum":
		case "average":
			return "number"
		case "earliest":
		case "latest":
			return "date"
		case "min":
		case "max":
			return read?.kind === "date" ? "date" : "number"
		default:
			return "text"
	}
}

const relationsOf = (props: FieldEditorProps) => props.fields.filter((f) => f.kind === "relation" && f.key !== props.field?.key)

const targetFields = (props: Pick<FieldEditorProps, "fields" | "targets">, relationKey: string): ReadonlyArray<Property> => {
	const relation = props.fields.find((f) => f.key === relationKey)
	return (props.targets ?? []).find((t) => t.value === relation?.relation?.target)?.fields ?? []
}

/** The field the draft describes: the edited field's key and untouched settings, and only what its kind uses. */
export const fieldOf = (draft: FieldDraft, props: Pick<FieldEditorProps, "field" | "fields" | "targets">): Property => {
	const taken = new Set(props.fields.map((f) => f.key))
	const key = props.field?.key ?? unique(slug(draft.name), taken)
	// keep what the editor doesn't touch (readOnly, empty, emptyAs) and drop every kind's settings
	const {
		options: _options,
		format: _format,
		max: _max,
		relation: _relation,
		rollup: _rollup,
		formula: _formula,
		result: _result,
		error: _error,
		description: _description,
		...kept
	} = props.field ?? ({ key, label: "", kind: draft.kind } satisfies Property)
	const sameKind = props.field?.kind === draft.kind
	const base: Property = {
		...kept,
		key,
		label: draft.name.trim(),
		kind: draft.kind,
		...(draft.description.trim() === "" ? {} : { description: draft.description.trim() }),
	}
	switch (draft.kind) {
		case "select":
		case "multiSelect": {
			const values = new Set<string>()
			const options = draft.options
				.filter((o) => o.label.trim() !== "")
				.map((o) => {
					const value = o.value !== "" ? o.value : unique(slug(o.label), values)
					values.add(value)
					return { ...o, value, label: o.label.trim() }
				})
			return { ...base, options }
		}
		case "person":
			// people come from the workspace; the editor keeps whatever the app listed
			return sameKind && props.field?.options !== undefined ? { ...base, options: props.field.options } : base
		case "number":
			return { ...base, format: draft.format }
		case "rating":
			return { ...base, max: Math.max(1, Math.min(10, Math.round(draft.max))) }
		case "relation":
			return {
				...base,
				relation: { target: draft.target, multiple: draft.multiple },
				...(sameKind && props.field?.relation?.target === draft.target && props.field.options !== undefined
					? { options: props.field.options }
					: {}),
			}
		case "rollup": {
			const read = targetFields(props, draft.rollupRelation).find((f) => f.key === draft.rollupField)
			const result = rollupResult(draft.aggregate, read)
			return {
				...base,
				rollup: { relation: draft.rollupRelation, field: draft.rollupField, aggregate: draft.aggregate },
				result,
				...(result === "number" ? { format: draft.format } : {}),
			}
		}
		case "formula":
			return {
				...base,
				formula: draft.formula.trim(),
				result: draft.result,
				...(draft.result === "number" ? { format: draft.format } : {}),
			}
		default:
			return base
	}
}

export type FieldProblem = "name" | "choices" | "target" | "rollup" | "formula"

/** What stops the draft from saving, by the part of the form it belongs to. */
export const fieldProblems = (
	draft: FieldDraft,
	props: Pick<FieldEditorProps, "field" | "fields" | "targets">,
): Partial<Record<FieldProblem, string>> => {
	const problems: Partial<Record<FieldProblem, string>> = {}
	const name = draft.name.trim()
	if (name === "") problems.name = "Give the field a name."
	else if (
		props.fields.some((f) => f.key !== props.field?.key && f.label.trim().toLowerCase() === name.toLowerCase())
	) {
		problems.name = `There's already a field named ${name}.`
	}
	if (draft.kind === "select" || draft.kind === "multiSelect") {
		const labels = draft.options.map((o) => o.label.trim())
		if (labels.every((label) => label === "")) problems.choices = "Add at least one choice."
		else if (labels.some((label) => label === "")) problems.choices = "Every choice needs a name."
		else if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) {
			problems.choices = "Two choices have the same name."
		}
	}
	if (draft.kind === "relation" && draft.target === "") problems.target = "Pick what it links to."
	if (draft.kind === "rollup" && (draft.rollupRelation === "" || draft.rollupField === "")) {
		problems.rollup = "Pick a relation and the field to read through it."
	}
	if (draft.kind === "formula" && draft.formula.trim() === "") problems.formula = "Write the formula."
	return problems
}

/** A FormField's error, when there is one. */
const errorOf = (error: string | undefined) => (error === undefined ? {} : { error })

const noProblems = (problems: Partial<Record<FieldProblem, string>>) => Object.keys(problems).length === 0

/** A sample value for the live preview of a number format. */
const sampleNumber = (format: NumberFormat) => (format.style === "percent" ? 0.125 : 1234.5)

/** The field as it reads in a cell, for the preview line. */
export const formatPreview = (format: NumberFormat, locale?: string) =>
	formatNumber({ key: "preview", label: "Preview", kind: "number", format }, sampleNumber(format), locale)

const toneColor = stylex.create({
	gray: { backgroundColor: color.neutral },
	red: { backgroundColor: color.danger },
	orange: { backgroundColor: color.warning },
	yellow: { backgroundColor: color.caution },
	green: { backgroundColor: color.success },
	blue: { backgroundColor: color.info },
	indigo: { backgroundColor: color.done },
	purple: { backgroundColor: color.agent },
})

const moveIn = <A>(list: ReadonlyArray<A>, from: number, to: number): ReadonlyArray<A> => {
	if (to < 0 || to >= list.length || from === to) return list
	const next = [...list]
	const [moved] = next.splice(from, 1)
	next.splice(to, 0, moved!)
	return next
}

/**
 * What saving does to values people already entered, when the field changes kind or loses choices:
 * one sentence each, so the person knows before they save. Empty when nothing is lost.
 */
export const conversionNotes = (draft: FieldDraft, field: Property | null): ReadonlyArray<string> => {
	if (field === null) return []
	const notes: Array<string> = []
	const from = field.kind
	const to = draft.kind
	const choice = (k: PropertyKind) => k === "select" || k === "multiSelect"
	if (from !== to) {
		const was = kindLabel[from].toLowerCase()
		const now = kindLabel[to].toLowerCase()
		if (isComputedKind(to)) notes.push(`Every value is replaced by the ${now}'s result. Values typed in by hand are lost.`)
		else if (isComputedKind(from)) notes.push(`Values stop updating. Each record keeps what the ${was} last gave, as ${now}.`)
		else if (from === "multiSelect" && to === "select") notes.push("Records with more than one choice keep only the first.")
		else if (from === "select" && to === "multiSelect") notes.push("Each record keeps its choice.")
		else if (choice(from) && to === "text") notes.push("Each record keeps its choices as text.")
		else if (from === "text" && choice(to)) notes.push("Each distinct value becomes a choice. Empty values stay empty.")
		else if (to === "checkbox") notes.push("Values that aren't yes, true or 1 become unchecked.")
		else if (to === "number" || to === "rating") notes.push(`Values that aren't numbers are cleared.`)
		else if (to === "date") notes.push("Values that aren't dates are cleared.")
		else if (to === "relation" || from === "relation") notes.push(`Links can't convert to ${now}. Every value is cleared.`)
		else if (to === "person" || from === "person") notes.push("Values that don't match a member are cleared.")
		else if (to === "attachment" || from === "attachment") notes.push(`Values that aren't links are cleared.`)
		else if (to !== "text") notes.push(`Values that can't be read as ${now} are cleared.`)
	}
	if (choice(from) && choice(to)) {
		const kept = new Set(draft.options.map((o) => o.value).filter((v) => v !== ""))
		const removed = (field.options ?? []).filter((o) => !kept.has(o.value))
		if (removed.length > 0) {
			const names = removed.map((o) => o.label)
			const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
			notes.push(`Records set to ${list} will have ${removed.length === 1 ? "that choice" : "those choices"} cleared.`)
		}
	}
	if (from === "relation" && to === "relation" && field.relation !== undefined && field.relation.target !== draft.target) {
		notes.push("Linking to another collection clears every existing link.")
	}
	if (from === "relation" && to === "relation" && field.relation?.multiple !== false && !draft.multiple) {
		notes.push("Records linked to more than one record keep only the first link.")
	}
	if (from === "rating" && to === "rating" && (field.max ?? 5) > draft.max) {
		notes.push(`Ratings above ${draft.max} become ${draft.max}.`)
	}
	return notes
}

const ChoiceInput = /* @__PURE__ */ Html.ref("FieldEditor.choice", "input")
const CHOICE_DRAG = "application/x-field-choice"

// a choice's color swatches are one radio group: the picked swatch is its one Tab stop, and the keys
// move the pick, wrapping at either end
const Swatch = /* @__PURE__ */ Html.ref("FieldEditor.swatch", "button")
const swatchKey = (index: number, tone: OptionTone) => `${index}:${tone}`
const silent = () => Component.noop
const swatchKeys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]

/** The tone a swatch key moves to from `tone`, or null for a key that moves nothing. */
export const toneAfterKey = (tone: OptionTone, key: string): OptionTone | null => {
	const at = Math.max(0, optionTones.indexOf(tone))
	const last = optionTones.length - 1
	const to =
		key === "ArrowRight" || key === "ArrowDown"
			? (at + 1) % optionTones.length
			: key === "ArrowLeft" || key === "ArrowUp"
				? (at + last) % optionTones.length
				: key === "Home"
					? 0
					: key === "End"
						? last
						: null
	return to === null ? null : optionTones[to]!
}

// --- the agent contract ------------------------------------------------------------------------------

const FieldEditorAgent = Agent.contract({
	component: "FieldEditor",
	message: FieldEditorMessage,
	id: (props: FieldEditorProps) => props.agentId ?? "field-editor",
	label: (_model: FieldEditorModel, props) => (props.field === null ? "New field" : `Edit ${props.field.label}`),
	snapshot: {
		schema: Schema.Struct({
			open: Schema.Boolean,
			editing: Schema.NullOr(Schema.String),
			draft: Property,
			problems: Schema.Array(Schema.String),
			kinds: Schema.Array(Schema.String),
			fields: Schema.Array(Schema.Struct({ key: Schema.String, label: Schema.String, kind: Schema.String })),
			targets: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
			saving: Schema.Boolean,
			refused: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => ({
			open: props.open,
			editing: props.field?.key ?? null,
			draft: fieldOf(model.draft, props),
			problems: Object.values(fieldProblems(model.draft, props)),
			kinds: [...fieldKinds],
			fields: props.fields.map((f) => ({ key: f.key, label: f.label, kind: f.kind })),
			targets: (props.targets ?? []).map((t) => ({ value: t.value, label: t.label })),
			saving: model.saving !== null,
			refused: model.refused,
		}),
	},
	actions: {
		ProposedField: {
			description:
				"Fill in the whole draft: { label, kind, description?, options?: [{ value, label, tone? }], format?: { style, currency?, decimals? }, max?, relation?: { target, multiple? }, rollup?: { relation, field, aggregate }, formula?, result? }",
			enabled: (model, props) => props.open && model.saving === null,
		},
		UpdatedName: { description: "Rename the field", enabled: (model, props) => props.open && model.saving === null },
		PickedKind: { description: "Change the field's kind", enabled: (model, props) => props.open && model.saving === null },
		SubmittedField: {
			description: "Save the field as drafted",
			enabled: (model, props) => props.open && model.saving === null,
			check: (model, props) => Object.values(fieldProblems(model.draft, props))[0],
			consequential: (_model, props) => props.field !== null,
			targetOf: (_model, props) => ({ field: props.field?.key ?? null }),
		},
		ClickedConfirmDelete: {
			description: "Delete the field and every record's value in it",
			consequential: true,
			enabled: (model, props) => props.open && props.field !== null && allows(props.can, "delete") && model.saving === null,
			targetOf: (_model, props) => ({ field: props.field?.key ?? null }),
		},
		ClickedCancel: { description: "Close without saving", enabled: (_model, props) => props.open },
	},
})

// --- the view ------------------------------------------------------------------------------------------

const styles = stylex.create({
	form: { display: "contents" },
	inlineHeader: { display: "flex", flexDirection: "column", gap: space.sm, paddingInline: space.xxl, paddingTop: space.xxl },
	inlineTitle: { margin: 0, fontSize: font.lg, lineHeight: 1.3, fontWeight: weight.semibold, color: color.fg },
	inlineDescription: { margin: 0, fontSize: font.sm, lineHeight: 1.5, color: color.muted },
	inline: {
		display: "flex",
		flexDirection: "column",
		boxSizing: "border-box",
		width: "100%",
		minWidth: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		color: color.fg,
	},
	closed: { display: "none" },
	body: { display: "flex", flexDirection: "column", gap: space.xl },
	row: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: space.md, alignItems: "end" },
	section: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.lg,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
	},
	sectionHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	sectionTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	hint: { margin: 0, color: color.muted, fontSize: font.xs, lineHeight: 1.5 },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	choices: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	choice: { display: "flex", alignItems: "center", gap: space.xs },
	choiceInput: { flexGrow: 1, flexShrink: 1, flexBasis: "auto", minBlockSize: density.control, height: density.control },
	compact: { minBlockSize: density.control, height: density.control },
	swatchButton: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.line } },
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	dot: { width: 12, height: 12, borderRadius: corner.pill, boxShadow: `inset 0 0 0 1px ${tint.fgSoft}` },
	swatches: { display: "grid", gridTemplateColumns: "repeat(4, 28px)", gap: space.xs, padding: space.sm },
	swatch: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 28,
		height: 28,
		padding: 0,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: corner.pill,
		backgroundColor: "transparent",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transitionProperty: "border-color",
		transitionDuration: { default: motion.fast, "@media (prefers-reduced-motion: reduce)": "0s" },
	},
	swatchOn: { borderColor: color.fg },
	swatchDot: { width: 16, height: 16, borderRadius: corner.pill },
	iconButton: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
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
		opacity: { default: 1, ":is([aria-disabled])": 0.35 },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	pills: { display: "flex", flexWrap: "wrap", gap: space.xs, minHeight: 20 },
	grid2: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: space.md },
	preview: {
		display: "flex",
		alignItems: "baseline",
		justifyContent: "space-between",
		gap: space.md,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.panel,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.line,
		fontSize: font.sm,
	},
	previewLabel: { color: color.faint, fontSize: font.xs },
	previewValue: { fontVariantNumeric: "tabular-nums", fontWeight: weight.medium },
	stars: { color: color.caution, letterSpacing: 1 },
	starsOff: { color: color.lineStrong },
	code: {
		fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		minBlockSize: 72,
	},
	refs: { display: "flex", flexWrap: "wrap", gap: space.xs },
	ref: {
		height: 24,
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.tag,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
		fontSize: font.xs,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	alert: {
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: `color-mix(in srgb, ${color.danger} 10%, ${color.panel})`,
		color: color.danger,
		fontSize: font.sm,
	},
	warning: {
		display: "flex",
		flexDirection: "column",
		gap: space.xs,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		borderInlineStartWidth: 3,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.warning,
		backgroundColor: `color-mix(in srgb, ${color.warning} 9%, ${color.panel})`,
	},
	warningTitle: { margin: 0, color: color.fg, fontSize: font.sm, fontWeight: weight.semibold },
	warningText: { margin: 0, color: color.fg, fontSize: font.sm, lineHeight: 1.5 },
	handle: {
		// a finger reorders with the arrow buttons
		display: { default: "inline-flex", "@media (pointer: coarse)": "none" },
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 16,
		height: 28,
		color: color.faint,
		fontSize: font.sm,
		cursor: { default: "grab", ":active": "grabbing" },
		userSelect: "none",
	},
	footer: { display: "flex", alignItems: "center", gap: space.sm, width: "100%", flexWrap: "wrap" },
	spacer: { flexGrow: 1, flexShrink: 1, flexBasis: "auto" },
	confirm: { margin: 0, flexGrow: 1, flexShrink: 1, flexBasis: 220, color: color.fg, fontSize: font.sm },
})

export const FieldEditor = /* @__PURE__ */ Html.component({
	name: "FieldEditor",
	props: FieldEditorProps,
	model: FieldEditorModel,
	message: FieldEditorMessage,
	reads: { locale: localeSource, direction },
	events: FieldEditorEvents,
	restore: (model) => ({ ...model, saving: null, toneOpen: null, nonce: makeRequestNonce(), seq: 0 }),
}).make({
	init: ($) => ({
		draft: draftOf($.props.field, $.props.targets),
		seed: $.props.open ? ($.props.field?.key ?? "") : null,
		tried: false,
		saving: null,
		refused: null,
		confirmingDelete: false,
		toneOpen: null,
		nonce: makeRequestNonce(),
		seq: 0,
	}),
	subscriptions: ($) => {
		const { outcome, open, field } = $.props
		const identity = field?.key ?? ""
		return [
			FieldEditorAgent($),
			// each time the editor opens on a field, the draft starts from it
			open &&
				$.model.seed !== identity &&
				Subscription.make("field-editor-open", identity, () => Stream.make(FieldEditorMessage.OpenedEditor())),
			outcome != null &&
				outcome._tag !== "Pending" &&
				outcome.request === $.model.saving &&
				Subscription.make("field-editor-outcome", outcome.request, () =>
					Stream.make(FieldEditorMessage.SettledRequest({ outcome })),
				),
		]
	},
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const busy = model.saving !== null
		const edit = (change: Partial<FieldDraft>) =>
			busy ? $.model : $.evolve({ draft: { ...model.draft, ...change }, refused: null })
		const choice = (index: number, change: Partial<PropertyOption>) =>
			edit({ options: model.draft.options.map((o, i) => (i === index ? { ...o, ...change } : o)) })
		const close = () => $.evolve({ confirmingDelete: false, seed: null }).emit(FieldEditorEvents.RequestedClose())

		return FieldEditorMessage.match(message, {
			OpenedEditor: () =>
				$.evolve({
					draft: draftOf(props.field, props.targets),
					seed: props.field?.key ?? "",
					tried: false,
					saving: null,
					refused: null,
					confirmingDelete: false,
				}),
			UpdatedName: ({ name }) => edit({ name }),
			PickedKind: ({ kind }) =>
				edit({
					kind,
					// a fresh select starts with one empty choice to name
					...((kind === "select" || kind === "multiSelect") && model.draft.options.length === 0
						? { options: [{ value: "", label: "", tone: "gray" as const }] }
						: {}),
				}),
			UpdatedDescription: ({ description }) => edit({ description }),
			ClickedAddChoice: () =>
				edit({
					options: [
						...model.draft.options,
						{ value: "", label: "", tone: optionTones[model.draft.options.length % optionTones.length]! },
					],
				}),
			UpdatedChoiceLabel: ({ index, label }) => choice(index, { label }),
			ToggledTonePicker: ({ index, open }) =>
				open ? $.evolve({ toneOpen: index }) : model.toneOpen === index ? $.evolve({ toneOpen: null }) : $.model,
			PickedChoiceTone: ({ index, tone }) =>
				busy
					? $.model
					: $.evolve({
							draft: { ...model.draft, options: model.draft.options.map((o, i) => (i === index ? { ...o, tone } : o)) },
							toneOpen: null,
						}),
			PressedSwatchKey: ({ index, key }) => {
				const option = model.draft.options[index]
				const tone = option === undefined ? null : toneAfterKey(option.tone ?? "gray", inlineKey(key, $.reads.direction))
				if (busy || tone === null) return $.model
				// unlike a click, the popover stays open so the next key keeps moving
				return $.evolve({
					draft: { ...model.draft, options: model.draft.options.map((o, i) => (i === index ? { ...o, tone } : o)) },
				}).run(HtmlCommand.focus(Swatch.at(swatchKey(index, tone)), silent))
			},
			ClickedMoveChoiceUp: ({ index }) => edit({ options: moveIn(model.draft.options, index, index - 1) }),
			ClickedMoveChoiceDown: ({ index }) => edit({ options: moveIn(model.draft.options, index, index + 1) }),
			ClickedRemoveChoice: ({ index }) => edit({ options: model.draft.options.filter((_, i) => i !== index) }),
			PressedChoiceKey: ({ index, key, alt }) => {
				if (busy) return $.model
				const options = model.draft.options
				const option = options[index]
				if (option === undefined) return $.model
				const focus = (at: number) => HtmlCommand.focus(ChoiceInput.at(String(at)), silent)
				// not busy here, so the draft changes and focus follows the choice
				const change = (next: ReadonlyArray<PropertyOption>, at: number) =>
					$.evolve({ draft: { ...model.draft, options: next }, refused: null }).run(focus(at))
				if (key === "Enter") {
					// a list of choices is typed one after another, as a list is
					const next = [
						...options.slice(0, index + 1),
						{ value: "", label: "", tone: optionTones[options.length % optionTones.length]! },
						...options.slice(index + 1),
					]
					return change(next, index + 1)
				}
				if (key === "Backspace" && option.label === "" && options.length > 1) {
					return change(options.filter((_, i) => i !== index), Math.max(0, index - 1))
				}
				if (alt && (key === "ArrowUp" || key === "ArrowDown")) {
					const to = index + (key === "ArrowUp" ? -1 : 1)
					if (to < 0 || to >= options.length) return $.model
					return change(moveIn(options, index, to), to)
				}
				return $.model
			},
			DroppedChoice: ({ from, to, after }) => {
				const options = model.draft.options
				if (busy || options[from] === undefined || options[to] === undefined) return $.model
				const target = after ? to : to - 1
				const at = from <= target ? target : target + 1
				return edit({ options: moveIn(options, from, Math.max(0, Math.min(options.length - 1, at))) })
			},
			PickedNumberStyle: ({ style }) =>
				edit({
					format: {
						...model.draft.format,
						style,
						...(style === "currency" && model.draft.format.currency === undefined ? { currency: "USD" } : {}),
					},
				}),
			PickedCurrency: ({ currency }) => edit({ format: { ...model.draft.format, currency } }),
			PickedDecimals: ({ decimals }) => {
				const { decimals: _old, ...rest } = model.draft.format
				return edit({ format: decimals === null ? rest : { ...rest, decimals } })
			},
			PickedRatingMax: ({ max }) => edit({ max }),
			PickedTarget: ({ target }) => edit({ target }),
			ToggledMultiple: ({ multiple }) => edit({ multiple }),
			PickedRollupRelation: ({ relation }) => edit({ rollupRelation: relation, rollupField: "" }),
			PickedRollupField: ({ field }) => edit({ rollupField: field }),
			PickedAggregate: ({ aggregate }) => edit({ aggregate }),
			UpdatedFormula: ({ formula }) => edit({ formula }),
			ClickedInsertField: ({ key }) => {
				const field = props.fields.find((f) => f.key === key)
				if (field === undefined) return $.model
				const text = model.draft.formula
				return edit({ formula: `${text}${text === "" || text.endsWith(" ") ? "" : " "}prop("${field.label}")` })
			},
			PickedResult: ({ result }) => edit({ result }),
			ProposedField: ({ field }) =>
				edit(draftOf({ ...field, key: props.field?.key ?? field.key ?? "" }, props.targets)),
			SubmittedField: () => {
				if (busy || !props.open) return $.model
				if (!noProblems(fieldProblems(model.draft, props))) return $.evolve({ tried: true })
				const request = `${model.nonce}.${model.seq}`
				const field = fieldOf(model.draft, props)
				if (props.outcome === undefined) {
					return $.evolve({ tried: true, seq: model.seq + 1, seed: null })
						.emit(FieldEditorEvents.RequestedSaveField({ request, field }))
						.emit(FieldEditorEvents.RequestedClose())
				}
				return $.evolve({ tried: true, saving: request, refused: null, seq: model.seq + 1 }).emit(
					FieldEditorEvents.RequestedSaveField({ request, field }),
				)
			},
			ClickedDeleteField: () =>
				busy || props.field === null || !allows(props.can, "delete") ? $.model : $.evolve({ confirmingDelete: true }),
			ClickedKeepField: () => $.evolve({ confirmingDelete: false }),
			ClickedConfirmDelete: () => {
				if (busy || props.field === null || !allows(props.can, "delete")) return $.model
				const request = `${model.nonce}.${model.seq}`
				const key = props.field.key
				if (props.outcome === undefined) {
					return $.evolve({ seq: model.seq + 1, confirmingDelete: false, seed: null })
						.emit(FieldEditorEvents.RequestedDeleteField({ request, key }))
						.emit(FieldEditorEvents.RequestedClose())
				}
				return $.evolve({ saving: request, refused: null, seq: model.seq + 1 }).emit(
					FieldEditorEvents.RequestedDeleteField({ request, key }),
				)
			},
			ClickedCancel: () => (busy ? $.model : close()),
			DismissedDialog: () => (busy ? $.model : close()),
			SettledRequest: ({ outcome }) =>
				outcome.request !== model.saving || outcome._tag === "Pending"
					? $.model
					: outcome._tag === "Accepted"
						? $.evolve({ saving: null, refused: null, confirmingDelete: false, seed: null }).emit(
								FieldEditorEvents.RequestedClose(),
							)
						: $.evolve({ saving: null, refused: outcome.reason, confirmingDelete: false }),
		})
	},
	view: (h, model) => {
		const props = h.props
		const { draft } = model
		const busy = model.saving !== null
		const problems = model.tried ? fieldProblems(draft, props) : {}
		const editing = props.field !== null
		const titleId = h.id("title")
		const id = (part: string) => h.id(part)
		const others = props.fields.filter((f) => f.key !== props.field?.key)
		const notes = conversionNotes(draft, props.field)

		const kindEntries: ReadonlyArray<MenuEntry> = kindGroups.flatMap(({ group, label, kinds }, i): ReadonlyArray<MenuEntry> => [
			...(i === 0 ? [] : [{ _tag: "Separator" } as const]),
			{
				_tag: "Radio",
				group,
				label: t(h, label),
				value: kinds.includes(draft.kind) ? draft.kind : null,
				options: kinds.map((kind) => ({ value: kind, label: `${kindGlyph[kind]}   ${kindLabel[kind]}` })),
			},
		])

		const selectOf = (
			attrs: { readonly id: string; readonly "aria-describedby"?: string | undefined; readonly "aria-invalid"?: "true" | undefined },
			value: string,
			options: ReadonlyArray<{ readonly value: string; readonly label: string }>,
			onPick: (value: string) => FieldEditorMessage,
			placeholder?: string,
		) =>
			Select(h, { invalid: attrs["aria-invalid"] === "true" })
				.attrs({ ...attrs, disabled: busy ? "" : undefined })
				.value(value)
				.on("change", ({ value }) => onPick(value))
				.children(
					placeholder !== undefined && h.option.attrs({ value: "", disabled: "" }).children(placeholder),
					...options.map((o) => h.option.key(o.value).attrs({ value: o.value }).children(o.label)),
				)

		const numberFormat = (title: string) =>
			h.div.key("format").attrs(sx(styles.section)).children(
				h.div.attrs(sx(styles.sectionHead)).children(h.p.attrs(sx(styles.sectionTitle)).children(title)),
				FormField(h, { id: id("style"), label: t(h, "fieldEditor.showAs"), group: true }, (field) =>
					SegmentedControl(h, {
						key: "style",
						field,
						size: "sm",
						fullWidth: true,
						value: draft.format.style,
						disabled: busy,
						options: [
							{ value: "number", label: t(h, "fieldEditor.number") },
							{ value: "integer", label: t(h, "fieldEditor.integer") },
							{ value: "percent", label: t(h, "fieldEditor.percent") },
							{ value: "currency", label: t(h, "fieldEditor.currency") },
						],
						onChange: (value) =>
							FieldEditorMessage.PickedNumberStyle({
								style: value === "integer" || value === "percent" || value === "currency" ? value : "number",
							}),
					}),
				),
				h.div.attrs(sx(styles.grid2)).children(
					draft.format.style === "currency" &&
						FormField(h, { id: id("currency"), label: t(h, "fieldEditor.currency") }, (attrs) =>
							selectOf(attrs, draft.format.currency ?? "USD", currencies.map((c) => ({ value: c, label: c })), (currency) =>
								FieldEditorMessage.PickedCurrency({ currency }),
							),
						),
					draft.format.style !== "integer" &&
						FormField(h, { id: id("decimals"), label: t(h, "fieldEditor.decimals") }, (attrs) =>
							selectOf(
								attrs,
								draft.format.decimals === undefined ? "auto" : String(draft.format.decimals),
								[{ value: "auto", label: t(h, "fieldEditor.automatic") }, ...[0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }))],
								(value) => FieldEditorMessage.PickedDecimals({ decimals: value === "auto" ? null : Number(value) }),
							),
						),
				),
				h.div.attrs({ "aria-live": "polite", ...sx(styles.preview) }).children(
					h.span.attrs(sx(styles.previewLabel)).children(t(h, "fieldEditor.preview")),
					h.span.attrs(sx(styles.previewValue)).children(formatPreview(draft.format, localeOf(h, props.locale))),
				),
			)

		const settings = (() => {
			switch (draft.kind) {
				case "select":
				case "multiSelect":
					return h.div.key("choices").attrs(sx(styles.section)).children(
						h.div.attrs(sx(styles.sectionHead)).children(
							h.p.attrs({ id: id("choices-title"), ...sx(styles.sectionTitle) }).children(t(h, "fieldEditor.choices")),
							h.button
								.attrs({ type: "button", disabled: busy ? "" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
								.on("click", FieldEditorMessage.ClickedAddChoice())
								.children(t(h, "fieldEditor.addChoice")),
						),
						h.ol.attrs({ "aria-labelledby": id("choices-title"), ...sx(styles.choices) }).children(
							...draft.options.map((option, index) => {
								const tone = option.tone ?? "gray"
								const swatchesId = id(`tone-${index}`)
								const name = option.label.trim() === "" ? `Choice ${index + 1}` : option.label
								return h.li
									.key(`${index}`)
									.attrs(sx(styles.choice))
									.dropTarget({ accepts: [CHOICE_DRAG], dropEffect: "move" })
									.on("drop", ({ data, y, height }) => {
										const from = Number(data[CHOICE_DRAG])
										return Number.isInteger(from) && from !== index
											? FieldEditorMessage.DroppedChoice({ from, to: index, after: y > height / 2 })
											: undefined
									})
									.children(
									h.span
										.attrs({
											"aria-hidden": "true",
											title: t(h, "fieldEditor.dragToReorder"),
											...sx(styles.handle),
										})
										.draggable({ [CHOICE_DRAG]: String(index) }, { effectAllowed: "move" })
										.children("⠿"),
									PopoverTrigger(h, { target: swatchesId, style: styles.swatchButton })
										.attrs({ "aria-label": t(h, "fieldEditor.colorOfNameValue", { name, value: toneNames[tone] }) })
										.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, toneColor[tone]) })),
									Popover(h, {
										id: swatchesId,
										open: model.toneOpen === index,
										onOpenChange: (open) => FieldEditorMessage.ToggledTonePicker({ index, open }),
										label: t(h, "fieldEditor.colorOfName", { name }),
										children: [
											h.div.attrs({ role: "radiogroup", "aria-label": t(h, "fieldEditor.colorOfName", { name }), ...sx(styles.swatches) }).children(
												...optionTones.map((t) =>
													h.button
														.key(t)
														.attrs({
															type: "button",
															role: "radio",
															"aria-checked": t === tone ? "true" : "false",
															tabindex: t === tone ? "0" : "-1",
															"aria-label": toneNames[t],
															title: toneNames[t],
															...sx(styles.swatch, t === tone && styles.swatchOn),
														})
														.ref(Swatch.at(swatchKey(index, t)))
														.on("click", FieldEditorMessage.PickedChoiceTone({ index, tone: t }))
														.on(
															"keydown",
															({ key }) => (swatchKeys.includes(key) ? FieldEditorMessage.PressedSwatchKey({ index, key }) : undefined),
															{ preventDefault: true },
														)
														.children(
															h.span.attrs({ "aria-hidden": "true", ...sx(styles.swatchDot, toneColor[t]) }),
														),
												),
											),
										],
									}),
									Input(h, { invalid: problems.choices !== undefined && option.label.trim() === "", style: styles.choiceInput })
										.ref(ChoiceInput.at(String(index)))
										.attrs({
											type: "text",
											placeholder: t(h, "fieldEditor.choiceN", { n: index + 1 }),
											"aria-label": t(h, "fieldEditor.choiceN", { n: index + 1 }),
											"aria-keyshortcuts": "Enter Alt+ArrowUp Alt+ArrowDown",
											enterkeyhint: "next",
											readonly: busy ? "" : undefined,
										})
										.value(option.label)
										.on("input", ({ value }) => FieldEditorMessage.UpdatedChoiceLabel({ index, label: value }))
										.on(
											"keydown",
											({ key, alt, composing }) =>
												composing
													? undefined
													: key === "Enter" ||
														  (alt && (key === "ArrowUp" || key === "ArrowDown")) ||
														  (key === "Backspace" && option.label === "" && draft.options.length > 1)
														? FieldEditorMessage.PressedChoiceKey({ index, key, alt })
														: undefined,
											{ preventDefault: true },
										),
									h.button
										.attrs({
											type: "button",
											"aria-label": t(h, "fieldEditor.moveNameUp", { name }),
											"aria-disabled": index === 0 || busy ? "true" : undefined,
											...sx(styles.iconButton),
										})
										.on("click", FieldEditorMessage.ClickedMoveChoiceUp({ index }))
										.children("↑"),
									h.button
										.attrs({
											type: "button",
											"aria-label": t(h, "fieldEditor.moveNameDown", { name }),
											"aria-disabled": index === draft.options.length - 1 || busy ? "true" : undefined,
											...sx(styles.iconButton),
										})
										.on("click", FieldEditorMessage.ClickedMoveChoiceDown({ index }))
										.children("↓"),
									h.button
										.attrs({
											type: "button",
											"aria-label": t(h, "fieldEditor.removeName", { name }),
											"aria-disabled": busy ? "true" : undefined,
											...sx(styles.iconButton),
										})
										.on("click", FieldEditorMessage.ClickedRemoveChoice({ index }))
										.children("×"),
								)
							}),
						),
						problems.choices !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(problems.choices),
						h.p.attrs(sx(styles.hint)).children(t(h, "fieldEditor.enterAddsTheNext")),
						draft.options.some((o) => o.label.trim() !== "") &&
							h.div.attrs({ "aria-label": t(h, "fieldEditor.preview"), ...sx(styles.pills) }).children(
								...draft.options
									.filter((o) => o.label.trim() !== "")
									.map((o, i) => h.span.key(String(i)).children(Pill(h, { ...o, tone: o.tone ?? "gray" }))),
							),
					)
				case "number":
					return numberFormat("Number format")
				case "rating":
					return h.div.key("rating").attrs(sx(styles.section)).children(
						FormField(h, { id: id("max"), label: t(h, "fieldEditor.mostStars") }, (attrs) =>
							selectOf(
								attrs,
								String(ratingMax({ key: "", label: "", kind: "rating", max: draft.max })),
								[3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ value: String(n), label: String(n) })),
								(value) => FieldEditorMessage.PickedRatingMax({ max: Number(value) }),
							),
						),
						h.div.attrs({ "aria-live": "polite", ...sx(styles.preview) }).children(
							h.span.attrs(sx(styles.previewLabel)).children(t(h, "fieldEditor.preview")),
							h.span.attrs({ role: "img", "aria-label": t(h, "fieldEditor.ofMaxStars", { max: draft.max }) }).children(
								h.span.attrs(sx(styles.stars)).children("★".repeat(Math.min(3, draft.max))),
								h.span.attrs(sx(styles.starsOff)).children("★".repeat(Math.max(0, draft.max - 3))),
							),
						),
					)
				case "relation":
					return h.div.key("relation").attrs(sx(styles.section)).children(
						FormField(h, { id: id("target"), label: t(h, "fieldEditor.linksTo"), ...errorOf(problems.target) }, (attrs) =>
							selectOf(
								attrs,
								draft.target,
								(props.targets ?? []).map((t) => ({ value: t.value, label: t.label })),
								(target) => FieldEditorMessage.PickedTarget({ target }),
								"Pick a collection",
							),
						),
						FormField(h, { id: id("multiple"), label: t(h, "fieldEditor.linkMoreThanOne"), layout: "inline-end" }, (field) =>
							Switch(h, {
								checked: draft.multiple,
								disabled: busy,
								field,
								onToggle: (multiple) => FieldEditorMessage.ToggledMultiple({ multiple }),
							}),
						),
					)
				case "rollup": {
					const relations = relationsOf(props)
					const readable = targetFields(props, draft.rollupRelation)
					const read = readable.find((f) => f.key === draft.rollupField)
					return h.div.key("rollup").attrs(sx(styles.section)).children(
						relations.length === 0
							? h.p.attrs(sx(styles.hint)).children(t(h, "fieldEditor.aRollupReadsThrough"))
							: h.div.attrs(sx(styles.grid2)).children(
									FormField(h, { id: id("rollup-relation"), label: t(h, "fieldEditor.relation") }, (attrs) =>
										selectOf(
											attrs,
											draft.rollupRelation,
											relations.map((f) => ({ value: f.key, label: f.label })),
											(relation) => FieldEditorMessage.PickedRollupRelation({ relation }),
											"Pick a relation",
										),
									),
									FormField(h, { id: id("rollup-field"), label: t(h, "fieldEditor.field") }, (attrs) =>
										selectOf(
											attrs,
											draft.rollupField,
											readable.map((f) => ({ value: f.key, label: `${kindGlyph[f.kind]}  ${f.label}` })),
											(field) => FieldEditorMessage.PickedRollupField({ field }),
											draft.rollupRelation === "" ? "Pick a relation first" : "Pick a field",
										),
									),
									FormField(h, { id: id("aggregate"), label: t(h, "fieldEditor.calculate") }, (attrs) =>
										selectOf(
											attrs,
											draft.aggregate,
											RollupAggregate.literals.map((a) => ({ value: a, label: aggregateLabels[a] })),
											(value) =>
												FieldEditorMessage.PickedAggregate({
													aggregate: RollupAggregate.literals.find((a) => a === value) ?? "count",
												}),
										),
									),
								),
						problems.rollup !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(problems.rollup),
						h.p
							.attrs(sx(styles.hint))
							.children(t(h, "fieldEditor.givesTolowercase", { toLowerCase: t(h, resultLabels[rollupResult(draft.aggregate, read)]).toLowerCase() })),
					)
				}
				case "formula":
					return h.div.key("formula").attrs(sx(styles.section)).children(
						FormField(
							h,
							{ id: id("formula"), label: t(h, "fieldEditor.formula"), ...errorOf(problems.formula), description: "Refer to a field with prop(\"Name\")." },
							(attrs) =>
								Textarea(h, { invalid: problems.formula !== undefined, style: styles.code })
									.attrs({ ...attrs, spellcheck: "false", placeholder: t(h, "fieldEditor.propValuePropProbability"), readonly: busy ? "" : undefined })
									.value(draft.formula)
									.on("input", ({ value }) => FieldEditorMessage.UpdatedFormula({ formula: value })),
						),
						others.length > 0 &&
							h.div.attrs({ role: "group", "aria-label": t(h, "fieldEditor.insertAField"), ...sx(styles.refs) }).children(
								...others
									.filter((f) => !isComputedKind(f.kind) || f.key !== props.field?.key)
									.slice(0, 12)
									.map((f) =>
										h.button
											.key(f.key)
											.attrs({ type: "button", title: t(h, "fieldEditor.insertLabel", { label: f.label }), ...sx(styles.ref) })
											.on("click", FieldEditorMessage.ClickedInsertField({ key: f.key }))
											.children(f.label),
									),
							),
						FormField(h, { id: id("result"), label: t(h, "fieldEditor.gives"), group: true }, (field) =>
							SegmentedControl(h, {
								key: "result",
								field,
								size: "sm",
								fullWidth: true,
								value: draft.result,
								disabled: busy,
								options: ResultKind.literals.map((r) => ({ value: r, label: t(h, resultLabels[r]) })),
								onChange: (value) =>
									FieldEditorMessage.PickedResult({ result: ResultKind.literals.find((r) => r === value) ?? "text" }),
							}),
						),
						draft.result === "date" &&
							h.div.attrs(sx(styles.preview)).children(
								h.span.attrs(sx(styles.previewLabel)).children(t(h, "fieldEditor.preview")),
								h.span.attrs(sx(styles.previewValue)).children(formatDate("2026-12-18", localeOf(h, props.locale))),
							),
					)
				default:
					return null
			}
		})()

		const resultFormat =
			(draft.kind === "formula" && draft.result === "number") ||
			(draft.kind === "rollup" &&
				rollupResult(draft.aggregate, targetFields(props, draft.rollupRelation).find((f) => f.key === draft.rollupField)) ===
					"number")

		const title = editing ? `Edit ${props.field?.label ?? "field"}` : "New field"
		const description = editing ? "Changes apply to every view of this collection." : "A field every record in this collection has."
		const body = DialogBody(h, [
					h.div.attrs(sx(styles.body)).children(
						h.div.attrs(sx(styles.row)).children(
							FormField(h, { id: id("name"), label: t(h, "fieldEditor.name"), ...errorOf(problems.name) }, (attrs) =>
								Input(h, { invalid: problems.name !== undefined, style: styles.compact })
									.attrs({
										...attrs,
										type: "text",
										autocomplete: "off",
										placeholder: t(h, "fieldEditor.fieldName"),
										autofocus: "",
										readonly: busy ? "" : undefined,
									})
									.value(draft.name)
									.on("input", ({ value }) => FieldEditorMessage.UpdatedName({ name: value })),
							),
							FormField(h, { id: id("kind"), label: t(h, "fieldEditor.type"), group: true }, () =>
								Menu(h, {
									key: "kind",
									props: {
										label: `${kindGlyph[draft.kind]}   ${kindLabel[draft.kind]}`,
										entries: kindEntries,
										align: "end",
										disabled: busy,
									},
									onEmit: only({
										RequestedPickRadio: ({ value }) => {
											const kind = fieldKinds.find((k) => k === value)
											return kind === undefined ? undefined : FieldEditorMessage.PickedKind({ kind })
										},
									}),
								}),
							),
						),
						FormField(h, { id: id("description"), label: t(h, "fieldEditor.description") }, (attrs) =>
							Input(h, { style: styles.compact })
								.attrs({
									...attrs,
									type: "text",
									placeholder: t(h, "fieldEditor.whatItSFor"),
									readonly: busy ? "" : undefined,
								})
								.value(draft.description)
								.on("input", ({ value }) => FieldEditorMessage.UpdatedDescription({ description: value })),
						),
						settings,
						resultFormat && numberFormat("Result format"),
						h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.warning) }).children(
								notes.length > 0 ? [h.p.attrs(sx(styles.warningTitle)).children(t(h, "fieldEditor.whenYouSave")),
								...notes.map((note, i) => h.p.key(String(i)).attrs(sx(styles.warningText)).children(note))] : null,
							),
						model.refused !== null && h.p.attrs({ role: "alert", ...sx(styles.alert) }).children(model.refused),
					),
				])
		const footer = [
					model.confirmingDelete
						? h.div.attrs(sx(styles.footer)).children(
								h.p
									.attrs({ role: "alert", ...sx(styles.confirm) })
									.children(t(h, "fieldEditor.deleteValueEveryRecord", { value: (props.field?.label ?? t(h, "fieldEditor.thisField")) })),
								h.button
									.attrs({ type: "button", ...sx(...buttonStyle({ size: "md", emphasis: "ghost" })) })
									.on("click", FieldEditorMessage.ClickedKeepField())
									.children(t(h, "fieldEditor.keep")),
								h.button
									.attrs({
										type: "button",
										"aria-disabled": busy ? "true" : undefined,
										...sx(...buttonStyle({ size: "md", tone: "danger" })),
									})
									.on("click", FieldEditorMessage.ClickedConfirmDelete())
									.children(ButtonLabel(h, busy, t(h, "fieldEditor.deleteField"), t(h, "fieldEditor.deleting"))),
							)
						: h.div.attrs(sx(styles.footer)).children(
								editing &&
									allows(props.can, "delete") &&
									h.button
										.attrs({
											type: "button",
											"aria-disabled": busy ? "true" : undefined,
											...sx(...buttonStyle({ size: "md", emphasis: "ghost", tone: "danger" })),
										})
										.on("click", FieldEditorMessage.ClickedDeleteField())
										.children(t(h, "fieldEditor.deleteField")),
								h.span.attrs(sx(styles.spacer)),
								h.button
									.attrs({ type: "button", ...sx(...buttonStyle({ size: "md", emphasis: "ghost" })) })
									.on("click", FieldEditorMessage.ClickedCancel())
									.children(t(h, "fieldEditor.cancel")),
								h.button
									.attrs({
										type: "submit",
										"aria-disabled": busy ? "true" : undefined,
										...sx(...buttonStyle({ size: "md", tone: "primary" })),
									})
									.children(ButtonLabel(h, busy, (editing ? t(h, "fieldEditor.saveField") : t(h, "fieldEditor.createField")), t(h, "fieldEditor.saving"))),
							),
		]
		if (props.inline === true) {
			return h.section.attrs({ "aria-labelledby": titleId, hidden: props.open ? undefined : "", ...sx(styles.inline, !props.open && styles.closed) }).children(
				h.form
					.attrs({ novalidate: "", "aria-busy": busy ? "true" : undefined, ...sx(styles.form) })
					.on("submit", FieldEditorMessage.SubmittedField())
					.children(
						h.header.attrs(sx(styles.inlineHeader)).children(
							h.h2.attrs({ id: titleId, ...sx(styles.inlineTitle) }).children(title),
							h.p.attrs(sx(styles.inlineDescription)).children(description),
						),
						body,
						footer,
					),
			)
		}
		return Dialog(h, {
			open: props.open,
			onOpenChange: () => FieldEditorMessage.DismissedDialog(),
			title,
			description,
			onSubmit: FieldEditorMessage.SubmittedField(),
			children: body,
			footer,
		})
	},
})
