import { Component, UiSchema, Validation } from "effect/ui"
import { Option, Schema } from "effect"
import { directionSource, inlineKey, readingDirection } from "./direction/key.ts"
import { Outcome } from "./domain/Outcome.ts"
import {
	type Condition,
	type FormConfig,
	type FormField,
	isComputedKind,
	Item,
	Property,
	RecordViewEvents,
	Value,
	viewOf,
	ViewInput,
} from "./domain/Record.ts"
import { matches, ratingMax, TITLE } from "./domain/RecordQuery.ts"
import { localeSource } from "./locale/key.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { themeSource } from "./theme/key.ts"

// The form view with no host: what it asks, the values as its controls hold them, the rules a
// response must meet, and the update that fills, checks and submits it. `Html.component(FormViewLogic)`
// draws it in the browser and moves focus; `Native.component(FormViewLogic)` draws it on a phone.

// --- props, model, messages ---------------------------------------------------------------------

export const FormViewProps = /* @__PURE__ */ Schema.Struct({
	/** this form's id for agents, unique on the page; `form:<label>` by default */
	agentId: Schema.optional(Schema.String),
	/** the form's accessible name, and its title when the view has no form config */
	label: Schema.String,
	/** the collection's records; a form doesn't show them, but takes them like every record view */
	records: Schema.Array(Item),
	/** the collection's fields; the form asks for the ones its view lists */
	fields: Schema.Array(Property),
	/** the view; `view.form` says what the form asks */
	view: Schema.optional(ViewInput),
	/** the app's answer to the latest `RequestedSubmit`; null until there is one */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
})
export type FormViewProps = typeof FormViewProps.Type

/** What the form holds while it's being filled, as Effect UI's `Validation.State` keeps it. */
export const FormState = /* @__PURE__ */ Schema.Struct({
	values: Schema.Record(Schema.String, Value),
	edited: Schema.Array(Schema.String),
	touched: Schema.Array(Schema.String),
	submitted: Schema.Boolean,
	rejected: Schema.Record(Schema.String, Schema.Array(Schema.String)),
})
export type FormState = typeof FormState.Type

export const FormViewModel = /* @__PURE__ */ Schema.Struct({
	form: FormState,
	/** what's typed but not yet a value: an attachment's link, a relation's search */
	drafts: Schema.Record(Schema.String, Schema.String),
	nonce: Schema.String,
	sequence: Schema.Number,
	/** the latest submitted request, until the person starts another response */
	request: Schema.NullOr(Schema.String),
	/** submitted with no `outcome` to wait for */
	done: Schema.Boolean,
	/** how many submits were tried, so each failed one announces its errors again */
	attempt: Schema.Number,
})
export type FormViewModel = typeof FormViewModel.Type

export const FormViewMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a control's new value; agents fill fields with it too */
	UpdatedField: { field: Schema.String, value: Value },
	/** a choice chip or a relation's row, ticked or unticked */
	ToggledChoice: { field: Schema.String, choice: Schema.String },
	/** an arrow, Home or End on a choice card or a star */
	PressedChoiceKey: { field: Schema.String, from: Schema.String, pressed: Schema.String },
	LeftField: { field: Schema.String },
	UpdatedDraft: { field: Schema.String, text: Schema.String },
	AddedLink: { field: Schema.String },
	RemovedLink: { field: Schema.String, url: Schema.String },
	ClickedErrorLink: { field: Schema.String },
	SubmittedForm: {},
	ClickedSubmitAnother: {},
})
export type FormViewMessage = typeof FormViewMessage.Type

export const FormViewEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	...RecordViewEvents,
	/** one response: every asked value and the form's `defaults`; answer through `outcome` */
	RequestedSubmit: { request: Schema.String, values: Schema.Record(Schema.String, Value) },
})
export type FormViewEvents = typeof FormViewEvents.Type

// --- the fields a form asks ----------------------------------------------------------------------

/** One question: the form's settings for it and the field it fills. */
export interface Asked {
	readonly key: string
	readonly label: string
	readonly help: string | undefined
	readonly required: boolean
	readonly field: Property
	/** asked only while an earlier answer meets this */
	readonly when: Condition | undefined
}

/** The form's config: the view's, or every field it can ask when the view has none. */
export const formOf = (props: Pick<FormViewProps, "label" | "fields" | "view">): FormConfig =>
	viewOf(props.view, "form").form ?? {
		title: props.label,
		fields: props.fields.filter((f) => !isComputedKind(f.kind)).map((f) => ({ key: f.key })),
	}

