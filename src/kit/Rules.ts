import { UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { field } from "../Controls.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"

// K-RULES: what an agent may do without asking.
//
// - `ToolRules`: one row per tool or action, each a native radio group over the app's modes (ask
//   first, allow, block by default). A row can inherit its mode from above, and a mode set above can
//   lock the row, with the reason.
// - `PlainRules`: rules written as sentences, in named lists ("Allow", "Ask first"), with a count
//   against the limit, a length limit, which list wins, and recent held or stopped actions to write a
//   rule from.
//
// Every change only asks: the app saves it and sends the new rules back. For agents every rule
// change is consequential.

export const RuleMode = Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** how a chosen mode is colored */
	tone: Schema.optional(Schema.Literals(["neutral", "accent", "danger", "warning", "success", "info"])),
})
export type RuleMode = typeof RuleMode.Type

export const DEFAULT_MODES: ReadonlyArray<RuleMode> = [
	{ value: "ask", label: "Ask first", tone: "warning" },
	{ value: "allow", label: "Allow", tone: "success" },
	{ value: "block", label: "Block", tone: "danger" },
]

export const ToolRule = Schema.Struct({
	id: Schema.String,
	/** "Send email", "create_pull_request" */
	name: Schema.String,
	description: Schema.optional(Schema.String),
	/** the mode set here; left out to inherit */
	mode: Schema.optional(Schema.String),
	/** what applies when nothing is set here */
	inherited: Schema.optional(Schema.Struct({ mode: Schema.String, from: Schema.String })),
	/** why the row can't change: "Blocked by your organization" */
	lockedReason: Schema.optional(Schema.String),
	/** modes this row can't take: { block: "Required for sessions to start" } */
	unavailable: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	pending: Schema.optional(Schema.Boolean),
})
export type ToolRule = typeof ToolRule.Type

export const ToolRulesProps = Schema.Struct({
	/** this editor's id for agents, unique on the page: "rules-github" */
	agentId: Schema.optional(Schema.String),
	/** "Tools", "GitHub server" */
	label: Schema.String,
	description: Schema.optional(Schema.String),
	modes: Schema.optional(Schema.Array(RuleMode)),
	rules: Schema.Array(ToolRule),
	canEdit: Schema.Boolean,
	readOnlyReason: Schema.optional(Schema.String),
	/** what still asks no matter what: "Sending money always asks." */
	note: Schema.optional(Schema.String),
	error: Schema.optional(Schema.String),
})
export type ToolRulesProps = typeof ToolRulesProps.Type

export const ToolRulesMessage = UiSchema.TaggedEnum({
	ChoseMode: { id: Schema.String, mode: Schema.String },
	ClickedReset: { id: Schema.String },
})

export const ToolRulesEvents = UiSchema.TaggedEnum({
	RequestedMode: { id: Schema.String, mode: Schema.String },
	/** stop setting a mode here and inherit */
	RequestedReset: { id: Schema.String },
})

const modesOf = (props: ToolRulesProps) => props.modes ?? DEFAULT_MODES
const ruleOf = (props: ToolRulesProps, id: string) => props.rules.find((r) => r.id === id)

/** The mode that applies to a row, and where it comes from. */
export const effectiveMode = (rule: ToolRule) =>
	rule.mode !== undefined
		? { mode: rule.mode, from: null }
		: rule.inherited === undefined
			? { mode: null, from: null }
			: { mode: rule.inherited.mode, from: rule.inherited.from }

const rowEditable = (props: ToolRulesProps, rule: ToolRule | undefined) =>
	props.canEdit && rule !== undefined && rule.lockedReason === undefined && rule.pending !== true

const modeProblem = (props: ToolRulesProps, id: string, mode: string) => {
	const rule = ruleOf(props, id)
	if (rule === undefined) {
		return `There's no rule ${id}.`
	}
	if (!rowEditable(props, rule)) {
		return rule.lockedReason ?? props.readOnlyReason ?? `${rule.name} can't change here.`
	}
	if (!modesOf(props).some((m) => m.value === mode)) {
		return `There's no mode ${mode}.`
	}
	return rule.unavailable?.[mode]
}

