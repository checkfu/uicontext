import { Component, UiSchema, type View } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { field as fieldStyles } from "../Controls.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, shadow, space } from "../tokens.stylex.ts"
import { AgentOption } from "./AgentEditor.ts"
import { Notice, NoticeView, StatusBadge } from "./Status.ts"

// K-MAPPER: one step's setup. Choose the app, the event and the account (native selects; an option
// that can't be chosen stays visible, disabled, and says why), then fill its fields, mapping data from
// earlier steps: "Insert data" puts `{{step.path}}` at the caret, and the field lists what each token
// is, with its sample value. Then test the step, with a note on what a test does and costs.
//
// The app owns the setup. Selects and switches ask at once; a text field asks when the person leaves
// it (`change`), so typing doesn't send a command per key.

export const MapperChoice = Schema.Struct({
	label: Schema.optional(Schema.String),
	value: Schema.NullOr(Schema.String),
	options: Schema.Array(AgentOption),
	placeholder: Schema.optional(Schema.String),
})
export type MapperChoice = typeof MapperChoice.Type

export const MapperField = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	kind: Schema.Literals(["text", "long", "select", "boolean"]),
	value: Schema.String,
	required: Schema.optional(Schema.Boolean),
	hint: Schema.optional(Schema.String),
	placeholder: Schema.optional(Schema.String),
	/** a select field's choices */
	options: Schema.optional(Schema.Array(AgentOption)),
	/** the app's reading of the value: "Not a valid email" */
	error: Schema.optional(Schema.String),
})
export type MapperField = typeof MapperField.Type

/** Data from earlier steps that a field can use. */
export const MapperData = Schema.Struct({
	step: Schema.String,
	/** "1. New form response" */
	label: Schema.String,
	fields: Schema.Array(Schema.Struct({ path: Schema.String, label: Schema.String, sample: Schema.optional(Schema.String) })),
})
export type MapperData = typeof MapperData.Type

export const MapperTest = Schema.Struct({
	state: Schema.Literals(["untested", "testing", "passed", "failed"]),
	/** what a test does: "Testing creates a real contact and uses 1 task." */
	note: Schema.optional(Schema.String),
	/** the result, already formatted (often JSON) */
	output: Schema.optional(Schema.String),
	error: Schema.optional(Schema.String),
})
export type MapperTest = typeof MapperTest.Type

export const StepConfiguratorProps = Schema.Struct({
	id: Schema.String,
	/** "2. Create contact" */
	title: Schema.String,
	app: MapperChoice,
	/** shown once there's an app */
	event: Schema.optional(MapperChoice),
	/** shown once there's an event that needs one */
	account: Schema.optional(Schema.Struct({ ...MapperChoice.fields, connectLabel: Schema.optional(Schema.String) })),
	fields: Schema.optional(Schema.Array(MapperField)),
	data: Schema.optional(Schema.Array(MapperData)),
	test: Schema.optional(MapperTest),
	can: Schema.Array(Schema.Literals(["test", "connect"])),
	readOnly: Schema.optional(Notice),
	/** what's in flight: "app", "event", "account", "field", "test", "connect" */
	pending: Schema.optional(Schema.NullOr(Schema.String)),
	refusal: Schema.optional(Schema.NullOr(Notice)),
	agentId: Schema.optional(Schema.String),
})
export type StepConfiguratorProps = typeof StepConfiguratorProps.Type

const StepConfiguratorModel = Schema.Struct({
	/** text the person typed, by field id, until it's committed and the value comes back */
	drafts: Schema.Record(Schema.String, Schema.String),
	/** fields whose draft went out on `change` */
	sent: Schema.Array(Schema.String),
	carets: Schema.Record(Schema.String, Schema.Number),
})
type StepConfiguratorModel = typeof StepConfiguratorModel.Type

