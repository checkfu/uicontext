import { Component, Subscription, UiSchema } from "effect/ui"
import { Schema, Stream } from "effect"
import { directionSource } from "./direction/key.ts"
import { Outcome } from "./domain/Outcome.ts"
import { allows, Can } from "./domain/Permission.ts"
import {
	isComputedKind,
	NumberFormat,
	OptionTone,
	Property,
	PropertyKind,
	PropertyOption,
	ResultKind,
	RollupAggregate,
} from "./domain/Record.ts"
import { formatNumber, kindLabel } from "./domain/RecordQuery.ts"
import { localeSource } from "./locale/key.ts"
import type { fieldEditorLabels } from "./locale/en/fieldEditor.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { themeSource } from "./theme/key.ts"

// Field Editor's logic, shared by every host: the field being drafted, its checks, and the save or
// delete it asks for. The editor keeps the draft; nothing changes until Save, which asks for the
// whole field as `RequestedSaveField`. The app answers through `outcome`: while it's pending the
// editor is busy, accepted closes it (`RequestedClose`), refused shows the reason. The browser draws
// it in a dialog (./FieldEditor.ts), a phone in a sheet (./native/FieldEditor.ts).

type LabelKey = keyof typeof fieldEditorLabels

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

export const FieldEditorMessageFields = {
	OpenedEditor: {},
	UpdatedName: { name: Schema.String },
	PickedKind: { kind: PropertyKind },
	UpdatedDescription: { description: Schema.String },
	ClickedAddChoice: {},
	UpdatedChoiceLabel: { index: Schema.Number, label: Schema.String },
	ToggledTonePicker: { index: Schema.Number, open: Schema.Boolean },
	PickedChoiceTone: { index: Schema.Number, tone: OptionTone },
	ClickedMoveChoiceUp: { index: Schema.Number },
	ClickedMoveChoiceDown: { index: Schema.Number },
	ClickedRemoveChoice: { index: Schema.Number },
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
}

/** What every host's editor takes; the browser adds its keys on top. */
export const FieldEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum(FieldEditorMessageFields)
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

export const toneNames: Record<OptionTone, string> = {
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

export const resultLabels: Record<ResultKind, LabelKey> = { text: "fieldEditor.text", number: "fieldEditor.number", date: "fieldEditor.date", checkbox: "fieldEditor.checkbox" }

export const currencies = ["USD", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "INR", "BRL"]

export const kindGroups: ReadonlyArray<{ readonly group: string; readonly label: LabelKey; readonly kinds: ReadonlyArray<PropertyKind> }> = [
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

export const relationsOf = (props: FieldEditorProps) => props.fields.filter((f) => f.kind === "relation" && f.key !== props.field?.key)

export const targetFields = (props: Pick<FieldEditorProps, "fields" | "targets">, relationKey: string): ReadonlyArray<Property> => {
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

export const noProblems = (problems: Partial<Record<FieldProblem, string>>) => Object.keys(problems).length === 0

/** A sample value for the live preview of a number format. */
export const sampleNumber = (format: NumberFormat) => (format.style === "percent" ? 0.125 : 1234.5)

/** The field as it reads in a cell, for the preview line. */
export const formatPreview = (format: NumberFormat, locale?: string) =>
	formatNumber({ key: "preview", label: "Preview", kind: "number", format }, sampleNumber(format), locale)

export const moveIn = <A>(list: ReadonlyArray<A>, from: number, to: number): ReadonlyArray<A> => {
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

/** The tone a swatch key moves to from `tone`, or null for a key that moves nothing. */
export const toneAfterKey = (tone: OptionTone, key: string): OptionTone | null => {
	const at = Math.max(0, optionTones.indexOf(tone))
	const last = optionTones.length - 1
	// reading-order arrows: the host turns the key with `inlineKey` before it sends it (src/FieldEditor.ts)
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

// --- the logic ---------------------------------------------------------------------------------------

const FieldEditorDefinition = /* @__PURE__ */ Component.define({
	name: "FieldEditor",
	props: FieldEditorProps,
	model: FieldEditorModel,
	message: FieldEditorMessage,
	events: FieldEditorEvents,
	// swatch keys follow the reading direction; native reads the theme its provider shares
	reads: { locale: localeSource, direction: directionSource, theme: themeSource },
	restore: (model) => ({ ...model, saving: null, toneOpen: null, nonce: makeRequestNonce(), seq: 0 }),
})

/** The editor with no view. Hosts finish it with their own (`Html.component(FieldEditorLogic)`, `Native.component(FieldEditorLogic)`). */
export const FieldEditorLogic = FieldEditorDefinition.logic({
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
			ClickedMoveChoiceUp: ({ index }) => edit({ options: moveIn(model.draft.options, index, index - 1) }),
			ClickedMoveChoiceDown: ({ index }) => edit({ options: moveIn(model.draft.options, index, index + 1) }),
			ClickedRemoveChoice: ({ index }) => edit({ options: model.draft.options.filter((_, i) => i !== index) }),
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
})
