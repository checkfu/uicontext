import { Component, UiSchema, Validation } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Option, Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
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
import { Input, Select, Textarea } from "./FormControls.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { matches } from "./Filter.ts"
import { fileName, formatValue, ratingMax, TITLE } from "./Property.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { direction, inlineKey } from "./Direction.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { formViewLabels } from "./locale/en/formView.ts"

const { t, tParts } = labels(formViewLabels)

// Form View: a public form over a collection. Each response asks to create one record. It's the
// `form` layout of a View: `view.form` (a FormConfig) says which fields it asks, in what order, with
// what question, help and required mark, the hidden values every response carries (`defaults`),
// the submit label, the thank-you text, and whether the form is closed.
//
//   FormView(h, {
//     props: { label: "Request a demo", records, fields, view: { layout: "form", form }, outcome },
//     slots: { share: CopyButton(h, { props: { value: url, label: "Copy link" } }) },
//     onEmit: { RequestedSubmit: ({ request, values }) => Msg.SubmittedDemoRequest({ request, values }), ... },
//   })
//
// - Asks only the fields `form.fields` lists and doesn't hide; rollups and formulas are never asked.
//   List "title" to ask for the record's title.
// - A control per kind: text (a text area when the field reads like a long answer), number, date,
//   select (cards for five choices or fewer, else a select), multi-select (chips), person (a select),
//   checkbox, url, email and phone (typed inputs with autofill hints), rating (stars: a radio group,
//   arrows move), attachment (links, added one at a time) and relation (a searchable checklist of the
//   records it can link, from the field's options).
// - Validation (Effect UI `Validation`): required, email, URL, phone, number and rating range. A field
//   shows its error once the person leaves it, and every field shows after the first submit. A
//   submit with errors lists them in an alert and moves focus to the first invalid field.
// - Submitting emits `RequestedSubmit` with a request id and every value, `defaults` included (the
//   title under "title"). The app answers through `outcome`: Pending keeps the button busy, Accepted
//   shows the thank-you panel with "Submit another response", Refused shows the reason above the
//   form and keeps what the person typed. Leave `outcome` out and the form thanks the person at once.
//   Mounted with an outcome already (the person responded before a reload), it starts in that state.
// - `form.closed` shows its sentence and no fields.
// - Slot `share`: the app's share-link control (a read-only URL and a Copy Button), shown above the
//   form. Pass it only to the form's owner; people filling the form never see it.
// - Agents read the fields asked (with their values and choices), the errors and the state, and can
//   fill a field, submit, and start another response.

// --- props, model, messages ---------------------------------------------------------------------

