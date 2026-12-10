import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { conditionsFromGroups, conditionsOf, encodeConditions, type MapperRule, type RuleGroups, ruleGroups } from "../domain/Conditions.ts"
import { pendingOf, refusalOf } from "../domain/Outcome.ts"
import { only } from "../Emit.ts"
import { labels } from "../locale/labels.ts"
import { stepPanelLabels } from "../locale/en/stepPanel.ts"
import { localeSource } from "../locale/key.ts"
import {
	choicesOf, configureProblems, joinSegments, type MapperChoice, type MapperField, ruleEdits, ruleWords, segmentsOf, fieldErrors, setupDone, type Stage, stagesOf, StepPanelEvents, StepPanelProps,
	renamedTo, tokenInfo, tokenOf,
} from "../StepPanel.core.ts"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { Chip } from "./Chip.ts"
import { Icon } from "./Icon.ts"
import { Combobox } from "./Picker.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { Sheet } from "./Sheet.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Switch } from "./Switch.ts"
import { CheckboxGroup } from "./CheckboxGroup.ts"
import { SampleEmail } from "./SampleEmail.ts"
import { pullLines, withPull } from "../domain/EmailParser.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf, themeSource } from "./Theme.ts"

export { StepPanelEvents, StepPanelProps } from "../StepPanel.core.ts"

const { t } = labels(stepPanelLabels)

// One step's setup on a phone: the browser's StepPanel (../StepPanel.core.ts) as three stages under a
// segmented control. Setup picks the app, its event and the account; Configure fills the fields, a
// text field taking pills of earlier steps' data from a sheet; Test runs the step and shows what it
// returned. Every change is an event the app answers by sending new props, as in the browser. A
// conditions field is its rules in "and" groups joined by "or", each data from a sheet, a comparison
// and a value, said back in a sentence; the edits are the core's, as in the browser.
//
//   StepPanel(h, { key: step.id, props: setupOf(step), onEmit: only({ RequestedField: ({ field, value }) => Msg.Updated({ field, value }) }) })

const StepPanelMessage = UiSchema.TaggedEnum({
	PressedRename: {},
	UpdatedName: { name: Schema.String },
	CommittedName: {},
	PickedStage: { stage: Schema.String },
	PickedApp: { value: Schema.String },
	PickedEvent: { value: Schema.String },
	PickedAccount: { value: Schema.String },
	PressedConnect: {},
	PressedReconnect: {},
	UpdatedText: { field: Schema.String, segment: Schema.Number, text: Schema.String },
	PressedInsert: { field: Schema.String },
	ClosedData: {},
	PickedData: { token: Schema.String },
	PressedRemovePill: { field: Schema.String, index: Schema.Number },
	PickedChoice: { field: Schema.String, value: Schema.String },
	PressedRuleData: { field: Schema.String, index: Schema.Number },
	PickedOperator: { field: Schema.String, index: Schema.Number, op: Schema.String },
	UpdatedRule: { field: Schema.String, index: Schema.Number, side: Schema.Literals(["left", "right"]), text: Schema.String },
	PressedAddRule: { field: Schema.String, group: Schema.Number },
	PressedAddGroup: { field: Schema.String },
	PressedRemoveRule: { field: Schema.String, index: Schema.Number },
	ToggledField: { field: Schema.String, on: Schema.Boolean },
	PressedRefresh: { field: Schema.String },
	PickedSample: { value: Schema.String },
	PressedTest: {},
	PressedContinue: {},
})

const noGlyph = { _tag: "Text", text: "" } as const
const STAGES: ReadonlyArray<string> = ["setup", "configure", "test"]

