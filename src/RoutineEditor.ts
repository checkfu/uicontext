import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { ShowText } from "./ShowText.ts"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { formatStamp, formatTime, type TimeFormat } from "./domain/Time.ts"
import { Ring } from "./Glyph.ts"
import { Switch } from "./Switch.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { RoutineResult } from "./Routine.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { labels, localeOf, localeSource, timeZoneOf } from "./Locale.ts"
import { routineEditorLabels } from "./locale/en/routineEditor.ts"

const { t } = labels(routineEditorLabels)

// Routine Editor: one routine, open beside the conversation that made it. An Active switch, Test
// run and Delete at the top; its name and the instruction the agent follows; when it runs, as rows
// in plain words ("Every day at 8:00 AM") with Add another; and what its runs did.
//
// Edits are a draft until Save (⌘S or Ctrl+S), which asks the app with `RequestedSave`; Discard
// puts the saved routine back. The switch, Test run and Delete ask at once. The app answers through
// `outcome`, whose request is "save", "active", "test" or "delete": pending while it works, refused
// with the reason, which shows under the form. The routine's fields are the app's: pass the saved
// values back once a save lands, and the draft is done.

export const RoutineEditorProps = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** what the agent does when it runs, in its own words */
	instruction: Schema.String,
	/** when it runs, each in plain words: "Every day at 8:00 AM", "Weekdays at 6:00 PM" */
	schedules: Schema.Array(Schema.String),
	active: Schema.Boolean,
	/** its runs, newest first */
	runs: Schema.Array(RoutineResult),
	/** the clock its runs are read in */
	now: Schema.String,
	timeZone: Schema.String,
	locale: Schema.optional(Schema.String),
	/** what this person may do; anything absent is hidden */
	can: Schema.Array(Schema.Literals(["edit", "toggle", "test", "delete"])),
	/** the app's answer to the last request: "save", "active", "test" or "delete" */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	agentId: Schema.optional(Schema.String),
})
export type RoutineEditorProps = typeof RoutineEditorProps.Type

const Draft = /* @__PURE__ */ Schema.Struct({ name: Schema.String, instruction: Schema.String, schedules: Schema.Array(Schema.String) })
type Draft = typeof Draft.Type

const RoutineEditorModel = /* @__PURE__ */ Schema.Struct({
	/** what the person changed, until it's saved or discarded */
	draft: Schema.NullOr(Draft),
	confirmingDelete: Schema.Boolean,
})
type RoutineEditorModel = typeof RoutineEditorModel.Type

export const RoutineEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedName: { value: Schema.String },
	UpdatedInstruction: { value: Schema.String },
	UpdatedSchedule: { index: Schema.Number, value: Schema.String },
	ClickedAddSchedule: {},
	ClickedRemoveSchedule: { index: Schema.Number },
	ClickedSave: {},
	PressedSaveShortcut: {},
	ClickedDiscard: {},
	ToggledActive: { active: Schema.Boolean },
	ClickedTestRun: {},
	ClickedDelete: {},
	ClickedCancelDelete: {},
	ConfirmedDelete: {},
	/** an agent's edit: any of the fields, saved at once */
	RequestedChange: { name: Schema.optional(Schema.String), instruction: Schema.optional(Schema.String), schedules: Schema.optional(Schema.Array(Schema.String)) },
})

export const RoutineEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedSave: { id: Schema.String, name: Schema.String, instruction: Schema.String, schedules: Schema.Array(Schema.String) },
	RequestedActive: { id: Schema.String, active: Schema.Boolean },
	RequestedTestRun: { id: Schema.String },
	RequestedDelete: { id: Schema.String },
})

const saved = (props: RoutineEditorProps): Draft => ({ name: props.name, instruction: props.instruction, schedules: props.schedules })
const shown = (model: RoutineEditorModel, props: RoutineEditorProps): Draft => model.draft ?? saved(props)
const same = (a: Draft, b: Draft) =>
	a.name === b.name && a.instruction === b.instruction && a.schedules.length === b.schedules.length && a.schedules.every((s, i) => s === b.schedules[i])
/** what Save sends: trimmed, without blank schedule rows */
const tidy = (draft: Draft): Draft => ({ name: draft.name.trim(), instruction: draft.instruction.trim(), schedules: draft.schedules.map((s) => s.trim()).filter((s) => s !== "") })
const dirty = (model: RoutineEditorModel, props: RoutineEditorProps) => model.draft !== null && !same(tidy(model.draft), saved(props))
const problem = (draft: Draft) =>
	draft.name.trim() === "" ? "Give it a name." : draft.instruction.trim() === "" ? "Say what it should do." : null

