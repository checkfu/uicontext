import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
import { FormBuilderEvents, FormBuilderLogic, FormBuilderMessage, FormBuilderProps, isOpen, questionsOf } from "./FormBuilder.core.ts"
import { Input, Textarea } from "./FormControls.ts"
import { labels } from "./Locale.ts"
import { formBuilderLabels } from "./locale/en/formBuilder.ts"
import { sx } from "./Sx.ts"
import { Switch } from "./Switch.ts"
import { color, corner, density, font, space, stroke, weight } from "./tokens.stylex.ts"

const { t } = labels(formBuilderLabels)

// Form Builder: what a form over a collection asks. Tick a field to ask it; the asked ones come first,
// in order, each with its question, help text and required mark, and arrows to move it. Above them
// the form's title and description; below, whether it takes responses and what it says after a
// submit. Every change asks the app to save the whole form, which Form View then fills in.
//
//   FormBuilder(h, { props: { label: "Request form", fields, form: view.form },
//     onEmit: { RequestedForm: ({ form }) => Msg.SavedForm({ form }) } })

export { FormBuilderEvents, FormBuilderLogic, FormBuilderMessage, FormBuilderProps, moveQuestion, questionsOf, setAsked } from "./FormBuilder.core.ts"

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, minInlineSize: 0 },
	field: { display: "grid", gap: space.xs, fontSize: font.sm, color: color.muted },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	list: { listStyle: "none", margin: 0, padding: 0, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	row: {
		display: "grid", gap: space.sm, paddingBlock: space.sm, paddingInline: space.md,
		borderBlockStartWidth: { default: stroke.hairline, ":first-child": 0 }, borderBlockStartStyle: "solid", borderBlockStartColor: color.line,
	},
	// with no room for a question beside its buttons, the buttons go under it
	line: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minInlineSize: 0 },
	name: { flexGrow: 1, flexBasis: "10rem", minInlineSize: 0, display: "grid", gap: space.xxs },
	question: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.sm, color: color.fg },
	unasked: { color: color.muted },
	meta: { fontSize: font.xs, color: color.muted },
	required: { color: color.danger },
	edit: { display: "grid", gap: space.sm, paddingInlineStart: 28 },
	end: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0, marginInlineStart: "auto" },
	move: { minInlineSize: { default: 28, "@media (pointer: coarse)": density.control }, paddingInline: 0 },
	area: { resize: "vertical", minBlockSize: 56 },
})

export const FormBuilder = /* @__PURE__ */ Html.component(FormBuilderLogic).make({
	view: (h, model) => {
		const props = h.props
		const form = props.form
		const locked = props.readOnly !== undefined
		const questions = questionsOf(props.fields, form, props.titleLabel)
		const text = (key: string, label: string, value: string, on: (text: string) => typeof FormBuilderMessage.Type, area = false, placeholder?: string) =>
			h.label.key(key).attrs(sx(styles.field)).children(
				label,
				area
					? Textarea(h, { size: "sm", style: styles.area }).attrs({ rows: "2", readonly: locked ? "" : undefined, placeholder }).value(value).on("change", ({ value: v }) => on(v))
					: Input(h, { size: "sm" }).attrs({ readonly: locked ? "" : undefined, placeholder }).value(value).on("change", ({ value: v }) => on(v)),
			)
		return h.section.attrs({ "aria-label": props.label, ...sx(styles.root) }).children(
			text("title", t(h, "formBuilder.title"), form.title, (v) => FormBuilderMessage.EditedTitle({ text: v })),
			text("description", t(h, "formBuilder.description"), form.description ?? "", (v) => FormBuilderMessage.EditedDescription({ text: v }), true),
			h.h3.attrs(sx(styles.heading)).children(t(h, "formBuilder.questions")),
			h.ul.attrs({ "aria-label": t(h, "formBuilder.questions"), ...sx(styles.list) }).children(questions.map((q) => {
				const label = q.entry?.label ?? q.name
				const open = q.asked && model.open === q.key
				return h.li.key(q.key).attrs({ "data-testid": `form-question-${q.key}`, ...sx(styles.row) }).children(
					h.div.attrs(sx(styles.line)).children(
						Checkbox(h, {
							key: `ask:${q.key}`, checked: q.asked, disabled: locked,
							ariaLabel: t(h, "formBuilder.ask", { name: q.name }),
							onToggle: () => FormBuilderMessage.ToggledAsked({ key: q.key }),
						}),
						h.span.attrs(sx(styles.name)).children(
							h.span.attrs(sx(styles.question, !q.asked && styles.unasked)).children(label, q.entry?.required === true && h.span.attrs({ "aria-hidden": "true", ...sx(styles.required) }).children(" *")),
							q.asked
								? label !== q.name && h.span.attrs(sx(styles.meta)).children(q.name)
								: h.span.attrs(sx(styles.meta)).children(t(h, "formBuilder.notAsked")),
						),
						q.asked && !locked && h.span.attrs(sx(styles.end)).children(
							Switch(h, {
								key: `required:${q.key}`, size: "sm", checked: q.entry?.required === true, label: t(h, "formBuilder.required"),
								onToggle: () => FormBuilderMessage.ToggledRequired({ key: q.key }),
							}),
							Button(h, { emphasis: "ghost", size: "sm", style: styles.move })
								.attrs({ "aria-label": t(h, "formBuilder.moveUp", { name: label }), "aria-disabled": q.first ? "true" : undefined })
								.on("click", () => (q.first ? undefined : FormBuilderMessage.PressedMove({ key: q.key, by: -1 }))).children("↑"),
							Button(h, { emphasis: "ghost", size: "sm", style: styles.move })
								.attrs({ "aria-label": t(h, "formBuilder.moveDown", { name: label }), "aria-disabled": q.last ? "true" : undefined })
								.on("click", () => (q.last ? undefined : FormBuilderMessage.PressedMove({ key: q.key, by: 1 }))).children("↓"),
							Button(h, { emphasis: "ghost", size: "sm" })
								.attrs({ "aria-expanded": `${open}`, "aria-label": open ? undefined : t(h, "formBuilder.editName", { name: label }) })
								.on("click", FormBuilderMessage.PickedQuestion({ key: open ? null : q.key }))
								.children(open ? t(h, "formBuilder.done") : t(h, "formBuilder.edit")),
						),
					),
					open && h.div.key("edit").attrs(sx(styles.edit)).children(
						text("question", t(h, "formBuilder.question"), q.entry?.label ?? "", (v) => FormBuilderMessage.EditedQuestion({ key: q.key, text: v }), false, q.name),
						text("help", t(h, "formBuilder.help"), q.entry?.help ?? "", (v) => FormBuilderMessage.EditedHelp({ key: q.key, text: v })),
					),
				)
			})),
			Switch(h, {
				key: "open", checked: isOpen(form), disabled: locked, label: t(h, "formBuilder.takingResponses"),
				onToggle: (open) => FormBuilderMessage.ToggledOpen({ open }),
			}),
			text("success", t(h, "formBuilder.afterSubmitting"), form.success ?? "", (v) => FormBuilderMessage.EditedSuccess({ text: v }), true, t(h, "formBuilder.successPlaceholder")),
		)
	},
})