const StepConfiguratorMessage = UiSchema.TaggedEnum({
	ChoseApp: { value: Schema.String },
	ChoseEvent: { value: Schema.String },
	ChoseAccount: { value: Schema.String },
	ClickedConnect: {},
	UpdatedField: { field: Schema.String, text: Schema.String, caret: Schema.optional(Schema.NullOr(Schema.Number)) },
	MovedCaret: { field: Schema.String, caret: Schema.NullOr(Schema.Number) },
	CommittedField: { field: Schema.String },
	/** set and commit a field at once: a select, a switch, or an agent filling it in */
	SetField: { field: Schema.String, value: Schema.String },
	InsertedData: { field: Schema.String, token: Schema.String },
	ClickedTest: {},
	CompletedFocus: {},
})

export const StepConfiguratorEvents = UiSchema.TaggedEnum({
	RequestedApp: { id: Schema.String, app: Schema.String },
	RequestedEvent: { id: Schema.String, event: Schema.String },
	RequestedAccount: { id: Schema.String, account: Schema.String },
	/** start connecting a new account (the app runs the sign-in) */
	RequestedConnect: { id: Schema.String },
	RequestedField: { id: Schema.String, field: Schema.String, value: Schema.String },
	RequestedTest: { id: Schema.String },
})

const FieldRef = Html.ref("StepConfigurator.field", "textarea")
const silent = () => Component.noop

const TOKEN = /\{\{([^{}]+)\}\}/gu
const tokenOf = (step: string, path: string) => `{{${step}.${path}}}`

const editable = (p: StepConfiguratorProps) => p.readOnly === undefined
const idle = (p: StepConfiguratorProps) => (p.pending ?? null) === null
const fieldOf = (p: StepConfiguratorProps, id: string) => p.fields?.find((f) => f.id === id)
const live = (m: StepConfiguratorModel, p: StepConfiguratorProps, id: string) => {
	const draft = m.drafts[id]
	const f = fieldOf(p, id)
	return (
		draft !== undefined &&
		f !== undefined &&
		draft !== f.value &&
		(!m.sent.includes(id) || p.pending === "field" || (p.refusal ?? null) !== null)
	)
}
const shownValue = (m: StepConfiguratorModel, p: StepConfiguratorProps, f: MapperField) =>
	live(m, p, f.id) ? (m.drafts[f.id] ?? "") : f.value
const chosen = (c: MapperChoice | undefined, value: string) => {
	const option = c?.options.find((o) => o.value === value)
	return option === undefined ? `${value} isn't offered.` : option.disabled
}
const tokens = (p: StepConfiguratorProps) =>
	(p.data ?? []).flatMap((d) => d.fields.map((f) => ({ token: tokenOf(d.step, f.path), step: d, field: f })))
const missing = (m: StepConfiguratorModel, p: StepConfiguratorProps) =>
	(p.fields ?? []).filter((f) => f.required === true && shownValue(m, p, f).trim() === "")
const setupDone = (p: StepConfiguratorProps) =>
	p.app.value !== null &&
	(p.event === undefined || (p.event.value ?? "") !== "") &&
	(p.account === undefined || p.account.value !== null)
const canTest = (m: StepConfiguratorModel, p: StepConfiguratorProps) =>
	p.can.includes("test") && editable(p) && idle(p) && setupDone(p) && missing(m, p).length === 0

const withoutKey = (record: Readonly<Record<string, string>>, key: string) =>
	Object.fromEntries(Object.entries(record).filter(([k]) => k !== key))

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text)

