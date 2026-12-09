import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button, ButtonLabel } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
import { FormField, Input, Select, Textarea } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, space, stroke, weight } from "./tokens.stylex.ts"
import { labels } from "./locale/labels.ts"
import { workflowEditorLabels } from "./locale/en/workflowEditor.ts"
import { everyChoices, everyLabel, MAX_STEPS, stepKindLabel, triggerLabel, variablesBefore, WorkflowStepKind, WorkflowTrigger, type WorkflowFormField, type WorkflowStep } from "./domain/ChatWorkflow.ts"
import { shownProblem, WorkflowEditorLogic, WorkflowEditorMessage } from "./WorkflowEditor.core.ts"

const { t } = labels(workflowEditorLabels)

// Building a chat workflow in the browser (logic in ./WorkflowEditor.core.ts): what starts it in a
// grid that folds to one column, then each step as a numbered card with its variables, the step kinds
// to add, and Cancel, Save draft and Save and publish. Put it in a page or a wide panel.

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0 },
	title: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	ask: { display: "flex", flexDirection: "column", gap: space.sm, padding: space.md, borderRadius: corner.card, backgroundColor: color.hover },
	grid: { display: "grid", gap: space.md, gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 14rem), 1fr))" },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted },
	steps: { display: "flex", flexDirection: "column", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	step: {
		display: "flex", flexDirection: "column", gap: space.md, padding: space.md, minWidth: 0,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel,
	},
	stepHead: { display: "flex", alignItems: "center", gap: space.xs },
	stepTitle: { margin: 0, flexGrow: 1, minWidth: 0, fontSize: font.base, fontWeight: weight.semibold },
	long: { minBlockSize: 80 },
	field: {
		display: "grid", gap: space.sm, alignItems: "end", paddingBlockStart: space.sm,
		gridTemplateColumns: { default: "minmax(0, 2fr) minmax(0, 1fr) auto auto", "@container (max-width: 560px)": "minmax(0, 1fr) auto" },
		borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line,
	},
	wide: { gridColumnStart: "1", gridColumnEnd: "-1" },
	fields: { containerType: "inline-size", display: "flex", flexDirection: "column", gap: space.sm },
	vars: { margin: 0, fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	code: { fontFamily: font.mono, color: color.fg },
	adders: { display: "flex", flexWrap: "wrap", gap: space.sm },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
	actions: { display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: space.sm },
	cancel: { marginInlineEnd: "auto" },
})

const option = <M>(h: Html.H<M>, value: string, label: string, selected: string) =>
	h.option.attrs({ value, ...(value === selected ? { selected: "" } : {}) }).children(label)

