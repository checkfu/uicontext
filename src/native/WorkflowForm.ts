import * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { workflowFormLabels } from "../locale/en/workflowForm.ts"
import { fieldLabel, WorkflowFormLogic, WorkflowFormMessage } from "../WorkflowForm.core.ts"
import { Button } from "./Button.ts"
import { RadioGroup } from "./RadioGroup.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

const { t } = labels(workflowFormLabels)

// A workflow's form on a phone (logic in ../WorkflowForm.core.ts), for a sheet: who asks, the fields
// (a choice as a list of options to tap, not a menu), then Submit full width with Later and Skip
// under it. The first answer that can't be taken says why under its field.

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	asks: { ...t.type.meta, color: t.color.muted },
	problem: { ...t.type.meta, color: t.color.danger },
	actions: { gap: t.space.sm },
	row: { flexDirection: "row", gap: t.space.sm },
	half: { flex: 1 },
} as const))

export const WorkflowForm = Native.component(WorkflowFormLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const props = h.props
		const last = props.fields.length - 1
		return h.view.style(s.root).prop("accessibilityLabel", props.title).prop("testID", "workflow-form").children(
			h.text.style(s.asks).children(t(h, "workflowForm.asks", { workflow: props.workflow })),
			...props.fields.map((f, i) => {
				const value = model.values[f.name] ?? ""
				const error = model.problem?.field === f.name ? model.problem.text : undefined
				const change = (v: string) => WorkflowFormMessage.ChangedValue({ name: f.name, value: v })
				return f.kind === "choice"
					? h.view.key(f.name).children(RadioGroup(h, {
						key: f.name, label: fieldLabel(f), value: value === "" ? null : value, required: f.required,
						options: f.options.map((o) => ({ value: o, label: o })), onChange: change, testID: `workflow-field-${f.name}`,
					}), error !== undefined && h.text.style(s.problem).prop("role", "alert").children(error))
					: TextField(h, {
						key: f.name, label: fieldLabel(f), value, onChange: change, required: f.required,
						multiline: f.kind === "long", ...(error === undefined ? {} : { error }),
						...(f.kind === "text" ? { returnKey: i === last ? "done" as const : "next" as const, ...(i === last ? { onSubmit: WorkflowFormMessage.PressedSubmit() } : {}) } : {}),
						testID: `workflow-field-${f.name}`,
					})
			}),
			props.problem != null && h.text.style(s.problem).prop("role", "alert").children(props.problem),
			h.view.style(s.actions).children(
				Button(h, { label: t(h, "workflowForm.submit"), tone: "primary", size: "lg", busy: props.busy === true, onPress: WorkflowFormMessage.PressedSubmit(), testID: "workflow-submit" }),
				h.view.style(s.row).children(
					h.view.style(s.half).children(Button(h, { label: t(h, "workflowForm.later"), emphasis: "outline", onPress: WorkflowFormMessage.PressedLater(), testID: "workflow-later" })),
					h.view.style(s.half).children(Button(h, { label: t(h, "workflowForm.skip"), emphasis: "ghost", tone: "danger", onPress: WorkflowFormMessage.PressedSkip(), testID: "workflow-skip" })),
				),
			),
		)
	},
})