const styles = themed((t) => ({
	panel: { gap: t.space.lg },
	title: { ...t.type.cardTitle, color: t.color.fg },
	titleRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	section: { gap: t.space.sm },
	label: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted },
	hint: { ...t.type.meta, color: t.color.muted },
	control: { minHeight: t.density.control, justifyContent: "center", borderWidth: t.stroke.control, borderColor: t.color.controlLine, borderRadius: t.corner.control, backgroundColor: t.color.panel },
	composer: {
		flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.xs, minHeight: t.density.control, paddingHorizontal: t.space.md, paddingVertical: t.space.xs,
		borderWidth: t.stroke.control, borderColor: t.color.controlLine, borderRadius: t.corner.control, backgroundColor: t.color.panel,
	},
	composerLong: { minHeight: t.density.control * 2, alignItems: "flex-start" },
	run: { ...t.type.body, color: t.color.fg, minWidth: 24, paddingVertical: t.space.xs },
	runLast: { flexGrow: 1, minWidth: 80 },
	disabled: { opacity: t.state.disabled },
	rules: { gap: t.space.sm },
	group: { gap: t.space.sm, padding: t.space.md, borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	rule: { gap: t.space.sm },
	ruleEnd: { marginStart: "auto" },
	ruleValue: { ...t.type.body, color: t.color.fg, paddingHorizontal: t.space.md },
	joiner: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted, textTransform: "uppercase" },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	result: { gap: t.space.xs, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	resultRow: { flexDirection: "row", justifyContent: "space-between", gap: t.space.md },
	resultLabel: { ...t.type.meta, color: t.color.muted },
	resultValue: { ...t.type.meta, color: t.color.fg, flexShrink: 1, textAlign: "right" },
	check: { gap: t.space.xxs, paddingVertical: t.space.xs },
	dataStep: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted, paddingTop: t.space.md },
} as const))

const busyOf = (p: StepPanelProps) => pendingOf(p.outcome) !== null
const editableOf = (p: StepPanelProps) => p.readOnly === undefined && !busyOf(p)
const configureDone = (p: StepPanelProps) => {
	const { missing, broken } = configureProblems(p)
	return setupDone(p) && missing.length === 0 && broken.length === 0 && fieldErrors(p).length === 0
}
const testDone = (p: StepPanelProps) => p.test?.status === "succeeded" && p.test.stale !== true
const doneOf = (p: StepPanelProps, stage: Stage) => (stage === "setup" ? setupDone(p) : stage === "configure" ? configureDone(p) : testDone(p))
const openOf = (p: StepPanelProps, stage: Stage) => {
	const stages = stagesOf(p)
	return stages.slice(0, stages.indexOf(stage)).every((s) => doneOf(p, s))
}
/** The stage on show: the one opened while it's open, else Setup until it's done, then Configure. */
const stageOf = (p: StepPanelProps, opened: string | null): Stage => {
	const stage = stagesOf(p).find((s) => s === opened)
	if (stage !== undefined && openOf(p, stage)) return stage
	return setupDone(p) ? "configure" : "setup"
}
const fieldOf = (p: StepPanelProps, id: string) => p.fields?.find((f) => f.id === id)
const optionsOf = (choice: MapperChoice | undefined) =>
	(choice?.options ?? []).filter((o) => o.disabled === undefined).map((o) => ({ value: o.value, label: o.note === undefined ? o.label : `${o.label} · ${o.note}`, glyph: noGlyph }))

/** A conditions field's value with its rule groups changed. */
const rulesWith = (f: MapperField, change: (groups: RuleGroups, f: MapperField) => RuleGroups) =>
	encodeConditions(conditionsFromGroups(change(ruleGroups(conditionsOf(f.value)), f)))
/** A conditions field's changed value, when the field takes rules and the step can change. */
const rulesFor = (p: StepPanelProps, field: string, change: (groups: RuleGroups, f: MapperField) => RuleGroups) => {
	const f = fieldOf(p, field)
	return f === undefined || f.kind !== "conditions" || !editableOf(p) ? undefined : rulesWith(f, change)
}