const titleField = (label: string): Property => ({ key: TITLE, label, kind: "text" })

/** The questions, in the form's order: listed, not hidden, a known field, never computed. */
export const askedFields = (props: Pick<FormViewProps, "label" | "fields" | "view">): ReadonlyArray<Asked> =>
	formOf(props).fields.flatMap((entry: FormField) => {
		if (entry.hidden === true) return []
		const field = entry.key === TITLE ? titleField(entry.label ?? "Title") : props.fields.find((f) => f.key === entry.key)
		if (field === undefined || isComputedKind(field.kind)) return []
		return [{
			key: entry.key,
			label: entry.label ?? field.label,
			help: entry.help ?? field.description,
			required: entry.required === true,
			field,
			when: entry.when,
		}]
	})

/**
 * The questions shown for these answers: each one whose `when` holds, read in order, so a question
 * that depends on a hidden one is hidden too.
 */
export const shownFields = (
	props: Pick<FormViewProps, "label" | "fields" | "view">,
	held: Readonly<Record<string, Value>>,
): ReadonlyArray<Asked> => {
	const asked = askedFields(props)
	if (asked.every((a) => a.when === undefined)) return asked
	const answers: Record<string, Value> = { ...formOf(props).defaults }
	const shown: Array<Asked> = []
	for (const a of asked) {
		const show =
			a.when === undefined ||
			matches({ id: "response", title: "", values: answers }, { conditions: [a.when], match: "all" }, [
				...props.fields,
				...asked.filter((q) => q.key === TITLE).map((q) => q.field),
			])
		if (show) {
			shown.push(a)
			answers[a.key] = submittedValue(a.field, held[a.key] ?? null)
		}
	}
	return shown
}

/** A text field that reads like a long answer gets a text area. */
const LONG = /descri|detail|note|message|comment|steps|summary|context|feedback|explain|why|reproduce/iu
export const isLongText = (asked: Asked) =>
	asked.field.kind === "text" && asked.key !== TITLE && (LONG.test(asked.key) || LONG.test(asked.label))

/** Select cards for a few choices, a native select for more. */
export const choiceCards = (field: Property) => field.kind === "select" && (field.options?.length ?? 0) <= 5

// --- values as the controls hold them -----------------------------------------------------------

/** A value as its control holds it: numbers as typed text, choices as "", lists as arrays. */
export const heldValue = (field: Property, value: Value | undefined): Value => {
	const v = value ?? null
	switch (field.kind) {
		case "checkbox":
			return v === true || v === "true"
		case "rating": {
			const n = typeof v === "number" ? v : Number(v)
			return Number.isFinite(n) ? n : 0
		}
		case "multiSelect":
		case "relation":
		case "attachment":
			return Array.isArray(v) ? v : typeof v === "string" && v !== "" ? [v] : []
		case "number":
			if (typeof v === "number") return String(field.format?.style === "percent" ? Math.round(v * 10000) / 100 : v)
			return typeof v === "string" ? v : ""
		default:
			return v === null || Array.isArray(v) ? "" : String(v)
	}
}

/** Whether a held value is empty: no text, no choice, no stars, an unticked box. */
export const heldEmpty = (value: unknown): boolean =>
	value === null ||
	value === undefined ||
	value === false ||
	value === 0 ||
	(typeof value === "string" && value.trim() === "") ||
	(Array.isArray(value) && value.length === 0)

const numberOf = (text: string): number => Number(text.trim().replace(/[\s,%$€£¥]/gu, ""))

/** A held value as the record's value, for `RequestedSubmit`. */
export const submittedValue = (field: Property, held: Value): Value => {
	if (heldEmpty(held)) return field.kind === "checkbox" ? false : field.kind === "multiSelect" || field.kind === "relation" || field.kind === "attachment" ? [] : null
	switch (field.kind) {
		case "number": {
			const n = numberOf(String(held))
			return field.format?.style === "percent" ? n / 100 : n
		}
		case "rating":
			return Number(held)
		case "checkbox":
			return held === true
		case "text":
			return typeof held === "string" ? held.trim() : held
		default:
			return typeof held === "string" ? held.trim() : held
	}
}

/** The form's values to submit: `defaults` first, then every asked field. */
export const responseValues = (
	props: Pick<FormViewProps, "label" | "fields" | "view">,
	held: Readonly<Record<string, Value>>,
): Record<string, Value> => {
	const values: Record<string, Value> = { ...formOf(props).defaults }
	// a question its condition hides sends nothing, even if it was answered before
	for (const asked of shownFields(props, held)) values[asked.key] = submittedValue(asked.field, held[asked.key] ?? null)
	return values
}