/** Agents choose the app, event and account, set fields (tokens included), and run a test. */
const StepConfiguratorAgent = Agent.contract({
	component: "StepConfigurator",
	message: StepConfiguratorMessage,
	id: (props: StepConfiguratorProps) => props.agentId ?? `step:${props.id}`,
	label: (_model: StepConfiguratorModel, props: StepConfiguratorProps) => `Step setup: ${props.title}`,
	snapshot: {
		schema: Schema.Struct({
			app: Schema.NullOr(Schema.String),
			event: Schema.NullOr(Schema.String),
			account: Schema.NullOr(Schema.String),
			fields: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					label: Schema.String,
					value: Schema.String,
					required: Schema.Boolean,
					error: Schema.NullOr(Schema.String),
				}),
			),
			test: Schema.NullOr(Schema.Struct({ state: Schema.String, result: Schema.NullOr(Schema.String) })),
			readOnly: Schema.NullOr(Schema.String),
			pending: Schema.NullOr(Schema.String),
			refusal: Schema.NullOr(Schema.String),
		}),
		from: (m: StepConfiguratorModel, p: StepConfiguratorProps) => ({
			app: p.app.value,
			event: p.event?.value ?? null,
			account: p.account?.value ?? null,
			fields: (p.fields ?? []).map((f) => ({
				id: f.id,
				label: f.label,
				value: clip(shownValue(m, p, f), 160),
				required: f.required === true,
				error: f.error ?? null,
			})),
			test:
				p.test === undefined
					? null
					: { state: p.test.state, result: p.test.error ?? (p.test.output === undefined ? null : clip(p.test.output, 300)) },
			readOnly: p.readOnly?.text ?? null,
			pending: p.pending ?? null,
			refusal: p.refusal?.text ?? null,
		}),
	},
	choices: (_m: StepConfiguratorModel, p: StepConfiguratorProps) => [
		...p.app.options.flatMap((o) => (o.disabled === undefined ? [{ value: `app:${o.value}`, label: `App: ${o.label}` }] : [])),
		...(p.event?.options ?? []).flatMap((o) =>
			o.disabled === undefined ? [{ value: `event:${o.value}`, label: `Event: ${o.label}` }] : [],
		),
		...(p.account?.options ?? []).flatMap((o) =>
			o.disabled === undefined ? [{ value: `account:${o.value}`, label: `Account: ${o.label}` }] : [],
		),
		...tokens(p).map((t) => ({ value: t.token, label: `Data: ${t.step.label} › ${t.field.label}` })),
	],
	actions: {
		ChoseApp: {
			description: "Choose the app by value (see page_query)",
			enabled: (_m, p) => editable(p) && idle(p),
			check: (_m, p, message: { readonly value: string }) => chosen(p.app, message.value),
		},
		ChoseEvent: {
			description: "Choose the event by value",
			enabled: (_m, p) => editable(p) && idle(p) && p.event !== undefined,
			check: (_m, p, message: { readonly value: string }) => chosen(p.event, message.value),
		},
		ChoseAccount: {
			description: "Choose the account by value",
			enabled: (_m, p) => editable(p) && idle(p) && p.account !== undefined,
			check: (_m, p, message: { readonly value: string }) => chosen(p.account, message.value),
		},
		ClickedConnect: {
			description: "Start connecting a new account (a person signs in)",
			enabled: (_m, p) => editable(p) && idle(p) && p.account !== undefined && p.can.includes("connect"),
		},
		SetField: {
			description: "Set a field by id. Map data with {{step.path}} tokens from page_query.",
			enabled: (_m, p) => editable(p) && (p.fields ?? []).length > 0,
			check: (_m, p, message: { readonly field: string; readonly value: string }) => {
				const f = fieldOf(p, message.field)
				if (f === undefined) return `${message.field} isn't a field here.`
				if (f.kind === "select") return chosen({ value: null, options: f.options ?? [] }, message.value)
				if (f.kind === "boolean" && message.value !== "true" && message.value !== "false") return "Use true or false."
				return undefined
			},
		},
		ClickedTest: { description: "Test the step with the data it maps", enabled: (m, p) => canTest(m, p) },
	},
})

