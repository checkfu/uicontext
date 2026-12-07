import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Actor } from "./domain/Actor.ts"
import { Outcome } from "./domain/Outcome.ts"
import { Can } from "./domain/Permission.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The question's core: what an agent asks, how a person may answer, and when an answer may go. It
// runs on any host. The browser draws it as a card with a form (./Ask.ts), a phone as a card with
// options a thumb can reach (./native/Ask.ts).

export const AskOption = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** a second line: what picking it means */
	description: Schema.optional(Schema.String),
})
export type AskOption = typeof AskOption.Type

/** What a typed answer must be. The card checks it before sending and says what's wrong. */
export const AskInput = /* @__PURE__ */ Schema.Struct({
	/** "long" is a multi-line text box; ⌘↵ (Ctrl+↵) sends it */
	kind: Schema.optional(Schema.Literals(["text", "long", "number", "email", "url", "date"])),
	placeholder: Schema.optional(Schema.String),
	/** shown after a number: "USD", "minutes" */
	unit: Schema.optional(Schema.String),
	minLength: Schema.optional(Schema.Number),
	maxLength: Schema.optional(Schema.Number),
	/** for numbers, and for dates as YYYY-MM-DD */
	min: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
	max: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
	/** a regular expression the whole answer must match, with `message` saying what's expected */
	pattern: Schema.optional(Schema.String),
	message: Schema.optional(Schema.String),
})
export type AskInput = typeof AskInput.Type

export const AskProps = /* @__PURE__ */ Schema.Struct({
	/** identifies the question, for agents and for the answer */
	id: Schema.String,
	/** what the agent needs to know, as a question */
	question: Schema.String,
	/** why it asks, or what it will do with the answer */
	detail: Schema.optional(Schema.String),
	/** the agent asking */
	actor: Schema.optional(Actor),
	/** choices to pick from; without them, the person types an answer */
	options: Schema.optional(Schema.Array(AskOption)),
	/** pick any number of options, then send */
	multiple: Schema.optional(Schema.Boolean),
	/** with options: a typed answer is allowed too, under this label ("Something else") */
	other: Schema.optional(Schema.String),
	/** what a typed answer must be */
	input: Schema.optional(AskInput),
	/** the answer once given, and who gave it */
	answer: Schema.optional(Schema.NullOr(Schema.Struct({ value: Schema.String, actor: Actor }))),
	/** the question ran out of time, or the agent moved on, with the reason to show */
	closed: Schema.optional(Schema.String),
	/** "Expires in 10 min", under the question while it waits */
	expires: Schema.optional(Schema.String),
	/** the app's answer to the last `RequestedAnswer` request */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** "answer" when this person may answer */
	can: Can(["answer"]),
	/** who may answer, shown to someone who can't: "Only Ada can answer" */
	whoMayAnswer: Schema.optional(Schema.String),
})
export type AskProps = typeof AskProps.Type

export const AskModel = /* @__PURE__ */ Schema.Struct({
	text: Schema.String,
	/** the options picked so far, when `multiple` */
	picked: Schema.Array(Schema.String),
	/** typing a free answer next to options */
	writing: Schema.Boolean,
	/** a send was tried: errors show from now on */
	tried: Schema.Boolean,
	/** answers sent, for request ids */
	sent: Schema.Number,
})
export type AskModel = typeof AskModel.Type

export const AskMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedText: { text: Schema.String },
	PickedOption: { value: Schema.String },
	ToggledOption: { value: Schema.String, on: Schema.Boolean },
	ClickedOther: {},
	ClickedBackToOptions: {},
	SubmittedText: {},
	SubmittedPicked: {},
})

export const AskEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/**
	 * The person answered: an option's value, the picked values joined by ", " (with `values`), or
	 * what they typed. Settle `request` through `outcome`.
	 */
	RequestedAnswer: { value: Schema.String, values: Schema.optional(Schema.Array(Schema.String)), request: Schema.String },
})

export const kindOf = (props: AskProps) => props.input?.kind ?? "text"

/** Why `text` isn't an acceptable answer, in a sentence to show, or undefined when it is. */
export const askProblem = (input: AskInput | undefined, raw: string): string | undefined => {
	const text = raw.trim()
	const kind = input?.kind ?? "text"
	if (text === "") return kind === "date" ? "Pick a date." : "Write an answer first."
	if (kind === "number") {
		const n = Number(text.replaceAll(",", ""))
		if (!Number.isFinite(n)) return "Enter a number, like 250."
		const min = typeof input?.min === "number" ? input.min : undefined
		const max = typeof input?.max === "number" ? input.max : undefined
		if (min !== undefined && max !== undefined && (n < min || n > max)) return `Enter a number from ${min} to ${max}.`
		if (min !== undefined && n < min) return `Enter ${min} or more.`
		if (max !== undefined && n > max) return `Enter ${max} or less.`
	}
	if (kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(text)) return "Enter an email address, like name@example.com."
	if (kind === "url") {
		let ok = false
		try {
			const url = new URL(text)
			ok = url.protocol === "https:" || url.protocol === "http:"
		} catch {
			ok = false
		}
		if (!ok) return "Enter a full link, starting with https://."
	}
	if (kind === "date") {
		if (!/^\d{4}-\d{2}-\d{2}$/u.test(text)) return "Pick a date."
		if (typeof input?.min === "string" && text < input.min) return `Pick ${input.min} or later.`
		if (typeof input?.max === "string" && text > input.max) return `Pick ${input.max} or earlier.`
	}
	if (input?.minLength !== undefined && text.length < input.minLength) return `Write at least ${input.minLength} characters.`
	if (input?.maxLength !== undefined && text.length > input.maxLength) return `Keep it to ${input.maxLength} characters; this is ${text.length}.`
	if (input?.pattern !== undefined) {
		let matches = true
		try {
			matches = new RegExp(`^(?:${input.pattern})$`, "u").test(text)
		} catch {
			matches = true
		}
		if (!matches) return input.message ?? "That isn't in the expected format."
	}
	return undefined
}