const initialValues = (props: Pick<FormViewProps, "label" | "fields" | "view">): Record<string, Value> => {
	const defaults = formOf(props).defaults ?? {}
	return Object.fromEntries(askedFields(props).map((a) => [a.key, heldValue(a.field, defaults[a.key])]))
}

// --- validation ----------------------------------------------------------------------------------

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u
const PHONE = /^\+?[\d\s().-]{7,}$/u
const LINK = /^(https?:\/\/)?[^\s/]+\.[^\s]+$/iu

type Rule = Validation.Rule<unknown>
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "")

export const isLink = (value: string) => LINK.test(value.trim())

/** The rules a field's value must meet, beyond being filled when required. */
const rulesOf = (field: Property): ReadonlyArray<Rule> => {
	switch (field.kind) {
		case "email":
			return [[(v) => EMAIL.test(text(v)), "Enter an email address, like name@company.com."]]
		case "url":
			return [[(v) => isLink(text(v)), "Enter a web address, like https://example.com."]]
		case "phone":
			return [[(v) => PHONE.test(text(v)), "Enter a phone number with at least 7 digits."]]
		case "number":
			return [[(v) => Number.isFinite(numberOf(text(v))), "Enter a number, like 1200 or 12.5."]]
		case "date":
			return [[(v) => !Number.isNaN(new Date(text(v)).getTime()), "Enter a date."]]
		case "rating": {
			const max = ratingMax(field)
			return [[(v) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= max, `Pick 1 to ${max} stars.`]]
		}
		case "attachment":
			return [[(v) => Array.isArray(v) && v.every((url) => isLink(String(url))), "Every link must be a web address."]]
		case "relation":
			return field.relation?.multiple === false
				? [[(v) => Array.isArray(v) && v.length <= 1, "Pick one."]]
				: []
		default:
			return []
	}
}

const requiredMessage = (asked: Asked): string => {
	// a question ("How urgent is this?") doesn't read well inside a sentence
	const named = asked.label.endsWith("?") ? null : asked.label.toLowerCase()
	switch (asked.field.kind) {
		case "select":
		case "person":
		case "multiSelect":
		case "relation":
			return named === null ? "Choose an answer." : `Choose ${named}.`
		case "rating":
			return "Pick a rating."
		case "checkbox":
			return "Tick this box to continue."
		case "attachment":
			return "Add at least one link."
		default:
			return named === null ? "Answer this question." : `${asked.label} is required.`
	}
}

/** An error as the summary lists it: the message alone when it names the field already. */
export const summaryLine = (asked: Asked, message: string) =>
	message.toLowerCase().includes(asked.label.toLowerCase())
		? message
		: // a question already ends in its own mark: "Where should we reply? Answer this question."
			`${asked.label}${/[?.!:]$/u.test(asked.label.trim()) ? "" : ":"} ${message}`

interface FormRules {
	readonly change: (self: FormState, name: string, value: Value) => FormState
	readonly blur: (self: FormState, name: string) => FormState
	readonly submit: (self: FormState) => FormState
	readonly reject: (self: FormState, errors: Readonly<Record<string, ReadonlyArray<string>>>) => FormState
	readonly validate: (self: FormState) => Validation.Validated<Readonly<Record<string, Value>>>
}

const signature = (asked: ReadonlyArray<Asked>) =>
	JSON.stringify(asked.map((a) => [a.key, a.label, a.required, a.field.kind, a.field.max, a.field.relation?.multiple]))

const memo = new Map<string, FormRules>()

/** The form's `Validation`, built once per set of questions. */
export const rulesFor = (asked: ReadonlyArray<Asked>): FormRules => {
	const key = signature(asked)
	const known = memo.get(key)
	if (known !== undefined) return known
	const spec = Object.fromEntries(
		asked.map((a) => [a.key, {
			value: Value,
			required: a.required ? requiredMessage(a) : undefined,
			rules: rulesOf(a.field),
			isEmpty: heldEmpty,
		}]),
	)
	const made = Validation.make(spec as never, { mode: "onBlur" }) as unknown as FormRules
	if (memo.size > 50) memo.clear()
	memo.set(key, made)
	return made
}