/** Agents read each tool's mode and where it comes from; every change is consequential and names the row. */
const ToolRulesAgent = Agent.contract({
	component: "ToolRules",
	message: ToolRulesMessage,
	id: (props: ToolRulesProps) => props.agentId ?? `rules:${props.label}`,
	label: (_model: null, props) => `${props.label} rules`,
	snapshot: {
		schema: Schema.Struct({
			modes: Schema.Array(Schema.String),
			rules: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					name: Schema.String,
					mode: Schema.NullOr(Schema.String),
					from: Schema.NullOr(Schema.String),
					locked: Schema.NullOr(Schema.String),
				}),
			),
			readOnly: Schema.NullOr(Schema.String),
		}),
		from: (_model, props) => ({
			modes: modesOf(props).map((m) => m.value),
			rules: props.rules.map((r) => {
				const effective = effectiveMode(r)
				return { id: r.id, name: r.name, mode: effective.mode, from: effective.from, locked: r.lockedReason ?? null }
			}),
			readOnly: props.canEdit ? null : (props.readOnlyReason ?? "Read-only"),
		}),
	},
	choices: (_model, props) => props.rules.map((r) => ({ value: r.id, label: r.name })),
	actions: {
		ChoseMode: {
			description: "Set a tool's mode (one of modes). Target: { id, mode } as in the snapshot.",
			consequential: true,
			targetOf: (_model, props, message: { readonly id: string }) => {
				const rule = ruleOf(props, message.id)
				return { id: message.id, mode: rule === undefined ? null : effectiveMode(rule).mode }
			},
			enabled: (_model, props) => props.rules.some((r) => rowEditable(props, r)),
			check: (_model, props, message: { readonly id: string; readonly mode: string }) =>
				modeProblem(props, message.id, message.mode),
			settled: (_model, props, message: { readonly id: string; readonly mode: string }) =>
				ruleOf(props, message.id)?.mode === message.mode || props.error !== undefined,
		},
		ClickedReset: {
			description: "Stop setting a tool's mode here, so it inherits. Target: { id, mode }.",
			consequential: true,
			targetOf: (_model, props, message: { readonly id: string }) => {
				const rule = ruleOf(props, message.id)
				return { id: message.id, mode: rule === undefined ? null : effectiveMode(rule).mode }
			},
			enabled: (_model, props) =>
				props.rules.some((r) => rowEditable(props, r) && r.mode !== undefined && r.inherited !== undefined),
			check: (_model, props, message: { readonly id: string }) => {
				const rule = ruleOf(props, message.id)
				return rowEditable(props, rule) && rule?.mode !== undefined && rule.inherited !== undefined
					? undefined
					: `${message.id} has nothing to reset.`
			},
			settled: (_model, props, message: { readonly id: string }) =>
				ruleOf(props, message.id)?.mode === undefined || props.error !== undefined,
		},
	},
})

