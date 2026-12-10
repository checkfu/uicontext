import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { Dialog, DialogBody } from "./Dialog.ts"
import { allows } from "./domain/Permission.ts"
import {
	fieldKinds,
	isComputedKind,
	OptionTone,
	Property,
	PropertyOption,
	ResultKind,
	RollupAggregate,
} from "./domain/Record.ts"
import { FormField, Input, Select, Textarea } from "./FormControls.ts"
import { Menu, type MenuEntry } from "./Menu.ts"
import { Popover, PopoverTrigger } from "./Popover.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { sx, liveRegion } from "./Sx.ts"
import { Switch } from "./Switch.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight, state } from "./tokens.stylex.ts"
import { formatDate, kindGlyph, kindLabel, Pill, ratingMax } from "./Property.ts"
import { inlineKey, readingDirection } from "./direction/key.ts"
import { only } from "./Emit.ts"
import { labels, localeOf } from "./Locale.ts"
import { fieldEditorLabels } from "./locale/en/fieldEditor.ts"
import {
	aggregateLabels,
	conversionNotes,
	currencies,
	FieldEditorLogic,
	FieldEditorMessageFields,
	type FieldEditorModel,
	type FieldEditorProps,
	fieldOf,
	fieldProblems,
	formatPreview,
	kindGroups,
	moveIn,
	optionTones,
	relationsOf,
	resultLabels,
	rollupResult,
	targetFields,
	toneAfterKey,
	toneNames,
} from "./FieldEditor.core.ts"

const english = fieldEditorLabels
const { t } = labels(english)
type LabelKey = keyof typeof english

// Field Editor: a dialog to create a field or change one: its name, kind, description, and what the
// kind needs: choices and their colors for a select, the format of a number (with a live preview),
// a rating's most stars, what a relation links to, what a rollup reads and how it folds it, a
// formula and the kind of value it gives. The editor keeps the draft; nothing changes until Save,
// which asks for the whole field as `RequestedSaveField`. The app answers through `outcome`: while
// it's pending the dialog is busy, accepted closes it (`RequestedClose`), refused shows the reason.
//
//   FieldEditor(h, { props: { open: model.editing !== null, field: stage, fields, targets, outcome },
//     onEmit: { RequestedSaveField: ({ request, field }) => ..., RequestedDeleteField: ({ request, key }) => ...,
//       RequestedClose: () => ... } })

export {
	aggregateLabels,
	conversionNotes,
	draftOf,
	FieldDraft,
	FieldEditorEvents,
	FieldEditorLogic,
	FieldEditorModel,
	FieldEditorProps,
	type FieldProblem,
	fieldOf,
	fieldProblems,
	FieldTarget,
	formatPreview,
	optionTones,
	rollupResult,
	toneAfterKey,
} from "./FieldEditor.core.ts"

/** What only the browser hears: keys in a choice's name and on its color swatches. */
const FieldEditorBrowserFields = {
	/** an arrow, Home or End on a choice's color swatches: moves the pick and the focus with it */
	PressedSwatchKey: { index: Schema.Number, key: Schema.String },
	/** Enter adds a choice below, Backspace on an empty one removes it, Alt+Up/Down moves it */
	PressedChoiceKey: { index: Schema.Number, key: Schema.String, alt: Schema.Boolean },
}
const FieldEditorBrowserMessage = /* @__PURE__ */ UiSchema.TaggedEnum(FieldEditorBrowserFields)

/** Every message the browser's editor takes: the shared ones and its own. */
export const FieldEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ...FieldEditorMessageFields, ...FieldEditorBrowserFields })
export type FieldEditorMessage = typeof FieldEditorMessage.Type

/** A FormField's error, when there is one. */
const errorOf = (error: string | undefined) => (error === undefined ? {} : { error })

const toneColor = stylex.create({
	gray: { backgroundColor: color.neutral },
	red: { backgroundColor: color.danger },
	orange: { backgroundColor: color.warning },
	yellow: { backgroundColor: color.caution },
	green: { backgroundColor: color.success },
	blue: { backgroundColor: color.info },
	indigo: { backgroundColor: color.done },
	purple: { backgroundColor: color.agent },
})

const ChoiceInput = /* @__PURE__ */ Html.ref("FieldEditor.choice", "input")
const CHOICE_DRAG = "application/x-field-choice"

