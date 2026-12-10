import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import type { IsoDate } from "../dates/DateMath.ts"
import type { Value } from "../domain/Record.ts"
import { fileName, ratingMax } from "../domain/RecordQuery.ts"
import {
	type Asked,
	choiceCards,
	fillable,
	formOf,
	FormViewLogic,
	FormViewMessage,
	isLongText,
	phaseOf,
	questionsOf,
	rulesFor,
	summaryLine,
} from "../FormView.core.ts"
import { labels } from "../locale/labels.ts"
import { formViewLabels } from "../locale/en/formView.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
import { CheckboxGroup } from "./CheckboxGroup.ts"
import { DatePicker } from "./DatePicker.ts"
import { Combobox } from "./Picker.ts"
import { RadioGroup } from "./RadioGroup.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf, pressFeedback, lineOf } from "./Theme.ts"

export { FormViewEvents, FormViewLogic, FormViewMessage, FormViewProps } from "../FormView.core.ts"

const { t } = labels(formViewLabels)

type Message = typeof FormViewMessage.Type

// Form View on a phone: the questions a collection's form asks, a control for each kind, and the
// submit, over the browser's core (../FormView.core.ts). Errors show after the first submit, with a
// summary above the questions; the thank-you panel offers another response.
//
//   FormView(h, { props: { label: "New lead", records, fields, view, outcome },
//     onEmit: { RequestedSubmit: ({ request, values }) => Msg.Submitted({ request, values }) } })

const styles = themed((t) => ({
	root: { gap: t.space.xl, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	header: { gap: t.space.xs },
	title: { ...t.type.section, color: t.color.fg },
	description: { ...t.type.body, color: t.color.muted },
	note: { ...t.type.meta, color: t.color.faint },
	field: { gap: t.space.xs },
	label: { ...t.type.control, color: t.color.fg },
	star: { color: t.color.danger },
	help: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	// a choice drawn as a field, outlined like the text fields around it
	control: { minHeight: t.density.control, justifyContent: "center", borderWidth: t.stroke.control, borderColor: t.color.controlLine, borderRadius: t.corner.control, backgroundColor: t.color.panel },
	invalid: { borderColor: t.color.danger },
	stars: { flexDirection: "row", gap: t.space.xxs },
	starButton: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	starPressed: { backgroundColor: t.color.hover },
	// fixed shape: a star glyph drawn at one size
	starText: { fontSize: 24, lineHeight: lineOf(t, "title", 24), color: t.color.lineStrong },
	starOn: { color: t.color.caution },
	links: { gap: t.space.xs },
	link: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	linkText: { ...t.type.body, color: t.color.fg, flex: 1, minWidth: 0 },
	add: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm },
	grow: { flex: 1, minWidth: 0 },
	alert: { gap: t.space.xs, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.danger, backgroundColor: t.color.panel },
	alertTitle: { ...t.type.control, color: t.color.danger },
	alertText: { ...t.type.body, color: t.color.fg },
	footer: { gap: t.space.md },
	panel: { gap: t.space.md, padding: t.space.xl, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, alignItems: "flex-start" },
	panelTitle: { ...t.type.cardTitle, color: t.color.fg },
} as const))

const noGlyph = { _tag: "Text", text: "" } as const

/** today, for the date picker's calendar; the form has no clock of its own */
const todayOf = () => new Date().toISOString().slice(0, 10) as IsoDate

const keyboardOf = (asked: Asked) => {
	switch (asked.field.kind) {
		case "email": return "email-address" as const
		case "url": return "url" as const
		case "phone": return "phone-pad" as const
		case "number": return "decimal-pad" as const
		default: return "default" as const
	}
}

