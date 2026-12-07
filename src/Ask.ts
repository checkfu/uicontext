import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Actor } from "./domain/Actor.ts"
import { Outcome } from "./domain/Outcome.ts"
import { Can } from "./domain/Permission.ts"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { Avatar } from "./Glyph.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeSource } from "./Locale.ts"
import { askLabels } from "./locale/en/ask.ts"

const { t } = labels(askLabels)

// Question: the agent needs something from a person to go on, and waits. It asks one question, says
// why, and takes the answer as a choice, several choices, or text the card checks before sending:
// a number in range, an email, a URL, a date, a length or a pattern. The app gets `RequestedAnswer` with a
// request id and settles it through `outcome`; a refusal shows its reason and keeps what was typed.
// Once answered, the card shows the answer and who gave it.
//
//   Ask(h, { props: { id: "budget", question: "What's the monthly budget?", actor: scout,
//     input: { kind: "number", min: 100, max: 5000, unit: "USD" }, can: ["answer"], outcome },
//     onEmit: { RequestedAnswer: ({ value, request }) => Message.AnsweredBudget({ value, request }) } })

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

const AskModel = /* @__PURE__ */ Schema.Struct({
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
type AskModel = typeof AskModel.Type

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

const Field = /* @__PURE__ */ Html.ref("Ask.field", "input")
const LongField = /* @__PURE__ */ Html.ref("Ask.long", "textarea")
const silent = () => Component.noop

const kindOf = (props: AskProps) => props.input?.kind ?? "text"
const focusField = (props: AskProps) =>
	kindOf(props) === "long" ? HtmlCommand.focus(LongField, silent) : HtmlCommand.focus(Field, silent)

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

const answered = (props: AskProps) => (props.answer ?? null) !== null
const open = (props: AskProps) => !answered(props) && props.closed === undefined
const canAnswer = (props: AskProps) => props.can.includes("answer") && open(props)
const sending = (props: AskProps) => props.outcome?._tag === "Pending"
const ready = (props: AskProps) => canAnswer(props) && !sending(props)
const hasOptions = (props: AskProps) => (props.options?.length ?? 0) > 0
/** a free answer is open: no options, or the person chose to write one */
const typing = (model: AskModel, props: AskProps) => !hasOptions(props) || (props.other !== undefined && model.writing)
const request = (props: AskProps, model: AskModel) => `${props.id}:${model.sent + 1}`

const AskAgent = Agent.contract({
	component: "Ask",
	message: AskMessage,
	id: (props: AskProps) => `ask:${props.id}`,
	label: (_model: AskModel, props) => props.question,
	snapshot: {
		schema: Schema.Struct({
			question: Schema.String,
			detail: Schema.NullOr(Schema.String),
			answered: Schema.Boolean,
			answer: Schema.NullOr(Schema.String),
			closed: Schema.Boolean,
			multiple: Schema.Boolean,
			draft: Schema.String,
			picked: Schema.Array(Schema.String),
			problem: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => ({
			question: props.question,
			detail: props.detail ?? null,
			answered: answered(props),
			answer: props.answer?.value ?? null,
			closed: props.closed !== undefined,
			multiple: props.multiple === true,
			draft: model.text,
			picked: model.picked,
			problem: typing(model, props) && model.tried ? askProblem(props.input, model.text) ?? null : null,
		}),
	},
	choices: (_model, props) => props.options ?? [],
	actions: {
		PickedOption: {
			description: "Answer with one of the options (see page_query)",
			enabled: (_m, props) => ready(props) && hasOptions(props) && props.multiple !== true,
			check: (_m, props, message: { readonly value: string }) =>
				(props.options ?? []).some((o) => o.value === message.value) ? undefined : `${message.value} isn't one of the options.`,
		},
		ToggledOption: {
			description: "Pick (on: true) or unpick one of several options; then SubmittedPicked sends them",
			enabled: (_m, props) => ready(props) && props.multiple === true,
			check: (_m, props, message: { readonly value: string }) =>
				(props.options ?? []).some((o) => o.value === message.value) ? undefined : `${message.value} isn't one of the options.`,
		},
		SubmittedPicked: {
			description: "Send the picked options",
			enabled: (model, props) => ready(props) && props.multiple === true && model.picked.length > 0,
		},
		UpdatedText: {
			description: "Write a free-text answer",
			enabled: (model, props) => ready(props) && typing(model, props),
		},
		SubmittedText: {
			description: "Send the written answer. It must pass the question's checks; `problem` in the snapshot says why it didn't.",
			enabled: (model, props) => ready(props) && typing(model, props),
			check: (model, props) => askProblem(props.input, model.text),
		},
	},
})

const styles = stylex.create({
	card: {
		containerName: "ask",
		containerType: "inline-size",
		display: "flex",
		flexDirection: "column",
		gap: space.lg,
		minWidth: 0,
		padding: space.xl,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
	},
	waiting: { borderColor: color.lineStrong, boxShadow: elevation.raised },
	header: { display: "flex", alignItems: "flex-start", gap: space.lg, minWidth: 0 },
	heading: { display: "flex", flexDirection: "column", gap: space.xs, minWidth: 0 },
	asker: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	question: { margin: 0, fontSize: font.base, lineHeight: 1.45, fontWeight: weight.semibold, color: color.fg, letterSpacing: "-0.01em", overflowWrap: "anywhere" },
	detail: { margin: 0, fontSize: font.sm, lineHeight: 1.5, color: color.muted, overflowWrap: "anywhere" },
	options: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, borderWidth: 0, minWidth: 0 },
	option: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.md,
		minBlockSize: { default: `calc(${density.control} + 8px)`, "@media (pointer: coarse)": 44 },
		boxSizing: "border-box",
		inlineSize: "100%",
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": 0.6 },
		transitionProperty: "background-color, border-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 1,
	},
	optionOn: { borderColor: color.accent, backgroundColor: color.selected },
	optionText: { display: "flex", flexDirection: "column", gap: 2, minWidth: 0 },
	optionLabel: { fontWeight: weight.medium, overflowWrap: "anywhere" },
	optionDetail: { fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	check: { flexShrink: 0, marginBlockStart: 2, accentColor: color.accent, inlineSize: 16, blockSize: 16 },
	form: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	inputRow: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	input: { flexGrow: 1, minWidth: 0, blockSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 } },
	long: { flexGrow: 1, minWidth: 0, blockSize: "auto", minBlockSize: 88, maxBlockSize: 280, paddingBlock: space.md, lineHeight: 1.5, resize: "vertical", fieldSizing: "content" },
	invalid: { borderColor: color.danger },
	unit: { flexShrink: 0, fontSize: font.sm, color: color.muted },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	hint: { margin: 0, fontSize: font.xs, color: color.faint },
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm, minWidth: 0 },
	footerEnd: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, marginInlineStart: "auto" },
	meta: { fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	link: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		cursor: "pointer",
		minBlockSize: { default: null, "@media (pointer: coarse)": density.control },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		borderRadius: `calc(${corner.control} - 2px)`,
	},
	result: { display: "flex", alignItems: "flex-start", gap: space.sm, fontSize: font.sm, color: color.fg, overflowWrap: "anywhere" },
	resultIcon: { flexShrink: 0, marginBlockStart: 2, color: color.success },
	muted: { color: color.muted },
	refusal: { margin: 0, fontSize: font.sm, color: color.danger },
})