// a chosen mode's text color, by tone
const toneText = stylex.create({
	neutral: { color: color.fg },
	accent: { color: color.accent },
	danger: { color: color.danger },
	warning: { color: color.warning },
	success: { color: color.success },
	info: { color: color.info },
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0, color: color.fg, fontSize: font.base },
	title: { margin: 0, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em" },
	description: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	table: {
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
	},
	item: {
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	row: {
		display: "flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.lg,
		margin: 0,
		minHeight: 56,
		boxSizing: "border-box",
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderWidth: 0,
		minWidth: 0,
	},
	// floated, a legend is laid out like any other flex item instead of sitting on the border
	rowText: {
		float: "left",
		display: "flex",
		flexDirection: "column",
		gap: space.xxs,
		flexGrow: 1,
		flexBasis: 220,
		minWidth: 0,
		padding: 0,
	},
	name: { fontWeight: 500, overflowWrap: "anywhere" },
	rowHint: { color: color.muted, fontSize: font.sm, lineHeight: 1.45 },
	from: { color: color.faint, fontSize: font.sm },
	locked: { color: color.faint, fontSize: font.sm },
	why: { display: "flex", flexDirection: "column", gap: space.xxs, flexBasis: "100%", color: color.muted, fontSize: font.xs },
	segmented: {
		display: "inline-flex",
		flexShrink: 0,
		padding: 2,
		gap: 2,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
	},
	segment: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		height: 26,
		paddingInline: space.md,
		borderRadius: radius.sm,
		transitionProperty: "background-color, box-shadow, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		color: color.muted,
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
		whiteSpace: "nowrap",
		outline: { default: "none", ":focus-within": `2px solid ${color.focusRing}` },
		outlineOffset: 1,
	},
	segmentOn: { backgroundColor: color.panel, boxShadow: shadow.sm },
	segmentInherited: { backgroundColor: `color-mix(in srgb, ${color.panel} 55%, transparent)` },
	segmentOff: { cursor: "not-allowed", opacity: 0.45 },
	// the radio stays a real, focusable radio; it's drawn by its label
	hiddenRadio: {
		position: "absolute",
		inset: 0,
		width: "100%",
		height: "100%",
		margin: 0,
		opacity: 0,
		cursor: "inherit",
	},
	reset: { flexShrink: 0 },
	note: { margin: 0, color: color.faint, fontSize: font.sm, lineHeight: 1.45 },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	// plain rules
	lists: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: space.lg },
	list: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		minWidth: 0,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
	},
	listHead: { display: "flex", alignItems: "baseline", gap: space.md },
	listTitle: { margin: 0, flexGrow: 1, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em" },
	count: { color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	countFull: { color: color.warning },
	rules: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	rule: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.md,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontSize: font.sm,
	},
	ruleText: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	sentence: { margin: 0, lineHeight: 1.45, overflowWrap: "anywhere" },
	byline: { margin: 0, color: color.faint, fontSize: font.xs },
	empty: { margin: 0, color: color.faint, fontSize: font.sm },
	form: { display: "flex", flexDirection: "column", gap: space.sm },
	textarea: { height: "auto", minHeight: 72, paddingBlock: space.md, resize: "vertical", lineHeight: 1.45 },
	formFoot: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	chars: { marginInlineStart: "auto", color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	charsOver: { color: color.danger },
	precedence: {
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: radius.md,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		color: color.muted,
		fontSize: font.sm,
		lineHeight: 1.45,
	},
	recent: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	recentTitle: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: 500 },
	case: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		flexWrap: "wrap",
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "dashed",
		borderColor: color.line,
	},
	caseText: { margin: 0, flexGrow: 1, flexBasis: 200, minWidth: 0, lineHeight: 1.45 },
	outcome: { color: color.faint, fontSize: font.sm },
})

