import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { field } from "../Controls.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, shadow, space } from "../tokens.stylex.ts"

// K-ASK: the agent asks for a choice or a missing piece and waits. The person picks an option or
// types an answer; once answered, the card shows the answer and who gave it.

const AskMessage = UiSchema.TaggedEnum({
	ChangedText: { text: Schema.String },
	ChoseOption: { value: Schema.String },
	SubmittedText: {},
})

export const AskEvents = UiSchema.TaggedEnum({ Answered: { value: Schema.String } })

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: shadow.md,
	},
	question: { margin: 0, fontSize: font.base, fontWeight: 600, color: color.fg, letterSpacing: "-0.01em" },
	options: { display: "flex", flexWrap: "wrap", gap: space.sm },
	form: { display: "flex", gap: space.sm },
	answered: { fontSize: font.sm, color: color.muted },
})

type AskProps = {
	readonly id: string
	readonly question: string
	readonly options?: ReadonlyArray<{ readonly value: string; readonly label: string }> | undefined
	readonly answer?: { readonly value: string; readonly by: string } | null | undefined
	readonly canAnswer: boolean
}

const AskAgent = Agent.contract({
	component: "Ask",
	message: AskMessage,
	id: (props: AskProps) => `ask:${props.id}`,
	label: (_model: { readonly text: string }, props) => props.question,
	snapshot: {
		schema: Schema.Struct({ question: Schema.String, answered: Schema.Boolean }),
		from: (_model, props) => ({ question: props.question, answered: (props.answer ?? null) !== null }),
	},
	choices: (_model, props) => props.options ?? [],
	actions: {
		ChoseOption: {
			description: "Answer with one of the options (see page_query)",
			enabled: (_m, props) => props.canAnswer && (props.answer ?? null) === null && (props.options?.length ?? 0) > 0,
			check: (_m, props, message: { readonly value: string }) =>
				(props.options ?? []).some((o) => o.value === message.value)
					? undefined
					: `${message.value} isn't one of the options.`,
		},
		ChangedText: {
			description: "Write a free-text answer",
			enabled: (_m, props) => props.canAnswer && (props.answer ?? null) === null && (props.options?.length ?? 0) === 0,
		},
		SubmittedText: {
			description: "Send the written answer",
			enabled: (model, props) => props.canAnswer && (props.answer ?? null) === null && model.text.trim() !== "",
		},
	},
})

export const Ask = Html.component({
	name: "Ask",
	props: Schema.Struct({
		id: Schema.String,
		question: Schema.String,
		/** choices to pick from; without them, the person types an answer */
		options: Schema.optional(Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String }))),
		answer: Schema.optional(Schema.NullOr(Schema.Struct({ value: Schema.String, by: Schema.String }))),
		canAnswer: Schema.Boolean,
	}),
	model: Schema.Struct({ text: Schema.String }),
	message: AskMessage,
	events: AskEvents,
}).make({
	init: () => ({ text: "" }),
	subscriptions: ($) => [AskAgent($)],
	update: {
		ChangedText: ($, { text }) => $.evolve({ text }),
		ChoseOption: ($, { value }) =>
			$.props.canAnswer && ($.props.answer ?? null) === null ? $.emit(AskEvents.Answered({ value })) : $.model,
		SubmittedText: ($) => {
			const value = $.model.text.trim()
			return value === "" || !$.props.canAnswer ? $.model : $.evolve({ text: "" }).emit(AskEvents.Answered({ value }))
		},
	},
	view: (h, model) => {
		const { question, options, answer, canAnswer } = h.props
		return h.section.attrs({ "aria-label": `Question: ${question}`, ...sx(styles.card) }).children(
			h.p.attrs(sx(styles.question)).children(question),
			(answer ?? null) !== null
				? h.span
						.attrs({ role: "status", ...sx(styles.answered) })
						.children(
							`${options?.find((o) => o.value === answer?.value)?.label ?? answer?.value ?? ""} · answered by ${answer?.by ?? ""}`,
						)
				: !canAnswer
					? h.span.attrs(sx(styles.answered)).children("Waiting for an answer")
					: (options?.length ?? 0) > 0
						? h.div.attrs(sx(styles.options)).children(
								...(options ?? []).map((o) =>
									h.button
										.key(o.value)
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
										.on("click", AskMessage.ChoseOption({ value: o.value }))
										.children(o.label),
								),
							)
						: h.form
								.attrs(sx(styles.form))
								.on("submit", AskMessage.SubmittedText())
								.children(
									h.input
										.attrs({ "aria-label": question, placeholder: "Your answer", ...sx(field.input) })
										.value(model.text)
										.on("input", ({ value }) => AskMessage.ChangedText({ text: value })),
									h.button
										.attrs({ type: "submit", ...sx(...buttonStyle({ size: "md", tone: "primary" })) })
										.disabled(model.text.trim() === "")
										.children("Answer"),
								),
		)
	},
})