/** The form's state with a slot for every asked field, so a changed config never misses one. */
export const stateOf = (model: FormViewModel, asked: ReadonlyArray<Asked>): FormState => {
	const missing = asked.filter((a) => !Object.hasOwn(model.form.values, a.key))
	return missing.length === 0
		? model.form
		: {
				...model.form,
				values: { ...model.form.values, ...Object.fromEntries(missing.map((a) => [a.key, heldValue(a.field, null)])) },
			}
}

/** Every question's state, and the questions shown for the answers so far. */
export const questionsOf = (props: FormViewProps, model: FormViewModel) => {
	const all = askedFields(props)
	const state = stateOf(model, all)
	return { all, shown: shownFields(props, state.values), state }
}

/** Each asked field's shown error, in the form's order. */
export const errorsOf = (model: FormViewModel, props: FormViewProps) => {
	const { shown: asked, state } = questionsOf(props, model)
	const validated = rulesFor(asked).validate(state)
	return asked.flatMap((a) => {
		const result = validated.fields[a.key]
		return result?._tag === "Invalid" ? [{ field: a.key, label: a.label, message: result.errors[0] }] : []
	})
}

// --- the form's state ----------------------------------------------------------------------------

export type FormPhase = "closed" | "open" | "submitting" | "refused" | "submitted"

export const phaseOf = (model: FormViewModel, props: FormViewProps): FormPhase => {
	if (formOf(props).closed !== undefined) return "closed"
	if (model.done) return "submitted"
	if (model.request === null) return "open"
	const outcome = props.outcome
	if (outcome == null || outcome.request !== model.request) return "submitting"
	return outcome._tag === "Accepted" ? "submitted" : outcome._tag === "Refused" ? "refused" : "submitting"
}

export const fillable = (phase: FormPhase) => phase === "open" || phase === "refused"

export const initModel = (props: FormViewProps, nonce: string, sequence: number): FormViewModel => ({
	form: { values: initialValues(props), edited: [], touched: [], submitted: false, rejected: {} },
	drafts: {},
	nonce,
	sequence,
	request: null,
	done: false,
	attempt: 0,
})

/** The values a choice card group or a rating moves through with the arrows. */
export const choiceValues = (field: Property): ReadonlyArray<string> =>
	field.kind === "rating"
		? Array.from({ length: ratingMax(field) }, (_, i) => String(i + 1))
		: (field.options ?? []).map((o) => o.value)

export const heldChoice = (field: Property, held: Value): string =>
	field.kind === "rating" ? (typeof held === "number" && held > 0 ? String(held) : "") : typeof held === "string" ? held : ""

// --- update helpers ------------------------------------------------------------------------------

/** A question shown now, by key: a hidden one takes no answer. */
export const askedOf = (props: FormViewProps, model: FormViewModel, key: string) =>
	questionsOf(props, model).shown.find((a) => a.key === key)
/** The questions shown now. */
export const shownNow = (props: FormViewProps, model: FormViewModel) => questionsOf(props, model).shown

/** A value from a control or an agent, as the field's control holds it. */
export const toHeld = (asked: Asked, value: Value): Value => heldValue(asked.field, value)

// --- the component, with no view -----------------------------------------------------------------

const FormViewDefinition = /* @__PURE__ */ Component.define({
	name: "FormView",
	props: FormViewProps,
	model: FormViewModel,
	message: FormViewMessage,
	events: FormViewEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, direction: directionSource, theme: themeSource },
	slots: ["share"],
})