/** One row per tool, each a radio group over the modes; inherited and locked rows say from where. */
export const ToolRules = Html.component({
	name: "ToolRules",
	props: ToolRulesProps,
	model: Schema.Null,
	message: ToolRulesMessage,
	events: ToolRulesEvents,
}).make({
	init: () => null,
	subscriptions: ($) => [ToolRulesAgent($)],
	update: {
		ChoseMode: ($, { id, mode }) =>
			modeProblem($.props, id, mode) === undefined && ruleOf($.props, id)?.mode !== mode
				? $.emit(ToolRulesEvents.RequestedMode({ id, mode }))
				: $.model,
		ClickedReset: ($, { id }) => {
			const rule = ruleOf($.props, id)
			return rowEditable($.props, rule) && rule?.mode !== undefined && rule.inherited !== undefined
				? $.emit(ToolRulesEvents.RequestedReset({ id }))
				: $.model
		},
	},
	view: (h) => {
		const props = h.props
		const modes = modesOf(props)
		const base = (props.agentId ?? `rules-${props.label}`).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
			props.description !== undefined && h.p.attrs(sx(styles.description)).children(props.description),
			!props.canEdit &&
				h.p.attrs({ role: "note", ...sx(styles.note) }).children(props.readOnlyReason ?? "You can't change these rules."),
			h.ul.attrs(sx(styles.table)).children(
				...props.rules.map((rule) => {
					const effective = effectiveMode(rule)
					const editable = rowEditable(props, rule)
					const rowId = `${base}-${rule.id}`.replaceAll(/[^A-Za-z0-9_-]+/g, "-")
					const fromText =
						effective.from !== null
							? `From ${effective.from}`
							: rule.mode !== undefined && rule.inherited !== undefined && rule.inherited.mode !== rule.mode
								? `Overrides ${rule.inherited.from}`
								: undefined
					return h.li
						.key(rule.id)
						.attrs({ "aria-busy": rule.pending === true ? "true" : undefined, ...sx(styles.item) })
						.children(
						h.fieldset.attrs(sx(styles.row)).children(
							h.legend
								.attrs(sx(styles.rowText))
								.children(
									h.span.attrs({ id: `${rowId}-name`, ...sx(styles.name) }).children(rule.name),
									rule.description !== undefined && h.span.attrs(sx(styles.rowHint)).children(rule.description),
									rule.lockedReason !== undefined
										? h.span.attrs(sx(styles.locked)).children(rule.lockedReason)
										: fromText !== undefined && h.span.attrs(sx(styles.from)).children(fromText),
								),
							h.div.attrs(sx(styles.segmented)).children(
								...modes.map((mode) => {
									const checked = effective.mode === mode.value
									const reason = rule.unavailable?.[mode.value]
									const off = !editable || reason !== undefined
									return h.label
										.key(mode.value)
										.attrs({
											...sx(
												styles.segment,
												checked && (effective.from === null ? styles.segmentOn : styles.segmentInherited),
												checked && toneText[mode.tone ?? "neutral"],
												off && !checked && styles.segmentOff,
											),
										})
										.children(
											h.input
												.attrs({
													type: "radio",
													name: rowId,
													value: mode.value,
													"aria-describedby": reason === undefined ? undefined : `${rowId}-${mode.value}-why`,
													...sx(styles.hiddenRadio),
												})
												.checked(checked)
												.disabled(off)
												.on("change", () => ToolRulesMessage.ChoseMode({ id: rule.id, mode: mode.value })),
											mode.label,
										)
								}),
							),
							editable &&
								rule.mode !== undefined &&
								rule.inherited !== undefined &&
								Button(h, { size: "sm", emphasis: "ghost", style: styles.reset })
									.attrs({ "aria-label": `Reset ${rule.name} to ${rule.inherited.from}'s setting` })
									.on("click", ToolRulesMessage.ClickedReset({ id: rule.id }))
									.children("Reset"),
							// why a mode is off, in view below the row: a title on the segment never showed on touch or focus
							modes.some((mode) => rule.unavailable?.[mode.value] !== undefined) &&
								h.div.attrs(sx(styles.why)).children(
									...modes.map((mode) => {
										const reason = rule.unavailable?.[mode.value]
										return (
											reason !== undefined &&
											h.span
												.key(mode.value)
												.attrs({ id: `${rowId}-${mode.value}-why` })
												.children(`${mode.label}: ${reason}`)
										)
									}),
								),
						),
					)
				}),
			),
			props.error !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(props.error),
			props.note !== undefined && h.p.attrs(sx(styles.note)).children(props.note),
		)
	},
})

// ---------------------------------------------------------------------------
// PlainRules
// ---------------------------------------------------------------------------

export const PlainRule = Schema.Struct({
	id: Schema.String,
	text: Schema.String,
	/** "Ana", "Scout (from a held action)" */
	addedBy: Schema.optional(Schema.String),
	/** formatted by the app: "Nov 3" */
	addedAt: Schema.optional(Schema.String),
	pending: Schema.optional(Schema.Boolean),
})
export type PlainRule = typeof PlainRule.Type

export const RuleList = Schema.Struct({
	id: Schema.String,
	/** "Allow", "Ask first", "Blocked channels" */
	label: Schema.String,
	description: Schema.optional(Schema.String),
	rules: Schema.Array(PlainRule),
	/** most rules this list may hold */
	limit: Schema.optional(Schema.Number),
	/** "Send emails to people outside Acme" */
	placeholder: Schema.optional(Schema.String),
})
export type RuleList = typeof RuleList.Type

export const RuleCase = Schema.Struct({
	id: Schema.String,
	/** what the agent tried: "Post to #general" */
	text: Schema.String,
	/** "Held for approval", "Stopped" */
	outcome: Schema.String,
	/** the list a rule written from it would go to */
	list: Schema.String,
	/** the sentence to start from, when it differs from `text` */
	suggestion: Schema.optional(Schema.String),
})
export type RuleCase = typeof RuleCase.Type

export const PlainRulesProps = Schema.Struct({
	agentId: Schema.optional(Schema.String),
	/** "Permission rules" */
	label: Schema.String,
	description: Schema.optional(Schema.String),
	lists: Schema.Array(RuleList),
	/** longest rule, in characters; 1,000 by default */
	maxLength: Schema.optional(Schema.Number),
	/** which list wins when two match: "Ask first wins over Allow." */
	precedence: Schema.optional(Schema.String),
	/** recent held or stopped actions, to write a rule from */
	recent: Schema.optional(Schema.Array(RuleCase)),
	canEdit: Schema.Boolean,
	readOnlyReason: Schema.optional(Schema.String),
	error: Schema.optional(Schema.String),
})
export type PlainRulesProps = typeof PlainRulesProps.Type