/** "8:00 AM" today, "Yesterday, 8:00 AM" and "Tuesday, 8:00 AM" before. */
const runWhen = (at: string, now: string, format: TimeFormat) => {
	const stamp = formatStamp(at, now, format)
	const time = formatTime(at, format, { timeStyle: "short" })
	return stamp === time ? time : `${stamp}, ${time}`
}

const ScheduleInput = /* @__PURE__ */ Html.ref("RoutineEditor.schedule", "input")
const silent = () => Component.noop

const RoutineEditorAgent = Agent.contract({
	component: "RoutineEditor",
	message: RoutineEditorMessage,
	id: (props: RoutineEditorProps) => props.agentId ?? `routine-editor:${props.id}`,
	label: (_model: RoutineEditorModel, props: RoutineEditorProps) => `Routine: ${props.name}`,
	snapshot: {
		schema: Schema.Struct({ name: Schema.String, instruction: Schema.String, schedules: Schema.Array(Schema.String), active: Schema.Boolean, unsaved: Schema.Boolean }),
		from: (model, props) => ({ ...shown(model, props), active: props.active, unsaved: dirty(model, props) }),
	},
	actions: {
		RequestedChange: { description: "Change the routine's name, instruction or schedules (plain words, such as 'Every weekday at 9:00 AM') and save", consequential: true },
		ToggledActive: { description: "Turn the routine on or off", consequential: true },
		ClickedTestRun: { description: "Run the routine once now" },
	},
})

