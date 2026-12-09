import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { FormField, Input, Select, Textarea } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { color, font, space } from "./tokens.stylex.ts"
import { labels } from "./locale/labels.ts"
import { workflowFormLabels } from "./locale/en/workflowForm.ts"
import { fieldLabel, WorkflowFormLogic, WorkflowFormMessage } from "./WorkflowForm.core.ts"

const { t } = labels(workflowFormLabels)

// A workflow's form in the browser (logic in ./WorkflowForm.core.ts): a note on who asks, the fields,
// and Skip, Later and Submit. Enter in a line of text submits; the first answer that can't be taken
// says why under its field. Put it in a dialog or a panel; it brings its own buttons.

const styles = stylex.create({
	form: { display: "flex", flexDirection: "column", gap: space.md },
	asks: { margin: 0, fontSize: font.sm, color: color.muted },
	long: { minBlockSize: 96 },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
	actions: { display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: space.sm, marginBlockStart: space.xs },
	skip: { marginInlineEnd: "auto" },
})

export const WorkflowForm = /* @__PURE__ */ Html.component(WorkflowFormLogic).make({
	view: (h, model) => {
		const props = h.props
		const busy = props.busy === true
		const id = (i: number) => `workflow-form-${props.title.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}-${i}`
		return h.form.attrs({ novalidate: "", "aria-label": props.title, ...sx(styles.form) })
			.on("submit", WorkflowFormMessage.PressedSubmit())
			.children(
				h.p.attrs(sx(styles.asks)).children(t(h, "workflowForm.asks", { workflow: props.workflow })),
				...props.fields.map((f, i) => {
					const value = model.values[f.name] ?? ""
					const error = model.problem?.field === f.name ? model.problem.text : undefined
					return FormField(h, { id: id(i), label: fieldLabel(f), required: f.required, ...(error === undefined ? {} : { error }) }, (attrs) =>
						f.kind === "long"
							? Textarea(h, { style: styles.long }).attrs({ ...attrs, name: f.name, rows: "3" }).value(value)
								.on("input", ({ value: v }) => WorkflowFormMessage.ChangedValue({ name: f.name, value: v }))
							: f.kind === "choice"
								? Select(h).attrs({ ...attrs, name: f.name }).on("change", ({ value: v }) => WorkflowFormMessage.ChangedValue({ name: f.name, value: v })).children(
									h.option.attrs({ value: "" }).children(t(h, "workflowForm.pickOne")),
									...f.options.map((o) => h.option.attrs({ value: o, ...(o === value ? { selected: "" } : {}) }).children(o)),
								)
								: Input(h).attrs({ ...attrs, name: f.name }).value(value)
									.on("input", ({ value: v }) => WorkflowFormMessage.ChangedValue({ name: f.name, value: v })))
				}),
				props.problem != null && h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(props.problem),
				h.div.attrs(sx(styles.actions)).children(
					Button(h, { emphasis: "ghost", style: styles.skip }).on("click", WorkflowFormMessage.PressedSkip()).children(t(h, "workflowForm.skip")),
					Button(h, { emphasis: "outline" }).on("click", WorkflowFormMessage.PressedLater()).children(t(h, "workflowForm.later")),
					Button(h, { tone: "primary", type: "submit" }).attrs(busy ? { "aria-disabled": "true" } : {}).children(t(h, "workflowForm.submit")),
				),
			)
	},
})
