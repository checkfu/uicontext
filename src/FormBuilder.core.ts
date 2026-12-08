import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { FormConfig, type FormField, isComputedKind, Property } from "./domain/Record.ts"
import { TITLE } from "./domain/RecordQuery.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Building a form over a collection, on any host: which fields it asks and in what order, each
// question's wording, help and required mark, the form's title and description, the thank-you text,
// and whether it takes responses. Each change asks the app to save the whole config
// (`RequestedForm`); the browser draws it in ./FormBuilder.ts, a phone in ./native/FormBuilder.ts,
// and Form View fills it in.

export const FormBuilderProps = /* @__PURE__ */ Schema.Struct({
	/** what the form is for, as its accessible name: "Request form" */
	label: Schema.String,
	/** the collection's fields; computed ones are never asked */
	fields: Schema.Array(Property),
	/** the form as it is saved */
	form: FormConfig,
	/** what the record's title field is called, when the form asks it: "Task" */
	titleLabel: Schema.optional(Schema.String),
	/** why nothing can change here */
	readOnly: Schema.optional(Schema.String),
})
export type FormBuilderProps = typeof FormBuilderProps.Type

export const FormBuilderMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledAsked: { key: Schema.String },
	ToggledRequired: { key: Schema.String },
	EditedQuestion: { key: Schema.String, text: Schema.String },
	EditedHelp: { key: Schema.String, text: Schema.String },
	PressedMove: { key: Schema.String, by: Schema.Literals([-1, 1]) },
	EditedTitle: { text: Schema.String },
	EditedDescription: { text: Schema.String },
	EditedSuccess: { text: Schema.String },
	ToggledOpen: { open: Schema.Boolean },
	/** opens a question's wording and help; null closes it */
	PickedQuestion: { key: Schema.NullOr(Schema.String) },
})

export const FormBuilderEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the whole form, changed; pass it back as `form` */
	RequestedForm: { form: FormConfig },
})

/** One field the form can ask: whether it does, and its question when it does. */
export interface Question {
	readonly key: string
	/** the field's own name */
	readonly name: string
	readonly asked: boolean
	/** the entry in the form, when asked */
	readonly entry: FormField | undefined
	/** first and last among the asked ones, for moving */
	readonly first: boolean
	readonly last: boolean
}

/** Every field the form can ask, the asked ones first in the form's order, then the rest. */
export const questionsOf = (fields: ReadonlyArray<Property>, form: FormConfig, titleLabel = "Name"): ReadonlyArray<Question> => {
	const askable = [{ key: TITLE, label: titleLabel }, ...fields.filter((f) => !isComputedKind(f.kind)).map((f) => ({ key: f.key, label: f.label }))]
	const shown = form.fields.filter((e) => e.hidden !== true && askable.some((a) => a.key === e.key))
	const asked = shown.map((entry, i): Question => ({
		key: entry.key, name: askable.find((a) => a.key === entry.key)!.label, asked: true, entry, first: i === 0, last: i === shown.length - 1,
	}))
	const rest = askable.filter((a) => !shown.some((e) => e.key === a.key)).map((a): Question => ({ key: a.key, name: a.label, asked: false, entry: undefined, first: false, last: false }))
	return [...asked, ...rest]
}

const withEntry = (form: FormConfig, key: string, change: (entry: FormField) => FormField): FormConfig =>
	({ ...form, fields: form.fields.map((e) => (e.key === key ? change(e) : e)) })

/** The form asking `key` or not; a field asked again goes last, a hidden one comes back. */
export const setAsked = (form: FormConfig, key: string, asked: boolean): FormConfig => {
	const at = form.fields.find((e) => e.key === key)
	if (asked) {
		if (at === undefined) return { ...form, fields: [...form.fields, { key }] }
		const { hidden: _, ...shown } = at
		return withEntry(form, key, () => shown)
	}
	// a field with a value every response carries stays, hidden, so the value still goes
	return at !== undefined && form.defaults?.[key] !== undefined
		? withEntry(form, key, (e) => ({ ...e, hidden: true }))
		: { ...form, fields: form.fields.filter((e) => e.key !== key) }
}

/** The form with an asked question moved up (-1) or down (1) among the asked ones. */
export const moveQuestion = (form: FormConfig, key: string, by: -1 | 1): FormConfig => {
	const asked = form.fields.filter((e) => e.hidden !== true)
	const i = asked.findIndex((e) => e.key === key)
	const j = i + by
	if (i < 0 || j < 0 || j >= asked.length) return form
	const order = [...asked]
	;[order[i], order[j]] = [order[j]!, order[i]!]
	return { ...form, fields: [...order, ...form.fields.filter((e) => e.hidden === true)] }
}

/** A text edit: the key gone when blank, so the field's own name or nothing shows. */
const text = <K extends string>(key: K, value: string): { readonly [P in K]?: string } =>
	(value.trim() === "" ? {} : { [key]: value }) as { readonly [P in K]?: string }

const without = <T extends object, K extends keyof T>(value: T, key: K): Omit<T, K> => {
	const { [key]: _, ...rest } = value
	return rest
}

/** Whether the form takes responses. */
export const isOpen = (form: FormConfig) => form.closed === undefined

/** What a closed form says by default. */
export const CLOSED = "This form isn’t taking responses right now."

const FormBuilderDefinition = /* @__PURE__ */ Component.define({
	name: "FormBuilder",
	props: FormBuilderProps,
	model: Schema.Struct({ open: Schema.NullOr(Schema.String) }),
	message: FormBuilderMessage,
	events: FormBuilderEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The builder with no view: `Html.component(FormBuilderLogic)` or `Native.component(FormBuilderLogic)` draws it. */
export const FormBuilderLogic = /* @__PURE__ */ FormBuilderDefinition.logic({
	init: () => ({ open: null }),
	update: ($, message) => {
		const form = $.props.form
		const save = (next: FormConfig) => ($.props.readOnly !== undefined ? $.model : $.emit(FormBuilderEvents.RequestedForm({ form: next })))
		return FormBuilderMessage.match(message, {
			PickedQuestion: ({ key }) => $.evolve({ open: key }),
			ToggledAsked: ({ key }) => {
				const asked = form.fields.some((e) => e.key === key && e.hidden !== true)
				return save(setAsked(form, key, !asked))
			},
			ToggledRequired: ({ key }) => save(withEntry(form, key, (e) => (e.required === true ? without(e, "required") : { ...e, required: true }))),
			EditedQuestion: ({ key, text: value }) => save(withEntry(form, key, (e) => ({ ...without(e, "label"), ...text("label", value) }))),
			EditedHelp: ({ key, text: value }) => save(withEntry(form, key, (e) => ({ ...without(e, "help"), ...text("help", value) }))),
			PressedMove: ({ key, by }) => save(moveQuestion(form, key, by)),
			EditedTitle: ({ text: value }) => save({ ...form, title: value }),
			EditedDescription: ({ text: value }) => save({ ...without(form, "description"), ...text("description", value) }),
			EditedSuccess: ({ text: value }) => save({ ...without(form, "success"), ...text("success", value) }),
			ToggledOpen: ({ open }) => save(open ? without(form, "closed") : { ...form, closed: CLOSED }),
		})
	},
})