export const answered = (props: AskProps) => (props.answer ?? null) !== null
export const open = (props: AskProps) => !answered(props) && props.closed === undefined
export const canAnswer = (props: AskProps) => props.can.includes("answer") && open(props)
export const sending = (props: AskProps) => props.outcome?._tag === "Pending"
export const ready = (props: AskProps) => canAnswer(props) && !sending(props)
export const hasOptions = (props: AskProps) => (props.options?.length ?? 0) > 0
/** a free answer is open: no options, or the person chose to write one */
export const typing = (model: AskModel, props: AskProps) => !hasOptions(props) || (props.other !== undefined && model.writing)
export const request = (props: AskProps, model: AskModel) => `${props.id}:${model.sent + 1}`

/** An option's label, for an answer given by value. */
export const labelOf = (props: AskProps, value: string) => props.options?.find((o) => o.value === value)?.label ?? value

/** The refusal of the latest answer, to show under the card. */
export const refusalOf = (props: AskProps, model: AskModel) =>
	props.outcome?._tag === "Refused" && props.outcome.request === `${props.id}:${model.sent}` ? props.outcome.reason : null

/** The answer as the person reads it: options by label, and whether to name who answered. */
export const answerWords = (props: AskProps) => {
	const answer = props.answer ?? null
	if (answer === null) return null
	return {
		text: answer.value.split(", ").map((v) => labelOf(props, v)).join(", "),
		// "Mira Patel · answered by Mira Patel" says the name twice
		by: answer.value === answer.actor.id || labelOf(props, answer.value) === answer.actor.name ? null : answer.actor.name,
	}
}

const AskDefinition = /* @__PURE__ */ Component.define({
	name: "Ask",
	props: AskProps,
	model: AskModel,
	message: AskMessage,
	events: AskEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/**
 * The question with no view: hosts finish it with `Html.component(AskLogic)` or
 * `Native.component(AskLogic)`, and move focus to the field where they have one.
 */
export const AskLogic = /* @__PURE__ */ AskDefinition.logic({
	init: () => ({ text: "", picked: [], writing: false, tried: false, sent: 0 }),
	update: ($, message) =>
		AskMessage.match(message, {
			UpdatedText: ({ text }) => (ready($.props) ? $.evolve({ text }) : $.model),
			PickedOption: ({ value }) =>
				!ready($.props) || !($.props.options ?? []).some((o) => o.value === value)
					? $.model
					: $.evolve({ sent: (n) => n + 1 }).emit(AskEvents.RequestedAnswer({ value, request: request($.props, $.model) })),
			ToggledOption: ({ value, on }) =>
				!ready($.props) || !($.props.options ?? []).some((o) => o.value === value)
					? $.model
					: $.evolve({ picked: (all) => (on ? (all.includes(value) ? all : [...all, value]) : all.filter((v) => v !== value)) }),
			SubmittedPicked: () => {
				if (!ready($.props) || $.model.picked.length === 0) return $.model.picked.length === 0 ? $.evolve({ tried: true }) : $.model
				// in the options' order, not the order they were ticked
				const values = ($.props.options ?? []).map((o) => o.value).filter((v) => $.model.picked.includes(v))
				return $.evolve({ sent: (n) => n + 1 }).emit(AskEvents.RequestedAnswer({ value: values.join(", "), values, request: request($.props, $.model) }))
			},
			ClickedOther: () => (ready($.props) && $.props.other !== undefined ? $.evolve({ writing: true, tried: false }) : $.model),
			ClickedBackToOptions: () => $.evolve({ writing: false, tried: false }),
			SubmittedText: () => {
				if (!ready($.props) || !typing($.model, $.props)) return $.model
				if (askProblem($.props.input, $.model.text) !== undefined) return $.evolve({ tried: true })
				const value = kindOf($.props) === "number" ? String(Number($.model.text.trim().replaceAll(",", ""))) : $.model.text.trim()
				// the draft stays until the app accepts, so a refusal can be fixed and sent again
				return $.evolve({ sent: (n) => n + 1, tried: false }).emit(AskEvents.RequestedAnswer({ value, request: request($.props, $.model) }))
			},
		}),
})