export const FormView = Native.component(FormViewLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const props = h.props
		const config = formOf(props)
		const phase = phaseOf(model, props)
		const { shown: all, state } = questionsOf(props, model)
		const validated = rulesFor(all).validate(state)
		const errorOf = (asked: Asked) => {
			const r = validated.fields[asked.key]
			return r?._tag === "Invalid" ? r.errors[0] : undefined
		}
		const errors = all.flatMap((a) => {
			const message = errorOf(a)
			return message === undefined ? [] : [{ asked: a, message }]
		})
		const refusal = props.outcome?._tag === "Refused" && props.outcome.request === model.request ? props.outcome.reason : null
		const submitting = phase === "submitting"
		const update = (field: string) => (value: Value) => FormViewMessage.UpdatedField({ field, value })

		/** a question that isn't a text field: its label, help, control and error */
		const labeled = <R>(asked: Asked, control: Native.NoTextInput<Message, R>, error: string | undefined) =>
			h.view.key(asked.key).style(s.field).prop("testID", `question-${asked.key}`).children(
				h.text.style(s.label).prop("importantForAccessibility", "no").children(asked.label, asked.required && h.text.style(s.star).children(" *")),
				asked.help !== undefined && h.text.style(s.help).children(asked.help),
				control,
				error !== undefined && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(error),
			)

		const question = (asked: Asked) => {
			const held = state.values[asked.key] ?? null
			const error = errorOf(asked)
			const field = asked.field
			const options = field.options ?? []
			switch (field.kind) {
				case "checkbox":
					return labeled(asked, Checkbox(h, {
						checked: held === true,
						label: asked.help ?? asked.label,
						required: asked.required,
						invalid: error !== undefined,
						disabled: submitting,
						onToggle: (checked) => update(asked.key)(checked),
						testID: `field-${asked.key}`,
					}), error)
				case "rating": {
					const max = ratingMax(field)
					const n = typeof held === "number" ? held : 0
					return labeled(asked, h.view.style(s.stars).prop("role", "radiogroup").prop("accessibilityLabel", asked.label).children(
						...Array.from({ length: max }, (_, i) => i + 1).map((star) =>
							Pressable(h, { onPress: update(asked.key)(star), props: { ...pressFeedback(s.starPressed), disabled: submitting } })
								.key(`star-${star}`)
								.style(s.starButton)
								.prop("role", "radio")
								.prop("accessibilityLabel", star === 1 ? t(h, "formView.star") : t(h, "formView.nStars", { n: star }))
								.prop("accessibilityState", a11yState({ checked: star === n }))
								.children(h.text.style({ ...s.starText, ...(star <= n ? s.starOn : {}) }).prop("importantForAccessibility", "no").children("★"))),
					), error)
				}
				case "select":
				case "person": {
					const value = typeof held === "string" ? held : ""
					if (field.kind === "select" && choiceCards(field)) {
						return labeled(asked, RadioGroup(h, {
							key: asked.key,
							ariaLabel: asked.label,
							value: value === "" ? null : value,
							options: options.map((o) => ({ value: o.value, label: o.label })),
							onChange: (v) => update(asked.key)(v),
							required: asked.required,
							disabled: submitting,
						}), error)
					}
					return labeled(asked, h.view.style({ ...s.control, ...(error === undefined ? {} : s.invalid) }).children(Combobox(h, {
						key: asked.key,
						props: {
							name: asked.label,
							options: options.map((o) => ({ value: o.value, label: o.label, glyph: noGlyph })),
							selected: value,
							empty: { value: "", label: field.kind === "person" ? t(h, "formView.chooseSomeone") : t(h, "formView.choose"), glyph: noGlyph },
						},
						onEmit: { RequestedChange: ({ value }) => update(asked.key)(value) },
					})), error)
				}
				case "multiSelect":
				case "relation": {
					const list = Array.isArray(held) ? held.map(String) : []
					if (field.kind === "relation" && field.relation?.multiple === false) {
						return labeled(asked, RadioGroup(h, {
							key: asked.key,
							ariaLabel: asked.label,
							value: list[0] ?? null,
							options: options.map((o) => ({ value: o.value, label: o.label })),
							onChange: (v) => update(asked.key)([v]),
							required: asked.required,
							disabled: submitting,
						}), error)
					}
					return h.view.key(asked.key).style(s.field).prop("testID", `question-${asked.key}`).children(
						CheckboxGroup(h, {
							key: asked.key,
							legend: asked.required ? `${asked.label} *` : asked.label,
							...(asked.help === undefined ? {} : { description: asked.help }),
							options: options.map((o) => ({ value: o.value, label: o.label })),
							value: list,
							onChange: (values) => update(asked.key)(values),
							columns: options.length > 6,
							disabled: submitting,
						}),
						error !== undefined && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(error),
					)
				}
				case "date": {
					const value = typeof held === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(held) ? held as IsoDate : null
					return h.view.key(asked.key).style(s.field).children(DatePicker(h, {
						key: asked.key,
						props: {
							label: asked.label,
							required: asked.required,
							clearable: !asked.required,
							value,
							today: value ?? todayOf(),
							...(asked.help === undefined ? {} : { description: asked.help }),
							...(error === undefined ? {} : { error }),
						},
						onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => update(asked.key)(value ?? "") },
					}))
				}
				case "attachment": {
					const links = Array.isArray(held) ? held.map(String) : []
					const draft = model.drafts[asked.key] ?? ""
					return labeled(asked, h.view.style(s.links).children(
						...links.map((url) =>
							h.view.key(url).style(s.link).children(
								h.text.style(s.linkText).prop("numberOfLines", 1).children(fileName(url)),
								Button(h, { label: t(h, "formView.removeFilename", { fileName: fileName(url) }), size: "sm", emphasis: "ghost", onPress: FormViewMessage.RemovedLink({ field: asked.key, url }) }),
							)),
						h.view.style(s.add).children(
							h.view.style(s.grow).children(TextField(h, {
								key: `${asked.key}-draft`,
								label: t(h, "formView.addLinkToLabel", { label: asked.label }),
								value: draft,
								placeholder: t(h, "formView.https"),
								keyboard: "url",
								autoCapitalize: "none",
								returnKey: "done",
								disabled: submitting,
								onChange: (text) => FormViewMessage.UpdatedDraft({ field: asked.key, text }),
								onSubmit: FormViewMessage.AddedLink({ field: asked.key }),
								testID: `field-${asked.key}`,
							})),
							Button(h, { label: t(h, "formView.addLink"), disabled: submitting || draft.trim() === "", onPress: FormViewMessage.AddedLink({ field: asked.key }) }),
						),
					), error)
				}
				default:
					return h.view.key(asked.key).children(TextField(h, {
						key: asked.key,
						label: asked.label,
						value: typeof held === "string" ? held : String(held ?? ""),
						onChange: (text) => update(asked.key)(text),
						required: asked.required,
						...(asked.help === undefined ? {} : { description: asked.help }),
						...(error === undefined ? {} : { error }),
						multiline: isLongText(asked),
						keyboard: keyboardOf(asked),
						autoCapitalize: field.kind === "email" || field.kind === "url" ? "none" : "sentences",
						disabled: submitting,
						testID: `field-${asked.key}`,
					}))
			}
		}

		const panel = (title: string, text: string, again: boolean) =>
			h.view.style(s.panel).prop("role", "status").prop("accessibilityLiveRegion", "polite").children(
				h.text.style(s.panelTitle).prop("role", "heading").children(title),
				text !== "" && h.text.style(s.description).children(text),
				again && Button(h, { label: t(h, "formView.submitAnotherResponse"), onPress: FormViewMessage.ClickedSubmitAnother() }),
			)

		return h.view.style(s.root).prop("accessibilityLabel", config.title).children(
			h.view.style(s.header).children(
				h.text.style(s.title).prop("role", "heading").children(config.title),
				config.description !== undefined && phase !== "submitted" && h.text.style(s.description).children(config.description),
				all.some((a) => a.required) && fillable(phase) && h.text.style(s.note).children("Fields marked * are required."),
			),
			phase === "closed"
				? panel("This form is closed", config.closed ?? "", false)
				: phase === "submitted"
					? panel("Response received", config.success ?? "Thanks. Your response is in.", true)
					: h.view.style(s.root).children(
						refusal !== null &&
							h.view.key(`refusal-${model.request ?? ""}`).style(s.alert).prop("role", "alert").children(
								h.text.style(s.alertTitle).children(t(h, "formView.weCouldnTTake")),
								h.text.style(s.alertText).children(refusal),
							),
						model.attempt > 0 && errors.length > 0 &&
							h.view.key(`summary-${model.attempt}`).style(s.alert).prop("role", "alert").children(
								h.text.style(s.alertTitle).children(errors.length === 1 ? t(h, "formView.fixFieldToSubmit") : t(h, "formView.fixLengthFieldsTo", { length: errors.length })),
								...errors.map(({ asked, message }) => h.text.key(asked.key).style(s.alertText).children(`• ${summaryLine(asked, message)}`)),
							),
						...all.map(question),
						h.view.style(s.footer).children(
							h.text.style(s.note).children(t(h, "formView.neverSubmitPasswordsOr")),
							Button(h, {
								label: config.submitLabel ?? t(h, "formView.submit"),
								tone: "primary",
								busy: submitting,
								busyLabel: t(h, "formView.submitting"),
								onPress: FormViewMessage.SubmittedForm(),
								testID: "form-submit",
							}),
						),
					),
		)
	},
})