export const PlainRulesModel = Schema.Struct({
	adding: Schema.NullOr(Schema.String),
	draft: Schema.String,
	problem: Schema.NullOr(Schema.String),
})
export type PlainRulesModel = typeof PlainRulesModel.Type

export const PlainRulesMessage = UiSchema.TaggedEnum({
	ClickedAdd: { list: Schema.String },
	ClickedCase: { id: Schema.String },
	UpdatedDraft: { text: Schema.String },
	SubmittedRule: { list: Schema.String, text: Schema.String },
	ClickedCancel: {},
	ClickedRemove: { list: Schema.String, id: Schema.String },
	CompletedFocus: {},
})

export const PlainRulesEvents = UiSchema.TaggedEnum({
	RequestedAdd: { list: Schema.String, text: Schema.String },
	RequestedRemove: { list: Schema.String, id: Schema.String },
})

const listOf = (props: PlainRulesProps, id: string) => props.lists.find((l) => l.id === id)
const maxLengthOf = (props: PlainRulesProps) => props.maxLength ?? 1000
const full = (list: RuleList) => list.limit !== undefined && list.rules.length >= list.limit

/** Why a rule can't be added to a list, or undefined. */
export const ruleProblem = (props: PlainRulesProps, listId: string, text: string): string | undefined => {
	const list = listOf(props, listId)
	if (list === undefined) {
		return `There's no list ${listId}.`
	}
	if (!props.canEdit) {
		return props.readOnlyReason ?? "You can't change these rules."
	}
	const trimmed = text.trim()
	if (trimmed === "") {
		return "Write the rule as a sentence."
	}
	if (trimmed.length > maxLengthOf(props)) {
		return `Keep it under ${new Intl.NumberFormat().format(maxLengthOf(props))} characters.`
	}
	if (full(list)) {
		return `${list.label} is full (${list.limit}). Remove a rule first.`
	}
	if (list.rules.some((r) => r.text.trim().toLocaleLowerCase() === trimmed.toLocaleLowerCase())) {
		return `${list.label} already has that rule.`
	}
	return undefined
}

const removable = (props: PlainRulesProps, listId: string, id: string) =>
	props.canEdit && listOf(props, listId)?.rules.some((r) => r.id === id && r.pending !== true) === true

const RuleDraft = Html.ref("Rules.draft", "textarea")

/** Agents read every rule; adding and removing rules is consequential, naming the list's count or the rule. */
const PlainRulesAgent = Agent.contract({
	component: "PlainRules",
	message: PlainRulesMessage,
	id: (props: PlainRulesProps) => props.agentId ?? `plain-rules:${props.label}`,
	label: (_model: PlainRulesModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			lists: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					label: Schema.String,
					limit: Schema.NullOr(Schema.Number),
					rules: Schema.Array(Schema.Struct({ id: Schema.String, text: Schema.String })),
				}),
			),
			precedence: Schema.NullOr(Schema.String),
			maxLength: Schema.Number,
			readOnly: Schema.NullOr(Schema.String),
		}),
		from: (_model, props) => ({
			lists: props.lists.map((l) => ({
				id: l.id,
				label: l.label,
				limit: l.limit ?? null,
				rules: l.rules.map((r) => ({ id: r.id, text: r.text })),
			})),
			precedence: props.precedence ?? null,
			maxLength: maxLengthOf(props),
			readOnly: props.canEdit ? null : (props.readOnlyReason ?? "Read-only"),
		}),
	},
	actions: {
		SubmittedRule: {
			description: "Add a rule, as a sentence, to a list. Target: { list, count } with the list's current rule count.",
			consequential: true,
			targetOf: (_model, props, message: { readonly list: string }) => ({
				list: message.list,
				count: listOf(props, message.list)?.rules.length ?? null,
			}),
			enabled: (_model, props) => props.canEdit && props.lists.some((l) => !full(l)),
			check: (_model, props, message: { readonly list: string; readonly text: string }) =>
				ruleProblem(props, message.list, message.text),
			settled: (_model, props, message: { readonly list: string; readonly text: string }) =>
				listOf(props, message.list)?.rules.some((r) => r.text.trim() === message.text.trim()) === true ||
				props.error !== undefined,
		},
		ClickedRemove: {
			description: "Remove a rule. Target: { list, id, text } as in the snapshot.",
			consequential: true,
			targetOf: (_model, props, message: { readonly list: string; readonly id: string }) => ({
				list: message.list,
				id: message.id,
				text: listOf(props, message.list)?.rules.find((r) => r.id === message.id)?.text ?? null,
			}),
			enabled: (_model, props) => props.canEdit && props.lists.some((l) => l.rules.length > 0),
			check: (_model, props, message: { readonly list: string; readonly id: string }) =>
				removable(props, message.list, message.id) ? undefined : `There's no rule ${message.id} to remove in ${message.list}.`,
			settled: (_model, props, message: { readonly list: string; readonly id: string }) =>
				listOf(props, message.list)?.rules.some((r) => r.id === message.id) !== true || props.error !== undefined,
		},
	},
})

