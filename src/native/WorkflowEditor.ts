import * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { workflowEditorLabels } from "../locale/en/workflowEditor.ts"
import { everyChoices, everyLabel, MAX_STEPS, stepKindLabel, triggerLabel, variablesBefore, WorkflowStepKind, WorkflowTrigger, type WorkflowFormField, type WorkflowStep } from "../domain/ChatWorkflow.ts"
import { shownProblem, WorkflowEditorLogic, WorkflowEditorMessage } from "../WorkflowEditor.core.ts"
import { Button } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
import { Icon } from "./Icon.ts"
import { Combobox } from "./Picker.ts"
import { RadioGroup } from "./RadioGroup.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

const { t } = labels(workflowEditorLabels)

// Building a chat workflow on a phone (logic in ../WorkflowEditor.core.ts), for a screen of its own:
// what starts it as a list to tap, a channel picked from a sheet, each step as a card with its own
// move and remove buttons, the step kinds to add two by two, then Save and publish full width with
// Save draft and Cancel under it. Put it in a scroll view; it brings its own buttons.

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	ask: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.card, borderCurve: "continuous", backgroundColor: t.color.hover },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	step: { gap: t.space.md, padding: t.space.md, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	stepHead: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	stepTitle: { ...t.type.body, flex: 1, color: t.color.fg, fontWeight: t.weight.semibold },
	arrow: { ...t.type.body, color: t.color.fg },
	field: { gap: t.space.sm, paddingTop: t.space.sm, borderTopWidth: t.stroke.hairline, borderTopColor: t.color.line },
	fieldRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm },
	vars: { ...t.type.meta, color: t.color.muted },
	adders: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	adder: { flexBasis: "47%", flexGrow: 1 },
	problem: { ...t.type.meta, color: t.color.danger },
	actions: { gap: t.space.sm },
	row: { flexDirection: "row", gap: t.space.sm },
	half: { flex: 1 },
} as const))

const none = { _tag: "Text", text: "" } as const