export const FormViewProps = Schema.Struct({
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
export const FormState = Schema.Struct({
	values: Schema.Record(Schema.String, Value),
	edited: Schema.Array(Schema.String),
	touched: Schema.Array(Schema.String),
	submitted: Schema.Boolean,
	rejected: Schema.Record(Schema.String, Schema.Array(Schema.String)),
})
export type FormState = typeof FormState.Type

export const FormViewModel = Schema.Struct({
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

export const FormViewMessage = UiSchema.TaggedEnum({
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

export const FormViewEvents = UiSchema.TaggedEnum({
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
const summaryLine = (asked: Asked, message: string) =>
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
const stateOf = (model: FormViewModel, asked: ReadonlyArray<Asked>): FormState => {
	const missing = asked.filter((a) => !Object.hasOwn(model.form.values, a.key))
	return missing.length === 0
		? model.form
		: {
				...model.form,
				values: { ...model.form.values, ...Object.fromEntries(missing.map((a) => [a.key, heldValue(a.field, null)])) },
			}
}

/** Every question's state, and the questions shown for the answers so far. */
const questionsOf = (props: FormViewProps, model: FormViewModel) => {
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

const fillable = (phase: FormPhase) => phase === "open" || phase === "refused"

const initModel = (props: FormViewProps, nonce: string, sequence: number): FormViewModel => ({
	form: { values: initialValues(props), edited: [], touched: [], submitted: false, rejected: {} },
	drafts: {},
	nonce,
	sequence,
	request: null,
	done: false,
	attempt: 0,
})

// --- focus ---------------------------------------------------------------------------------------

const InputRef = Html.ref("FormView.input", "input")
const TextareaRef = Html.ref("FormView.textarea", "textarea")
const SelectRef = Html.ref("FormView.select", "select")
const ChoiceRef = Html.ref("FormView.choice", "button")
const FieldRef = Html.ref("FormView.field", "div")
const silent = () => Component.noop

/** The values a choice card group or a rating moves through with the arrows. */
const choiceValues = (field: Property): ReadonlyArray<string> =>
	field.kind === "rating"
		? Array.from({ length: ratingMax(field) }, (_, i) => String(i + 1))
		: (field.options ?? []).map((o) => o.value)

const heldChoice = (field: Property, held: Value): string =>
	field.kind === "rating" ? (typeof held === "number" && held > 0 ? String(held) : "") : typeof held === "string" ? held : ""

/** Focuses the control a person would type or pick in first, for a field. */
const focusField = (asked: Asked, held: Value) => {
	const field = asked.field
	switch (field.kind) {
		case "checkbox":
			return HtmlCommand.focus(FieldRef.at(asked.key), silent)
		case "rating":
		case "multiSelect":
			return HtmlCommand.focus(
				ChoiceRef.at(`${asked.key}:${field.kind === "rating" ? heldChoice(field, held) || "1" : (field.options?.[0]?.value ?? "")}`),
				silent,
			)
		case "select":
			return choiceCards(field)
				? HtmlCommand.focus(ChoiceRef.at(`${asked.key}:${heldChoice(field, held) || (field.options?.[0]?.value ?? "")}`), silent)
				: HtmlCommand.focus(SelectRef.at(asked.key), silent)
		case "person":
			return HtmlCommand.focus(SelectRef.at(asked.key), silent)
		default:
			return isLongText(asked)
				? HtmlCommand.focus(TextareaRef.at(asked.key), silent)
				: HtmlCommand.focus(InputRef.at(asked.key), silent)
	}
}

// --- agents --------------------------------------------------------------------------------------

const FormViewSnapshot = Schema.Struct({
	title: Schema.String,
	state: Schema.String,
	records: Schema.Number,
	fields: Schema.Array(
		Schema.Struct({
			key: Schema.String,
			label: Schema.String,
			kind: Schema.String,
			required: Schema.Boolean,
			value: Schema.String,
			choices: Schema.optional(Schema.Array(Schema.String)),
		}),
	),
	errors: Schema.Array(Schema.Struct({ field: Schema.String, message: Schema.String })),
	missing: Schema.Array(Schema.String),
	refusal: Schema.NullOr(Schema.String),
	closed: Schema.NullOr(Schema.String),
})

/** Why an agent's value can't go in a field, or undefined. */
const agentProblem = (asked: Asked | undefined, field: string, value: Value): string | undefined => {
	if (asked === undefined) return `The form doesn't ask for ${field}.`
	if (value === null) return undefined
	const f = asked.field
	const known = (v: string) => (f.options ?? []).some((o) => o.value === v)
	switch (f.kind) {
		case "select":
		case "person":
			return typeof value === "string" && known(value) ? undefined : `${value} isn't a choice for ${asked.label}; use a value from choices.`
		case "multiSelect":
		case "relation":
			return Array.isArray(value) && value.every(known) ? undefined : `${asked.label} takes a list of values from choices.`
		case "attachment":
			return Array.isArray(value) ? undefined : `${asked.label} takes a list of links.`
		case "checkbox":
			return typeof value === "boolean" ? undefined : `${asked.label} is true or false.`
		case "rating":
			return typeof value === "number" ? undefined : `${asked.label} is a number of stars.`
		default:
			return typeof value === "string" || typeof value === "number" ? undefined : `${asked.label} takes text.`
	}
}

const shownValue = (asked: Asked, held: Value, locale?: string): string => {
	if (heldEmpty(held)) return ""
	if (asked.field.kind === "number") return String(held)
	return formatValue(asked.field, held, locale)
}

/** Agents read the questions, values and errors, fill fields, submit, and start another response. */
const FormViewAgent = Agent.contract<FormViewModel, FormViewProps, FormViewMessage, typeof FormViewSnapshot.Type>({
	component: "FormView",
	message: FormViewMessage,
	id: (props) => props.agentId ?? `form:${props.label}`,
	label: (_model, props) => formOf(props).title,
	snapshot: {
		schema: FormViewSnapshot,
		from: (model, props) => {
			const { shown: asked, state } = questionsOf(props, model)
			const config = formOf(props)
			const outcome = props.outcome
			return {
				title: config.title,
				state: phaseOf(model, props),
				records: props.records.length,
				fields: asked.map((a) => ({
					key: a.key,
					label: a.label,
					kind: a.field.kind,
					required: a.required,
					value: shownValue(a, state.values[a.key] ?? null, props.locale),
					...(a.field.options === undefined ? {} : { choices: a.field.options.map((o) => `${o.value}: ${o.label}`) }),
				})),
				errors: errorsOf(model, props).map(({ field, message }) => ({ field, message })),
				missing: asked.filter((a) => a.required && heldEmpty(state.values[a.key])).map((a) => a.key),
				refusal: outcome?._tag === "Refused" && outcome.request === model.request ? outcome.reason : null,
				closed: config.closed ?? null,
			}
		},
	},
	choices: (model, props) => questionsOf(props, model).shown.map((a) => ({ value: a.key, label: a.label })),
	actions: {
		UpdatedField: {
			description:
				"Fill one field: { field: its key, value }. Text, email, URL, phone and date take a string; number and rating a number; checkbox a boolean; select and person one choice value; multi-select, relation and attachment a list.",
			enabled: (model, props) => fillable(phaseOf(model, props)),
			check: (model, props, m: { readonly field: string; readonly value: Value }) =>
				agentProblem(questionsOf(props, model).shown.find((a) => a.key === m.field), m.field, m.value),
		},
		SubmittedForm: {
			description: "Submit the response. Errors, if any, show in the snapshot's errors.",
			enabled: (model, props) => fillable(phaseOf(model, props)),
			settled: (model, props) => phaseOf(model, props) !== "submitting",
		},
		ClickedSubmitAnother: {
			description: "Start another response after one went in.",
			enabled: (model, props) => phaseOf(model, props) === "submitted",
		},
	},
})

// --- styles --------------------------------------------------------------------------------------

// rises a little as it fades in; with reduced motion it only fades
const rise = stylex.keyframes({
	from: { opacity: 0, transform: `translateY(calc(${motion.shift} * 1.5))` },
	to: { opacity: 1, transform: "none" },
})
const appear = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })
const pop = stylex.keyframes({
	"0%": { opacity: 0, transform: "scale(0.9)" },
	"70%": { opacity: 1, transform: "scale(1.04)" },
	"100%": { opacity: 1, transform: "scale(1)" },
})

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		display: "grid",
		justifyItems: "center",
		gap: space.lg,
		inlineSize: "100%",
		minInlineSize: 0,
		fontFamily: font.sans,
		color: color.fg,
	},
	share: {
		boxSizing: "border-box",
		inlineSize: "100%",
		maxInlineSize: 640,
		display: { default: "block", ":empty": "none" },
	},
	card: {
		boxSizing: "border-box",
		inlineSize: "100%",
		maxInlineSize: 640,
		backgroundColor: color.panel,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		boxShadow: elevation.raised,
		overflow: "clip",
		animationName: rise,
		animationDuration: motion.slow,
		animationTimingFunction: motion.easeOut,
	},
	inner: {
		paddingBlock: { default: 40, "@container (max-width: 600px)": 24 },
		paddingInline: { default: 44, "@container (max-width: 600px)": 20 },
	},
	header: { display: "grid", gap: space.md, marginBlockEnd: { default: 32, "@container (max-width: 600px)": 24 } },
	title: {
		margin: 0,
		fontSize: { default: font.xxl, "@container (max-width: 600px)": "22px" },
		lineHeight: 1.2,
		fontWeight: `calc(${weight.semibold} + 50)`,
		letterSpacing: "-0.02em",
		textWrap: "balance",
	},
	description: { margin: 0, color: color.muted, fontSize: "15px", lineHeight: 1.6, textWrap: "pretty" },
	requiredNote: { margin: 0, color: color.faint, fontSize: font.sm },
	star: { color: color.danger, marginInlineStart: 2 },
	starInline: { marginInlineStart: 0 },
	form: { display: "grid", gap: { default: 28, "@container (max-width: 600px)": 24 } },
	field: { display: "grid", gap: space.sm, minInlineSize: 0, borderRadius: corner.control, outline: "none" },
	// a question an earlier answer brings in eases in, so the person sees what appeared
	revealed: {
		animationName: rise,
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
	},
	label: { fontWeight: `calc(${weight.medium} + 50)`, fontSize: font.base, lineHeight: 1.4, color: color.fg },
	help: { margin: 0, marginBlockStart: -2, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	error: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.sm,
		margin: 0,
		color: color.danger,
		fontSize: font.sm,
		lineHeight: 1.45,
		animationName: appear,
		animationDuration: motion.base,
	},
	errorMark: { flexShrink: 0, inlineSize: 14, blockSize: 14, marginBlockStart: 2 },
	hiddenError: {
		position: "absolute",
		margin: 0,
		width: 1,
		height: 1,
		overflow: "hidden",
		clipPath: "inset(50%)",
	},
	srOnly: {
		position: "absolute",
		width: 1,
		height: 1,
		overflow: "hidden",
		clipPath: "inset(50%)",
		whiteSpace: "nowrap",
	},
	control: { minBlockSize: `calc(${density.control} + 8px)`, fontSize: { default: font.base, "@media (pointer: coarse)": "16px" } },
	affixed: { position: "relative", display: "flex", alignItems: "center" },
	prefix: {
		position: "absolute",
		insetInlineStart: 12,
		color: color.faint,
		fontSize: font.sm,
		pointerEvents: "none",
		fontVariantNumeric: "tabular-nums",
	},
	suffix: { position: "absolute", insetInlineEnd: 12, color: color.faint, fontSize: font.sm, pointerEvents: "none" },
	withPrefix: { paddingInlineStart: 48 },
	withSuffix: { paddingInlineEnd: 32 },
	number: { fontVariantNumeric: "tabular-nums" },
	// select cards: a few choices side by side, picked with a click or the arrows
	cards: {
		display: "grid",
		// wide enough for a two-word label; one card per row in a narrow form
		gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 168px), 1fr))",
		gap: space.md,
	},
	card_: {
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minBlockSize: 44,
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.controlLine }, ':is([aria-checked="true"])': color.fg },
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: {
			default: color.panel,
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			':is([aria-checked="true"])': `color-mix(in srgb, ${color.fg} 4%, ${color.panel})`,
		},
		boxShadow: { default: "none", ':is([aria-checked="true"])': `inset 0 0 0 ${stroke.hairline} ${color.fg}` },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		textAlign: "start",
		cursor: "pointer",
		transitionProperty: "border-color, background-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
	cardLabel: { minInlineSize: 0, overflowWrap: "anywhere" },
	cardInvalid: { borderColor: { default: color.danger, ':is([aria-checked="true"])': color.fg } },
	dot: {
		boxSizing: "border-box",
		display: "inline-grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: 16,
		blockSize: 16,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.pill,
		backgroundColor: color.panel,
	},
	dotOn: { borderColor: color.accent, backgroundColor: color.accent },
	dotInner: {
		inlineSize: 6,
		blockSize: 6,
		borderRadius: corner.pill,
		backgroundColor: color.accentFg,
		animationName: appear,
		animationDuration: motion.base,
	},
	tone: { inlineSize: 8, blockSize: 8, borderRadius: corner.pill, flexShrink: 0 },
	// chips: a multi-select's choices, each ticked on its own
	chips: { display: "flex", flexWrap: "wrap", gap: space.sm },
	chip: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: { default: `calc(${density.control} + 2px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.controlLine }, ':is([aria-checked="true"])': color.fg },
		borderRadius: corner.pill,
		backgroundColor: {
			default: color.panel,
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			':is([aria-checked="true"])': color.fg,
		},
		color: { default: color.fg, ':is([aria-checked="true"])': color.panel },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		transitionProperty: "border-color, background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
	chipInvalid: { borderColor: color.danger },
	chipMark: { inlineSize: 12, blockSize: 12, flexShrink: 0 },
	// stars
	stars: { display: "flex", alignItems: "center", gap: space.xxs },
	starsOuter: { marginInlineStart: -7 },
	starButton: {
		display: "inline-grid",
		placeItems: "center",
		inlineSize: `calc(${density.control} + 8px)`,
		blockSize: `calc(${density.control} + 8px)`,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.controlLine,
		cursor: "pointer",
		transitionProperty: "background-color, color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 0,
	},
	starOn: { color: "light-dark(#e5a00d, #facc15)" },
	starInvalid: { color: color.danger },
	starIcon: { inlineSize: 26, blockSize: 26 },
	starCaption: { marginInlineStart: space.md, color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	// links and relation checklist
	row: { display: "flex", gap: space.sm, alignItems: "center" },
	grow: { flexGrow: 1, minInlineSize: 0 },
	links: { display: "flex", flexWrap: "wrap", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	link: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		maxInlineSize: "100%",
		minBlockSize: `calc(${density.control} - 2px)`,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.xxs,
		borderRadius: corner.pill,
		backgroundColor: color.raised,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		fontSize: font.sm,
		animationName: appear,
		animationDuration: motion.base,
	},
	linkName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	remove: {
		display: "inline-grid",
		placeItems: "center",
		inlineSize: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": density.control },
		blockSize: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		fontSize: font.base,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	checklist: {
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		borderRadius: `calc(${corner.card} - 4px)`,
		overflow: "hidden",
	},
	checklistInvalid: { borderColor: color.danger },
	search: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minBlockSize: `calc(${density.control} + 8px)`,
		paddingInline: space.lg,
		borderWidth: 0,
		borderBlockEndWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "16px" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
		"::placeholder": { color: color.faint },
	},
	options: { maxBlockSize: 220, overflowY: "auto", overscrollBehavior: "contain", margin: 0, padding: space.xs, listStyle: "none" },
	option: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		inlineSize: "100%",
		minBlockSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	box: {
		boxSizing: "border-box",
		display: "inline-grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: 16,
		blockSize: 16,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: `calc(${corner.tag} - 2px)`,
		backgroundColor: color.panel,
		color: color.accentFg,
	},
	boxOn: { borderColor: color.accent, backgroundColor: color.accent },
	boxRound: { borderRadius: corner.pill },
	textarea: { minBlockSize: 112 },
	noMatch: { margin: 0, padding: space.lg, color: color.muted, fontSize: font.sm },
	count: { color: color.faint, fontSize: font.xs, fontWeight: weight.regular, marginInlineStart: space.sm, fontVariantNumeric: "tabular-nums" },
	checkRow: { display: "flex", alignItems: "flex-start", gap: space.md },
	checkText: { display: "grid", gap: space.xxs, paddingBlockStart: 1 },
	checkLabel: { fontSize: font.base, fontWeight: weight.medium, lineHeight: 1.4, cursor: "pointer" },
	// banners
	alert: {
		display: "grid",
		gap: space.xs,
		marginBlockEnd: space.xxl,
		paddingBlock: space.lg,
		paddingInline: space.xl,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: `color-mix(in srgb, ${color.danger} 35%, ${color.line})`,
		borderInlineStartWidth: 3,
		borderInlineStartColor: color.danger,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: `color-mix(in srgb, ${color.danger} 5%, ${color.panel})`,
		fontSize: font.sm,
		lineHeight: 1.5,
		animationName: rise,
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
	},
	alertTitle: { margin: 0, fontWeight: weight.semibold, color: color.danger, fontSize: font.base },
	alertText: { margin: 0, color: color.fg },
	alertList: { margin: 0, paddingInlineStart: space.xl, display: "grid", gap: space.xxs },
	alertLink: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		textDecorationLine: "underline",
		textDecorationColor: `color-mix(in srgb, ${color.fg} 35%, transparent)`,
		textUnderlineOffset: 3,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		borderRadius: `calc(${corner.tag} - 4px)`,
	},
	footer: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.lg,
		marginBlockStart: space.md,
		paddingBlockStart: space.xxl,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	footerNote: { margin: 0, color: color.faint, fontSize: font.xs, lineHeight: 1.5, maxInlineSize: 300 },
	submit: {
		minBlockSize: 42,
		paddingInline: 22,
		fontSize: font.base,
		fontWeight: weight.semibold,
		flexGrow: { default: 0, "@container (max-width: 600px)": 1 },
	},
	spinner: {
		inlineSize: 14,
		blockSize: 14,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: "currentColor",
		borderInlineEndColor: "transparent",
		borderRadius: corner.pill,
		animationName: stylex.keyframes({ to: { transform: "rotate(360deg)" } }),
		animationDuration: { default: "0.7s", "@media (prefers-reduced-motion: reduce)": "2s" },
		animationIterationCount: "infinite",
		animationTimingFunction: "linear",
	},
	busy: { display: "inline-flex", alignItems: "center", gap: space.md },
	// submitted and closed
	panel: {
		display: "grid",
		justifyItems: "center",
		gap: space.lg,
		paddingBlock: { default: 32, "@container (max-width: 600px)": 16 },
		textAlign: "center",
		animationName: rise,
		animationDuration: motion.slow,
		animationTimingFunction: motion.easeOut,
	},
	badge: {
		display: "grid",
		placeItems: "center",
		inlineSize: 56,
		blockSize: 56,
		borderRadius: corner.pill,
		backgroundColor: `color-mix(in srgb, ${color.success} 12%, ${color.panel})`,
		color: color.success,
		animationName: { default: pop, "@media (prefers-reduced-motion: reduce)": appear },
		animationDuration: motion.slow,
		animationTimingFunction: motion.easeOut,
	},
	badgeClosed: { backgroundColor: color.raised, color: color.muted },
	badgeIcon: { inlineSize: 26, blockSize: 26 },
	panelTitle: { margin: 0, fontSize: font.xl, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: "-0.01em" },
	panelText: { margin: 0, maxInlineSize: 440, color: color.muted, fontSize: "15px", lineHeight: 1.6, textWrap: "pretty" },
})

// --- view ----------------------------------------------------------------------------------------

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "")

const ErrorMark = <M>(h: Html.H<M>) =>
	h.svg.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", ...sx(styles.errorMark) }).children(
		h.circle.attrs({ cx: "8", cy: "8", r: "6.25", fill: "none", stroke: "currentColor", "stroke-width": "1.5", ...sx(iconStroke.w150) }),
		h.path.attrs({ d: "M8 4.75v3.75M8 10.75v.5", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", ...sx(iconStroke.w160) }),
	)

const Tick = <M>(h: Html.H<M>, style = styles.chipMark) =>
	h.svg.attrs({ viewBox: "0 0 12 12", "aria-hidden": "true", ...sx(style) }).children(
		h.path.attrs({
			d: "M2.25 6.25l2.5 2.5 5-5.5",
			fill: "none",
			stroke: "currentColor",
			"stroke-width": "2",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
		}),
	)

const StarIcon = <M>(h: Html.H<M>, on: boolean) =>
	h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true", ...sx(styles.starIcon) }).children(
		h.path.attrs({
			d: "M12 2.8l2.83 5.73 6.32.92-4.57 4.46 1.08 6.3L12 17.24l-5.66 2.97 1.08-6.3L2.85 9.45l6.32-.92L12 2.8z",
			fill: on ? "currentColor" : "none",
			stroke: "currentColor",
			"stroke-width": "1.5",
			"stroke-linejoin": "round",
		}),
	)

const toneDot = stylex.create({
	gray: { backgroundColor: color.neutral },
	red: { backgroundColor: color.danger },
	orange: { backgroundColor: color.warning },
	yellow: { backgroundColor: color.caution },
	green: { backgroundColor: color.success },
	blue: { backgroundColor: color.info },
	indigo: { backgroundColor: color.done },
	purple: { backgroundColor: color.agent },
})

interface FieldIds {
	readonly id: string
	readonly labelId: string
	readonly helpId: string | undefined
	readonly errorId: string
	readonly describedBy: string | undefined
	readonly error: string | undefined
}

/** The control for one question. */
const Control = (
	h: Html.H<FormViewMessage>,
	asked: Asked,
	held: Value,
	ids: FieldIds,
	draft: string,
	locked: boolean,
	locale: string | undefined,
) => {
	const field = asked.field
	const invalid = ids.error !== undefined
	const common = {
		id: ids.id,
		name: asked.key,
		"aria-describedby": ids.describedBy,
		"aria-invalid": invalid ? ("true" as const) : undefined,
		"aria-required": asked.required ? ("true" as const) : undefined,
		readonly: locked ? "" : undefined,
	}
	const change = (value: Value) => FormViewMessage.UpdatedField({ field: asked.key, value })
	const group = (role: Html.AriaRole) => ({
		role,
		id: ids.id,
		"aria-labelledby": ids.labelId,
		"aria-describedby": ids.describedBy,
		"aria-invalid": invalid ? ("true" as const) : undefined,
		"aria-required": asked.required ? ("true" as const) : undefined,
	})
	const arrows = (from: string) => ({ key }: { readonly key: string }) =>
		["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"].includes(key)
			? FormViewMessage.PressedChoiceKey({ field: asked.key, from, pressed: key })
			: undefined
	switch (field.kind) {
		case "number": {
			const format = field.format
			const prefix = format?.style === "currency" ? (format.currency ?? "USD") : undefined
			const suffix = format?.style === "percent" ? "%" : undefined
			return h.div.attrs(sx(styles.affixed)).children(
				prefix !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.prefix) }).children(prefix),
				Input(h, { invalid, style: [styles.control, styles.number, prefix !== undefined && styles.withPrefix, suffix !== undefined && styles.withSuffix] })
					.ref(InputRef.at(asked.key))
					.attrs({ ...common, type: "text", inputmode: "decimal", autocomplete: "off", placeholder: format?.style === "integer" ? "0" : "0.00" })
					.value(typeof held === "string" ? held : "")
					.on("input", ({ value }) => change(value)),
				suffix !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.suffix) }).children(suffix),
			)
		}
		case "select": {
			const options = field.options ?? []
			const picked = heldChoice(field, held)
			if (choiceCards(field)) {
				return h.div.attrs({ ...group("radiogroup"), ...sx(styles.cards) }).children(
					...options.map((option, index) => {
						const on = option.value === picked
						const tabbable = on || (picked === "" && index === 0)
						return h.button
							.key(option.value)
							.ref(ChoiceRef.at(`${asked.key}:${option.value}`))
							.attrs({
								type: "button",
								role: "radio",
								"aria-checked": on ? "true" : "false",
								"aria-disabled": locked ? "true" : undefined,
								tabindex: tabbable ? "0" : "-1",
								...sx(styles.card_, invalid && styles.cardInvalid),
							})
							.on("click", change(option.value))
							.on("keydown", arrows(option.value), { preventDefault: true })
							.children(
								h.span.attrs(sx(styles.dot, on && styles.dotOn)).children(on && h.span.attrs(sx(styles.dotInner))),
								option.tone !== undefined &&
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.tone, toneDot[option.tone]) }),
								h.span.attrs(sx(styles.cardLabel)).children(option.label),
							)
					}),
				)
			}
			return NativeSelect(h, asked, picked, common, invalid, change)
		}
		case "person":
			return NativeSelect(h, asked, heldChoice(field, held), common, invalid, change)
		case "multiSelect": {
			const picked = Array.isArray(held) ? held : []
			return h.div.attrs({ ...group("group"), ...sx(styles.chips) }).children(
				...(field.options ?? []).map((option) => {
					const on = picked.includes(option.value)
					return h.button
						.key(option.value)
						.ref(ChoiceRef.at(`${asked.key}:${option.value}`))
						.attrs({
							type: "button",
							role: "checkbox",
							"aria-checked": on ? "true" : "false",
							"aria-disabled": locked ? "true" : undefined,
							...sx(styles.chip, invalid && !on && styles.chipInvalid),
						})
						.on("click", FormViewMessage.ToggledChoice({ field: asked.key, choice: option.value }))
						.children(on && Tick(h), option.label)
				}),
			)
		}
		case "rating": {
			const max = ratingMax(field)
			const value = typeof held === "number" ? held : 0
			return h.div.attrs(sx(styles.stars, styles.starsOuter)).children(
				h.div.attrs({ ...group("radiogroup"), ...sx(styles.stars) }).children(
					...Array.from({ length: max }, (_, i) => {
						const n = i + 1
						const on = n <= value
						const tabbable = n === value || (value === 0 && n === 1)
						return h.button
							.key(String(n))
							.ref(ChoiceRef.at(`${asked.key}:${n}`))
							.attrs({
								type: "button",
								role: "radio",
								"aria-checked": n === value ? "true" : "false",
								"aria-label": n === 1 ? t(h, "formView.star") : t(h, "formView.nStars", { n }),
								"aria-disabled": locked ? "true" : undefined,
								tabindex: tabbable ? "0" : "-1",
								...sx(styles.starButton, on && styles.starOn, invalid && !on && styles.starInvalid),
							})
							.on("click", change(n))
							.on("keydown", arrows(String(n)), { preventDefault: true })
							.children(StarIcon(h, on))
					}),
				),
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.starCaption) }).children(value === 0 ? "" : t(h, "formView.valueOfMax", { value, max })),
			)
		}
		case "checkbox":
			return null
		case "attachment": {
			const links = Array.isArray(held) ? held : []
			return h.div.attrs({ ...sx(styles.field) }).children(
				links.length > 0 &&
					h.ul.attrs({ "aria-label": t(h, "formView.labelLengthAdded", { label: asked.label, length: links.length }), ...sx(styles.links) }).children(
						...links.map((url) =>
							h.li.key(url).attrs({ title: url, ...sx(styles.link) }).children(
								h.span.attrs(sx(styles.linkName)).children(fileName(url)),
								h.button
									.attrs({ type: "button", "aria-label": t(h, "formView.removeFilename", { fileName: fileName(url) }), ...sx(styles.remove) })
									.on("click", FormViewMessage.RemovedLink({ field: asked.key, url }))
									.children("×"),
							),
						),
					),
				h.div.attrs(sx(styles.row)).children(
					Input(h, { invalid, style: [styles.control, styles.grow] })
						.ref(InputRef.at(asked.key))
						.attrs({ ...common, type: "url", inputmode: "url", autocomplete: "url", placeholder: t(h, "formView.https") })
						.value(draft)
						.on("input", ({ value }) => FormViewMessage.UpdatedDraft({ field: asked.key, text: value }))
						.on(
							"keydown",
							({ key, composing }) => (key === "Enter" && !composing ? FormViewMessage.AddedLink({ field: asked.key }) : undefined),
							{ preventDefault: true },
						),
					Button(h, { emphasis: "outline", style: styles.control })
						.attrs({ "aria-label": t(h, "formView.addLinkToLabel", { label: asked.label }) })
						.on("click", FormViewMessage.AddedLink({ field: asked.key }))
						.children(t(h, "formView.addLink")),
				),
			)
		}
		case "relation": {
			const picked = Array.isArray(held) ? held : []
			const single = field.relation?.multiple === false
			const query = draft.trim().toLowerCase()
			const options = (field.options ?? []).filter((o) => query === "" || o.label.toLowerCase().includes(query))
			const listId = `${ids.id}-options`
			return h.div.attrs(sx(styles.checklist, invalid && styles.checklistInvalid)).children(
				h.input
					.ref(InputRef.at(asked.key))
					.attrs({
						id: ids.id,
						type: "search",
						autocomplete: "off",
						placeholder: t(h, "formView.searchTolocalelowercase", { toLocaleLowerCase: (field.relation?.target ?? asked.label).toLocaleLowerCase() }),
						"aria-controls": listId,
						// named by the question it answers, not only its placeholder
						"aria-labelledby": ids.labelId,
						"aria-describedby": ids.describedBy,
						"aria-invalid": invalid ? "true" : undefined,
						...sx(styles.search),
					})
					.value(draft)
					.on("input", ({ value }) => FormViewMessage.UpdatedDraft({ field: asked.key, text: value })),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.noMatch) }).children(options.length === 0 ? t(h, "formView.noValueMatchDraft", { value: (field.relation?.target?.toLowerCase() ?? t(h, "formView.records")), draft: draft.trim() }) : null),
				!(options.length === 0) && h.ul.attrs({ ...group(single ? "radiogroup" : "group"), id: listId, ...sx(styles.options) }).children(
							...options.map((option, index) => {
								const on = picked.includes(option.value)
								// one pick: a radio group, one tab stop with arrows between; many: each box its own stop
								const tabbable = !single || on || (picked.length === 0 && index === 0)
								const button = h.button
									.ref(ChoiceRef.at(`${asked.key}:${option.value}`))
									.attrs({
										type: "button",
										role: single ? "radio" : "checkbox",
										"aria-checked": on ? "true" : "false",
										"aria-disabled": locked ? "true" : undefined,
										tabindex: tabbable ? "0" : "-1",
										...sx(styles.option),
									})
								// the list is a radio group or a group of checkboxes, so its items are only boxes
								return h.li.key(option.value).attrs({ role: "none" }).children(
									(single ? button.on("keydown", arrows(option.value), { preventDefault: true }) : button)
										.on("click", FormViewMessage.ToggledChoice({ field: asked.key, choice: option.value }))
										.children(
											h.span.attrs(sx(styles.box, on && styles.boxOn, single && styles.boxRound)).children(on && Tick(h, styles.chipMark)),
											h.span.children(option.label),
										),
								)
							}),
						),
			)
		}
		default: {
			if (isLongText(asked)) {
				return Textarea(h, { invalid, style: [styles.control, styles.textarea] })
					.ref(TextareaRef.at(asked.key))
					.attrs({ ...common, rows: "4" })
					.value(typeof held === "string" ? held : "")
					.on("input", ({ value }) => change(value))
			}
			return Input(h, { invalid, style: styles.control })
				.ref(InputRef.at(asked.key))
				.attrs({ ...common, ...inputHints(asked, locale) })
				.value(typeof held === "string" ? held : "")
				.on("input", ({ value }) => change(value))
		}
	}
}

/** The input type and the browser's autofill hint for a text-like field. */
const inputHints = (asked: Asked, _locale: string | undefined) => {
	const name = `${asked.key} ${asked.label}`.toLowerCase()
	switch (asked.field.kind) {
		case "email":
			return { type: "email", inputmode: "email", autocomplete: "email", placeholder: "name@company.com" }
		case "url":
			return { type: "url", inputmode: "url", autocomplete: "url", placeholder: "https://" }
		case "phone":
			return { type: "tel", inputmode: "tel", autocomplete: "tel", placeholder: "+1 555 010 0199" }
		case "date":
			return { type: "date" }
		default:
			return {
				type: "text",
				autocomplete: /company|organi[sz]ation/u.test(name)
					? "organization"
					: /job|title|role/u.test(name) && asked.key !== TITLE
						? "organization-title"
						: /name/u.test(name)
							? "name"
							: "off",
			}
	}
}

const NativeSelect = (
	h: Html.H<FormViewMessage>,
	asked: Asked,
	picked: string,
	common: Readonly<Record<string, string | undefined>>,
	invalid: boolean,
	change: (value: Value) => FormViewMessage,
) =>
	Select(h, { invalid, style: styles.control })
		.ref(SelectRef.at(asked.key))
		.attrs(common)
		.value(picked)
		.on("change", ({ value }) => change(value))
		.children(
			h.option.attrs({ value: "", disabled: asked.required ? "" : undefined }).children(
				asked.field.kind === "person" ? t(h, "formView.chooseSomeone") : t(h, "formView.choose"),
			),
			...(asked.field.options ?? []).map((o) => h.option.key(o.value).attrs({ value: o.value }).children(o.label)),
		)

/** One question: its label, required mark, help, control and error. */
const Question = (
	h: Html.H<FormViewMessage>,
	base: string,
	asked: Asked,
	held: Value,
	error: string | undefined,
	draft: string,
	locked: boolean,
	locale: string | undefined,
) => {
	const id = `${base}-${slug(asked.key)}`
	const helpId = asked.help === undefined ? undefined : `${id}-help`
	const errorId = `${id}-error`
	const ids: FieldIds = {
		id,
		labelId: `${id}-label`,
		helpId,
		errorId,
		describedBy: [helpId, error === undefined ? undefined : errorId].filter(Boolean).join(" ") || undefined,
		error,
	}
	const grouped = (asked.field.kind === "select" && choiceCards(asked.field)) || ["multiSelect", "rating", "relation"].includes(asked.field.kind)
	const mark = asked.required && [
		h.span.attrs({ "aria-hidden": "true", ...sx(styles.star) }).children("*"),
		h.span.attrs(sx(styles.srOnly)).children(t(h, "formView.required")),
	]
	const count =
		(asked.field.kind === "multiSelect" || asked.field.kind === "relation") && Array.isArray(held) && held.length > 0
			? h.span.attrs(sx(styles.count)).children(t(h, "formView.lengthSelected", { length: held.length }))
			: null
	const errorLine = h.p.attrs({ id: errorId, ...sx(error === undefined ? styles.hiddenError : styles.error) }).children(
		error !== undefined && ErrorMark(h),
		error !== undefined && h.span.children(error),
	)
	const help = helpId !== undefined && h.p.attrs({ id: helpId, ...sx(styles.help) }).children(asked.help)
	const wrapper = h.div
		.key(asked.key)
		.ref(FieldRef.at(asked.key))
		.attrs({ "data-field": asked.key, ...sx(styles.field, asked.when !== undefined && styles.revealed) })
		.on("focusout", ({ within }) => (within ? undefined : FormViewMessage.LeftField({ field: asked.key })))
	if (asked.field.kind === "checkbox") {
		return wrapper.attrs({ tabindex: "-1" }).children(
			h.div.attrs(sx(styles.checkRow)).children(
				Checkbox(h, {
					key: asked.key,
					checked: held === true,
					required: asked.required,
					onToggle: (checked) => FormViewMessage.UpdatedField({ field: asked.key, value: checked }),
					field: {
						id,
						"aria-describedby": ids.describedBy,
						"aria-invalid": error === undefined ? undefined : "true",
					},
				}),
				h.div.attrs(sx(styles.checkText)).children(
					h.label.attrs({ for: id, id: ids.labelId, ...sx(styles.checkLabel) }).children(asked.label, mark),
					help,
				),
			),
			errorLine,
		)
	}
	return wrapper.children(
		grouped
			? h.div.attrs({ id: ids.labelId, ...sx(styles.label) }).children(asked.label, mark, count)
			: h.label.attrs({ for: id, id: ids.labelId, ...sx(styles.label) }).children(asked.label, mark),
		help,
		Control(h, asked, held, ids, draft, locked, locale),
		errorLine,
	)
}

const Panel = (
	h: Html.H<FormViewMessage>,
	tone: "success" | "closed",
	title: string,
	text: string,
	another: boolean,
) =>
	h.div.attrs({ role: "status", ...sx(styles.panel) }).children(
		h.div.attrs(sx(styles.badge, tone === "closed" && styles.badgeClosed)).children(
			tone === "success"
				? h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true", ...sx(styles.badgeIcon) }).children(
						h.path.attrs({ d: "M5 12.5l4.5 4.5L19 7.5", fill: "none", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w220) }),
					)
				: h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true", ...sx(styles.badgeIcon) }).children(
						h.rect.attrs({ x: "5", y: "10.5", width: "14", height: "10", rx: "2.5", fill: "none", stroke: "currentColor", "stroke-width": "1.8", ...sx(iconStroke.w180) }),
						h.path.attrs({ d: "M8.5 10.5V8a3.5 3.5 0 017 0v2.5", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", ...sx(iconStroke.w180) }),
					),
		),
		h.h3.attrs(sx(styles.panelTitle)).children(title),
		h.p.attrs(sx(styles.panelText)).children(text),
		another &&
			Button(h, { emphasis: "outline" })
				.attrs({ "data-action": "submit-another" })
				.on("click", FormViewMessage.ClickedSubmitAnother())
				.children(t(h, "formView.submitAnotherResponse")),
	)

// --- update helpers ------------------------------------------------------------------------------

/** A question shown now, by key: a hidden one takes no answer. */
const askedOf = (props: FormViewProps, model: FormViewModel, key: string) =>
	questionsOf(props, model).shown.find((a) => a.key === key)
/** The questions shown now. */
const shownNow = (props: FormViewProps, model: FormViewModel) => questionsOf(props, model).shown

/** A value from a control or an agent, as the field's control holds it. */
const toHeld = (asked: Asked, value: Value): Value => heldValue(asked.field, value)

export const FormView = Html.component({
	name: "FormView",
	props: FormViewProps,
	model: FormViewModel,
	message: FormViewMessage,
	reads: { locale: localeSource, direction },
	events: FormViewEvents,
	slots: ["share"],
}).make({
	// mounted with an answer already (the person responded before a reload), the form starts there
	init: ($) => ({ ...initModel($.props, makeRequestNonce(), 0), request: $.props.outcome?.request ?? null }),
	subscriptions: ($) => [FormViewAgent($)],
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
			const inline = inlineKey(pressed, $.reads.direction)
			const forward = inline === "ArrowRight" || pressed === "ArrowDown"
			const back = inline === "ArrowLeft" || pressed === "ArrowUp"
			const index = pressed === "Home" ? 0 : pressed === "End" ? values.length - 1 : forward ? (at + 1) % values.length : back ? (at - 1 + values.length) % values.length : at
			const next = values[index]!
			const all = shownNow($.props, $.model)
			const value = asked.field.kind === "rating" ? Number(next) : asked.field.kind === "relation" ? [next] : next
			return $.evolve({ form: rulesFor(all).change(stateOf($.model, all), field, value) }).run(
				HtmlCommand.focus(ChoiceRef.at(`${field}:${next}`), silent),
			)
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
			return $.evolve({ form: rulesFor(all).change(state, field, held.filter((u) => u !== url)) }).run(
				HtmlCommand.focus(InputRef.at(field), silent),
			)
		},
		ClickedErrorLink: ($, { field }) => {
			const asked = askedOf($.props, $.model, field)
			return asked === undefined ? $.model : $.run(focusField(asked, $.model.form.values[field] ?? null))
		},
		SubmittedForm: ($) => {
			const phase = phaseOf($.model, $.props)
			if (!fillable(phase)) return $.model
			const all = shownNow($.props, $.model)
			const rules = rulesFor(all)
			const state = rules.submit(stateOf($.model, all))
			const validated = rules.validate(state)
			if (Option.isNone(validated.value)) {
				const first = all.find((a) => validated.fields[a.key]?._tag === "Invalid")
				const next = $.evolve({ form: state, attempt: $.model.attempt + 1 })
				return first === undefined ? next : next.run(focusField(first, state.values[first.key] ?? null))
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
			const fresh = initModel($.props, $.model.nonce, $.model.sequence)
			const first = shownFields($.props, fresh.form.values)[0]
			const next = $.evolve(fresh)
			return first === undefined ? next : next.run(focusField(first, fresh.form.values[first.key] ?? null))
		},
	},
	view: (h, model) => {
		const props = h.props
		const config = formOf(props)
		const phase = phaseOf(model, props)
		const base = `form-${slug(props.agentId ?? props.label)}`
		// "--": a field id is `${base}-<key>`, and the title field's key is "title"
		const titleId = `${base}--heading`
		const { shown: all, state } = questionsOf(props, model)
		const validated = rulesFor(all).validate(state)
		const errors = all.flatMap((a) => {
			const r = validated.fields[a.key]
			return r?._tag === "Invalid" ? [{ asked: a, message: r.errors[0] }] : []
		})
		const refusal = props.outcome?._tag === "Refused" && props.outcome.request === model.request ? props.outcome.reason : null
		const submitting = phase === "submitting"
		const anyRequired = all.some((a) => a.required)

		const body =
			phase === "closed"
				? Panel(h, "closed", "This form is closed", config.closed ?? "", false)
				: phase === "submitted"
					? Panel(
							h,
							"success",
							"Response received",
							config.success ?? "Thanks. Your response is in.",
							true,
						)
					: h.form
							.attrs({ novalidate: "", "aria-labelledby": titleId, "aria-busy": submitting ? "true" : undefined, ...sx(styles.form) })
							.on("submit", FormViewMessage.SubmittedForm())
							.children(
								refusal !== null &&
									h.div.key(`refusal-${model.request ?? ""}`).attrs({ role: "alert", ...sx(styles.alert) }).children(
										h.p.attrs(sx(styles.alertTitle)).children(t(h, "formView.weCouldnTTake")),
										h.p.attrs(sx(styles.alertText)).children(refusal),
									),
								model.attempt > 0 && errors.length > 0 &&
									h.div.key(`summary-${model.attempt}`).attrs({ role: "alert", ...sx(styles.alert) }).children(
										h.p.attrs(sx(styles.alertTitle)).children(
											errors.length === 1 ? t(h, "formView.fixFieldToSubmit") : t(h, "formView.fixLengthFieldsTo", { length: errors.length }),
										),
										h.ul.attrs(sx(styles.alertList)).children(
											...errors.map(({ asked, message }) =>
												h.li.key(asked.key).children(
													h.button
														.attrs({ type: "button", ...sx(styles.alertLink) })
														.on("click", FormViewMessage.ClickedErrorLink({ field: asked.key }))
														.children(summaryLine(asked, message)),
												),
											),
										),
									),
								...all.map((asked) => {
									const r = validated.fields[asked.key]
									return Question(
										h,
										base,
										asked,
										state.values[asked.key] ?? null,
										r?._tag === "Invalid" ? r.errors[0] : undefined,
										model.drafts[asked.key] ?? "",
										submitting,
										localeOf(h, props.locale),
									)
								}),
								h.div.attrs(sx(styles.footer)).children(
									h.p.attrs(sx(styles.footerNote)).children(t(h, "formView.neverSubmitPasswordsOr")),
									Button(h, { tone: "primary", type: "submit", style: styles.submit })
										.attrs({ "aria-disabled": submitting ? "true" : undefined, "data-action": "submit" })
										.children(
											submitting ? h.span.attrs(sx(styles.busy)).children(
														h.span.attrs({ "aria-hidden": "true", ...sx(styles.spinner) }),
														t(h, "formView.submitting"),
													) : (config.submitLabel ?? t(h, "formView.submit")),
										),
								),
							)

		return h.div.attrs({ "data-form-state": phase, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.share)).children(h.slots.share),
			h.article.attrs({ "aria-labelledby": titleId, ...sx(styles.card) }).children(
				h.div.attrs(sx(styles.inner)).children(
					h.header.attrs(sx(styles.header)).children(
						h.h2.attrs({ id: titleId, ...sx(styles.title) }).children(config.title),
						config.description !== undefined && phase !== "submitted" && h.p.attrs(sx(styles.description)).children(config.description),
						anyRequired && fillable(phase) && h.p.attrs(sx(styles.requiredNote)).children(
							...tParts(h, "formView.markedFieldsAreRequired", {
								mark: h.span.children(
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.star, styles.starInline) }).children("*"),
									h.span.attrs(sx(styles.srOnly)).children(t(h, "formView.withAnAsterisk")),
								),
							}),
						),
					),
					body,
				),
			),
		)
	},
})