const styles = stylex.create({
	wrap: { display: "flex", flexDirection: "column", gap: space.lg, maxWidth: 560, color: color.fg, fontSize: font.base },
	h: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em" },
	group: {
		display: "flex",
		flexDirection: "column",
		gap: space.lg,
		minWidth: 0,
		margin: 0,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: shadow.sm,
	},
	legend: {
		float: "left",
		width: "100%",
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		padding: 0,
		fontSize: font.sm,
		fontWeight: 600,
		color: color.fg,
	},
	step: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 18,
		height: 18,
		borderRadius: radius.full,
		backgroundColor: color.selected,
		fontSize: font.xs,
		fontWeight: 500,
		color: color.muted,
		fontVariantNumeric: "tabular-nums",
	},
	stepDone: { backgroundColor: color.fg, color: color.accentFg },
	labelRow: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
	labelText: { fontSize: font.sm, fontWeight: 500, color: color.fg },
	required: { color: color.danger, marginInlineStart: space.xxs },
	long: { height: "auto", minHeight: 72, paddingBlock: space.sm, lineHeight: 1.5, resize: "vertical", fieldSizing: "content" },
	// a one-line field that grows when a mapped value wraps
	single: { height: "auto", minHeight: 32, paddingBlock: space.sm, lineHeight: 1.4, resize: "none", fieldSizing: "content" },
	insert: { height: 28, paddingInline: space.md, borderRadius: radius.md, fontSize: font.sm, width: "auto", maxWidth: 200 },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	uses: { display: "flex", flexWrap: "wrap", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	use: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		maxWidth: "100%",
		height: 20,
		paddingInline: space.md,
		borderRadius: radius.full,
		backgroundColor: color.selected,
		fontSize: font.xs,
		fontWeight: 500,
		color: color.fg,
	},
	useSample: { color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 160 },
	useMissing: { backgroundColor: `color-mix(in srgb, ${color.danger} 14%, transparent)`, color: color.danger },
	check: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.sm },
	box: { width: 16, height: 16, margin: 0, accentColor: color.accent },
	row: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	output: {
		margin: 0,
		maxHeight: 240,
		overflow: "auto",
		padding: space.md,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontFamily: font.mono,
		fontSize: font.xs,
		lineHeight: 1.5,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
	},
	summary: {
		cursor: "pointer",
		fontSize: font.sm,
		color: color.muted,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
})

const testTone = { untested: "neutral", testing: "info", passed: "success", failed: "danger" } as const
const testWords = { untested: "Not tested", testing: "Testing…", passed: "Tested", failed: "Test failed" } as const

/**
 * One step's setup, beside the canvas (K-CANVAS). Key it by step id.
 *
 *   StepConfigurator(h, { key: step.id, props: { id, title, app, event, account, fields, data, test, can: ["test"] },
 *     onEmit: { RequestedApp: ..., RequestedField: ..., RequestedTest: ..., ... } })
 */