export const WorkflowEditor = Native.component(WorkflowEditorLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const props = h.props
		const d = model.draft
		const busy = props.busy === true
		const designing = props.designing === true
		const problem = shownProblem(model) ?? props.problem ?? null
		const channel = (key: string, name: string, empty: string, selected: string, change: (value: string) => WorkflowEditorMessage, extra: ReadonlyArray<{ readonly value: string; readonly label: string }> = []) =>
			Combobox(h, {
				key,
				props: { name, options: [...extra, ...props.channels.map((c) => ({ value: c.id, label: c.label }))].map((o) => ({ ...o, glyph: none })), selected: selected === "" ? null : selected, empty: { value: "", label: empty, glyph: none } },
				onEmit: { RequestedChange: ({ value }) => change(value) },
			})

		const field = (i: number, n: number, f: WorkflowFormField) => {
			const set = (key: string) => (value: string) => WorkflowEditorMessage.ChangedField({ index: i, field: n, key, value })
			return h.view.key(`field-${n}`).style(s.field).children(
				TextField(h, { key: `q-${i}-${n}`, label: t(h, "workflowEditor.question", { n: n + 1 }), value: f.label, onChange: set("label"), hint: t(h, "workflowEditor.savedAs", { name: `{{${f.name}}}` }), testID: `wf-${i}-question-${n}` }),
				SegmentedControl(h, {
					key: `kind-${i}-${n}`, label: t(h, "workflowEditor.answerKind"), value: f.kind, fullWidth: true, onChange: set("kind"),
					options: [{ value: "text", label: t(h, "workflowEditor.kindText") }, { value: "long", label: t(h, "workflowEditor.kindLong") }, { value: "choice", label: t(h, "workflowEditor.kindChoice") }],
				}),
				f.kind === "choice" && TextField(h, { key: `o-${i}-${n}`, label: t(h, "workflowEditor.choices"), value: f.options.join(", "), onChange: set("options"), placeholder: t(h, "workflowEditor.choicesHint") }),
				h.view.style(s.fieldRow).children(
					Checkbox(h, { key: `r-${i}-${n}`, checked: f.required, label: t(h, "workflowEditor.required"), onToggle: (on) => WorkflowEditorMessage.ChangedField({ index: i, field: n, key: "required", value: String(on) }) }),
					Button(h, { label: t(h, "workflowEditor.removeField", { n: n + 1 }), iconOnly: true, size: "sm", emphasis: "ghost", icon: Icon(h, "trash", { size: 16, color: theme.color.muted }), onPress: WorkflowEditorMessage.PressedRemoveField({ index: i, field: n }), testID: `wf-${i}-remove-question-${n}` }),
				),
			)
		}

		const body = (step: WorkflowStep, i: number) => {
			const text = (key: string) => (value: string) => WorkflowEditorMessage.ChangedStep({ index: i, key, value })
			switch (step._tag) {
				case "Message": return [
					channel(`to-${i}`, t(h, "workflowEditor.sendTo"), t(h, "workflowEditor.toTrigger"), step.to === "trigger" ? "" : step.to, (v) => WorkflowEditorMessage.ChangedStep({ index: i, key: "to", value: v === "" ? "trigger" : v }),
						[{ value: "starter", label: t(h, "workflowEditor.toStarter") }]),
					TextField(h, { key: `text-${i}`, label: t(h, "workflowEditor.message"), value: step.text, multiline: true, onChange: text("text"), placeholder: t(h, "workflowEditor.messageHint"), testID: `wf-${i}-text` }),
				]
				case "Form": return [
					TextField(h, { key: `title-${i}`, label: t(h, "workflowEditor.formTitle"), value: step.title, onChange: text("title"), placeholder: t(h, "workflowEditor.formTitleHint"), testID: `wf-${i}-title` }),
					...step.fields.map((f, n) => field(i, n, f)),
					step.fields.length < 12 && Button(h, { label: `+ ${t(h, "workflowEditor.addField")}`, size: "sm", emphasis: "ghost", onPress: WorkflowEditorMessage.PressedAddField({ index: i }), testID: `wf-${i}-add-question` }),
				]
				case "App": {
					const app = props.apps.find((a) => a.app === step.app)
					const action = app?.actions.find((a) => a.action === step.action)
					return [
						Combobox(h, {
							key: `app-${i}`,
							props: { name: t(h, "workflowEditor.app"), options: props.apps.map((a) => ({ value: a.app, label: a.app, glyph: none })), selected: step.app === "" ? null : step.app, empty: { value: "", label: props.apps.length === 0 ? t(h, "workflowEditor.noApps") : t(h, "workflowEditor.pickApp"), glyph: none } },
							onEmit: { RequestedChange: ({ value }) => WorkflowEditorMessage.ChangedStep({ index: i, key: "app", value }) },
						}),
						app !== undefined && RadioGroup(h, {
							key: `action-${i}`, label: t(h, "workflowEditor.action"), value: step.action === "" ? null : step.action,
							options: app.actions.map((a) => ({ value: a.action, label: a.action })), onChange: text("action"), testID: `wf-${i}-action`,
						}),
						...(action?.inputs ?? []).map((input) => TextField(h, { key: `in-${i}-${input}`, label: input, value: step.input[input] ?? "", onChange: text(`input.${input}`) })),
						TextField(h, { key: `as-${i}`, label: t(h, "workflowEditor.saveAs"), value: step.as, autoCapitalize: "none", onChange: text("as") }),
					]
				}
				case "Ai": return [
					TextField(h, { key: `prompt-${i}`, label: t(h, "workflowEditor.prompt"), value: step.prompt, multiline: true, onChange: text("prompt"), placeholder: t(h, "workflowEditor.promptHint"), testID: `wf-${i}-prompt` }),
					TextField(h, { key: `as-${i}`, label: t(h, "workflowEditor.saveAs"), value: step.as, autoCapitalize: "none", onChange: text("as") }),
				]
			}
		}

		const stepCard = (step: WorkflowStep, i: number) => {
			const n = i + 1
			const vars = variablesBefore(d.steps, i, d.trigger)
			const arrow = (glyph: string, label: string, by: number, disabled: boolean) =>
				Button(h, { label, iconOnly: true, size: "sm", emphasis: "ghost", icon: h.text.style(s.arrow).children(glyph), disabled, onPress: WorkflowEditorMessage.PressedMoveStep({ index: i, by }), testID: `wf-${i}-move-${by < 0 ? "up" : "down"}` })
			return h.view.key(`step-${i}-${step._tag}`).style(s.step).prop("accessibilityLabel", `${t(h, "workflowEditor.step", { n })}: ${stepKindLabel[step._tag]}`).prop("testID", `wf-step-${i}`).children(
				h.view.style(s.stepHead).children(
					h.text.style(s.stepTitle).prop("role", "heading").children(`${n}. ${stepKindLabel[step._tag]}`),
					arrow("↑", t(h, "workflowEditor.moveUp", { n }), -1, i === 0),
					arrow("↓", t(h, "workflowEditor.moveDown", { n }), 1, i === d.steps.length - 1),
					Button(h, { label: t(h, "workflowEditor.removeStep", { n }), iconOnly: true, size: "sm", emphasis: "ghost", tone: "danger", icon: Icon(h, "trash", { size: 16, color: theme.color.danger }), onPress: WorkflowEditorMessage.PressedRemoveStep({ index: i }), testID: `wf-${i}-remove` }),
				),
				...body(step, i),
				h.text.style(s.vars).children(`${t(h, "workflowEditor.variables")} ${vars.map((v) => `{{${v}}}`).join(" ")}`),
			)
		}

		return h.view.style(s.root).prop("testID", "workflow-editor").children(
			d.id === null && h.view.style(s.ask).children(
				TextField(h, { key: "describe", label: t(h, "workflowEditor.describe"), value: model.description, multiline: true, placeholder: t(h, "workflowEditor.describeHint"), onChange: (value) => WorkflowEditorMessage.ChangedDescription({ value }), testID: "wf-describe" }),
				Button(h, { label: t(h, "workflowEditor.design"), busyLabel: t(h, "workflowEditor.designing"), busy: designing, emphasis: "outline", disabled: !designing && model.description.trim() === "", onPress: WorkflowEditorMessage.PressedDesign(), testID: "wf-design" }),
			),
			TextField(h, { key: "name", label: t(h, "workflowEditor.name"), value: d.name, placeholder: t(h, "workflowEditor.nameHint"), onChange: (value) => WorkflowEditorMessage.ChangedName({ value }), testID: "wf-name" }),
			RadioGroup(h, {
				key: "trigger", label: t(h, "workflowEditor.starts"), value: d.trigger,
				options: WorkflowTrigger.literals.map((x) => ({ value: x, label: triggerLabel[x] })),
				onChange: (value) => WorkflowEditorMessage.PickedTrigger({ value }), testID: "wf-trigger",
			}),
			d.trigger === "shortcut" && TextField(h, { key: "shortcut", label: t(h, "workflowEditor.shortcut"), hint: t(h, "workflowEditor.shortcutHint"), value: d.shortcut, placeholder: t(h, "workflowEditor.shortcutExample"), onChange: (value) => WorkflowEditorMessage.ChangedShortcut({ value }), testID: "wf-shortcut" }),
			d.trigger === "reaction" && TextField(h, { key: "emoji", label: t(h, "workflowEditor.emoji"), value: d.emoji, placeholder: "🐛", autoCapitalize: "none", onChange: (value) => WorkflowEditorMessage.ChangedEmoji({ value }), testID: "wf-emoji" }),
			(d.trigger === "shortcut" || d.trigger === "reaction" || d.trigger === "app") && channel("where", t(h, "workflowEditor.inChannel"), t(h, "workflowEditor.anyChannel"), d.conversation, (value) => WorkflowEditorMessage.PickedWhere({ value })),
			d.trigger === "joined" && channel("where", t(h, "workflowEditor.joinChannel"), t(h, "workflowEditor.pickChannel"), d.conversation, (value) => WorkflowEditorMessage.PickedWhere({ value })),
			d.trigger === "schedule" && channel("where", t(h, "workflowEditor.postChannel"), t(h, "workflowEditor.pickChannel"), d.conversation, (value) => WorkflowEditorMessage.PickedWhere({ value })),
			d.trigger === "schedule" && SegmentedControl(h, {
				key: "every", label: t(h, "workflowEditor.repeats"), value: String(d.every), fullWidth: true,
				options: everyChoices.map((m) => ({ value: String(m), label: everyLabel(m).replace(/^Every /u, "") })),
				onChange: (value) => WorkflowEditorMessage.PickedEvery({ value }),
			}),
			h.text.style(s.heading).prop("role", "heading").children(t(h, "workflowEditor.steps")),
			...d.steps.map(stepCard),
			h.view.style(s.adders).prop("accessibilityLabel", t(h, "workflowEditor.addStep")).children(
				...WorkflowStepKind.literals.map((kind) => h.view.key(kind).style(s.adder).children(
					Button(h, { label: `+ ${stepKindLabel[kind]}`, size: "sm", emphasis: "outline", disabled: d.steps.length >= MAX_STEPS, onPress: WorkflowEditorMessage.PressedAddStep({ kind }), testID: `wf-add-${kind}` }))),
			),
			problem !== null && h.text.style(s.problem).prop("role", "alert").children(problem),
			h.view.style(s.actions).children(
				Button(h, { label: t(h, "workflowEditor.publish"), busyLabel: t(h, "workflowEditor.saving"), tone: "primary", size: "lg", busy, onPress: WorkflowEditorMessage.PressedSave({ publish: true }), testID: "wf-publish" }),
				h.view.style(s.row).children(
					h.view.style(s.half).children(Button(h, { label: t(h, d.id === null ? "workflowEditor.saveDraft" : "workflowEditor.save"), emphasis: "outline", disabled: busy, onPress: WorkflowEditorMessage.PressedSave({ publish: false }), testID: "wf-save" })),
					h.view.style(s.half).children(Button(h, { label: t(h, "workflowEditor.cancel"), emphasis: "ghost", onPress: WorkflowEditorMessage.PressedCancel(), testID: "wf-cancel" })),
				),
			),
		)
	},
})