// a choice's color swatches are one radio group: the picked swatch is its one Tab stop, and the keys
// move the pick, wrapping at either end
const Swatch = /* @__PURE__ */ Html.ref("FieldEditor.swatch", "button")
const swatchKey = (index: number, tone: OptionTone) => `${index}:${tone}`
const silent = () => Component.noop
const swatchKeys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]

// --- the agent contract ------------------------------------------------------------------------------

const FieldEditorAgent = Agent.contract({
	component: "FieldEditor",
	message: FieldEditorMessage,
	id: (props: FieldEditorProps) => props.agentId ?? "field-editor",
	label: (_model: FieldEditorModel, props) => (props.field === null ? "New field" : `Edit ${props.field.label}`),
	snapshot: {
		schema: Schema.Struct({
			open: Schema.Boolean,
			editing: Schema.NullOr(Schema.String),
			draft: Property,
			problems: Schema.Array(Schema.String),
			kinds: Schema.Array(Schema.String),
			fields: Schema.Array(Schema.Struct({ key: Schema.String, label: Schema.String, kind: Schema.String })),
			targets: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
			saving: Schema.Boolean,
			refused: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => ({
			open: props.open,
			editing: props.field?.key ?? null,
			draft: fieldOf(model.draft, props),
			problems: Object.values(fieldProblems(model.draft, props)),
			kinds: [...fieldKinds],
			fields: props.fields.map((f) => ({ key: f.key, label: f.label, kind: f.kind })),
			targets: (props.targets ?? []).map((t) => ({ value: t.value, label: t.label })),
			saving: model.saving !== null,
			refused: model.refused,
		}),
	},
	actions: {
		ProposedField: {
			description:
				"Fill in the whole draft: { label, kind, description?, options?: [{ value, label, tone? }], format?: { style, currency?, decimals? }, max?, relation?: { target, multiple? }, rollup?: { relation, field, aggregate }, formula?, result? }",
			enabled: (model, props) => props.open && model.saving === null,
		},
		UpdatedName: { description: "Rename the field", enabled: (model, props) => props.open && model.saving === null },
		PickedKind: { description: "Change the field's kind", enabled: (model, props) => props.open && model.saving === null },
		SubmittedField: {
			description: "Save the field as drafted",
			enabled: (model, props) => props.open && model.saving === null,
			check: (model, props) => Object.values(fieldProblems(model.draft, props))[0],
			consequential: (_model, props) => props.field !== null,
			targetOf: (_model, props) => ({ field: props.field?.key ?? null }),
		},
		ClickedConfirmDelete: {
			description: "Delete the field and every record's value in it",
			consequential: true,
			enabled: (model, props) => props.open && props.field !== null && allows(props.can, "delete") && model.saving === null,
			targetOf: (_model, props) => ({ field: props.field?.key ?? null }),
		},
		ClickedCancel: { description: "Close without saving", enabled: (_model, props) => props.open },
	},
})

// --- the view ------------------------------------------------------------------------------------------

const styles = stylex.create({
	form: { display: "contents" },
	inlineHeader: { display: "flex", flexDirection: "column", gap: space.sm, paddingInline: space.xxl, paddingTop: space.xxl },
	inlineTitle: { margin: 0, fontSize: font.lg, lineHeight: leading.label, fontWeight: weight.semibold, color: color.fg },
	inlineDescription: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	inline: {
		display: "flex",
		flexDirection: "column",
		boxSizing: "border-box",
		width: "100%",
		minWidth: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		color: color.fg,
	},
	closed: { display: "none" },
	body: { display: "flex", flexDirection: "column", gap: space.xl },
	row: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: space.md, alignItems: "end" },
	section: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.lg,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
	},
	sectionHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	sectionTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	hint: { margin: 0, color: color.muted, fontSize: font.xs, lineHeight: leading.body },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	choices: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	choice: { display: "flex", alignItems: "center", gap: space.xs },
	choiceInput: { flexGrow: 1, flexShrink: 1, flexBasis: "auto", minBlockSize: density.control, height: density.control },
	compact: { minBlockSize: density.control, height: density.control },
	swatchButton: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.line } },
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	dot: { width: 12, height: 12, borderRadius: corner.pill, boxShadow: `inset 0 0 0 1px ${tint.fgSoft}` },
	swatches: { display: "grid", gridTemplateColumns: "repeat(4, 28px)", gap: space.xs, padding: space.sm },
	swatch: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 28,
		height: 28,
		padding: 0,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: corner.pill,
		backgroundColor: "transparent",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transitionProperty: "border-color",
		transitionDuration: { default: motion.fast, "@media (prefers-reduced-motion: reduce)": "0s" },
	},
	swatchOn: { borderColor: color.fg },
	swatchDot: { width: 16, height: 16, borderRadius: corner.pill },
	iconButton: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover:not([aria-disabled])": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover:not([aria-disabled])": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: { default: "pointer", ":is([aria-disabled])": "default" },
		opacity: { default: 1, ":is([aria-disabled])": state.disabled },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	pills: { display: "flex", flexWrap: "wrap", gap: space.xs, minHeight: 20 },
	grid2: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: space.md },
	preview: {
		display: "flex",
		alignItems: "baseline",
		justifyContent: "space-between",
		gap: space.md,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.panel,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.line,
		fontSize: font.sm,
	},
	previewLabel: { color: color.faint, fontSize: font.xs },
	previewValue: { fontVariantNumeric: "tabular-nums", fontWeight: weight.medium },
	// eslint-disable-next-line no-restricted-syntax -- a pixel between the star glyphs, not type
	stars: { color: color.caution, letterSpacing: 1 },
	starsOff: { color: color.lineStrong },
	code: {
		fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		minBlockSize: 72,
	},
	refs: { display: "flex", flexWrap: "wrap", gap: space.xs },
	ref: {
		height: 24,
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.tag,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
		fontSize: font.xs,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	alert: {
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: `color-mix(in srgb, ${color.danger} 10%, ${color.panel})`,
		color: color.danger,
		fontSize: font.sm,
	},
	warning: {
		display: "flex",
		flexDirection: "column",
		gap: space.xs,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		borderInlineStartWidth: 3,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.warning,
		backgroundColor: `color-mix(in srgb, ${color.warning} 9%, ${color.panel})`,
	},
	warningTitle: { margin: 0, color: color.fg, fontSize: font.sm, fontWeight: weight.semibold },
	warningText: { margin: 0, color: color.fg, fontSize: font.sm, lineHeight: leading.body },
	handle: {
		// a finger reorders with the arrow buttons
		display: { default: "inline-flex", "@media (pointer: coarse)": "none" },
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 16,
		height: 28,
		color: color.faint,
		fontSize: font.sm,
		cursor: { default: "grab", ":active": "grabbing" },
		userSelect: "none",
	},
	footer: { display: "flex", alignItems: "center", gap: space.sm, width: "100%", flexWrap: "wrap" },
	spacer: { flexGrow: 1, flexShrink: 1, flexBasis: "auto" },
	confirm: { margin: 0, flexGrow: 1, flexShrink: 1, flexBasis: 220, color: color.fg, fontSize: font.sm },
})