/** One step's setup on a phone: app, account, fields with data from earlier steps, and its test. */
export const StepPanel = /* @__PURE__ */ Native.component({
	name: "StepPanel",
	props: StepPanelProps,
	// `rule`: the rule whose data the sheet picks, when it picks for one
	model: Schema.Struct({
		stage: Schema.NullOr(Schema.String), picking: Schema.NullOr(Schema.String), rule: Schema.NullOr(Schema.Number), app: Schema.NullOr(Schema.String),
		/** the step's new name while it's being renamed */
		renaming: Schema.NullOr(Schema.String),
	}),
	message: StepPanelMessage,
	events: StepPanelEvents,
	reads: { locale: localeSource, theme: themeSource },
}).make({
	init: () => ({ stage: null, picking: null, rule: null, app: null, renaming: null }),
	update: {
		PressedRename: ($) => (editableOf($.props) && $.props.can.includes("rename") ? $.evolve({ renaming: $.props.title }) : $.model),
		UpdatedName: ($, { name }) => ($.model.renaming === null ? $.model : $.evolve({ renaming: name })),
		CommittedName: ($) => {
			if ($.model.renaming === null) return $.model
			const name = renamedTo($.props.title, $.model.renaming)
			return name === null ? $.evolve({ renaming: null }) : $.evolve({ renaming: null }).emit(StepPanelEvents.RequestedRename({ id: $.props.id, title: name }))
		},
		PickedStage: ($, { stage }) => (STAGES.includes(stage) && openOf($.props, stage as Stage) ? $.evolve({ stage }) : $.model),
		PickedApp: ($, { value }) => {
			if (!editableOf($.props)) return $.model
			// from a catalog the app waits for its event; otherwise the app asks at once
			return $.props.catalog !== undefined ? $.evolve({ app: value }) : $.emit(StepPanelEvents.RequestedApp({ id: $.props.id, app: value }))
		},
		PickedEvent: ($, { value }) => {
			if (!editableOf($.props)) return $.model
			const app = $.model.app ?? $.props.app.value
			return $.props.catalog !== undefined && app !== null
				? $.evolve({ app: null }).emit(StepPanelEvents.RequestedAppEvent({ id: $.props.id, app, event: value }))
				: $.emit(StepPanelEvents.RequestedEvent({ id: $.props.id, event: value }))
		},
		PickedAccount: ($, { value }) => (editableOf($.props) ? $.emit(StepPanelEvents.RequestedAccount({ id: $.props.id, account: value })) : $.model),
		PressedConnect: ($) => (editableOf($.props) && $.props.can.includes("connect") ? $.emit(StepPanelEvents.RequestedConnect({ id: $.props.id })) : $.model),
		PressedReconnect: ($) => {
			const account = $.props.account?.value
			return editableOf($.props) && $.props.can.includes("connect") && account != null ? $.emit(StepPanelEvents.RequestedConnect({ id: $.props.id, account })) : $.model
		},
		UpdatedText: ($, { field, segment, text }) => {
			const f = fieldOf($.props, field)
			if (f === undefined || !editableOf($.props)) return $.model
			const { texts, pills } = segmentsOf(f.value)
			return $.emit(StepPanelEvents.RequestedField({ id: $.props.id, field, value: joinSegments(texts.map((x, i) => (i === segment ? text : x)), pills) }))
		},
		PressedInsert: ($, { field }) => ($.props.data === undefined || !editableOf($.props) ? $.model : $.evolve({ picking: field, rule: null })),
		ClosedData: ($) => $.evolve({ picking: null, rule: null }),
		PickedData: ($, { token }) => {
			const f = $.model.picking === null ? undefined : fieldOf($.props, $.model.picking)
			const rule = $.model.rule
			if (f === undefined) return $.evolve({ picking: null, rule: null })
			// for a rule, the data is what it checks; for text, it goes at the end
			const value = rule === null ? `${f.value}${token}` : rulesWith(f, (groups) => ruleEdits.side(groups, rule, "left", token))
			return $.evolve({ picking: null, rule: null }).emit(StepPanelEvents.RequestedField({ id: $.props.id, field: f.id, value }))
		},
		PressedRuleData: ($, { field, index }) => ($.props.data === undefined || !editableOf($.props) || fieldOf($.props, field)?.kind !== "conditions" ? $.model : $.evolve({ picking: field, rule: index })),
		PickedOperator: ($, { field, index, op }) => {
			const value = rulesFor($.props, field, (groups, f) => ruleEdits.operator(groups, index, op, f.operators ?? []))
			return value === undefined ? $.model : $.emit(StepPanelEvents.RequestedField({ id: $.props.id, field, value }))
		},
		UpdatedRule: ($, { field, index, side, text }) => {
			const value = rulesFor($.props, field, (groups) => ruleEdits.side(groups, index, side, text))
			return value === undefined ? $.model : $.emit(StepPanelEvents.RequestedField({ id: $.props.id, field, value }))
		},
		PressedAddRule: ($, { field, group }) => {
			const value = rulesFor($.props, field, (groups) => ruleEdits.add(groups, group))
			return value === undefined ? $.model : $.emit(StepPanelEvents.RequestedField({ id: $.props.id, field, value }))
		},
		PressedAddGroup: ($, { field }) => {
			const value = rulesFor($.props, field, ruleEdits.group)
			return value === undefined ? $.model : $.emit(StepPanelEvents.RequestedField({ id: $.props.id, field, value }))
		},
		PressedRemoveRule: ($, { field, index }) => {
			const value = rulesFor($.props, field, (groups) => ruleEdits.remove(groups, index))
			return value === undefined ? $.model : $.emit(StepPanelEvents.RequestedField({ id: $.props.id, field, value }))
		},
		PressedRemovePill: ($, { field, index }) => {
			const f = fieldOf($.props, field)
			if (f === undefined || !editableOf($.props)) return $.model
			const { texts, pills } = segmentsOf(f.value)
			// the texts either side of the pill join up
			const joined = [...texts.slice(0, index), (texts[index] ?? "") + (texts[index + 1] ?? ""), ...texts.slice(index + 2)]
			return $.emit(StepPanelEvents.RequestedField({ id: $.props.id, field, value: joinSegments(joined, pills.filter((_, i) => i !== index)) }))
		},
		PickedChoice: ($, { field, value }) => (editableOf($.props) ? $.emit(StepPanelEvents.RequestedField({ id: $.props.id, field, value })) : $.model),
		ToggledField: ($, { field, on }) => (editableOf($.props) ? $.emit(StepPanelEvents.RequestedField({ id: $.props.id, field, value: String(on) })) : $.model),
		PressedRefresh: ($, { field }) => $.emit(StepPanelEvents.RequestedOptions({ id: $.props.id, field })),
		PickedSample: ($, { value }) => (editableOf($.props) ? $.emit(StepPanelEvents.RequestedSample({ id: $.props.id, sample: value })) : $.model),
		PressedTest: ($) => (editableOf($.props) && $.props.can.includes("test") && configureDone($.props) ? $.evolve({ stage: "test" }).emit(StepPanelEvents.RequestedTest({ id: $.props.id })) : $.model),
		PressedContinue: ($) => {
			const stages = stagesOf($.props)
			const stage = stageOf($.props, $.model.stage)
			const next = stages[stages.indexOf(stage) + 1]
			if (!doneOf($.props, stage)) return $.model
			return next === undefined ? $.emit(StepPanelEvents.RequestedContinue({ id: $.props.id })) : $.evolve({ stage: next })
		},
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const stage = stageOf(props, model.stage)
		const editable = editableOf(props)
		const pending = pendingOf(props.outcome)
		const refusal = refusalOf(props.outcome)
		const stages = stagesOf(props)
		const stageWord = (x: Stage) => t(h, x === "setup" ? "stepPanel.setup" : x === "configure" ? "stepPanel.configure" : "stepPanel.test")

		const catalogApps = (props.catalog?.apps ?? []).filter((a) => a.events.some((e) => (props.catalog?.for === "trigger" ? e.kind === "trigger" : e.kind !== "trigger")))
		const appValue = model.app ?? props.app.value
		const catalogApp = catalogApps.find((a) => a.id === appValue)
		const appPicker = props.catalog !== undefined
			? Combobox(h, {
				key: "app",
				props: { name: t(h, "stepPanel.app"), options: catalogApps.filter((a) => a.disabled === undefined).map((a) => ({ value: a.id, label: a.name, glyph: noGlyph })), selected: appValue, empty: { value: "", label: t(h, "stepPanel.choose"), glyph: noGlyph }, disabled: !editable || !props.can.includes("change") },
				onEmit: only({ RequestedChange: ({ value }) => StepPanelMessage.PickedApp({ value }) }),
			})
			: Combobox(h, {
				key: "app",
				props: { name: props.app.label ?? t(h, "stepPanel.app"), options: optionsOf(props.app), selected: props.app.value, empty: { value: "", label: props.app.placeholder ?? t(h, "stepPanel.choose"), glyph: noGlyph }, disabled: !editable || !props.can.includes("change") },
				onEmit: only({ RequestedChange: ({ value }) => StepPanelMessage.PickedApp({ value }) }),
			})
		const eventOptions = props.catalog !== undefined
			? (catalogApp?.events ?? []).filter((e) => e.disabled === undefined && (props.catalog?.for === "trigger" ? e.kind === "trigger" : e.kind !== "trigger")).map((e) => ({ value: e.id, label: e.label, glyph: noGlyph }))
			: optionsOf(props.event)
		const eventSelected = model.app !== null ? null : (props.event?.value ?? null)
		const showEvent = props.catalog !== undefined ? catalogApp !== undefined : props.event !== undefined
		const account = props.account

		const setup = h.view.style(s.panel).children(
			h.view.style(s.section).children(h.text.style(s.label).children(t(h, "stepPanel.app")), h.view.style(s.control).children(appPicker)),
			showEvent && h.view.style(s.section).children(
				h.text.style(s.label).children(props.event?.label ?? t(h, "stepPanel.event")),
				h.view.style(s.control).children(Combobox(h, {
					key: `event-${appValue ?? ""}`,
					props: { name: props.event?.label ?? t(h, "stepPanel.event"), options: eventOptions, selected: eventSelected, empty: { value: "", label: props.event?.placeholder ?? t(h, "stepPanel.choose"), glyph: noGlyph }, disabled: !editable || !props.can.includes("change") },
					onEmit: only({ RequestedChange: ({ value }) => StepPanelMessage.PickedEvent({ value }) }),
				})),
			),
			account !== undefined && model.app === null && h.view.style(s.section).children(
				h.text.style(s.label).children(account.label ?? t(h, "stepPanel.account")),
				account.options.length > 0 && h.view.style(s.control).children(Combobox(h, {
					key: "account",
					props: { name: account.label ?? t(h, "stepPanel.account"), options: optionsOf(account), selected: account.value, empty: { value: "", label: account.placeholder ?? t(h, "stepPanel.choose"), glyph: noGlyph }, disabled: !editable },
					onEmit: only({ RequestedChange: ({ value }) => StepPanelMessage.PickedAccount({ value }) }),
				})),
				account.options.length === 0 && h.text.style(s.hint).children(account.placeholder ?? t(h, "stepPanel.noAccountsYetConnect")),
				account.reconnect !== undefined && Callout(h, { tone: "warning" }, account.reconnect),
				props.can.includes("connect") && h.view.style(s.row).children(
					account.reconnect !== undefined
						? Button(h, { label: pending === "connect" ? t(h, "stepPanel.reconnecting") : t(h, "stepPanel.reconnect"), size: "sm", tone: "accent", busy: pending === "connect", disabled: !editable, onPress: StepPanelMessage.PressedReconnect(), testID: "step-reconnect" })
						: Button(h, { label: pending === "connect" ? t(h, "stepPanel.connecting") : (account.connectLabel ?? t(h, "stepPanel.connectAnAccount")), size: "sm", emphasis: account.options.length === 0 ? "solid" : "soft", busy: pending === "connect", disabled: !editable, onPress: StepPanelMessage.PressedConnect(), testID: "step-connect" }),
				),
			),
		)

		// one bordered field: text runs typed in place, the pills of data between them
		const textEditor = (f: MapperField) => {
			const { texts, pills } = segmentsOf(f.value)
			return h.view.style({ ...s.composer, ...(f.kind === "long" ? s.composerLong : {}), ...(editable ? {} : s.disabled) }).children(
				...texts.flatMap((text, i) => [
					// a text run shows when it has text, or it's the last place to type
					(text !== "" || i === texts.length - 1) && h.input.key(`t${i}`)
						.style({ ...s.run, ...(i === texts.length - 1 ? s.runLast : {}) })
						.value(text)
						.placeholder(i === 0 && pills.length === 0 ? f.placeholder : undefined)
						.prop("placeholderTextColor", theme.color.faint)
						.prop("selectionColor", theme.color.accent)
						.prop("editable", editable)
						.prop("multiline", f.kind === "long")
						.prop("autoCapitalize", "none")
						.prop("accessibilityLabel", pills.length === 0 ? f.label : t(h, "stepPanel.labelTextNOf", { label: f.label, n: i + 1, length: texts.length }))
						.prop("testID", `step-field-${f.id}-${i}`)
						.on("input", ({ value }) => StepPanelMessage.UpdatedText({ field: f.id, segment: i, text: value })),
					i < pills.length && Chip(h, {
						label: tokenInfo(props, pills[i]!)?.field.label ?? t(h, "stepPanel.missingData2"),
						...(editable ? { onRemove: StepPanelMessage.PressedRemovePill({ field: f.id, index: i }) } : {}),
					}).key(`p${i}`),
				]),
			)
		}
		// one rule: the data it checks (from the sheet), a comparison, and the value when it takes one
		const ruleView = (f: MapperField, rule: MapperRule, index: number, alone: boolean) => {
			const operator = (f.operators ?? []).find((o) => o.value === rule.op)
			const data = rule.left === "" ? undefined : (tokenInfo(props, rule.left)?.field.label ?? rule.left)
			const name = t(h, "stepPanel.ruleN", { n: index + 1 })
			return h.view.key(`r${index}`).style(s.rule).prop("testID", `step-rule-${f.id}-${index}`).children(
				h.view.style(s.row).children(
					data === undefined
						? Button(h, { label: t(h, "stepPanel.chooseData"), size: "sm", emphasis: "soft", disabled: !editable, onPress: StepPanelMessage.PressedRuleData({ field: f.id, index }), testID: `step-rule-data-${f.id}-${index}` })
						: Chip(h, { label: data, ...(editable ? { onPress: StepPanelMessage.PressedRuleData({ field: f.id, index }) } : {}), testID: `step-rule-data-${f.id}-${index}` }),
					editable && !alone && h.view.style(s.ruleEnd).children(Button(h, {
						label: t(h, "stepPanel.removeName", { name }), size: "sm", emphasis: "ghost", iconOnly: true, icon: Icon(h, "trash", { size: 16, color: theme.color.muted }),
						onPress: StepPanelMessage.PressedRemoveRule({ field: f.id, index }), testID: `step-rule-remove-${f.id}-${index}`,
					})),
				),
				h.view.style(s.control).children(Combobox(h, {
					key: `op-${index}`,
					props: { name: t(h, "stepPanel.comparisonName", { name }), options: (f.operators ?? []).map((o) => ({ value: o.value, label: o.label, glyph: noGlyph })), selected: rule.op === "" ? null : rule.op, empty: { value: "", label: t(h, "stepPanel.chooseAComparison"), glyph: noGlyph }, disabled: !editable },
					onEmit: only({ RequestedChange: ({ value }) => StepPanelMessage.PickedOperator({ field: f.id, index, op: value }) }),
				})),
				operator?.unary !== true && h.input.key("right").style({ ...s.control, ...s.ruleValue })
					.value(rule.right)
					.placeholder(t(h, "stepPanel.typeAValue"))
					.prop("placeholderTextColor", theme.color.faint)
					.prop("editable", editable)
					.prop("autoCapitalize", "none")
					.prop("accessibilityLabel", `${name}, ${t(h, "stepPanel.typeAValue")}`)
					.prop("testID", `step-rule-value-${f.id}-${index}`)
					.on("input", ({ value }) => StepPanelMessage.UpdatedRule({ field: f.id, index, side: "right", text: value })),
			)
		}
		// "and" groups joined by "or"; a rule's index counts across the groups, as the core's edits do
		const rulesEditor = (f: MapperField) => {
			const groups = ruleGroups(conditionsOf(f.value))
			const count = groups.reduce((n, g) => n + g.length, 0)
			let n = 0
			return h.view.style(s.rules).children(
				...groups.flatMap((group, g) => [
					g > 0 && h.text.key(`or${g}`).style(s.joiner).children(t(h, "stepPanel.or")),
					h.view.key(`g${g}`).style(s.group).prop("role", "group").prop("accessibilityLabel", t(h, "stepPanel.groupGEveryRule", { g: g + 1 })).children(
						...group.flatMap((rule, r) => {
							const index = n++
							return [r > 0 && h.text.key(`and${index}`).style(s.joiner).children(t(h, "stepPanel.and")), ruleView(f, rule, index, count === 1)]
						}),
						editable && h.view.style(s.row).children(Button(h, { label: t(h, "stepPanel.addAnAndRule2"), size: "sm", emphasis: "ghost", onPress: StepPanelMessage.PressedAddRule({ field: f.id, group: g }), testID: `step-rule-add-${f.id}-${g}` })),
					),
				]),
				editable && h.view.style(s.row).children(Button(h, { label: t(h, "stepPanel.addOrGroup"), size: "sm", emphasis: "ghost", onPress: StepPanelMessage.PressedAddGroup({ field: f.id }), testID: `step-rule-group-${f.id}` })),
			)
		}
		const fieldView = (f: MapperField) => {
			const { broken } = configureProblems(props)
			const missingData = broken.some((b) => b.id === f.id)
			return h.view.key(f.id).style(s.section).children(
				// a switch says its own label and hint, and a group of checkboxes its legend
				f.kind !== "boolean" && f.kind !== "choices" && h.text.style(s.label).children(`${f.label}${f.required === true ? t(h, "stepPanel.required") : ""}`),
				f.kind === "text" || f.kind === "long"
					? [
						textEditor(f),
						props.data !== undefined && props.data.length > 0 && editable && f.plain !== true && h.view.style(s.row).children(
							Button(h, { label: t(h, "stepPanel.insertData"), size: "sm", emphasis: "ghost", onPress: StepPanelMessage.PressedInsert({ field: f.id }), testID: `step-insert-${f.id}` }),
						),
					]
					: f.kind === "select"
						? [
							h.view.style(s.control).children(Combobox(h, {
								key: `select-${f.id}`,
								props: { name: f.label, options: (f.options ?? []).filter((o) => o.disabled === undefined).map((o) => ({ value: o.value, label: o.label, glyph: noGlyph })), selected: f.value === "" ? null : f.value, empty: { value: "", label: f.placeholder ?? t(h, "stepPanel.chooseLabel", { label: f.label.toLocaleLowerCase() }), glyph: noGlyph }, disabled: !editable || f.optionsStatus === "loading" },
								onEmit: only({ RequestedChange: ({ value }) => StepPanelMessage.PickedChoice({ field: f.id, value }) }),
							})),
							f.optionsStatus === "loading" && h.text.style(s.hint).children(t(h, "stepPanel.loadingChoices")),
							f.optionsStatus === "error" && h.view.style(s.row).children(
								h.text.style(s.hint).children(t(h, "stepPanel.couldnTLoadThe")),
								Button(h, { label: t(h, "stepPanel.loadAgain"), size: "sm", emphasis: "ghost", onPress: StepPanelMessage.PressedRefresh({ field: f.id }) }),
							),
						]
						: f.kind === "choices"
							? CheckboxGroup(h, {
								key: `choices-${f.id}`, legend: `${f.label}${f.required === true ? t(h, "stepPanel.required") : ""}`,
								...(f.hint === undefined ? {} : { description: f.hint }),
								options: (f.options ?? []).map((o) => ({ value: o.value, label: o.label, ...(o.description === undefined ? {} : { description: o.description }), ...(o.disabled === undefined ? {} : { disabled: true }) })),
								value: choicesOf(f.value), disabled: !editable, testID: `step-choices-${f.id}`,
								onChange: (values) => StepPanelMessage.PickedChoice({ field: f.id, value: values.join(",") }),
							})
						: f.kind === "boolean"
							? Switch(h, { label: f.label, ...(f.hint === undefined ? {} : { description: f.hint }), checked: f.value === "true", disabled: !editable, onToggle: (on) => StepPanelMessage.ToggledField({ field: f.id, on }), testID: `step-switch-${f.id}` })
							: [
								h.text.style(s.hint).children(ruleWords(props, f) === undefined ? t(h, "stepPanel.everyRuleMustHold") : t(h, "stepPanel.passesWhenWords", { words: ruleWords(props, f)! })),
								rulesEditor(f),
							],
				f.hint !== undefined && f.kind !== "boolean" && f.kind !== "choices" && h.text.style(s.hint).children(f.hint),
				missingData && h.text.style({ ...s.hint, color: theme.color.danger }).children(t(h, "stepPanel.thisDataIsNo")),
				f.error !== undefined && h.text.style({ ...s.hint, color: theme.color.danger }).children(f.error),
				f.email !== undefined && SampleEmail(h, {
					key: `sample-${f.id}`,
					props: { ...f.email, marked: pullLines(f.value), disabled: !editable },
					onEmit: only({ RequestedMark: ({ label, value }) => StepPanelMessage.PickedChoice({ field: f.id, value: withPull(f.value, label, value) }) }),
				}),
			)
		}
		const configure = h.view.style(s.panel).children(
			(props.fields ?? []).length === 0 ? h.text.style(s.hint).children(t(h, "stepPanel.thisStepHasNothing")) : null,
			...(props.fields ?? []).map(fieldView),
		)

		const test = props.test
		const testing = test?.status === "running"
		const testView = test === undefined ? null : h.view.style(s.panel).children(
			test.note !== undefined && h.text.style(s.hint).children(test.note),
			h.view.style(s.row).children(
				props.can.includes("test") && Button(h, {
					label: testing ? t(h, "stepPanel.testing") : test.status === undefined ? t(h, "stepPanel.testStep") : t(h, "stepPanel.testAgain"),
					size: "sm", tone: "accent", busy: testing, disabled: !editable || !configureDone(props), onPress: StepPanelMessage.PressedTest(), testID: "step-test",
				}),
				test.stale === true && StatusBadge(h, { tone: "warning", label: t(h, "stepPanel.changedSinceTest") }),
			),
			test.error !== undefined && Callout(h, { tone: "danger" }, test.error),
			test.samples !== undefined && test.samples.options.length > 0 && h.view.style(s.section).children(
				h.text.style(s.label).children(t(h, "stepPanel.chooseTheRecordLater")),
				h.view.style(s.control).children(Combobox(h, {
					key: "sample",
					props: { name: t(h, "stepPanel.sample").trim(), options: test.samples.options.map((o) => ({ value: o.id, label: o.detail === undefined ? o.label : `${o.label} · ${o.detail}`, glyph: noGlyph })), selected: test.samples.value, empty: { value: "", label: t(h, "stepPanel.noSampleYet"), glyph: noGlyph }, disabled: !editable },
					onEmit: only({ RequestedChange: ({ value }) => StepPanelMessage.PickedSample({ value }) }),
				})),
			),
			test.fields !== undefined && test.fields.length > 0 && h.view.style(s.section).children(
				h.text.style(s.hint).children(test.samples === undefined ? t(h, "stepPanel.whatTheTestReturned") : t(h, "stepPanel.theChosenRecordLater")),
				h.view.style(s.result).prop("testID", "step-result").children(...test.fields.map((r, i) =>
					h.view.key(String(i)).style(s.resultRow).children(h.text.style(s.resultLabel).children(r.label), h.text.style(s.resultValue).prop("numberOfLines", 3).children(r.value)))),
			),
			test.checks !== undefined && test.checks.items.length > 0 && h.view.style(s.section).prop("testID", "step-checks").children(
				h.text.style(s.label).prop("role", "heading").children(test.checks.label),
				...test.checks.items.map((c, i) => h.view.key(String(i)).style(s.check).children(
					h.view.style(s.resultRow).children(
						h.text.style({ ...s.resultLabel, color: theme.color.fg, flex: 1 }).children(c.label),
						StatusBadge(h, { tone: c.passed ? "success" : "danger", label: c.passed ? t(h, "stepPanel.checkPasses") : t(h, "stepPanel.checkFails") }),
					),
					c.detail !== undefined && h.text.style(s.hint).children(c.detail),
				)),
			),
		)

		const picking = model.picking === null ? undefined : fieldOf(props, model.picking)
		return h.view.style(s.panel).prop("testID", `step-panel-${props.id}`).children(
			model.renaming === null
				? h.view.key("title").style(s.titleRow).children(
					h.text.style({ ...s.title, flex: 1, minWidth: 0 }).prop("role", "heading").children(props.title),
					props.can.includes("rename") && editableOf(props) && Button(h, { label: t(h, "stepPanel.rename"), size: "sm", emphasis: "ghost", onPress: StepPanelMessage.PressedRename(), testID: "step-rename" }),
				)
				: h.view.key("rename").style({ ...s.titleRow, alignItems: "flex-end" }).children(
					h.view.style({ flex: 1, minWidth: 0 }).children(TextField(h, {
						key: "name", label: t(h, "stepPanel.stepName"), value: model.renaming, returnKey: "done", testID: "step-name",
						onChange: (name) => StepPanelMessage.UpdatedName({ name }), onSubmit: StepPanelMessage.CommittedName(),
					})),
					Button(h, { label: t(h, "stepPanel.saveName"), size: "sm", emphasis: "soft", onPress: StepPanelMessage.CommittedName(), testID: "step-name-done" }),
				),
			props.readOnly !== undefined && Callout(h, { tone: "neutral" }, props.readOnly.text),
			refusal !== null && Callout(h, { tone: "danger" }, refusal),
			SegmentedControl(h, {
				key: "stages",
				label: t(h, "stepPanel.setupStages"),
				value: stage,
				fullWidth: true,
				size: "sm",
				options: stages.map((x) => ({ value: x, label: doneOf(props, x) ? `${stageWord(x)} ✓` : stageWord(x), disabled: !openOf(props, x) })),
				onChange: (value) => StepPanelMessage.PickedStage({ stage: value }),
			}),
			stage === "setup" ? setup : stage === "configure" ? configure : testView,
			editable && doneOf(props, stage) && Button(h, { label: t(h, "stepPanel.continue"), tone: "accent", onPress: StepPanelMessage.PressedContinue(), testID: "step-continue" }),
			Sheet(h, {
				key: "data",
				open: picking !== undefined,
				title: picking === undefined ? t(h, "stepPanel.insertData") : model.rule !== null ? t(h, "stepPanel.chooseData") : t(h, "stepPanel.insertDataIntoLabel", { label: picking.label }),
				onOpenChange: (open) => (open ? undefined : StepPanelMessage.ClosedData()),
				children: h.view.children(
					(props.data ?? []).length === 0 ? h.text.style(s.hint).children(t(h, "stepPanel.noEarlierStepHas")) : null,
					...(props.data ?? []).flatMap((d) => [
						h.text.key(`s-${d.step}`).style(s.dataStep).children(d.label),
						...d.fields.map((f) => Button(h, {
							label: f.sample === undefined ? f.label : `${f.label} · ${f.sample}`,
							size: "sm", emphasis: "ghost",
							onPress: StepPanelMessage.PickedData({ token: tokenOf(d.step, f.path) }),
							testID: `step-data-${d.step}-${f.path}`,
						})),
					]),
				),
			}),
		)
	},
})