/** The form with no view: `Html.component(FormViewLogic)` and `Native.component(FormViewLogic)` draw it. */
export const FormViewLogic = /* @__PURE__ */ FormViewDefinition.logic({
	// mounted with an answer already (the person responded before a reload), the form starts there
	init: ($) => ({ ...initModel($.props, makeRequestNonce(), 0), request: $.props.outcome?.request ?? null }),
	update: {
		UpdatedField: ($, { field, value }) => {
			const asked = askedOf($.props, $.model, field)
			if (asked === undefined || !fillable(phaseOf($.model, $.props))) return $.model
			const rules = rulesFor(shownNow($.props, $.model))
			return $.evolve({ form: rules.change(stateOf($.model, askedFields($.props)), field, toHeld(asked, value)) })
		},
		ToggledChoice: ($, { field, choice }) => {
			const asked = askedOf($.props, $.model, field)
			if (asked === undefined || !fillable(phaseOf($.model, $.props))) return $.model
			if (!(asked.field.options ?? []).some((o) => o.value === choice)) return $.model
			const all = shownNow($.props, $.model)
			const state = stateOf($.model, all)
			const held = state.values[field]
			const list = Array.isArray(held) ? held : []
			const single = asked.field.kind === "relation" && asked.field.relation?.multiple === false
			const next = list.includes(choice) ? list.filter((v) => v !== choice) : single ? [choice] : [...list, choice]
			return $.evolve({ form: rulesFor(all).change(state, field, next) })
		},
		PressedChoiceKey: ($, { field, from, pressed }) => {
			const asked = askedOf($.props, $.model, field)
			if (asked === undefined || !fillable(phaseOf($.model, $.props))) return $.model
			const values = choiceValues(asked.field)
			const at = values.indexOf(from)
			if (values.length === 0) return $.model
			const inline = inlineKey(pressed, readingDirection($.reads))
			const forward = inline === "ArrowRight" || pressed === "ArrowDown"
			const back = inline === "ArrowLeft" || pressed === "ArrowUp"
			const index = pressed === "Home" ? 0 : pressed === "End" ? values.length - 1 : forward ? (at + 1) % values.length : back ? (at - 1 + values.length) % values.length : at
			const next = values[index]!
			const all = shownNow($.props, $.model)
			const value = asked.field.kind === "rating" ? Number(next) : asked.field.kind === "relation" ? [next] : next
			return $.evolve({ form: rulesFor(all).change(stateOf($.model, all), field, value) })
		},
		LeftField: ($, { field }) => {
			const all = shownNow($.props, $.model)
			if (!all.some((a) => a.key === field) || !fillable(phaseOf($.model, $.props))) return $.model
			// tabbing past an empty field says nothing: "Answer this question" waits for a submit
			const state = stateOf($.model, all)
			if (heldEmpty(state.values[field])) return $.model
			return $.evolve({ form: rulesFor(all).blur(state, field) })
		},
		UpdatedDraft: ($, { field, text }) => {
			const { [field]: _, ...rejected } = $.model.form.rejected
			const asked = askedOf($.props, $.model, field)
			return $.evolve({
				drafts: { ...$.model.drafts, [field]: text },
				form: asked?.field.kind === "attachment" ? { ...$.model.form, rejected } : $.model.form,
			})
		},
		AddedLink: ($, { field }) => {
			const asked = askedOf($.props, $.model, field)
			if (asked === undefined || asked.field.kind !== "attachment" || !fillable(phaseOf($.model, $.props))) return $.model
			const all = shownNow($.props, $.model)
			const rules = rulesFor(all)
			const state = stateOf($.model, all)
			const draft = ($.model.drafts[field] ?? "").trim()
			if (draft === "") return $.model
			if (!isLink(draft)) {
				return $.evolve({ form: rules.reject(rules.blur(state, field), { [field]: ["Enter a full link, like https://example.com/file.pdf."] }) })
			}
			const url = /^https?:\/\//iu.test(draft) ? draft : `https://${draft}`
			const held = state.values[field]
			const list = Array.isArray(held) ? held : []
			return $.evolve({
				drafts: { ...$.model.drafts, [field]: "" },
				form: rules.change(state, field, list.includes(url) ? list : [...list, url]),
			})
		},
		RemovedLink: ($, { field, url }) => {
			const all = shownNow($.props, $.model)
			if (!fillable(phaseOf($.model, $.props))) return $.model
			const state = stateOf($.model, all)
			const held = state.values[field]
			if (!Array.isArray(held)) return $.model
			return $.evolve({ form: rulesFor(all).change(state, field, held.filter((u) => u !== url)) })
		},
		// the host moves focus to the field
		ClickedErrorLink: ($) => $.model,
		SubmittedForm: ($) => {
			const phase = phaseOf($.model, $.props)
			if (!fillable(phase)) return $.model
			const all = shownNow($.props, $.model)
			const rules = rulesFor(all)
			const state = rules.submit(stateOf($.model, all))
			const validated = rules.validate(state)
			if (Option.isNone(validated.value)) {
				return $.evolve({ form: state, attempt: $.model.attempt + 1 })
			}
			const request = `${$.model.nonce}.${$.model.sequence}`
			const values = responseValues($.props, state.values)
			return $.evolve({
				form: state,
				sequence: $.model.sequence + 1,
				request,
				done: $.props.outcome === undefined,
				attempt: 0,
			}).emit(FormViewEvents.RequestedSubmit({ request, values }))
		},
		ClickedSubmitAnother: ($) => {
			if (phaseOf($.model, $.props) !== "submitted") return $.model
			return $.evolve(initModel($.props, $.model.nonce, $.model.sequence))
		},
	},
})
