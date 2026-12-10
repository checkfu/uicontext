import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import {
	AskLogic, AskMessage, type AskProps, askProblem, answerWords, canAnswer, hasOptions, kindOf, open, refusalOf, sending, typing,
} from "../Ask.core.ts"
import { labels } from "../locale/labels.ts"
import { askLabels } from "../locale/en/ask.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

const { t } = labels(askLabels)

// The question an agent waits on, on a phone: the same rules as the browser's (../Ask.core.ts).
// Who asks, the question and why, then the answer: options as full-width rows a thumb can reach,
// ticks and Send for several, or a field with the keyboard the answer needs. Once answered it says
// what and by whom; a refused answer says why and keeps what was typed.

const styles = themed((t) => ({
	card: { gap: t.space.lg, padding: t.space.xl, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, ...t.shadow.card },
	waiting: { borderColor: t.color.lineStrong, ...t.shadow.raised },
	header: { flexDirection: "row", alignItems: "flex-start", gap: t.space.lg },
	heading: { flex: 1, minWidth: 0, gap: t.space.xs },
	asker: { ...t.type.meta, color: t.color.muted },
	question: { ...t.type.cardTitle, color: t.color.fg },
	detail: { ...t.type.body, color: t.color.muted },
	options: { gap: t.space.sm },
	option: {
		flexDirection: "row", alignItems: "flex-start", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.md, paddingHorizontal: t.space.lg,
		borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel,
	},
	optionOn: { borderColor: t.color.accent, backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	busy: { opacity: 0.6 },
	box: { width: 20, height: 20, marginTop: 1, alignItems: "center", justifyContent: "center", borderRadius: t.corner.tag, borderWidth: 1.5, borderColor: t.color.lineStrong },
	boxOn: { borderColor: t.color.accent, backgroundColor: t.color.accent },
	optionText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	optionLabel: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	optionDetail: { ...t.type.meta, color: t.color.muted },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: t.space.sm },
	meta: { ...t.type.meta, flex: 1, color: t.color.faint },
	error: { ...t.type.meta, color: t.color.danger },
	result: { flexDirection: "row", alignItems: "flex-start", gap: t.space.sm },
	resultText: { ...t.type.body, flex: 1, color: t.color.fg },
	muted: { color: t.color.muted },
} as const))

const keyboardOf = (props: AskProps) => {
	switch (kindOf(props)) {
		case "number": return "decimal-pad" as const
		case "email": return "email-address" as const
		case "url": return "url" as const
		case "date": return "numeric" as const
		default: return "default" as const
	}
}

