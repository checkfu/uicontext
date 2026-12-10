import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { allows } from "../domain/Permission.ts"
import { fieldKinds, type OptionTone, type Property } from "../domain/Record.ts"
import { kindGlyph, kindLabel, ratingMax } from "../domain/RecordQuery.ts"
import {
	aggregateLabels,
	conversionNotes,
	currencies,
	FieldEditorLogic,
	FieldEditorMessage,
	fieldProblems,
	formatPreview,
	kindGroups,
	optionTones,
	relationsOf,
	resultLabels,
	rollupResult,
	targetFields,
	toneNames,
} from "../FieldEditor.core.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { fieldEditorLabels } from "../locale/en/fieldEditor.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { Chip } from "./Chip.ts"
import { Icon } from "./Icon.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { Sheet } from "./Sheet.ts"
import { Switch } from "./Switch.ts"
import { TextField } from "./TextField.ts"
import { type Theme, themed, themeOf, pressFeedback } from "./Theme.ts"

export { FieldEditorEvents, FieldEditorMessage, FieldEditorProps, FieldTarget } from "../FieldEditor.core.ts"

const { t } = labels(fieldEditorLabels)

// Field Editor on a phone: a sheet to create a field or change one, over the browser's logic
// (../FieldEditor.core.ts). Name, type and description first; then what the type needs: choices
// with their colors and order, a number's format with a preview, a rating's most stars, what a
// relation links to, a rollup's relation, field and sum, a formula with fields to insert. What
// saving does to values already entered shows above the footer. Delete asks first.
//
//   FieldEditor(h, { props: { open: model.editing !== null, field, fields, outcome, can: ["delete"] },
//     onEmit: { RequestedSaveField: ..., RequestedDeleteField: ..., RequestedClose: () => ... } })

const styles = themed((t) => ({
	host: { position: "absolute", width: 0, height: 0 },
	section: { gap: t.space.sm },
	// as a field's label reads
	heading: { ...t.type.control, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.muted },
	wrap: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	choice: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	input: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		flex: 1,
		minWidth: 0,
		minHeight: t.density.control,
		paddingHorizontal: t.space.md,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
		color: t.color.fg,
		backgroundColor: t.color.panel,
	},
	formula: { ...t.type.code, minHeight: t.density.control * 2, paddingVertical: t.space.sm, textAlignVertical: "top" },
	up: { transform: [{ rotate: "180deg" }] },
	swatchButton: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	pressed: { backgroundColor: t.color.hover },
	dot: { width: 18, height: 18, borderRadius: t.corner.pill, borderWidth: t.stroke.hairline, borderColor: t.color.lineStrong },
	swatches: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xxs, paddingStart: t.space.xs },
	picked: { borderWidth: 2, borderColor: t.color.fg },
	preview: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	previewValue: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	notes: { gap: t.space.xxs, padding: t.space.md, borderRadius: t.corner.card, backgroundColor: t.color.hover },
	notesTitle: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.fg },
	noteText: { ...t.type.body, color: t.color.fg },
	refused: { ...t.type.body, color: t.color.danger },
	confirm: { ...t.type.body, flex: 1, color: t.color.fg },
	footer: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.sm },
	spacer: { flex: 1 },
} as const))

/** A choice's color on this theme. */
const toneColor = (theme: Theme, tone: OptionTone) => {
	const c = theme.color
	const colors: Record<OptionTone, string> = {
		gray: c.neutral, red: c.danger, orange: c.warning, yellow: c.caution, green: c.success, blue: c.info, indigo: c.done, purple: c.agent,
	}
	return colors[tone]
}

