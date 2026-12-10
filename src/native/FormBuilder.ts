import * as Native from "@effect/ui-native/Native"
import { FormBuilderLogic, FormBuilderMessage, isOpen, questionsOf } from "../FormBuilder.core.ts"
import { labels } from "../locale/labels.ts"
import { formBuilderLabels } from "../locale/en/formBuilder.ts"
import { Button } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
import { Switch } from "./Switch.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export { FormBuilderEvents, FormBuilderLogic, FormBuilderMessage, FormBuilderProps } from "../FormBuilder.core.ts"

const { t } = labels(formBuilderLabels)

// Form Builder on a phone: the same rules as the browser's (../FormBuilder.core.ts). The form's title
// and description, then every field it can ask, the asked ones first: tick to ask, Required, move up
// or down, and Edit for the question's wording and help. Then whether it takes responses and what it
// says after a submit.
//
//   FormBuilder(h, { props: { label: "Request form", fields, form: view.form },
//     onEmit: { RequestedForm: ({ form }) => Msg.SavedForm({ form }) } })

const styles = themed((t) => ({
	root: { gap: t.space.lg, width: "100%" },
	heading: { ...t.type.control, color: t.color.fg },
	card: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.card, borderCurve: "continuous", backgroundColor: t.color.panel },
	row: { gap: t.space.sm, paddingVertical: t.space.xs, paddingHorizontal: t.space.md },
	ruled: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	line: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	name: { flex: 1, minWidth: 0, gap: t.space.xxs },
	question: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	unasked: { color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted },
	tools: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm, paddingBottom: t.space.xs },
	moves: { flexDirection: "row", gap: t.space.xs },
	edit: { gap: t.space.sm, paddingBottom: t.space.sm },
} as const))

export const FormBuilder = Native.component(FormBuilderLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const form = props.form
		const locked = props.readOnly !== undefined
		const questions = questionsOf(props.fields, form, props.titleLabel)
		return h.view.style(s.root).prop("accessibilityLabel", props.label).children(
			TextField(h, { key: "title", label: t(h, "formBuilder.title"), value: form.title, disabled: locked, onChange: (text) => FormBuilderMessage.EditedTitle({ text }), testID: "form-title" }),
			TextField(h, { key: "description", label: t(h, "formBuilder.description"), value: form.description ?? "", multiline: true, optional: true, disabled: locked, onChange: (text) => FormBuilderMessage.EditedDescription({ text }) }),
			h.text.style(s.heading).prop("role", "heading").children(t(h, "formBuilder.questions")),
			h.view.style(s.card).children(questions.map((q, i) => {
				const label = q.entry?.label ?? q.name
				const open = q.asked && model.open === q.key
				return h.view.key(q.key).style({ ...s.row, ...(i === 0 ? {} : s.ruled) }).prop("testID", `form-question-${q.key}`).children(
					h.view.style(s.line).children(
						Checkbox(h, {
							key: `ask:${q.key}`, checked: q.asked, disabled: locked,
							ariaLabel: t(h, "formBuilder.ask", { name: q.name }),
							onToggle: () => FormBuilderMessage.ToggledAsked({ key: q.key }),
							testID: `form-ask-${q.key}`,
						}),
						h.view.style(s.name).children(
							h.text.style({ ...s.question, ...(q.asked ? {} : s.unasked) }).prop("numberOfLines", 2).children(q.entry?.required === true ? `${label} *` : label),
							q.asked
								? label !== q.name && h.text.style(s.meta).children(q.name)
								: h.text.style(s.meta).children(t(h, "formBuilder.notAsked")),
						),
						q.asked && !locked && Button(h, {
							label: open ? t(h, "formBuilder.done") : t(h, "formBuilder.edit"), size: "sm", emphasis: "ghost",
							onPress: FormBuilderMessage.PickedQuestion({ key: open ? null : q.key }), testID: `form-edit-${q.key}`,
						}),
					),
					q.asked && !locked && h.view.style(s.tools).children(
						Switch(h, { key: `required:${q.key}`, checked: q.entry?.required === true, label: t(h, "formBuilder.required"), onToggle: () => FormBuilderMessage.ToggledRequired({ key: q.key }), testID: `form-required-${q.key}` }),
						h.view.style(s.moves).children(
							h.view.key("up").children(Button(h, { label: t(h, "formBuilder.moveUp", { name: label }), iconOnly: true, size: "sm", emphasis: "ghost", disabled: q.first, icon: h.text.children("↑"), onPress: FormBuilderMessage.PressedMove({ key: q.key, by: -1 }) })),
							h.view.key("down").children(Button(h, { label: t(h, "formBuilder.moveDown", { name: label }), iconOnly: true, size: "sm", emphasis: "ghost", disabled: q.last, icon: h.text.children("↓"), onPress: FormBuilderMessage.PressedMove({ key: q.key, by: 1 }) })),
						),
					),
					open && h.view.key("edit").style(s.edit).children(
						TextField(h, { key: `question:${q.key}`, label: t(h, "formBuilder.question"), value: q.entry?.label ?? "", placeholder: q.name, onChange: (text) => FormBuilderMessage.EditedQuestion({ key: q.key, text }) }),
						TextField(h, { key: `help:${q.key}`, label: t(h, "formBuilder.help"), value: q.entry?.help ?? "", optional: true, onChange: (text) => FormBuilderMessage.EditedHelp({ key: q.key, text }) }),
					),
				)
			})),
			Switch(h, { key: "open", checked: isOpen(form), disabled: locked, label: t(h, "formBuilder.takingResponses"), onToggle: (open) => FormBuilderMessage.ToggledOpen({ open }), testID: "form-open" }),
			TextField(h, { key: "success", label: t(h, "formBuilder.afterSubmitting"), value: form.success ?? "", placeholder: t(h, "formBuilder.successPlaceholder"), multiline: true, disabled: locked, onChange: (text) => FormBuilderMessage.EditedSuccess({ text }) }),
		)
	},
})