export const WorkflowEditor = /* @__PURE__ */ Html.component(WorkflowEditorLogic).make({
	view: (h, model) => {
		const props = h.props
		const d = model.draft
		const busy = props.busy === true
		const designing = props.designing === true
		const title = d.id === null ? t(h, "workflowEditor.new") : t(h, "workflowEditor.edit", { name: d.name === "" ? "…" : d.name })
		const problem = shownProblem(model) ?? props.problem ?? null
		const where = (label: string, empty: string) => FormField(h, { id: "wf-where", label }, (attrs) =>
			Select(h).attrs(attrs).on("change", ({ value }) => WorkflowEditorMessage.PickedWhere({ value })).children(
				option(h, "", empty, d.conversation),
				...props.channels.map((c) => option(h, c.id, c.label, d.conversation)),
			))

		const field = (i: number, n: number, f: WorkflowFormField) => {
			const id = (x: string) => `wf-${i}-field-${n}-${x}`
			const set = (key: string) => ({ value }: { readonly value: string }) => WorkflowEditorMessage.ChangedField({ index: i, field: n, key, value })
			return h.div.key(`field-${n}`).attrs(sx(styles.field)).children(
				FormField(h, { id: id("label"), label: t(h, "workflowEditor.question", { n: n + 1 }), hint: t(h, "workflowEditor.savedAs", { name: `{{${f.name}}}` }) }, (attrs) =>
					Input(h).attrs({ ...attrs, maxlength: "120" }).value(f.label).on("input", set("label"))),
				FormField(h, { id: id("kind"), label: t(h, "workflowEditor.answerKind") }, (attrs) =>
					Select(h).attrs(attrs).on("change", set("kind")).children(
						option(h, "text", t(h, "workflowEditor.kindText"), f.kind),
						option(h, "long", t(h, "workflowEditor.kindLong"), f.kind),
						option(h, "choice", t(h, "workflowEditor.kindChoice"), f.kind),
					)),
				Checkbox(h, { key: id("required"), checked: f.required, label: t(h, "workflowEditor.required"), onToggle: (on) => WorkflowEditorMessage.ChangedField({ index: i, field: n, key: "required", value: String(on) }) }),
				Button(h, { size: "sm", emphasis: "ghost", iconOnly: true }).attrs({ "aria-label": t(h, "workflowEditor.removeField", { n: n + 1 }), title: t(h, "workflowEditor.removeField", { n: n + 1 }) })
					.on("click", WorkflowEditorMessage.PressedRemoveField({ index: i, field: n })).children(h.span.attrs({ "aria-hidden": "true" }).children("✕")),
				f.kind === "choice" && h.div.attrs(sx(styles.wide)).children(FormField(h, { id: id("options"), label: t(h, "workflowEditor.choices") }, (attrs) =>
					Input(h).attrs({ ...attrs, placeholder: t(h, "workflowEditor.choicesHint") }).value(f.options.join(", ")).on("change", set("options")))),
			)
		}

		const body = (step: WorkflowStep, i: number) => {
			const id = (x: string) => `wf-${i}-${x}`
			const text = (key: string) => ({ value }: { readonly value: string }) => WorkflowEditorMessage.ChangedStep({ index: i, key, value })
			switch (step._tag) {
				case "Message": return [
					FormField(h, { id: id("to"), label: t(h, "workflowEditor.sendTo") }, (attrs) =>
						Select(h).attrs(attrs).on("change", text("to")).children(
							option(h, "trigger", t(h, "workflowEditor.toTrigger"), step.to),
							option(h, "starter", t(h, "workflowEditor.toStarter"), step.to),
							...props.channels.map((c) => option(h, c.id, c.label, step.to)),
						)),
					FormField(h, { id: id("text"), label: t(h, "workflowEditor.message") }, (attrs) =>
						Textarea(h, { style: styles.long }).attrs({ ...attrs, rows: "3", maxlength: "4000", placeholder: t(h, "workflowEditor.messageHint") }).value(step.text).on("input", text("text"))),
				]
				case "Form": return [
					FormField(h, { id: id("title"), label: t(h, "workflowEditor.formTitle") }, (attrs) =>
						Input(h).attrs({ ...attrs, maxlength: "80", placeholder: t(h, "workflowEditor.formTitleHint") }).value(step.title).on("input", text("title"))),
					h.div.attrs(sx(styles.fields)).children(...step.fields.map((f, n) => field(i, n, f))),
					step.fields.length < 12 && h.div.attrs(sx(styles.adders)).children(
						Button(h, { size: "sm", emphasis: "ghost" }).on("click", WorkflowEditorMessage.PressedAddField({ index: i })).children(`+ ${t(h, "workflowEditor.addField")}`)),
				]
				case "App": {
					const app = props.apps.find((a) => a.app === step.app)
					const action = app?.actions.find((a) => a.action === step.action)
					return [
						h.div.attrs(sx(styles.grid)).children(
							FormField(h, { id: id("app"), label: t(h, "workflowEditor.app") }, (attrs) =>
								Select(h).attrs(attrs).on("change", text("app")).children(
									option(h, "", props.apps.length === 0 ? t(h, "workflowEditor.noApps") : t(h, "workflowEditor.pickApp"), step.app),
									...props.apps.map((a) => option(h, a.app, a.app, step.app)),
								)),
							app !== undefined && FormField(h, { id: id("action"), label: t(h, "workflowEditor.action") }, (attrs) =>
								Select(h).attrs(attrs).on("change", text("action")).children(
									option(h, "", t(h, "workflowEditor.pickAction"), step.action),
									...app.actions.map((a) => option(h, a.action, a.action, step.action)),
								)),
						),
						...(action?.inputs ?? []).map((input) => FormField(h, { id: id(`in-${input}`), label: input }, (attrs) =>
							Input(h).attrs(attrs).value(step.input[input] ?? "").on("input", text(`input.${input}`)))),
						FormField(h, { id: id("as"), label: t(h, "workflowEditor.saveAs") }, (attrs) =>
							Input(h).attrs({ ...attrs, maxlength: "40" }).value(step.as).on("change", text("as"))),
					]
				}
				case "Ai": return [
					FormField(h, { id: id("prompt"), label: t(h, "workflowEditor.prompt") }, (attrs) =>
						Textarea(h, { style: styles.long }).attrs({ ...attrs, rows: "3", maxlength: "4000", placeholder: t(h, "workflowEditor.promptHint") }).value(step.prompt).on("input", text("prompt"))),
					FormField(h, { id: id("as"), label: t(h, "workflowEditor.saveAs") }, (attrs) =>
						Input(h).attrs({ ...attrs, maxlength: "40" }).value(step.as).on("change", text("as"))),
				]
			}
		}

		const stepCard = (step: WorkflowStep, i: number) => {
			const n = i + 1
			const vars = variablesBefore(d.steps, i, d.trigger)
			const icon = (glyph: string, label: string, message: WorkflowEditorMessage, disabled: boolean) =>
				Button(h, { size: "sm", emphasis: "ghost", iconOnly: true }).attrs({ "aria-label": label, title: label }).disabled(disabled).on("click", message)
					.children(h.span.attrs({ "aria-hidden": "true" }).children(glyph))
			return h.li.key(`step-${i}-${step._tag}`).attrs({ "aria-label": `${t(h, "workflowEditor.step", { n })}: ${stepKindLabel[step._tag]}`, ...sx(styles.step) }).children(
				h.div.attrs(sx(styles.stepHead)).children(
					h.h3.attrs(sx(styles.stepTitle)).children(`${n}. ${stepKindLabel[step._tag]}`),
					icon("↑", t(h, "workflowEditor.moveUp", { n }), WorkflowEditorMessage.PressedMoveStep({ index: i, by: -1 }), i === 0),
					icon("↓", t(h, "workflowEditor.moveDown", { n }), WorkflowEditorMessage.PressedMoveStep({ index: i, by: 1 }), i === d.steps.length - 1),
					icon("✕", t(h, "workflowEditor.removeStep", { n }), WorkflowEditorMessage.PressedRemoveStep({ index: i }), false),
				),
				...body(step, i),
				h.p.attrs(sx(styles.vars)).children(`${t(h, "workflowEditor.variables")} `, h.span.attrs(sx(styles.code)).children(vars.map((v) => `{{${v}}}`).join(" "))),
			)
		}

		return h.section.attrs({ "aria-label": title, ...sx(styles.root) }).children(
			h.h2.attrs(sx(styles.title)).children(title),
			d.id === null && h.div.attrs(sx(styles.ask)).children(
				FormField(h, { id: "wf-describe", label: t(h, "workflowEditor.describe") }, (attrs) =>
					Textarea(h).attrs({ ...attrs, rows: "2", maxlength: "2000", placeholder: t(h, "workflowEditor.describeHint") }).value(model.description)
						.on("input", ({ value }) => WorkflowEditorMessage.ChangedDescription({ value }))),
				h.div.attrs(sx(styles.adders)).children(
					Button(h, { size: "sm", emphasis: "outline" }).attrs(designing ? { "aria-disabled": "true" } : {}).disabled(!designing && model.description.trim() === "")
						.on("click", WorkflowEditorMessage.PressedDesign())
						.children(ButtonLabel(h, designing, t(h, "workflowEditor.design"), t(h, "workflowEditor.designing")))),
			),
			h.div.attrs(sx(styles.grid)).children(
				FormField(h, { id: "wf-name", label: t(h, "workflowEditor.name") }, (attrs) =>
					Input(h).attrs({ ...attrs, maxlength: "80", placeholder: t(h, "workflowEditor.nameHint") }).value(d.name).on("input", ({ value }) => WorkflowEditorMessage.ChangedName({ value }))),
				FormField(h, { id: "wf-trigger", label: t(h, "workflowEditor.starts") }, (attrs) =>
					Select(h).attrs(attrs).on("change", ({ value }) => WorkflowEditorMessage.PickedTrigger({ value })).children(
						...WorkflowTrigger.literals.map((x) => option(h, x, triggerLabel[x], d.trigger)))),
				d.trigger === "shortcut" && FormField(h, { id: "wf-shortcut", label: t(h, "workflowEditor.shortcut"), hint: t(h, "workflowEditor.shortcutHint") }, (attrs) =>
					Input(h).attrs({ ...attrs, maxlength: "60", placeholder: t(h, "workflowEditor.shortcutExample") }).value(d.shortcut).on("input", ({ value }) => WorkflowEditorMessage.ChangedShortcut({ value }))),
				d.trigger === "reaction" && FormField(h, { id: "wf-emoji", label: t(h, "workflowEditor.emoji") }, (attrs) =>
					Input(h).attrs({ ...attrs, maxlength: "32", placeholder: "🐛" }).value(d.emoji).on("input", ({ value }) => WorkflowEditorMessage.ChangedEmoji({ value }))),
				(d.trigger === "shortcut" || d.trigger === "reaction" || d.trigger === "app") && where(t(h, "workflowEditor.inChannel"), t(h, "workflowEditor.anyChannel")),
				d.trigger === "joined" && where(t(h, "workflowEditor.joinChannel"), t(h, "workflowEditor.pickChannel")),
				d.trigger === "schedule" && where(t(h, "workflowEditor.postChannel"), t(h, "workflowEditor.pickChannel")),
				d.trigger === "schedule" && FormField(h, { id: "wf-every", label: t(h, "workflowEditor.repeats") }, (attrs) =>
					Select(h).attrs(attrs).on("change", ({ value }) => WorkflowEditorMessage.PickedEvery({ value })).children(
						...everyChoices.map((m) => option(h, String(m), everyLabel(m), String(d.every))))),
			),
			h.h3.attrs(sx(styles.heading)).children(t(h, "workflowEditor.steps")),
			d.steps.length > 0 && h.ol.attrs({ "aria-label": t(h, "workflowEditor.steps"), ...sx(styles.steps) }).children(...d.steps.map(stepCard)),
			h.div.attrs({ role: "group", "aria-label": t(h, "workflowEditor.addStep"), ...sx(styles.adders) }).children(
				...WorkflowStepKind.literals.map((kind) => Button(h, { size: "sm", emphasis: "outline" }).disabled(d.steps.length >= MAX_STEPS)
					.on("click", WorkflowEditorMessage.PressedAddStep({ kind })).children(`+ ${stepKindLabel[kind]}`))),
			problem !== null && h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(problem),
			h.div.attrs(sx(styles.actions)).children(
				Button(h, { emphasis: "ghost", style: styles.cancel }).on("click", WorkflowEditorMessage.PressedCancel()).children(t(h, "workflowEditor.cancel")),
				Button(h, { emphasis: "outline" }).attrs(busy ? { "aria-disabled": "true" } : {}).on("click", WorkflowEditorMessage.PressedSave({ publish: false })).children(t(h, d.id === null ? "workflowEditor.saveDraft" : "workflowEditor.save")),
				Button(h, { tone: "primary" }).attrs(busy ? { "aria-disabled": "true" } : {}).on("click", WorkflowEditorMessage.PressedSave({ publish: true }))
					.children(ButtonLabel(h, busy, t(h, "workflowEditor.publish"), t(h, "workflowEditor.saving"))),
			),
		)
	},
})