export const StepConfigurator = Html.component({
	name: "StepConfigurator",
	props: StepConfiguratorProps,
	model: StepConfiguratorModel,
	message: StepConfiguratorMessage,
	events: StepConfiguratorEvents,
}).make({
	init: () => ({ drafts: {}, sent: [], carets: {} }),
	subscriptions: ($) => [StepConfiguratorAgent($)],
	update: {
		ChoseApp: ($, { value }) =>
			editable($.props) && idle($.props) && chosen($.props.app, value) === undefined
				? $.emit(StepConfiguratorEvents.RequestedApp({ id: $.props.id, app: value }))
				: $.model,
		ChoseEvent: ($, { value }) =>
			editable($.props) && idle($.props) && chosen($.props.event, value) === undefined
				? $.emit(StepConfiguratorEvents.RequestedEvent({ id: $.props.id, event: value }))
				: $.model,
		ChoseAccount: ($, { value }) =>
			editable($.props) && idle($.props) && chosen($.props.account, value) === undefined
				? $.emit(StepConfiguratorEvents.RequestedAccount({ id: $.props.id, account: value }))
				: $.model,
		ClickedConnect: ($) =>
			editable($.props) && idle($.props) && $.props.can.includes("connect")
				? $.emit(StepConfiguratorEvents.RequestedConnect({ id: $.props.id }))
				: $.model,
		UpdatedField: ($, { field, text, caret }) =>
			editable($.props) && fieldOf($.props, field) !== undefined
				? $.evolve({
						drafts: { ...$.model.drafts, [field]: text },
						sent: $.model.sent.filter((f) => f !== field),
						carets: { ...$.model.carets, [field]: caret ?? text.length },
					})
				: $.model,
		MovedCaret: ($, { field, caret }) =>
			caret === null ? $.model : $.evolve({ carets: { ...$.model.carets, [field]: caret } }),
		CommittedField: ($, { field }) => {
			const f = fieldOf($.props, field)
			if (f === undefined || !editable($.props) || !live($.model, $.props, field) || $.model.sent.includes(field)) {
				return $.model
			}
			return $.evolve({ sent: [...$.model.sent, field] }).emit(
				StepConfiguratorEvents.RequestedField({ id: $.props.id, field, value: $.model.drafts[field] ?? "" }),
			)
		},
		SetField: ($, { field, value }) => {
			const f = fieldOf($.props, field)
			if (f === undefined || !editable($.props)) return $.model
			return $.evolve({
				drafts: f.kind === "text" || f.kind === "long" ? { ...$.model.drafts, [field]: value } : withoutKey($.model.drafts, field),
				sent: [...$.model.sent.filter((x) => x !== field), field],
			}).emit(StepConfiguratorEvents.RequestedField({ id: $.props.id, field, value }))
		},
		InsertedData: ($, { field, token }) => {
			const f = fieldOf($.props, field)
			if (f === undefined || token === "" || !editable($.props)) return $.model
			const text = shownValue($.model, $.props, f)
			const at = Math.min($.model.carets[field] ?? text.length, text.length)
			const value = text.slice(0, at) + token + text.slice(at)
			const caret = at + token.length
			return $.evolve({
				drafts: { ...$.model.drafts, [field]: value },
				sent: [...$.model.sent.filter((x) => x !== field), field],
				carets: { ...$.model.carets, [field]: caret },
			})
				.emit(StepConfiguratorEvents.RequestedField({ id: $.props.id, field, value }))
				.run(HtmlCommand.focus(FieldRef.at(field), silent))
				.run(HtmlCommand.select(FieldRef.at(field), silent, { start: caret }))
		},
		ClickedTest: ($) =>
			canTest($.model, $.props) ? $.emit(StepConfiguratorEvents.RequestedTest({ id: $.props.id })) : $.model,
		CompletedFocus: ($) => $.model,
	},
	view: (h, model) => {
		const p = h.props
		const base = `step-${p.id}`
		const busy = !idle(p)
		const allTokens = tokens(p)
		const lacking = missing(model, p)

		const select = (
			name: string,
			label: string,
			choice: MapperChoice,
			message: (value: string) => typeof StepConfiguratorMessage.Type,
		) => {
			const current = choice.options.find((o) => o.value === choice.value)
			return h.label.attrs(sx(fieldStyles.label)).children(
				h.span.attrs(sx(styles.labelText)).children(choice.label ?? label),
				h.select
					.attrs({ name: `${base}-${name}`, ...sx(fieldStyles.input) })
					.disabled(busy)
					.value(choice.value ?? "")
					.on("change", ({ value }) => message(value))
					.children(
						choice.value === null &&
							h.option.key("").attrs({ value: "", disabled: "" }).children(choice.placeholder ?? `Choose ${label.toLowerCase()}…`),
						...choice.options.map((o) =>
							h.option
								.key(o.value)
								.attrs({ value: o.value })
								.disabled(o.disabled !== undefined)
								.children([o.label, o.note, o.disabled].filter((t) => t !== undefined).join(" · ")),
						),
					),
				current?.description !== undefined && h.span.attrs(sx(fieldStyles.hint)).children(current.description),
			)
		}

		const uses = (value: string): View.Content<typeof StepConfiguratorMessage.Type> | false => {
			const found = [...value.matchAll(TOKEN)].map((m) => m[0])
			if (found.length === 0) return false
			return h.ul.attrs({ "aria-label": "Mapped data", ...sx(styles.uses) }).children(
				...[...new Set(found)].map((token) => {
					const t = allTokens.find((x) => x.token === token)
					return h.li
						.key(token)
						.attrs(sx(styles.use, t === undefined && styles.useMissing))
						.children(
							t === undefined ? `${token}: no longer available` : `${t.step.label} › ${t.field.label}`,
							t?.field.sample !== undefined && h.span.attrs(sx(styles.useSample)).children(t.field.sample),
						)
				}),
			)
		}

		const fieldView = (f: MapperField) => {
			const id = `${base}-field-${f.id}`
			const value = shownValue(model, p, f)
			const described = [f.hint !== undefined && `${id}-hint`, f.error !== undefined && `${id}-error`]
				.filter((x) => x !== false)
				.join(" ")
			const label = h.span
				.attrs(sx(styles.labelText))
				.children(f.label, f.required === true && h.span.attrs({ "aria-hidden": "true", ...sx(styles.required) }).children("*"))
			if (f.kind === "boolean") {
				return h.div.key(f.id).attrs(sx(fieldStyles.label)).children(
					h.label.attrs(sx(styles.check)).children(
						h.input
							.attrs({ type: "checkbox", "aria-describedby": described === "" ? undefined : described, ...sx(styles.box) })
							.checked(f.value === "true")
							.on("change", ({ checked }) => StepConfiguratorMessage.SetField({ field: f.id, value: String(checked) })),
						label,
					),
					f.hint !== undefined && h.span.attrs({ id: `${id}-hint`, ...sx(fieldStyles.hint) }).children(f.hint),
				)
			}
			return h.div.key(f.id).attrs(sx(fieldStyles.label)).children(
				h.div
					.attrs(sx(styles.labelRow))
					.children(
						h.label.attrs({ for: id }).children(label),
						(f.kind === "text" || f.kind === "long") &&
							allTokens.length > 0 &&
							h.select
								.attrs({ "aria-label": `Insert data into ${f.label}`, ...sx(fieldStyles.input, styles.insert) })
								.value("")
								.on("change", ({ value }) => StepConfiguratorMessage.InsertedData({ field: f.id, token: value }))
								.children(
									h.option.key("").attrs({ value: "" }).children("Insert data…"),
									...(p.data ?? []).map((d) =>
										h.optgroup
											.key(d.step)
											.attrs({ label: d.label })
											.children(
												...d.fields.map((x) =>
													h.option
														.key(x.path)
														.attrs({ value: tokenOf(d.step, x.path) })
														.children(x.sample === undefined ? x.label : `${x.label}: ${clip(x.sample, 40)}`),
												),
											),
									),
								),
					),
				f.kind === "select"
					? h.select
							.attrs({
								id,
								required: f.required === true ? "" : undefined,
								"aria-invalid": f.error === undefined ? undefined : "true",
								"aria-describedby": described === "" ? undefined : described,
								...sx(fieldStyles.input),
							})
							.value(f.value)
							.on("change", ({ value: next }) => StepConfiguratorMessage.SetField({ field: f.id, value: next }))
							.children(
								f.value === "" && h.option.key("").attrs({ value: "", disabled: "" }).children(f.placeholder ?? "Choose…"),
								...(f.options ?? []).map((o) =>
									h.option
										.key(o.value)
										.attrs({ value: o.value })
										.disabled(o.disabled !== undefined)
										.children(o.disabled === undefined ? o.label : `${o.label} · ${o.disabled}`),
								),
							)
					: h.textarea
							.ref(FieldRef.at(f.id))
							.attrs({
								id,
								rows: f.kind === "long" ? "3" : "1",
								placeholder: f.placeholder,
								required: f.required === true ? "" : undefined,
								"aria-invalid": f.error === undefined ? undefined : "true",
								"aria-describedby": described === "" ? undefined : described,
								...sx(fieldStyles.input, f.kind === "long" ? styles.long : styles.single),
							})
							.value(value)
							.on("input", ({ value: next, selectionStart }) =>
								StepConfiguratorMessage.UpdatedField({ field: f.id, text: next, caret: selectionStart }),
							)
							.on("selectionchange", ({ selectionStart }) =>
								StepConfiguratorMessage.MovedCaret({ field: f.id, caret: selectionStart }),
							)
							.on("change", () => StepConfiguratorMessage.CommittedField({ field: f.id })),
				uses(value),
				f.hint !== undefined && h.span.attrs({ id: `${id}-hint`, ...sx(fieldStyles.hint) }).children(f.hint),
				f.error !== undefined && h.p.attrs({ id: `${id}-error`, ...sx(styles.error) }).children(f.error),
			)
		}

		const configured = setupDone(p)
		const stepMark = (n: number, done: boolean) =>
			h.span
				.attrs({ "aria-hidden": "true", ...sx(styles.step, done && styles.stepDone) })
				.children(done ? "✓" : String(n))

		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.wrap) }).children(
			h.h3.key("title").attrs({ id: `${base}-title`, ...sx(styles.h) }).children(p.title),
			p.readOnly !== undefined && h.div.key("readonly").children(NoticeView(h, p.readOnly)),
			(p.refusal ?? null) !== null && h.div.key("refusal").children(NoticeView(h, p.refusal ?? { tone: "danger", text: "" })),
			h.fieldset.key("setup").attrs(sx(styles.group)).disabled(!editable(p)).children(
				h.legend.attrs(sx(styles.legend)).children(stepMark(1, configured), "Setup"),
				select("app", "App", p.app, (value) => StepConfiguratorMessage.ChoseApp({ value })),
				p.event !== undefined && select("event", "Event", p.event, (value) => StepConfiguratorMessage.ChoseEvent({ value })),
				p.account !== undefined &&
					h.div.attrs(sx(fieldStyles.label)).children(
						select("account", "Account", p.account, (value) => StepConfiguratorMessage.ChoseAccount({ value })),
						p.can.includes("connect") &&
							h.div.children(
								Button(h, { size: "sm", emphasis: "ghost", tone: "primary" })
									.disabled(busy)
									.on("click", StepConfiguratorMessage.ClickedConnect())
									.children(p.pending === "connect" ? "Connecting…" : (p.account.connectLabel ?? "Connect a new account")),
							),
					),
			),
			configured &&
				(p.fields ?? []).length > 0 &&
				h.fieldset
					.key("fields")
					.attrs(sx(styles.group))
					.disabled(!editable(p))
					.children(
						h.legend.attrs(sx(styles.legend)).children(stepMark(2, lacking.length === 0), "Fields"),
						...(p.fields ?? []).map(fieldView),
					),
			configured &&
				p.test !== undefined &&
				h.fieldset.key("test").attrs(sx(styles.group)).disabled(!editable(p)).children(
					h.legend.attrs(sx(styles.legend)).children(stepMark(3, p.test.state === "passed"), "Test"),
					h.div
						.attrs(sx(styles.row))
						.children(
							StatusBadge(h, { tone: testTone[p.test.state], label: testWords[p.test.state] }),
							p.can.includes("test") &&
								Button(h, { size: "sm", tone: "primary", emphasis: p.test.state === "passed" ? "outline" : "solid" })
									.attrs({ "aria-describedby": p.test.note === undefined ? undefined : `${base}-test-note` })
									.disabled(!canTest(model, p))
									.on("click", StepConfiguratorMessage.ClickedTest())
									.children(
										p.test.state === "testing" ? "Testing…" : p.test.state === "untested" ? "Test step" : "Test again",
									),
						),
					lacking.length > 0 &&
						h.p.attrs(sx(styles.note)).children(`Fill in ${lacking.map((f) => f.label).join(", ")} to test.`),
					p.test.note !== undefined && h.p.attrs({ id: `${base}-test-note`, ...sx(styles.note) }).children(p.test.note),
					h.div
						.attrs({ role: "status", "aria-live": "polite" })
						.children(
							p.test.state === "failed" &&
								p.test.error !== undefined &&
								NoticeView(h, { tone: "danger", text: p.test.error }),
						),
					p.test.output !== undefined &&
						h.details
							.children(h.summary.attrs(sx(styles.summary)).children("Output"), h.pre.attrs(sx(styles.output)).children(p.test.output)),
				),
		)
	},
})