export const Ask = Native.component(AskLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const busy = sending(props)
		const refusal = refusalOf(props, model)
		const kind = kindOf(props)
		const problem = model.tried && typing(model, props) ? askProblem(props.input, model.text) : undefined
		const answer = (props.answer ?? null) === null ? null : answerWords(props)

		const optionRow = (o: NonNullable<AskProps["options"]>[number], several: boolean) => {
			const on = several && model.picked.includes(o.value)
			return Pressable(h, busy ? {} : { onPress: several ? AskMessage.ToggledOption({ value: o.value, on: !on }) : AskMessage.PickedOption({ value: o.value }), props: { ...pressFeedback(s.pressed) } })
				.key(o.value)
				.style({ ...s.option, ...(on ? s.optionOn : {}), ...(busy ? s.busy : {}) })
				.prop("role", several ? "checkbox" : "button")
				.prop("accessibilityLabel", o.description === undefined ? o.label : `${o.label}, ${o.description}`)
				.prop("accessibilityState", several ? { checked: on, disabled: busy } : { disabled: busy })
				.children(
					several && h.view.style({ ...s.box, ...(on ? s.boxOn : {}) }).children(on && Icon(h, "check", { size: 14, color: theme.color.accentFg })),
					h.view.style(s.optionText).children(
						h.text.style(s.optionLabel).children(o.label),
						o.description !== undefined && h.text.style(s.optionDetail).children(o.description),
					),
				)
		}

		const body = () => {
			if (answer !== null) {
				return h.view.style(s.result).prop("accessibilityLiveRegion", "polite").children(
					Icon(h, "check", { size: 16, color: theme.color.success }),
					h.text.style(s.resultText).children(answer.text, h.text.style(s.muted).children(answer.by === null ? t(h, "ask.answered") : t(h, "ask.answeredByName", { name: answer.by }))),
				)
			}
			if (props.closed !== undefined) return h.text.style(s.detail).children(props.closed)
			if (!props.can.includes("answer")) return h.text.style(s.detail).children(props.whoMayAnswer ?? t(h, "ask.waitingForAnAnswer"))
			if (typing(model, props)) {
				return h.view.style(s.options).children(
					TextField(h, {
						key: `ask-${props.id}`,
						label: props.input?.unit === undefined ? props.question : `${props.question} (${props.input.unit})`,
						value: model.text,
						onChange: (text) => AskMessage.UpdatedText({ text }),
						onSubmit: AskMessage.SubmittedText(),
						placeholder: props.input?.placeholder ?? (kind === "date" ? "YYYY-MM-DD" : t(h, "ask.yourAnswer")),
						multiline: kind === "long",
						keyboard: keyboardOf(props),
						autoCapitalize: kind === "email" || kind === "url" ? "none" : "sentences",
						returnKey: "send",
						disabled: busy,
						...(problem === undefined ? {} : { error: problem }),
						testID: `ask-${props.id}-field`,
					}),
					refusal !== null && h.text.style(s.error).prop("role", "alert").children(refusal),
					h.view.style(s.row).children(
						hasOptions(props) ? Button(h, { label: t(h, "ask.backToTheChoices"), size: "sm", emphasis: "ghost", onPress: AskMessage.ClickedBackToOptions() }) : null,
						Button(h, { label: "Answer", tone: "primary", busy, busyLabel: t(h, "ask.sending"), onPress: AskMessage.SubmittedText() }),
					),
				)
			}
			const several = props.multiple === true
			return h.view.style(s.options).children(
				h.view.style(s.options).prop("accessibilityLabel", props.question).children(...(props.options ?? []).map((o) => optionRow(o, several))),
				several && model.tried && model.picked.length === 0 && h.text.style(s.error).prop("role", "alert").children(t(h, "ask.pickAtLeastOne")),
				refusal !== null && h.text.style(s.error).prop("role", "alert").children(refusal),
				(several || props.other !== undefined) && h.view.style(s.row).children(
					several ? h.text.style(s.meta).children(model.picked.length === 0 ? t(h, "ask.pickAnyThatApply") : t(h, "ask.lengthPicked", { length: model.picked.length })) : null,
					props.other !== undefined && Button(h, { label: props.other, size: "sm", emphasis: "ghost", onPress: AskMessage.ClickedOther() }),
					several && Button(h, { label: "Send", tone: "primary", busy, busyLabel: t(h, "ask.sending"), onPress: AskMessage.SubmittedPicked() }),
				),
				!several && busy && h.text.style(s.meta).prop("accessibilityLiveRegion", "polite").children(t(h, "ask.sending")),
			)
		}

		return h.view
			.style({ ...s.card, ...(canAnswer(props) ? s.waiting : {}) })
			.prop("testID", `ask-${props.id}`)
			.prop("accessibilityLabel", t(h, "ask.questionQuestion", { question: props.question }))
			.children(
				h.view.style(s.header).children(
					props.actor !== undefined && Avatar(h, { id: props.actor.id, name: props.actor.name, agent: props.actor.kind !== "person", size: "sm" }),
					h.view.style(s.heading).children(
						props.actor !== undefined && h.text.style(s.asker).children(t(h, "ask.nameAsks", { name: props.actor.name })),
						h.text.style(s.question).prop("role", "heading").prop("selectable", true).children(props.question),
						props.detail !== undefined && h.text.style(s.detail).prop("selectable", true).children(props.detail),
					),
				),
				body(),
				open(props) && props.expires !== undefined && h.text.style(s.meta).children(props.expires),
			)
	},
})