const styles = stylex.create({
	root: { containerType: "inline-size", display: "flex", flexDirection: "column", gap: space.xl, minWidth: 0 },
	top: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	grow: { flexGrow: 1 },
	field: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	label: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	input: { width: "100%" },
	instruction: {
		boxSizing: "border-box", width: "100%", minHeight: 120, height: "auto", paddingBlock: space.md, lineHeight: leading.body,
		resize: "vertical", fieldSizing: "content", maxHeight: 360,
	},
	schedules: { display: "flex", flexDirection: "column", margin: 0, padding: space.xs, listStyle: "none",
		borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	schedule: { display: "flex", alignItems: "center", gap: space.sm, minHeight: 40, paddingInlineStart: space.md, paddingInlineEnd: space.xxs,
		borderRadius: corner.control, color: color.muted, backgroundColor: { default: "transparent", ":focus-within": color.hover } },
	scheduleInput: { flexGrow: 1, minWidth: 0, height: density.control },
	iconButton: {
		display: "grid", placeItems: "center", flexShrink: 0,
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control }, height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0, borderWidth: 0, borderRadius: `calc(${corner.control} - 2px)`, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	add: {
		display: "flex", alignItems: "center", gap: space.sm, minHeight: `calc(${density.control} + 4px)`, paddingInline: space.md, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit", fontSize: font.sm, cursor: "pointer", textAlign: "start",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		transform: { default: "none", ":active": `scale(calc((1 + ${motion.press}) / 2))` },
	},
	save: { position: "sticky", bottom: 0, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: space.sm,
		paddingBlock: space.md, backgroundColor: color.panel, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	error: { margin: 0, marginInlineEnd: "auto", color: color.danger, fontSize: font.sm },
	runs: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	run: { display: "flex", alignItems: "center", gap: space.md, minHeight: 28, color: color.fg, fontSize: font.sm },
	runWhen: { fontVariantNumeric: "tabular-nums" },
	runWhy: { minWidth: 0, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	none: { margin: 0, color: color.faint, fontSize: font.sm },
})

const Icon = <M>(h: Html.H<M>, d: string) =>
	h.svg.attrs({ width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round",
		"stroke-linejoin": "round", "aria-hidden": "true" }).children(h.path.attr("d", d))

const clock = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4l3 2"

const runRing = {
	succeeded: { _tag: "Ring", color: color.success, progress: 1, mark: "check", label: "routineEditor.statusDone" },
	failed: { _tag: "Ring", color: color.danger, progress: 1, mark: "cross", label: "routineEditor.statusFailed" },
	running: { _tag: "Ring", color: color.info, progress: 0.5, label: "routineEditor.statusRunning" },
	waiting: { _tag: "Ring", color: color.warning, progress: 0, label: "routineEditor.statusWaitingOnYou" },
	queued: { _tag: "Ring", color: color.faint, progress: 0, label: "routineEditor.statusQueued" },
	stopped: { _tag: "Ring", color: color.faint, progress: 1, label: "routineEditor.statusStopped" },
	skipped: { _tag: "Ring", color: color.faint, progress: 0, dashed: true, label: "routineEditor.statusSkipped" },
	refused: { _tag: "Ring", color: color.warning, progress: 1, mark: "cross", label: "routineEditor.statusRefused" },
} as const

/** Save, when there's a change that can be saved and no request in flight. */
const save = <S>($: { readonly model: RoutineEditorModel; readonly props: RoutineEditorProps }, draft: Draft, emit: (clean: Draft) => S): S | undefined => {
	const clean = tidy(draft)
	if (problem(clean) !== null || same(clean, saved($.props)) || pendingOf($.props.outcome) !== null) return undefined
	return emit(clean)
}

export const RoutineEditor = /* @__PURE__ */ Html.component({
	name: "RoutineEditor",
	props: RoutineEditorProps,
	model: RoutineEditorModel,
	message: RoutineEditorMessage,
	events: RoutineEditorEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, confirmingDelete: false }),
}).make({
	init: () => ({ draft: null, confirmingDelete: false }),
	subscriptions: ($) => [RoutineEditorAgent($)],
	update: {
		UpdatedName: ($, { value }) => $.evolve({ draft: { ...shown($.model, $.props), name: value } }),
		UpdatedInstruction: ($, { value }) => $.evolve({ draft: { ...shown($.model, $.props), instruction: value } }),
		UpdatedSchedule: ($, { index, value }) => {
			const draft = shown($.model, $.props)
			return $.evolve({ draft: { ...draft, schedules: draft.schedules.map((s, i) => (i === index ? value : s)) } })
		},
		ClickedAddSchedule: ($) => {
			const draft = shown($.model, $.props)
			const index = draft.schedules.length
			return $.evolve({ draft: { ...draft, schedules: [...draft.schedules, ""] } }).run(HtmlCommand.focus(ScheduleInput.at(String(index)), silent))
		},
		ClickedRemoveSchedule: ($, { index }) => {
			const draft = shown($.model, $.props)
			return $.evolve({ draft: { ...draft, schedules: draft.schedules.filter((_, i) => i !== index) } })
		},
		ClickedSave: ($) =>
			save($, shown($.model, $.props), (clean) => $.evolve({ draft: clean }).emit(RoutineEditorEvents.RequestedSave({ id: $.props.id, ...clean }))) ?? $.model,
		PressedSaveShortcut: ($) =>
			save($, shown($.model, $.props), (clean) => $.evolve({ draft: clean }).emit(RoutineEditorEvents.RequestedSave({ id: $.props.id, ...clean }))) ?? $.model,
		RequestedChange: ($, { name, instruction, schedules }) => {
			const draft = shown($.model, $.props)
			const next = { name: name ?? draft.name, instruction: instruction ?? draft.instruction, schedules: schedules ?? draft.schedules }
			return save($, next, (clean) => $.evolve({ draft: clean }).emit(RoutineEditorEvents.RequestedSave({ id: $.props.id, ...clean }))) ?? $.model
		},
		ClickedDiscard: ($) => $.evolve({ draft: null }),
		ToggledActive: ($, { active }) => $.emit(RoutineEditorEvents.RequestedActive({ id: $.props.id, active })),
		ClickedTestRun: ($) => $.emit(RoutineEditorEvents.RequestedTestRun({ id: $.props.id })),
		ClickedDelete: ($) => $.evolve({ confirmingDelete: true }),
		ClickedCancelDelete: ($) => $.evolve({ confirmingDelete: false }),
		ConfirmedDelete: ($) => $.evolve({ confirmingDelete: false }).emit(RoutineEditorEvents.RequestedDelete({ id: $.props.id })),
	},
	view: (h, model) => {
		const props = h.props
		const draft = shown(model, props)
		const can = (action: "edit" | "toggle" | "test" | "delete") => props.can.includes(action)
		const editable = can("edit")
		const busy = pendingOf(props.outcome)
		const refusal = refusalOf(props.outcome)
		const changed = dirty(model, props)
		const invalid = changed ? problem(tidy(draft)) : null
		const format = { timeZone: timeZoneOf(h, props.timeZone), locale: localeOf(h, props.locale) }
		const id = (part: string) => `routine-${props.id}-${part}`
		return h.div.attrs(sx(styles.root)).on("keydown", ({ key, meta, ctrl }) =>
			(meta || ctrl) && key.toLowerCase() === "s" ? RoutineEditorMessage.PressedSaveShortcut() : undefined, { preventDefault: true }).children(
			h.div.attrs(sx(styles.top)).children(
				can("toggle") && Switch(h, {
					key: "active",
					checked: props.active,
					label: t(h, "routineEditor.active"),
					disabled: busy === "active",
					onToggle: (active) => RoutineEditorMessage.ToggledActive({ active }),
				}),
				h.span.attrs(sx(styles.grow)),
				can("delete") && Button(h, { size: "sm", emphasis: "ghost" }).disabled(busy !== null).on("click", RoutineEditorMessage.ClickedDelete()).children(t(h, "routineEditor.delete")),
				can("test") && Button(h, { size: "sm", tone: "primary" }).disabled(busy !== null || changed)
					.attrs({ title: changed ? t(h, "routineEditor.saveFirst") : undefined })
					.on("click", RoutineEditorMessage.ClickedTestRun()).children(ButtonLabel(h, busy === "test", t(h, "routineEditor.testRun"), t(h, "routineEditor.running"))),
			),
			h.div.attrs(sx(styles.field)).children(
				h.label.attrs({ for: id("name"), ...sx(styles.label) }).children(t(h, "routineEditor.name")),
				h.input.attrs({ id: id("name"), type: "text", readonly: editable ? undefined : "", autocomplete: "off", ...sx(field.input, styles.input) })
					.value(draft.name).on("input", ({ value }) => RoutineEditorMessage.UpdatedName({ value })),
			),
			h.div.attrs(sx(styles.field)).children(
				h.label.attrs({ for: id("instruction"), ...sx(styles.label) }).children(t(h, "routineEditor.instruction")),
				h.textarea.attrs({ id: id("instruction"), readonly: editable ? undefined : "", rows: "5", ...sx(field.input, styles.instruction) })
					.value(draft.instruction).onMount(ShowText({ value: draft.instruction })).on("input", ({ value }) => RoutineEditorMessage.UpdatedInstruction({ value })),
			),
			h.div.attrs({ role: "group", "aria-labelledby": id("when"), ...sx(styles.field) }).children(
				h.p.attrs({ id: id("when"), ...sx(styles.label) }).children(t(h, "routineEditor.whenToRun")),
				h.ul.attrs(sx(styles.schedules)).children(
					draft.schedules.map((schedule, index) =>
						h.li.key(`s${index}`).attrs(sx(styles.schedule)).children(
							Icon(h, clock),
							h.input.ref(ScheduleInput.at(String(index))).attrs({
								type: "text", readonly: editable ? undefined : "", placeholder: t(h, "routineEditor.everyWeekdayAtAm"), autocomplete: "off",
								"aria-label": t(h, "routineEditor.scheduleN", { n: index + 1 }), ...sx(field.bare, styles.scheduleInput),
							}).value(schedule).on("input", ({ value }) => RoutineEditorMessage.UpdatedSchedule({ index, value })),
							editable && draft.schedules.length > 1 && h.button.attrs({ type: "button", "aria-label": t(h, "routineEditor.removeSchedule", { schedule: (schedule || t(h, "routineEditor.emptySchedule")) }), title: t(h, "routineEditor.remove"), ...sx(styles.iconButton) })
								.on("click", RoutineEditorMessage.ClickedRemoveSchedule({ index })).children(Icon(h, "M7 7l10 10M17 7 7 17")),
						)
					),
					editable && h.li.key("add").children(
						h.button.attrs({ type: "button", ...sx(styles.add) }).on("click", RoutineEditorMessage.ClickedAddSchedule()).children(Icon(h, "M12 5v14M5 12h14"), t(h, "routineEditor.addAnother")),
					),
				),
			),
			h.div.attrs(sx(styles.field)).children(
				h.h3.attrs(sx(styles.label)).children(t(h, "routineEditor.runHistory")),
				props.runs.length === 0
					? h.p.attrs(sx(styles.none)).children(t(h, "routineEditor.noRunsYet"))
					: h.ul.attrs({ "aria-label": t(h, "routineEditor.runHistory"), ...sx(styles.runs) }).children(props.runs.map((run) =>
						h.li.key(run.id).attrs(sx(styles.run)).children(
							Ring(h, { ...runRing[run.status], label: t(h, runRing[run.status].label) }),
							h.time.attrs({ datetime: run.at, ...sx(styles.runWhen) }).children(runWhen(run.at, props.now, format)),
							run.reason !== undefined && h.span.attrs(sx(styles.runWhy)).children(run.reason),
						)
					)),
			),
			(changed || refusal !== null) && h.div.attrs(sx(styles.save)).children(
				(invalid ?? refusal) !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(invalid ?? refusal),
				changed && Button(h, { size: "sm", emphasis: "ghost" }).disabled(busy === "save").on("click", RoutineEditorMessage.ClickedDiscard()).children(t(h, "routineEditor.discard")),
				changed && Button(h, { size: "sm", tone: "primary" }).disabled(busy === "save" || invalid !== null).on("click", RoutineEditorMessage.ClickedSave()).children(ButtonLabel(h, busy === "save", t(h, "routineEditor.save"), t(h, "routineEditor.saving"))),
			),
			ConfirmDialog(h, {
				key: `delete-${props.id}`,
				open: model.confirmingDelete,
				title: t(h, "routineEditor.deleteName", { name: props.name }),
				description: "It stops running. Its run history goes with it.",
				confirmLabel: t(h, "routineEditor.deleteRoutine"),
				onCancel: RoutineEditorMessage.ClickedCancelDelete(),
				onConfirm: RoutineEditorMessage.ConfirmedDelete(),
			}),
		)
	},
})