// The logic decides what changes (./FieldEditor.core.ts); the browser adds its keys: Enter, Backspace
// and Alt+arrows in a choice's name, and the arrows on a choice's color swatches, with focus following.
export const FieldEditor = /* @__PURE__ */ Html.component(FieldEditorLogic, { message: FieldEditorBrowserMessage }).make({
	subscriptions: ($) => [FieldEditorAgent($)],
	update: {
		PressedSwatchKey: ($, { index, key }) => {
			const model = $.model
			const option = model.draft.options[index]
			const tone = option === undefined ? null : toneAfterKey(option.tone ?? "gray", inlineKey(key, readingDirection($.reads)))
			if (model.saving !== null || tone === null) return $.model
			// unlike a click, the popover stays open so the next key keeps moving
			return $.evolve({
				draft: { ...model.draft, options: model.draft.options.map((o, i) => (i === index ? { ...o, tone } : o)) },
			}).run(HtmlCommand.focus(Swatch.at(swatchKey(index, tone)), silent))
			},
		PressedChoiceKey: ($, { index, key, alt }) => {
			const model = $.model
			if (model.saving !== null) return $.model
			const options = model.draft.options
			const option = options[index]
			if (option === undefined) return $.model
			const focus = (at: number) => HtmlCommand.focus(ChoiceInput.at(String(at)), silent)
			// not busy here, so the draft changes and focus follows the choice
			const change = (next: ReadonlyArray<PropertyOption>, at: number) =>
				$.evolve({ draft: { ...model.draft, options: next }, refused: null }).run(focus(at))
			if (key === "Enter") {
				// a list of choices is typed one after another, as a list is
				const next = [
					...options.slice(0, index + 1),
					{ value: "", label: "", tone: optionTones[options.length % optionTones.length]! },
					...options.slice(index + 1),
				]
				return change(next, index + 1)
			}
			if (key === "Backspace" && option.label === "" && options.length > 1) {
				return change(options.filter((_, i) => i !== index), Math.max(0, index - 1))
			}
			if (alt && (key === "ArrowUp" || key === "ArrowDown")) {
				const to = index + (key === "ArrowUp" ? -1 : 1)
				if (to < 0 || to >= options.length) return $.model
				return change(moveIn(options, index, to), to)
			}
			return $.model
			},
	},
	view: (h, model) => {
		const props = h.props
		const { draft } = model
		const busy = model.saving !== null
		const problems = model.tried ? fieldProblems(draft, props) : {}
		const editing = props.field !== null
		const titleId = h.id("title")
		const id = (part: string) => h.id(part)
		const others = props.fields.filter((f) => f.key !== props.field?.key)
		const notes = conversionNotes(draft, props.field)

		const kindEntries: ReadonlyArray<MenuEntry> = kindGroups.flatMap(({ group, label, kinds }, i): ReadonlyArray<MenuEntry> => [
			...(i === 0 ? [] : [{ _tag: "Separator" } as const]),
			{
				_tag: "Radio",
				group,
				label: t(h, label),
				value: kinds.includes(draft.kind) ? draft.kind : null,
				options: kinds.map((kind) => ({ value: kind, label: `${kindGlyph[kind]}   ${kindLabel[kind]}` })),
			},
		])

		const selectOf = (
			attrs: { readonly id: string; readonly "aria-describedby"?: string | undefined; readonly "aria-invalid"?: "true" | undefined },
			value: string,
			options: ReadonlyArray<{ readonly value: string; readonly label: string }>,
			onPick: (value: string) => FieldEditorMessage,
			placeholder?: string,
		) =>
			Select(h, { invalid: attrs["aria-invalid"] === "true" })
				.attrs({ ...attrs, disabled: busy ? "" : undefined })
				.value(value)
				.on("change", ({ value }) => onPick(value))
				.children(
					placeholder !== undefined && h.option.attrs({ value: "", disabled: "" }).children(placeholder),
					...options.map((o) => h.option.key(o.value).attrs({ value: o.value }).children(o.label)),
				)

		const numberFormat = (title: string) =>
			h.div.key("format").attrs(sx(styles.section)).children(
				h.div.attrs(sx(styles.sectionHead)).children(h.p.attrs(sx(styles.sectionTitle)).children(title)),
				FormField(h, { id: id("style"), label: t(h, "fieldEditor.showAs"), group: true }, (field) =>
					SegmentedControl(h, {
						key: "style",
						field,
						size: "sm",
						fullWidth: true,
						value: draft.format.style,
						disabled: busy,
						options: [
							{ value: "number", label: t(h, "fieldEditor.number") },
							{ value: "integer", label: t(h, "fieldEditor.integer") },
							{ value: "percent", label: t(h, "fieldEditor.percent") },
							{ value: "currency", label: t(h, "fieldEditor.currency") },
						],
						onChange: (value) =>
							FieldEditorMessage.PickedNumberStyle({
								style: value === "integer" || value === "percent" || value === "currency" ? value : "number",
							}),
					}),
				),
				h.div.attrs(sx(styles.grid2)).children(
					draft.format.style === "currency" &&
						FormField(h, { id: id("currency"), label: t(h, "fieldEditor.currency") }, (attrs) =>
							selectOf(attrs, draft.format.currency ?? "USD", currencies.map((c) => ({ value: c, label: c })), (currency) =>
								FieldEditorMessage.PickedCurrency({ currency }),
							),
						),
					draft.format.style !== "integer" &&
						FormField(h, { id: id("decimals"), label: t(h, "fieldEditor.decimals") }, (attrs) =>
							selectOf(
								attrs,
								draft.format.decimals === undefined ? "auto" : String(draft.format.decimals),
								[{ value: "auto", label: t(h, "fieldEditor.automatic") }, ...[0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }))],
								(value) => FieldEditorMessage.PickedDecimals({ decimals: value === "auto" ? null : Number(value) }),
							),
						),
				),
				h.div.attrs({ "aria-live": "polite", ...sx(styles.preview) }).children(
					h.span.attrs(sx(styles.previewLabel)).children(t(h, "fieldEditor.preview")),
					h.span.attrs(sx(styles.previewValue)).children(formatPreview(draft.format, localeOf(h, props.locale))),
				),
			)

		const settings = (() => {
			switch (draft.kind) {
				case "select":
				case "multiSelect":
					return h.div.key("choices").attrs(sx(styles.section)).children(
						h.div.attrs(sx(styles.sectionHead)).children(
							h.p.attrs({ id: id("choices-title"), ...sx(styles.sectionTitle) }).children(t(h, "fieldEditor.choices")),
							h.button
								.attrs({ type: "button", disabled: busy ? "" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
								.on("click", FieldEditorMessage.ClickedAddChoice())
								.children(t(h, "fieldEditor.addChoice")),
						),
						h.ol.attrs({ "aria-labelledby": id("choices-title"), ...sx(styles.choices) }).children(
							...draft.options.map((option, index) => {
								const tone = option.tone ?? "gray"
								const swatchesId = id(`tone-${index}`)
								const name = option.label.trim() === "" ? `Choice ${index + 1}` : option.label
								return h.li
									.key(`${index}`)
									.attrs(sx(styles.choice))
									.dropTarget({ accepts: [CHOICE_DRAG], dropEffect: "move" })
									.on("drop", ({ data, y, height }) => {
										const from = Number(data[CHOICE_DRAG])
										return Number.isInteger(from) && from !== index
											? FieldEditorMessage.DroppedChoice({ from, to: index, after: y > height / 2 })
											: undefined
									})
									.children(
									h.span
										.attrs({
											"aria-hidden": "true",
											title: t(h, "fieldEditor.dragToReorder"),
											...sx(styles.handle),
										})
										.draggable({ [CHOICE_DRAG]: String(index) }, { effectAllowed: "move" })
										.children("⠿"),
									PopoverTrigger(h, { target: swatchesId, style: styles.swatchButton })
										.attrs({ "aria-label": t(h, "fieldEditor.colorOfNameValue", { name, value: toneNames[tone] }) })
										.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, toneColor[tone]) })),
									Popover(h, {
										id: swatchesId,
										open: model.toneOpen === index,
										onOpenChange: (open) => FieldEditorMessage.ToggledTonePicker({ index, open }),
										label: t(h, "fieldEditor.colorOfName", { name }),
										children: [
											h.div.attrs({ role: "radiogroup", "aria-label": t(h, "fieldEditor.colorOfName", { name }), ...sx(styles.swatches) }).children(
												...optionTones.map((t) =>
													h.button
														.key(t)
														.attrs({
															type: "button",
															role: "radio",
															"aria-checked": t === tone ? "true" : "false",
															tabindex: t === tone ? "0" : "-1",
															"aria-label": toneNames[t],
															title: toneNames[t],
															...sx(styles.swatch, t === tone && styles.swatchOn),
														})
														.ref(Swatch.at(swatchKey(index, t)))
														.on("click", FieldEditorMessage.PickedChoiceTone({ index, tone: t }))
														.on(
															"keydown",
															({ key }) => (swatchKeys.includes(key) ? FieldEditorMessage.PressedSwatchKey({ index, key }) : undefined),
															{ preventDefault: true },
														)
														.children(
															h.span.attrs({ "aria-hidden": "true", ...sx(styles.swatchDot, toneColor[t]) }),
														),
												),
											),
										],
									}),
									Input(h, { invalid: problems.choices !== undefined && option.label.trim() === "", style: styles.choiceInput })
										.ref(ChoiceInput.at(String(index)))
										.attrs({
											type: "text",
											placeholder: t(h, "fieldEditor.choiceN", { n: index + 1 }),
											"aria-label": t(h, "fieldEditor.choiceN", { n: index + 1 }),
											"aria-keyshortcuts": "Enter Alt+ArrowUp Alt+ArrowDown",
											enterkeyhint: "next",
											readonly: busy ? "" : undefined,
										})
										.value(option.label)
										.on("input", ({ value }) => FieldEditorMessage.UpdatedChoiceLabel({ index, label: value }))
										.on(
											"keydown",
											({ key, alt, composing }) =>
												composing
													? undefined
													: key === "Enter" ||
														  (alt && (key === "ArrowUp" || key === "ArrowDown")) ||
														  (key === "Backspace" && option.label === "" && draft.options.length > 1)
														? FieldEditorMessage.PressedChoiceKey({ index, key, alt })
														: undefined,
											{ preventDefault: true },
										),
									h.button
										.attrs({
											type: "button",
											"aria-label": t(h, "fieldEditor.moveNameUp", { name }),
											"aria-disabled": index === 0 || busy ? "true" : undefined,
											...sx(styles.iconButton),
										})
										.on("click", FieldEditorMessage.ClickedMoveChoiceUp({ index }))
										.children("↑"),
									h.button
										.attrs({
											type: "button",
											"aria-label": t(h, "fieldEditor.moveNameDown", { name }),
											"aria-disabled": index === draft.options.length - 1 || busy ? "true" : undefined,
											...sx(styles.iconButton),
										})
										.on("click", FieldEditorMessage.ClickedMoveChoiceDown({ index }))
										.children("↓"),
									h.button
										.attrs({
											type: "button",
											"aria-label": t(h, "fieldEditor.removeName", { name }),
											"aria-disabled": busy ? "true" : undefined,
											...sx(styles.iconButton),
										})
										.on("click", FieldEditorMessage.ClickedRemoveChoice({ index }))
										.children("×"),
								)
							}),
						),
						problems.choices !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(problems.choices),
						h.p.attrs(sx(styles.hint)).children(t(h, "fieldEditor.enterAddsTheNext")),
						draft.options.some((o) => o.label.trim() !== "") &&
							h.div.attrs({ "aria-label": t(h, "fieldEditor.preview"), ...sx(styles.pills) }).children(
								...draft.options
									.filter((o) => o.label.trim() !== "")
									.map((o, i) => h.span.key(String(i)).children(Pill(h, { ...o, tone: o.tone ?? "gray" }))),
							),
					)
				case "number":
					return numberFormat("Number format")
				case "rating":
					return h.div.key("rating").attrs(sx(styles.section)).children(
						FormField(h, { id: id("max"), label: t(h, "fieldEditor.mostStars") }, (attrs) =>
							selectOf(
								attrs,
								String(ratingMax({ key: "", label: "", kind: "rating", max: draft.max })),
								[3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ value: String(n), label: String(n) })),
								(value) => FieldEditorMessage.PickedRatingMax({ max: Number(value) }),
							),
						),
						h.div.attrs({ "aria-live": "polite", ...sx(styles.preview) }).children(
							h.span.attrs(sx(styles.previewLabel)).children(t(h, "fieldEditor.preview")),
							h.span.attrs({ role: "img", "aria-label": t(h, "fieldEditor.ofMaxStars", { max: draft.max }) }).children(
								h.span.attrs(sx(styles.stars)).children("★".repeat(Math.min(3, draft.max))),
								h.span.attrs(sx(styles.starsOff)).children("★".repeat(Math.max(0, draft.max - 3))),
							),
						),
					)
				case "relation":
					return h.div.key("relation").attrs(sx(styles.section)).children(
						FormField(h, { id: id("target"), label: t(h, "fieldEditor.linksTo"), ...errorOf(problems.target) }, (attrs) =>
							selectOf(
								attrs,
								draft.target,
								(props.targets ?? []).map((t) => ({ value: t.value, label: t.label })),
								(target) => FieldEditorMessage.PickedTarget({ target }),
								"Pick a collection",
							),
						),
						FormField(h, { id: id("multiple"), label: t(h, "fieldEditor.linkMoreThanOne"), layout: "inline-end" }, (field) =>
							Switch(h, {
								checked: draft.multiple,
								disabled: busy,
								field,
								onToggle: (multiple) => FieldEditorMessage.ToggledMultiple({ multiple }),
							}),
						),
					)
				case "rollup": {
					const relations = relationsOf(props)
					const readable = targetFields(props, draft.rollupRelation)
					const read = readable.find((f) => f.key === draft.rollupField)
					return h.div.key("rollup").attrs(sx(styles.section)).children(
						relations.length === 0
							? h.p.attrs(sx(styles.hint)).children(t(h, "fieldEditor.aRollupReadsThrough"))
							: h.div.attrs(sx(styles.grid2)).children(
									FormField(h, { id: id("rollup-relation"), label: t(h, "fieldEditor.relation") }, (attrs) =>
										selectOf(
											attrs,
											draft.rollupRelation,
											relations.map((f) => ({ value: f.key, label: f.label })),
											(relation) => FieldEditorMessage.PickedRollupRelation({ relation }),
											"Pick a relation",
										),
									),
									FormField(h, { id: id("rollup-field"), label: t(h, "fieldEditor.field") }, (attrs) =>
										selectOf(
											attrs,
											draft.rollupField,
											readable.map((f) => ({ value: f.key, label: `${kindGlyph[f.kind]}  ${f.label}` })),
											(field) => FieldEditorMessage.PickedRollupField({ field }),
											draft.rollupRelation === "" ? "Pick a relation first" : "Pick a field",
										),
									),
									FormField(h, { id: id("aggregate"), label: t(h, "fieldEditor.calculate") }, (attrs) =>
										selectOf(
											attrs,
											draft.aggregate,
											RollupAggregate.literals.map((a) => ({ value: a, label: aggregateLabels[a] })),
											(value) =>
												FieldEditorMessage.PickedAggregate({
													aggregate: RollupAggregate.literals.find((a) => a === value) ?? "count",
												}),
										),
									),
								),
						problems.rollup !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(problems.rollup),
						h.p
							.attrs(sx(styles.hint))
							.children(t(h, "fieldEditor.givesTolowercase", { toLowerCase: t(h, resultLabels[rollupResult(draft.aggregate, read)]).toLowerCase() })),
					)
				}
				case "formula":
					return h.div.key("formula").attrs(sx(styles.section)).children(
						FormField(
							h,
							{ id: id("formula"), label: t(h, "fieldEditor.formula"), ...errorOf(problems.formula), description: "Refer to a field with prop(\"Name\")." },
							(attrs) =>
								Textarea(h, { invalid: problems.formula !== undefined, style: styles.code })
									.attrs({ ...attrs, spellcheck: "false", placeholder: t(h, "fieldEditor.propValuePropProbability"), readonly: busy ? "" : undefined })
									.value(draft.formula)
									.on("input", ({ value }) => FieldEditorMessage.UpdatedFormula({ formula: value })),
						),
						others.length > 0 &&
							h.div.attrs({ role: "group", "aria-label": t(h, "fieldEditor.insertAField"), ...sx(styles.refs) }).children(
								...others
									.filter((f) => !isComputedKind(f.kind) || f.key !== props.field?.key)
									.slice(0, 12)
									.map((f) =>
										h.button
											.key(f.key)
											.attrs({ type: "button", title: t(h, "fieldEditor.insertLabel", { label: f.label }), ...sx(styles.ref) })
											.on("click", FieldEditorMessage.ClickedInsertField({ key: f.key }))
											.children(f.label),
									),
							),
						FormField(h, { id: id("result"), label: t(h, "fieldEditor.gives"), group: true }, (field) =>
							SegmentedControl(h, {
								key: "result",
								field,
								size: "sm",
								fullWidth: true,
								value: draft.result,
								disabled: busy,
								options: ResultKind.literals.map((r) => ({ value: r, label: t(h, resultLabels[r]) })),
								onChange: (value) =>
									FieldEditorMessage.PickedResult({ result: ResultKind.literals.find((r) => r === value) ?? "text" }),
							}),
						),
						draft.result === "date" &&
							h.div.attrs(sx(styles.preview)).children(
								h.span.attrs(sx(styles.previewLabel)).children(t(h, "fieldEditor.preview")),
								h.span.attrs(sx(styles.previewValue)).children(formatDate("2026-12-18", localeOf(h, props.locale))),
							),
					)
				default:
					return null
			}
		})()

		const resultFormat =
			(draft.kind === "formula" && draft.result === "number") ||
			(draft.kind === "rollup" &&
				rollupResult(draft.aggregate, targetFields(props, draft.rollupRelation).find((f) => f.key === draft.rollupField)) ===
					"number")

		const title = editing ? `Edit ${props.field?.label ?? "field"}` : "New field"
		const description = editing ? "Changes apply to every view of this collection." : "A field every record in this collection has."
		const body = DialogBody(h, [
					h.div.attrs(sx(styles.body)).children(
						h.div.attrs(sx(styles.row)).children(
							FormField(h, { id: id("name"), label: t(h, "fieldEditor.name"), ...errorOf(problems.name) }, (attrs) =>
								Input(h, { invalid: problems.name !== undefined, style: styles.compact })
									.attrs({
										...attrs,
										type: "text",
										autocomplete: "off",
										placeholder: t(h, "fieldEditor.fieldName"),
										autofocus: "",
										readonly: busy ? "" : undefined,
									})
									.value(draft.name)
									.on("input", ({ value }) => FieldEditorMessage.UpdatedName({ name: value })),
							),
							FormField(h, { id: id("kind"), label: t(h, "fieldEditor.type"), group: true }, () =>
								Menu(h, {
									key: "kind",
									props: {
										label: `${kindGlyph[draft.kind]}   ${kindLabel[draft.kind]}`,
										entries: kindEntries,
										align: "end",
										disabled: busy,
									},
									onEmit: only({
										RequestedPickRadio: ({ value }) => {
											const kind = fieldKinds.find((k) => k === value)
											return kind === undefined ? undefined : FieldEditorMessage.PickedKind({ kind })
										},
									}),
								}),
							),
						),
						FormField(h, { id: id("description"), label: t(h, "fieldEditor.description") }, (attrs) =>
							Input(h, { style: styles.compact })
								.attrs({
									...attrs,
									type: "text",
									placeholder: t(h, "fieldEditor.whatItSFor"),
									readonly: busy ? "" : undefined,
								})
								.value(draft.description)
								.on("input", ({ value }) => FieldEditorMessage.UpdatedDescription({ description: value })),
						),
						settings,
						resultFormat && numberFormat("Result format"),
						h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.warning) }).children(
								notes.length > 0 ? [h.p.attrs(sx(styles.warningTitle)).children(t(h, "fieldEditor.whenYouSave")),
								...notes.map((note, i) => h.p.key(String(i)).attrs(sx(styles.warningText)).children(note))] : null,
							),
						model.refused !== null && h.p.attrs({ role: "alert", ...sx(styles.alert) }).children(model.refused),
					),
				])
		const footer = [
					model.confirmingDelete
						? h.div.attrs(sx(styles.footer)).children(
								h.p
									.attrs({ role: "alert", ...sx(styles.confirm) })
									.children(t(h, "fieldEditor.deleteValueEveryRecord", { value: (props.field?.label ?? t(h, "fieldEditor.thisField")) })),
								h.button
									.attrs({ type: "button", ...sx(...buttonStyle({ size: "md", emphasis: "ghost" })) })
									.on("click", FieldEditorMessage.ClickedKeepField())
									.children(t(h, "fieldEditor.keep")),
								h.button
									.attrs({
										type: "button",
										"aria-disabled": busy ? "true" : undefined,
										...sx(...buttonStyle({ size: "md", tone: "danger" })),
									})
									.on("click", FieldEditorMessage.ClickedConfirmDelete())
									.children(ButtonLabel(h, busy, t(h, "fieldEditor.deleteField"), t(h, "fieldEditor.deleting"))),
							)
						: h.div.attrs(sx(styles.footer)).children(
								editing &&
									allows(props.can, "delete") &&
									h.button
										.attrs({
											type: "button",
											"aria-disabled": busy ? "true" : undefined,
											...sx(...buttonStyle({ size: "md", emphasis: "ghost", tone: "danger" })),
										})
										.on("click", FieldEditorMessage.ClickedDeleteField())
										.children(t(h, "fieldEditor.deleteField")),
								h.span.attrs(sx(styles.spacer)),
								h.button
									.attrs({ type: "button", ...sx(...buttonStyle({ size: "md", emphasis: "ghost" })) })
									.on("click", FieldEditorMessage.ClickedCancel())
									.children(t(h, "fieldEditor.cancel")),
								h.button
									.attrs({
										type: "submit",
										"aria-disabled": busy ? "true" : undefined,
										...sx(...buttonStyle({ size: "md", tone: "primary" })),
									})
									.children(ButtonLabel(h, busy, (editing ? t(h, "fieldEditor.saveField") : t(h, "fieldEditor.createField")), t(h, "fieldEditor.saving"))),
							),
		]
		if (props.inline === true) {
			return h.section.attrs({ "aria-labelledby": titleId, hidden: props.open ? undefined : "", ...sx(styles.inline, !props.open && styles.closed) }).children(
				h.form
					.attrs({ novalidate: "", "aria-busy": busy ? "true" : undefined, ...sx(styles.form) })
					.on("submit", FieldEditorMessage.SubmittedField())
					.children(
						h.header.attrs(sx(styles.inlineHeader)).children(
							h.h2.attrs({ id: titleId, ...sx(styles.inlineTitle) }).children(title),
							h.p.attrs(sx(styles.inlineDescription)).children(description),
						),
						body,
						footer,
					),
			)
		}
		return Dialog(h, {
			open: props.open,
			onOpenChange: () => FieldEditorMessage.DismissedDialog(),
			title,
			description,
			onSubmit: FieldEditorMessage.SubmittedField(),
			children: body,
			footer,
		})
	},
})