/** Rules written as sentences, in named lists, with recent held actions to write a rule from. */
export const PlainRules = Html.component({
	name: "PlainRules",
	props: PlainRulesProps,
	model: PlainRulesModel,
	message: PlainRulesMessage,
	events: PlainRulesEvents,
}).make({
	init: () => ({ adding: null, draft: "", problem: null }),
	subscriptions: ($) => [PlainRulesAgent($)],
	update: {
		ClickedAdd: ($, { list }) => {
			const target = listOf($.props, list)
			return $.props.canEdit && target !== undefined && !full(target)
				? $.evolve({ adding: list, draft: "", problem: null }).run(
						HtmlCommand.focus(RuleDraft, () => PlainRulesMessage.CompletedFocus()),
					)
				: $.model
		},
		ClickedCase: ($, { id }) => {
			const found = $.props.recent?.find((c) => c.id === id)
			const target = found === undefined ? undefined : listOf($.props, found.list)
			return $.props.canEdit && found !== undefined && target !== undefined && !full(target)
				? $.evolve({ adding: found.list, draft: found.suggestion ?? found.text, problem: null }).run(
						HtmlCommand.focus(RuleDraft, () => PlainRulesMessage.CompletedFocus()),
					)
				: $.model
		},
		UpdatedDraft: ($, { text }) => $.evolve({ draft: text, problem: null }),
		SubmittedRule: ($, { list, text }) => {
			const problem = ruleProblem($.props, list, text)
			return problem === undefined
				? $.evolve({ adding: null, draft: "", problem: null }).emit(
						PlainRulesEvents.RequestedAdd({ list, text: text.trim() }),
					)
				: $.evolve({ problem })
		},
		ClickedCancel: ($) => $.evolve({ adding: null, draft: "", problem: null }),
		ClickedRemove: ($, { list, id }) =>
			removable($.props, list, id) ? $.emit(PlainRulesEvents.RequestedRemove({ list, id })) : $.model,
		CompletedFocus: ($) => $.model,
	},
	view: (h, model) => {
		const props = h.props
		const base = (props.agentId ?? `plain-rules-${props.label}`).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()
		const max = maxLengthOf(props)
		const number = (n: number) => new Intl.NumberFormat().format(n)
		const recent = (props.recent ?? []).filter((c) => listOf(props, c.list) !== undefined)
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
			props.description !== undefined && h.p.attrs(sx(styles.description)).children(props.description),
			props.precedence !== undefined && h.p.attrs({ role: "note", ...sx(styles.precedence) }).children(props.precedence),
			!props.canEdit &&
				h.p.attrs({ role: "note", ...sx(styles.note) }).children(props.readOnlyReason ?? "You can't change these rules."),
			props.error !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(props.error),
			h.div.attrs(sx(styles.lists)).children(
				...props.lists.map((list) => {
					const listId = `${base}-${list.id}`
					const adding = model.adding === list.id
					const isFull = full(list)
					const over = model.draft.trim().length > max
					return h.section.key(list.id).attrs({ "aria-labelledby": `${listId}-title`, ...sx(styles.list) }).children(
						h.div
							.attrs(sx(styles.listHead))
							.children(
								h.h4.attrs({ id: `${listId}-title`, ...sx(styles.listTitle) }).children(list.label),
								list.limit !== undefined &&
									h.span
										.attrs({
											"aria-label": `${list.rules.length} of ${list.limit} rules`,
											...sx(styles.count, isFull && styles.countFull),
										})
										.children(`${list.rules.length} / ${list.limit}`),
							),
						list.description !== undefined && h.p.attrs(sx(styles.description)).children(list.description),
						list.rules.length === 0
							? h.p.attrs(sx(styles.empty)).children("No rules yet.")
							: h.ul.attrs(sx(styles.rules)).children(
									...list.rules.map((rule) =>
										h.li
											.key(rule.id)
											.attrs({ "aria-busy": rule.pending === true ? "true" : undefined, ...sx(styles.rule) })
											.children(
												h.div
													.attrs(sx(styles.ruleText))
													.children(
														h.p.attrs(sx(styles.sentence)).children(rule.text),
														(rule.addedBy !== undefined || rule.addedAt !== undefined) &&
															h.p
																.attrs(sx(styles.byline))
																.children(
																	[rule.addedBy === undefined ? undefined : `Added by ${rule.addedBy}`, rule.addedAt]
																		.filter((p) => p !== undefined)
																		.join(" · "),
																),
													),
												props.canEdit &&
													rule.pending !== true &&
													Button(h, { size: "sm", emphasis: "ghost" })
														.attrs({ "aria-label": `Remove rule: ${rule.text.slice(0, 60)}` })
														.on("click", PlainRulesMessage.ClickedRemove({ list: list.id, id: rule.id }))
														.children("Remove"),
											),
									),
								),
						adding
							? h.form
									.attrs(sx(styles.form))
									.on("submit", () => PlainRulesMessage.SubmittedRule({ list: list.id, text: model.draft }))
									.children(
										h.label.attrs({ for: `${listId}-draft`, ...sx(field.label) }).children(`New rule for ${list.label}`),
										h.textarea
											.ref(RuleDraft)
											.attrs({
												id: `${listId}-draft`,
												name: "rule",
												rows: "3",
												required: "",
												placeholder: list.placeholder,
												"aria-invalid": model.problem === null && !over ? undefined : "true",
												"aria-describedby": `${listId}-chars${model.problem === null ? "" : ` ${listId}-problem`}`,
												...sx(field.input, styles.textarea),
											})
											.value(model.draft)
											.on("input", ({ value }) => PlainRulesMessage.UpdatedDraft({ text: value })),
										model.problem !== null &&
											h.p.attrs({ id: `${listId}-problem`, role: "alert", ...sx(styles.error) }).children(model.problem),
										h.div
											.attrs(sx(styles.formFoot))
											.children(
												Button(h, { size: "sm", tone: "primary", type: "submit" }).children("Add rule"),
												Button(h, { size: "sm", emphasis: "ghost" })
													.on("click", PlainRulesMessage.ClickedCancel())
													.children("Cancel"),
												h.span
													.attrs({ id: `${listId}-chars`, ...sx(styles.chars, over && styles.charsOver) })
													.children(`${number(model.draft.trim().length)} / ${number(max)}`),
											),
									)
							: props.canEdit &&
								h.div.children(
									Button(h, { size: "sm" })
										.disabled(isFull)
										.attrs({ "aria-describedby": isFull ? `${listId}-full` : undefined })
										.on("click", PlainRulesMessage.ClickedAdd({ list: list.id }))
										.children(`Add to ${list.label}`),
									isFull &&
										h.span
											.attrs({ id: `${listId}-full`, ...sx(styles.note) })
											.children(` Full. Remove a rule to add another.`),
								),
					)
				}),
			),
			recent.length > 0 &&
				h.section
					.attrs({ "aria-labelledby": `${base}-recent`, ...sx(styles.recent) })
					.children(
						h.h4.attrs({ id: `${base}-recent`, ...sx(styles.recentTitle) }).children("Recently held or stopped"),
						...recent.map((c) => {
							const target = listOf(props, c.list)
							return h.div
								.key(c.id)
								.attrs(sx(styles.case))
								.children(
									h.p
										.attrs(sx(styles.caseText))
										.children(c.text, h.span.attrs(sx(styles.outcome)).children(` · ${c.outcome}`)),
									props.canEdit &&
										target !== undefined &&
										Button(h, { size: "sm", emphasis: "ghost", tone: "primary" })
											.disabled(full(target))
											.on("click", PlainRulesMessage.ClickedCase({ id: c.id }))
											.children(`Add to ${target.label}`),
								)
						}),
					),
		)
	},
})