export const FieldEditor = Native.component(FieldEditorLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		const { draft } = model
		const busy = model.saving !== null
		const problems = model.tried ? fieldProblems(draft, props) : {}
		const editing = props.field !== null
		const others = props.fields.filter((f) => f.key !== props.field?.key)
		const notes = conversionNotes(draft, props.field)

		const heading = (text: string) => h.text.style(s.heading).prop("role", "heading").children(text)
		const section = (key: string, title: string | null, ...children: ReadonlyArray<Native.NoTextInput<typeof FieldEditorMessage.Type, unknown>>) =>
			h.view.key(key).style(s.section).children(title === null ? null : heading(title), ...children)
		/** one pick among a few, as chips that wrap */
		const chips = (label: string, options: ReadonlyArray<{ readonly value: string; readonly label: string }>, value: string, pick: (value: string) => typeof FieldEditorMessage.Type) =>
			h.view.style(s.wrap).prop("role", "radiogroup").prop("accessibilityLabel", label).children(
				options.map((o) => Chip(h, { label: o.label, selected: o.value === value, ...(busy ? {} : { onPress: pick(o.value) }) }).key(o.value)),
			)
		const error = (text: string | undefined) => text !== undefined && h.text.style(s.refused).prop("accessibilityLiveRegion", "polite").children(text)

		const numberFormat = (title: string) =>
			section("format", title,
				SegmentedControl(h, {
					label: t(h, "fieldEditor.showAs"),
					value: draft.format.style,
					fullWidth: true,
					disabled: busy,
					options: [
						{ value: "number", label: t(h, "fieldEditor.number") },
						{ value: "integer", label: t(h, "fieldEditor.integer") },
						{ value: "percent", label: t(h, "fieldEditor.percent") },
						{ value: "currency", label: t(h, "fieldEditor.currency") },
					],
					onChange: (value) => FieldEditorMessage.PickedNumberStyle({ style: value === "integer" || value === "percent" || value === "currency" ? value : "number" }),
				}),
				draft.format.style === "currency" && chips(t(h, "fieldEditor.currency"), currencies.map((c) => ({ value: c, label: c })), draft.format.currency ?? "USD", (currency) => FieldEditorMessage.PickedCurrency({ currency })),
				draft.format.style !== "integer" &&
					chips(
						t(h, "fieldEditor.decimals"),
						[{ value: "auto", label: t(h, "fieldEditor.automatic") }, ...[0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }))],
						draft.format.decimals === undefined ? "auto" : String(draft.format.decimals),
						(value) => FieldEditorMessage.PickedDecimals({ decimals: value === "auto" ? null : Number(value) }),
					),
				h.view.style(s.preview).children(
					h.text.style(s.hint).children(t(h, "fieldEditor.preview")),
					h.text.style(s.previewValue).children(formatPreview(draft.format, locale)),
				),
			)

		const choiceRow = (index: number) => {
			const option = draft.options[index]!
			const name = option.label.trim() === "" ? t(h, "fieldEditor.choiceN", { n: index + 1 }) : option.label
			const tone = option.tone ?? "gray"
			const open = model.toneOpen === index
			const last = draft.options.length - 1
			const iconButton = (key: string, icon: Native.ViewElement<typeof FieldEditorMessage.Type, never, Native.ViewEvents, string>, label: string, message: typeof FieldEditorMessage.Type, disabled: boolean) =>
				Button(h, { label, iconOnly: true, size: "sm", emphasis: "ghost", icon, ...(disabled || busy ? { disabled: true } : { onPress: message }) }).key(key)
			const chevron = (up: boolean) => h.view.style(up ? s.up : {}).children(Icon(h, "chevronDown", 16))
			return h.view.key(`choice:${index}`).style(s.section).children(
				h.view.style(s.choice).children(
					Pressable(h, { onPress: FieldEditorMessage.ToggledTonePicker({ index, open: !open }), props: { ...pressFeedback(s.pressed) } })
						.style(s.swatchButton)
						.prop("role", "button")
						.prop("accessibilityLabel", t(h, "fieldEditor.colorOfNameValue", { name, value: toneNames[tone] }))
						.prop("accessibilityState", a11yState({ expanded: open }))
						.children(h.view.style({ ...s.dot, backgroundColor: toneColor(theme, tone) })),
					h.input
						.style(s.input)
						.value(option.label)
						.placeholder(t(h, "fieldEditor.choiceN", { n: index + 1 }))
						.prop("placeholderTextColor", theme.color.faint)
						.prop("selectionColor", theme.color.accent)
						.prop("editable", !busy)
						.prop("returnKeyType", "next")
						.prop("accessibilityLabel", t(h, "fieldEditor.choiceN", { n: index + 1 }))
						.prop("testID", `field-choice-${index}`)
						.on("input", ({ value }) => FieldEditorMessage.UpdatedChoiceLabel({ index, label: value })),
					iconButton("up", chevron(true), t(h, "fieldEditor.moveNameUp", { name }), FieldEditorMessage.ClickedMoveChoiceUp({ index }), index === 0),
					iconButton("down", chevron(false), t(h, "fieldEditor.moveNameDown", { name }), FieldEditorMessage.ClickedMoveChoiceDown({ index }), index === last),
					iconButton("remove", Icon(h, "close", 16), t(h, "fieldEditor.removeName", { name }), FieldEditorMessage.ClickedRemoveChoice({ index }), false),
				),
				open &&
					h.view.style(s.swatches).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "fieldEditor.colorOfName", { name })).children(
						optionTones.map((each) =>
							Pressable(h, { onPress: FieldEditorMessage.PickedChoiceTone({ index, tone: each }), props: { ...pressFeedback(s.pressed) } })
								.key(each)
								.style(s.swatchButton)
								.prop("role", "radio")
								.prop("accessibilityLabel", toneNames[each])
								.prop("accessibilityState", a11yState({ checked: each === tone }))
								.children(h.view.style({ ...s.dot, ...(each === tone ? s.picked : {}), backgroundColor: toneColor(theme, each) })),
						),
					),
			)
		}

		const settings = (() => {
			switch (draft.kind) {
				case "select":
				case "multiSelect":
					return section("choices", t(h, "fieldEditor.choices"),
						h.view.style(s.section).children(draft.options.map((_, index) => choiceRow(index))),
						error(problems.choices),
						h.view.style(s.wrap).children(Button(h, { label: t(h, "fieldEditor.addChoice"), size: "sm", emphasis: "outline", ...(busy ? { disabled: true } : { onPress: FieldEditorMessage.ClickedAddChoice() }) })),
					)
				case "number":
					return numberFormat(t(h, "fieldEditor.showAs"))
				case "rating":
					return section("rating", t(h, "fieldEditor.mostStars"),
						chips(t(h, "fieldEditor.mostStars"), [3, 5, 10].map((n) => ({ value: String(n), label: String(n) })), String(ratingMax({ key: "max", label: "", kind: "rating", max: draft.max })), (value) => FieldEditorMessage.PickedRatingMax({ max: Number(value) })),
					)
				case "relation":
					return section("relation", t(h, "fieldEditor.linksTo"),
						chips(t(h, "fieldEditor.linksTo"), (props.targets ?? []).map((target) => ({ value: target.value, label: target.label })), draft.target, (target) => FieldEditorMessage.PickedTarget({ target })),
						error(problems.target),
						Switch(h, { label: t(h, "fieldEditor.linkMoreThanOne"), checked: draft.multiple, disabled: busy, onToggle: (multiple) => FieldEditorMessage.ToggledMultiple({ multiple }) }),
					)
				case "rollup": {
					const relations = relationsOf(props)
					if (relations.length === 0) return section("rollup", null, h.text.style(s.hint).children(t(h, "fieldEditor.aRollupReadsThrough")))
					const reads = targetFields(props, draft.rollupRelation)
					const read = reads.find((f) => f.key === draft.rollupField)
					return section("rollup", null,
						heading(t(h, "fieldEditor.relation")),
						chips(t(h, "fieldEditor.relation"), relations.map((f) => ({ value: f.key, label: f.label })), draft.rollupRelation, (relation) => FieldEditorMessage.PickedRollupRelation({ relation })),
						reads.length > 0 && heading(t(h, "fieldEditor.field")),
						reads.length > 0 && chips(t(h, "fieldEditor.field"), reads.map((f) => ({ value: f.key, label: f.label })), draft.rollupField, (field) => FieldEditorMessage.PickedRollupField({ field })),
						heading(t(h, "fieldEditor.calculate")),
						chips(t(h, "fieldEditor.calculate"), Object.entries(aggregateLabels).map(([value, label]) => ({ value, label })), draft.aggregate, (value) => {
							const aggregate = Object.keys(aggregateLabels).find((a) => a === value) as keyof typeof aggregateLabels | undefined
							return FieldEditorMessage.PickedAggregate({ aggregate: aggregate ?? "count" })
						}),
						error(problems.rollup),
						h.text.style(s.hint).children(t(h, "fieldEditor.givesTolowercase", { toLowerCase: t(h, resultLabels[rollupResult(draft.aggregate, read)]).toLowerCase() })),
					)
				}
				case "formula":
					return section("formula", t(h, "fieldEditor.formula"),
						h.input
							.style({ ...s.input, ...s.formula })
							.prop("multiline", true)
							.value(draft.formula)
							.placeholder(t(h, "fieldEditor.propValuePropProbability"))
							.prop("placeholderTextColor", theme.color.faint)
							.prop("selectionColor", theme.color.accent)
							.prop("autoCapitalize", "none")
							.prop("autoCorrect", false)
							.prop("editable", !busy)
							.prop("accessibilityLabel", t(h, "fieldEditor.formula"))
							.prop("testID", "field-formula")
							.on("input", ({ value }) => FieldEditorMessage.UpdatedFormula({ formula: value })),
						error(problems.formula),
						others.length > 0 &&
							h.view.style(s.wrap).prop("accessibilityLabel", t(h, "fieldEditor.insertAField")).children(
								others.map((f: Property) =>
									Chip(h, { label: f.label, ...(busy ? {} : { onPress: FieldEditorMessage.ClickedInsertField({ key: f.key }) }) })
										.key(f.key)
										.prop("accessibilityLabel", t(h, "fieldEditor.insertLabel", { label: f.label })),
								),
							),
						heading(t(h, "fieldEditor.gives")),
						chips(t(h, "fieldEditor.gives"), Object.entries(resultLabels).map(([value, label]) => ({ value, label: t(h, label) })), draft.result, (value) =>
							FieldEditorMessage.PickedResult({ result: value === "text" || value === "date" || value === "checkbox" ? value : "number" })),
					)
				default:
					return null
			}
		})()
		// a computed number keeps a format too
		const resultFormat = (draft.kind === "formula" && draft.result === "number") || (draft.kind === "rollup" && rollupResult(draft.aggregate, targetFields(props, draft.rollupRelation).find((f) => f.key === draft.rollupField)) === "number")

		const body = h.view.style(s.section).children(
			TextField(h, {
				key: "name",
				label: t(h, "fieldEditor.name"),
				value: draft.name,
				placeholder: t(h, "fieldEditor.fieldName"),
				disabled: busy,
				autoCapitalize: "sentences",
				onChange: (name) => FieldEditorMessage.UpdatedName({ name }),
				...(problems.name === undefined ? {} : { error: problems.name }),
				testID: "field-name",
			}),
			section("kind", t(h, "fieldEditor.type"),
				kindGroups.map((group) =>
					h.view.key(group.group).style(s.section).children(
						h.text.style(s.hint).children(t(h, group.label)),
						chips(t(h, group.label), group.kinds.map((kind) => ({ value: kind, label: `${kindGlyph[kind]}  ${kindLabel[kind]}` })), draft.kind, (value) =>
							FieldEditorMessage.PickedKind({ kind: fieldKinds.find((k) => k === value) ?? draft.kind })),
					),
				),
			),
			TextField(h, {
				key: "description",
				label: t(h, "fieldEditor.description"),
				value: draft.description,
				placeholder: t(h, "fieldEditor.whatItSFor"),
				disabled: busy,
				onChange: (description) => FieldEditorMessage.UpdatedDescription({ description }),
				testID: "field-description",
			}),
			settings,
			resultFormat && numberFormat("Result format"),
			notes.length > 0 &&
				h.view.style(s.notes).prop("accessibilityLiveRegion", "polite").children(
					h.text.style(s.notesTitle).children(t(h, "fieldEditor.whenYouSave")),
					notes.map((note, i) => h.text.key(String(i)).style(s.noteText).children(note)),
				),
			model.refused !== null && h.text.style(s.refused).prop("role", "alert").prop("accessibilityLiveRegion", "assertive").children(model.refused),
		)

		const footer = model.confirmingDelete
			? h.view.style(s.footer).children(
					h.text.style(s.confirm).prop("role", "alert").children(t(h, "fieldEditor.deleteValueEveryRecord", { value: props.field?.label ?? t(h, "fieldEditor.thisField") })),
					Button(h, { label: t(h, "fieldEditor.keep"), emphasis: "ghost", onPress: FieldEditorMessage.ClickedKeepField() }),
					Button(h, { label: t(h, "fieldEditor.deleteField"), tone: "danger", busy, busyLabel: t(h, "fieldEditor.deleting"), onPress: FieldEditorMessage.ClickedConfirmDelete(), testID: "field-confirm-delete" }),
				)
			: h.view.style(s.footer).children(
					editing && allows(props.can, "delete") && Button(h, { label: t(h, "fieldEditor.deleteField"), emphasis: "ghost", tone: "danger", ...(busy ? { disabled: true } : { onPress: FieldEditorMessage.ClickedDeleteField() }) }),
					h.view.style(s.spacer),
					Button(h, { label: editing ? t(h, "fieldEditor.saveField") : t(h, "fieldEditor.createField"), tone: "primary", busy, busyLabel: t(h, "fieldEditor.saving"), onPress: FieldEditorMessage.SubmittedField(), testID: "field-save" }),
				)

		// the sheet draws in a window of its own; this holds its place, at no size, while it's closed
		return h.view.style(s.host).children(Sheet(h, {
			key: "field-editor",
			open: props.open,
			title: editing ? `Edit ${props.field?.label ?? "field"}` : "New field",
			description: editing ? "Changes apply to every view of this collection." : "A field every record in this collection has.",
			onOpenChange: (open) => (open ? undefined : FieldEditorMessage.DismissedDialog()),
			children: body,
			footer,
		}))
	},
})