const labelOf = (props: AskProps, value: string) => props.options?.find((o) => o.value === value)?.label ?? value

export const Ask = /* @__PURE__ */ Html.component({
	name: "Ask",
	props: AskProps,
	model: AskModel,
	message: AskMessage,
	events: AskEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ text: "", picked: [], writing: false, tried: false, sent: 0 }),
	subscriptions: ($) => [AskAgent($)],
	update: {
		UpdatedText: ($, { text }) => (ready($.props) ? $.evolve({ text }) : $.model),
		PickedOption: ($, { value }) =>
			!ready($.props) || !($.props.options ?? []).some((o) => o.value === value)
				? $.model
				: $.evolve({ sent: (n) => n + 1 }).emit(AskEvents.RequestedAnswer({ value, request: request($.props, $.model) })),
		ToggledOption: ($, { value, on }) =>
			!ready($.props) || !($.props.options ?? []).some((o) => o.value === value)
				? $.model
				: $.evolve({ picked: (all) => (on ? (all.includes(value) ? all : [...all, value]) : all.filter((v) => v !== value)) }),
		SubmittedPicked: ($) => {
			if (!ready($.props) || $.model.picked.length === 0) return $.model.picked.length === 0 ? $.evolve({ tried: true }) : $.model
			// in the options' order, not the order they were ticked
			const values = ($.props.options ?? []).map((o) => o.value).filter((v) => $.model.picked.includes(v))
			return $.evolve({ sent: (n) => n + 1 }).emit(
				AskEvents.RequestedAnswer({ value: values.join(", "), values, request: request($.props, $.model) }),
			)
		},
		ClickedOther: ($) =>
			ready($.props) && $.props.other !== undefined
				? $.evolve({ writing: true, tried: false }).run(focusField($.props))
				: $.model,
		ClickedBackToOptions: ($) => $.evolve({ writing: false, tried: false }),
		SubmittedText: ($) => {
			if (!ready($.props) || !typing($.model, $.props)) return $.model
			if (askProblem($.props.input, $.model.text) !== undefined) {
				return $.evolve({ tried: true }).run(focusField($.props))
			}
			const value = kindOf($.props) === "number" ? String(Number($.model.text.trim().replaceAll(",", ""))) : $.model.text.trim()
			// the draft stays until the app accepts, so a refusal can be fixed and sent again
			return $.evolve({ sent: (n) => n + 1, tried: false }).emit(AskEvents.RequestedAnswer({ value, request: request($.props, $.model) }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const { question, options, answer, actor } = props
		const busy = sending(props)
		const refusal = props.outcome?._tag === "Refused" && props.outcome.request === `${props.id}:${model.sent}` ? props.outcome.reason : null
		const errorId = `ask-${props.id}-error`
		const problem = model.tried && typing(model, props) ? askProblem(props.input, model.text) : undefined
		const kind = kindOf(props)
		const textField = () => {
			const shared = {
				"aria-label": question,
				"aria-invalid": problem !== undefined ? "true" : undefined,
				"aria-describedby": problem !== undefined ? errorId : undefined,
				placeholder: props.input?.placeholder ?? (kind === "date" ? undefined : t(h, "ask.yourAnswer")),
				readonly: busy ? "" : undefined,
			} satisfies Html.Attributes
			return kind === "long"
				? h.textarea
						.ref(LongField)
						.attrs({ ...shared, rows: "3", ...sx(field.input, styles.long, problem !== undefined && styles.invalid) })
						.value(model.text)
						.on("input", ({ value }) => AskMessage.UpdatedText({ text: value }))
						.on(
							"keydown",
							({ key, meta, ctrl, composing }) => (!composing && key === "Enter" && (meta || ctrl) ? AskMessage.SubmittedText() : undefined),
							{ preventDefault: true },
						)
				: h.input
						.ref(Field)
						.attrs({
							...shared,
							type: kind === "number" ? "text" : kind === "email" ? "email" : kind === "url" ? "url" : kind === "date" ? "date" : "text",
							inputmode: kind === "number" ? "decimal" : undefined,
							autocomplete: "off",
							enterkeyhint: "send",
							min: kind === "date" && typeof props.input?.min === "string" ? props.input.min : undefined,
							max: kind === "date" && typeof props.input?.max === "string" ? props.input.max : undefined,
							...sx(field.input, styles.input, problem !== undefined && styles.invalid),
						})
						.value(model.text)
						.on("input", ({ value }) => AskMessage.UpdatedText({ text: value }))
		}
		const sendButton = (label: string) =>
			h.button
				.attrs({ type: "submit", "aria-busy": busy ? "true" : undefined, ...sx(...buttonStyle({ size: "md", tone: "primary" })) })
				.disabled(busy)
				.children(ButtonLabel(h, busy, label, t(h, "ask.sending")))
		const body = () => {
			if (answer !== null && answer !== undefined) {
				return h.p.attrs({ role: "status", ...sx(styles.result) }).children(
					h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.resultIcon) })
						.children(h.path.attrs({ d: "M3.5 8.4 6.6 11.5 12.5 4.8", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w160) })),
					h.span.children(
						answer.value.split(", ").map((v) => labelOf(props, v)).join(", "),
						// "Mira Patel · answered by Mira Patel" says the name twice
						h.span.attrs(sx(styles.muted)).children(answer.value === answer.actor.id || labelOf(props, answer.value) === answer.actor.name ? t(h, "ask.answered") : t(h, "ask.answeredByName", { name: answer.actor.name })),
					),
				)
			}
			if (props.closed !== undefined) return h.p.attrs({ role: "status", ...sx(styles.detail) }).children(props.closed)
			if (!props.can.includes("answer")) return h.p.attrs(sx(styles.detail)).children(props.whoMayAnswer ?? t(h, "ask.waitingForAnAnswer"))
			if (typing(model, props)) {
				return h.form.attrs({ novalidate: "", ...sx(styles.form) }).on("submit", AskMessage.SubmittedText(), { preventDefault: true }).children(
					h.div.attrs(sx(styles.inputRow)).children(
						textField(),
						props.input?.unit !== undefined && h.span.attrs(sx(styles.unit)).children(props.input.unit),
						kind !== "long" && sendButton("Answer"),
					),
					problem !== undefined && h.p.attrs({ id: errorId, role: "alert", ...sx(styles.error) }).children(problem),
					refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
					(kind === "long" || hasOptions(props)) && h.div.attrs(sx(styles.footer)).children(
						hasOptions(props)
							? h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", AskMessage.ClickedBackToOptions()).children(t(h, "ask.backToTheChoices"))
							: h.span.attrs(sx(styles.hint)).children(t(h, "ask.toSend")),
						kind === "long" && sendButton("Answer"),
					),
				)
			}
			if (props.multiple === true) {
				return h.form.attrs({ novalidate: "", ...sx(styles.form) }).on("submit", AskMessage.SubmittedPicked(), { preventDefault: true }).children(
					h.fieldset.attrs({ "aria-label": question, ...sx(styles.options) }).children(
						...(options ?? []).map((o) => {
							const on = model.picked.includes(o.value)
							return h.label.key(o.value).attrs(sx(styles.option, on && styles.optionOn)).children(
								h.input
									.attrs({ type: "checkbox", ...sx(styles.check) })
									.checked(on)
									.disabled(busy)
									.on("change", ({ checked }) => AskMessage.ToggledOption({ value: o.value, on: checked })),
								h.span.attrs(sx(styles.optionText)).children(
									h.span.attrs(sx(styles.optionLabel)).children(o.label),
									o.description !== undefined && h.span.attrs(sx(styles.optionDetail)).children(o.description),
								),
							)
						}),
					),
					model.tried && model.picked.length === 0 && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(t(h, "ask.pickAtLeastOne")),
					refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
					h.div.attrs(sx(styles.footer)).children(
						h.span.attrs(sx(styles.meta)).children(model.picked.length === 0 ? t(h, "ask.pickAnyThatApply") : t(h, "ask.lengthPicked", { length: model.picked.length })),
						h.div.attrs(sx(styles.footerEnd)).children(
							props.other !== undefined && h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", AskMessage.ClickedOther()).children(props.other),
							sendButton("Send"),
						),
					),
				)
			}
			return h.div.attrs(sx(styles.form)).children(
				h.div.attrs({ role: "group", "aria-label": question, ...sx(styles.options) }).children(
					...(options ?? []).map((o) =>
						h.button
							.key(o.value)
							.attrs({ type: "button", ...sx(styles.option) })
							.disabled(busy)
							.on("click", AskMessage.PickedOption({ value: o.value }))
							.children(
								h.span.attrs(sx(styles.optionText)).children(
									h.span.attrs(sx(styles.optionLabel)).children(o.label),
									o.description !== undefined && h.span.attrs(sx(styles.optionDetail)).children(o.description),
								),
							),
					),
				),
				refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.hint) }).children(busy ? t(h, "ask.sending") : null),
				props.other !== undefined && h.div.attrs(sx(styles.footer)).children(
					h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", AskMessage.ClickedOther()).children(props.other),
				),
			)
		}
		return h.section
			.attrs({ "aria-label": t(h, "ask.questionQuestion", { question }), ...sx(styles.card, canAnswer(props) && styles.waiting) })
			.children(
				h.div.attrs(sx(styles.header)).children(
					actor !== undefined && Avatar(h, { id: actor.id, name: actor.name, agent: actor.kind !== "person" }, 28),
					h.div.attrs(sx(styles.heading)).children(
						actor !== undefined && h.span.attrs(sx(styles.asker)).children(t(h, "ask.nameAsks", { name: actor.name })),
						h.p.attrs(sx(styles.question)).children(question),
						props.detail !== undefined && h.p.attrs(sx(styles.detail)).children(props.detail),
					),
				),
				body(),
				open(props) && props.expires !== undefined && h.span.attrs(sx(styles.meta)).children(props.expires),
			)
	},
})
