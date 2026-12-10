import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Actor } from "./domain/Actor.ts"
import { Outcome, refusalOf } from "./domain/Outcome.ts"
import { allows, Can } from "./domain/Permission.ts"
import { formatTime } from "./domain/Time.ts"
import { Button } from "./Button.ts"
import { field } from "./FormControls.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { rulesLabels } from "./locale/en/rules.ts"

const english = rulesLabels
const { t } = labels(english)
type LabelKey = keyof typeof english

// Agent Permissions: what an agent may do without asking.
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

export const RuleMode = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** how a chosen mode is colored */
	tone: Schema.optional(Schema.Literals(["neutral", "accent", "danger", "warning", "success", "info"])),
})
export type RuleMode = typeof RuleMode.Type

export const DEFAULT_MODES: ReadonlyArray<Omit<RuleMode, "label"> & { readonly label: LabelKey }> = [
	{ value: "ask", label: "rules.askFirst", tone: "warning" },
	{ value: "allow", label: "rules.allow", tone: "success" },
	{ value: "block", label: "rules.block", tone: "danger" },
]

export const ToolRule = /* @__PURE__ */ Schema.Struct({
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
})
export type ToolRule = typeof ToolRule.Type

export const ToolRulesProps = /* @__PURE__ */ Schema.Struct({
	/** this editor's id for agents, unique on the page: "rules-code" */
	agentId: Schema.optional(Schema.String),
	/** "Tools", "Code host server" */
	label: Schema.String,
	/** a line under the heading: what these rules control */
	description: Schema.optional(Schema.String),
	/** the modes a tool can be in; Ask first, Allow and Block by default */
	modes: Schema.optional(Schema.Array(RuleMode)),
	/** each tool, with its mode or the mode it inherits */
	rules: Schema.Array(ToolRule),
	/** what the viewer may do: "edit" changes modes */
	can: Can(["edit"]),
	/** why the viewer can't edit, shown instead of the controls */
	readOnlyReason: Schema.optional(Schema.String),
	/** what still asks no matter what: "Sending money always asks." */
	note: Schema.optional(Schema.String),
	/**
	 * the app's answers to requests, one per request; the request id is the rule's id
	 * (`RequestedMode`, `RequestedReset`). A pending rule is busy; the newest refusal shows its reason.
	 */
	outcomes: Schema.optional(Schema.Array(Outcome)),
})
export type ToolRulesProps = typeof ToolRulesProps.Type

export const ToolRulesMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedMode: { id: Schema.String, mode: Schema.String },
	ClickedReset: { id: Schema.String },
	UpdatedFilter: { query: Schema.String },
})

/**
 * `query`: the filter over a long list of tools (more than 8), by name or description.
 * `requested`: the mode last asked for each tool ("" to inherit), shown while the app's answer is
 * pending, so a click shows at once instead of snapping back until the save lands.
 */
export const ToolRulesModel = /* @__PURE__ */ Schema.Struct({ query: Schema.String, requested: Schema.Record(Schema.String, Schema.String) })
export type ToolRulesModel = typeof ToolRulesModel.Type

const withoutMode = (rule: ToolRule): ToolRule => {
	const { mode: _, ...rest } = rule
	return rest
}

/** Lists this long get a filter: a server with dozens of tools is common. */
const FILTER_AT = 9

export const ToolRulesEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person picked a mode for a tool */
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

const canEdit = (props: { readonly can: ReadonlyArray<"edit"> }) => allows(props.can, "edit")
const isPending = (outcomes: ReadonlyArray<Outcome> | undefined, request: string) =>
	outcomes?.some((o) => o._tag === "Pending" && o.request === request) === true
/** The reason of the newest refusal, or null. */
const refusalIn = (outcomes: ReadonlyArray<Outcome> | undefined) => refusalOf(outcomes?.findLast((o) => o._tag === "Refused"))

const rowEditable = (props: ToolRulesProps, rule: ToolRule | undefined) =>
	canEdit(props) && rule !== undefined && rule.lockedReason === undefined && !isPending(props.outcomes, rule.id)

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
	label: (_model: ToolRulesModel, props) => `${props.label} rules`,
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
			readOnly: canEdit(props) ? null : (props.readOnlyReason ?? "Read-only"),
		}),
	},
	choices: (_model, props) => props.rules.map((r) => ({ value: r.id, label: r.name })),
	actions: {
		PickedMode: {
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
				ruleOf(props, message.id)?.mode === message.mode || refusalIn(props.outcomes) !== null,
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
				ruleOf(props, message.id)?.mode === undefined || refusalIn(props.outcomes) !== null,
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
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, letterSpacing: tracking.title },
	description: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	table: {
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.control,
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
		minHeight: `calc(${density.row} + 20px)`,
		boxSizing: "border-box",
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderWidth: 0,
		minWidth: 0,
	},
	// floated, a legend is laid out like any other flex item instead of sitting on the border
	rowText: {
		float: "inline-start",
		display: "flex",
		flexDirection: "column",
		gap: space.xxs,
		flexGrow: 1,
		flexBasis: 220,
		minWidth: 0,
		padding: 0,
	},
	name: { fontWeight: weight.medium, overflowWrap: "anywhere" },
	rowHint: { color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	from: { color: color.faint, fontSize: font.sm },
	locked: { color: color.faint, fontSize: font.sm },
	why: { display: "flex", flexDirection: "column", gap: space.xxs, flexBasis: "100%", color: color.muted, fontSize: font.xs },
	segmented: {
		display: "inline-flex",
		flexShrink: 0,
		padding: space.xxs,
		gap: space.xxs,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	segment: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		height: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`,
		transitionProperty: "background-color, box-shadow, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		color: color.muted,
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		whiteSpace: "nowrap",
		outline: { default: "none", ":focus-within": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	segmentOn: { backgroundColor: color.panel, boxShadow: elevation.control },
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
	note: { margin: 0, color: color.faint, fontSize: font.sm, lineHeight: leading.body },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	// plain rules
	lists: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: space.lg },
	list: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		minWidth: 0,
		padding: space.xl,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
	},
	listHead: { display: "flex", alignItems: "baseline", gap: space.md },
	listTitle: { margin: 0, flexGrow: 1, fontSize: font.base, fontWeight: weight.semibold, letterSpacing: tracking.title },
	count: { color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	countFull: { color: color.warning },
	rules: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	rule: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.md,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		fontSize: font.sm,
	},
	ruleText: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	sentence: { margin: 0, lineHeight: leading.body, overflowWrap: "anywhere" },
	byline: { margin: 0, color: color.faint, fontSize: font.xs },
	empty: { margin: 0, color: color.faint, fontSize: font.sm },
	form: { display: "flex", flexDirection: "column", gap: space.sm },
	textarea: { height: "auto", minHeight: 72, paddingBlock: space.md, resize: "vertical", lineHeight: leading.body },
	formFoot: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	chars: { marginInlineStart: "auto", color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	charsOver: { color: color.danger },
	precedence: {
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontSize: font.sm,
		lineHeight: leading.body,
	},
	recent: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	recentTitle: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	case: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		flexWrap: "wrap",
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.line,
	},
	caseText: { margin: 0, flexGrow: 1, flexBasis: 200, minWidth: 0, lineHeight: leading.body },
	outcome: { color: color.faint, fontSize: font.sm },
	rulePending: { opacity: 0.6 },
	rowPending: { opacity: 0.7 },
	// a finger needs 40px
	touch: { minHeight: { default: null, "@media (pointer: coarse)": density.control } },
	filter: { maxWidth: 320 },
})

/** One row per tool, each a radio group over the modes; inherited and locked rows say from where. */
export const ToolRules = /* @__PURE__ */ Html.component({
	name: "ToolRules",
	props: ToolRulesProps,
	model: ToolRulesModel,
	message: ToolRulesMessage,
	events: ToolRulesEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ query: "", requested: {} }),
	subscriptions: ($) => [ToolRulesAgent($)],
	update: {
		PickedMode: ($, { id, mode }) =>
			modeProblem($.props, id, mode) === undefined && ruleOf($.props, id)?.mode !== mode
				? $.evolve({ requested: (all) => ({ ...all, [id]: mode }) }).emit(ToolRulesEvents.RequestedMode({ id, mode }))
				: $.model,
		ClickedReset: ($, { id }) => {
			const rule = ruleOf($.props, id)
			return rowEditable($.props, rule) && rule?.mode !== undefined && rule.inherited !== undefined
				? $.evolve({ requested: (all) => ({ ...all, [id]: "" }) }).emit(ToolRulesEvents.RequestedReset({ id }))
				: $.model
		},
		UpdatedFilter: ($, { query }) => $.evolve({ query }),
	},
	view: (h, model) => {
		const props = h.props
		const modes: ReadonlyArray<RuleMode> = props.modes ?? DEFAULT_MODES.map((m) => ({ ...m, label: t(h, m.label) }))
		const base = (props.agentId ?? `rules-${props.label}`).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()
		const filterable = props.rules.length >= FILTER_AT
		const query = filterable ? model.query.trim().toLocaleLowerCase() : ""
		const shown =
			query === ""
				? props.rules
				: props.rules.filter((r) => `${r.name} ${r.description ?? ""}`.toLocaleLowerCase().includes(query))
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
			props.description !== undefined && h.p.attrs(sx(styles.description)).children(props.description),
			!canEdit(props) &&
				h.p.attrs({ role: "note", ...sx(styles.note) }).children(props.readOnlyReason ?? t(h, "rules.youCanTChange")),
			filterable &&
				h.input
					.attrs({
						type: "search",
						"aria-label": t(h, "rules.filterLabel", { label: props.label }),
						placeholder: t(h, "rules.filterFormatcount", { formatCount: countLabel(h, props.rules.length, "tool") }),
						autocomplete: "off",
						...sx(field.input, styles.filter),
					})
					.value(model.query)
					.on("input", ({ value }) => ToolRulesMessage.UpdatedFilter({ query: value })),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.note) }).children(shown.length === 0 ? t(h, "rules.noToolsMatchQuery", { query: model.query.trim() }) : null),
			shown.length > 0 &&
			h.ul.attrs(sx(styles.table)).children(
				...shown.map((saved) => {
					// while the save is pending, the row shows what was asked for
					const asked = isPending(props.outcomes, saved.id) ? model.requested[saved.id] : undefined
					const rule: ToolRule =
						asked === undefined
							? saved
							: asked === ""
								? withoutMode(saved)
								: { ...saved, mode: asked }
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
						.attrs({ "aria-busy": isPending(props.outcomes, rule.id) ? "true" : undefined, ...sx(styles.item, isPending(props.outcomes, rule.id) && styles.rowPending) })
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
												.on("change", () => ToolRulesMessage.PickedMode({ id: rule.id, mode: mode.value })),
											mode.label,
										)
								}),
							),
							editable &&
								rule.mode !== undefined &&
								rule.inherited !== undefined &&
								Button(h, { size: "sm", emphasis: "ghost", style: styles.reset })
									.attrs({ "aria-label": t(h, "rules.resetNameToFrom", { name: rule.name, from: rule.inherited.from }) })
									.on("click", ToolRulesMessage.ClickedReset({ id: rule.id }))
									.children(t(h, "rules.reset")),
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
			refusalIn(props.outcomes) !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusalIn(props.outcomes)),
			props.note !== undefined && h.p.attrs(sx(styles.note)).children(props.note),
		)
	},
})

// ---------------------------------------------------------------------------
// PlainRules
// ---------------------------------------------------------------------------

export const PlainRule = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	text: Schema.String,
	/** who added it */
	actor: Schema.optional(Actor),
	/** when, as an ISO timestamp; shown as "Nov 3" in `locale` and `timeZone` */
	at: Schema.optional(Schema.String),
})
export type PlainRule = typeof PlainRule.Type

export const RuleList = /* @__PURE__ */ Schema.Struct({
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

export const RuleCase = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what the agent tried: "Post to #general" */
	text: Schema.String,
	/** what happened to it: "Held for approval", "Stopped" */
	result: Schema.String,
	/** the list a rule written from it would go to */
	list: Schema.String,
	/** the sentence to start from, when it differs from `text` */
	suggestion: Schema.optional(Schema.String),
})
export type RuleCase = typeof RuleCase.Type

export const PlainRulesProps = /* @__PURE__ */ Schema.Struct({
	/** the id agents see this by; `plain-rules:<label>` when left out */
	agentId: Schema.optional(Schema.String),
	/** "Permission rules" */
	label: Schema.String,
	/** a line under the heading: what these rules control */
	description: Schema.optional(Schema.String),
	/** the lists of rules in plain words, such as Allow, Ask first and Never */
	lists: Schema.Array(RuleList),
	/** longest rule, in characters; 1,000 by default */
	maxLength: Schema.optional(Schema.Number),
	/** which list wins when two match: "Ask first wins over Allow." */
	precedence: Schema.optional(Schema.String),
	/** recent held or stopped actions, to write a rule from */
	recent: Schema.optional(Schema.Array(RuleCase)),
	/** what the viewer may do: "edit" adds and removes rules */
	can: Can(["edit"]),
	/** why the viewer can't edit, shown instead of the controls */
	readOnlyReason: Schema.optional(Schema.String),
	/**
	 * the app's answers to requests, one per request; the request id is the list's id for
	 * `RequestedAdd` and the rule's id for `RequestedRemove`. A pending rule is busy; the newest
	 * refusal shows its reason.
	 */
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** for the dates rules were added */
	locale: Schema.optional(Schema.String),
	/** the time zone for the dates rules were added; the reader's own when left out */
	timeZone: Schema.optional(Schema.String),
})
export type PlainRulesProps = typeof PlainRulesProps.Type

/**
 * `sent`: the rule last asked for. It shows in its list at once, marked as adding, until the app's
 * rules include it; if the app refuses, the form opens again with the words as they were.
 */
export const PlainRulesModel = /* @__PURE__ */ Schema.Struct({
	adding: Schema.NullOr(Schema.String),
	draft: Schema.String,
	problem: Schema.NullOr(Schema.String),
	sent: Schema.NullOr(Schema.Struct({ list: Schema.String, text: Schema.String })),
})
export type PlainRulesModel = typeof PlainRulesModel.Type

export const PlainRulesMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedAdd: { list: Schema.String },
	ClickedCase: { id: Schema.String },
	UpdatedDraft: { text: Schema.String },
	SubmittedRule: { list: Schema.String, text: Schema.String },
	ClickedCancel: {},
	PressedEscapeInDraft: {},
	ClickedRemove: { list: Schema.String, id: Schema.String },
	CompletedFocus: {},
})

export const PlainRulesEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person wrote a new rule into a list */
	RequestedAdd: { list: Schema.String, text: Schema.String },
	/** the person removed a rule */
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
	if (!canEdit(props)) {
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
	canEdit(props) && listOf(props, listId)?.rules.some((r) => r.id === id && !isPending(props.outcomes, r.id)) === true

const RuleDraft = /* @__PURE__ */ Html.ref("Rules.draft", "textarea")
const AddButton = /* @__PURE__ */ Html.ref("Rules.add", "button")

const sameRule = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()

/** Where the last rule sent to a list stands: still on its way, refused with a reason, or landed. */
const sentState = (props: PlainRulesProps, model: PlainRulesModel, list: RuleList) => {
	const sent = model.sent?.list === list.id ? model.sent : null
	if (sent === null || list.rules.some((r) => sameRule(r.text, sent.text))) return null
	const outcome = props.outcomes?.findLast((o) => o.request === list.id)
	return outcome?._tag === "Refused"
		? ({ _tag: "refused", text: sent.text, reason: refusalOf(outcome) } as const)
		: outcome?._tag === "Accepted"
			? null
			: ({ _tag: "adding", text: sent.text } as const)
}

/** The list whose form is open, or whose rule is on its way: where focus goes back to. */
const formList = (model: PlainRulesModel) => model.adding ?? model.sent?.list ?? null
const focusAdd = (list: string) => HtmlCommand.focus(AddButton.at(list), () => PlainRulesMessage.CompletedFocus())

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
			readOnly: canEdit(props) ? null : (props.readOnlyReason ?? "Read-only"),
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
			enabled: (_model, props) => canEdit(props) && props.lists.some((l) => !full(l)),
			check: (_model, props, message: { readonly list: string; readonly text: string }) =>
				ruleProblem(props, message.list, message.text),
			settled: (_model, props, message: { readonly list: string; readonly text: string }) =>
				listOf(props, message.list)?.rules.some((r) => r.text.trim() === message.text.trim()) === true ||
				refusalIn(props.outcomes) !== null,
		},
		ClickedRemove: {
			description: "Remove a rule. Target: { list, id, text } as in the snapshot.",
			consequential: true,
			targetOf: (_model, props, message: { readonly list: string; readonly id: string }) => ({
				list: message.list,
				id: message.id,
				text: listOf(props, message.list)?.rules.find((r) => r.id === message.id)?.text ?? null,
			}),
			enabled: (_model, props) => canEdit(props) && props.lists.some((l) => l.rules.length > 0),
			check: (_model, props, message: { readonly list: string; readonly id: string }) =>
				removable(props, message.list, message.id) ? undefined : `There's no rule ${message.id} to remove in ${message.list}.`,
			settled: (_model, props, message: { readonly list: string; readonly id: string }) =>
				listOf(props, message.list)?.rules.some((r) => r.id === message.id) !== true || refusalIn(props.outcomes) !== null,
		},
	},
})

/** Rules written as sentences, in named lists, with recent held actions to write a rule from. */
export const PlainRules = /* @__PURE__ */ Html.component({
	name: "PlainRules",
	props: PlainRulesProps,
	model: PlainRulesModel,
	message: PlainRulesMessage,
	events: PlainRulesEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ adding: null, draft: "", problem: null, sent: null }),
	subscriptions: ($) => [PlainRulesAgent($)],
	update: {
		ClickedAdd: ($, { list }) => {
			const target = listOf($.props, list)
			return canEdit($.props) && target !== undefined && !full(target)
				? $.evolve({ adding: list, draft: "", problem: null, sent: null }).run(
						HtmlCommand.focus(RuleDraft, () => PlainRulesMessage.CompletedFocus()),
					)
				: $.model
		},
		ClickedCase: ($, { id }) => {
			const found = $.props.recent?.find((c) => c.id === id)
			const target = found === undefined ? undefined : listOf($.props, found.list)
			return canEdit($.props) && found !== undefined && target !== undefined && !full(target)
				? $.evolve({ adding: found.list, draft: found.suggestion ?? found.text, problem: null, sent: null }).run(
						HtmlCommand.focus(RuleDraft, () => PlainRulesMessage.CompletedFocus()),
					)
				: $.model
		},
		// editing a refused rule reopens its form for good: it's a draft again
		UpdatedDraft: ($, { text }) =>
			$.evolve({ draft: text, problem: null, adding: $.model.sent?.list ?? $.model.adding, sent: null }),
		SubmittedRule: ($, { list, text }) => {
			const problem = ruleProblem($.props, list, text)
			// the draft stays in the Model until the rule lands, so a refusal hands it back intact
			return problem === undefined
				? $.evolve({ adding: null, draft: text.trim(), problem: null, sent: { list, text: text.trim() } })
						.emit(PlainRulesEvents.RequestedAdd({ list, text: text.trim() }))
						.run(focusAdd(list))
				: $.evolve({ problem })
		},
		ClickedCancel: ($) => {
			const list = formList($.model)
			const step = $.evolve({ adding: null, draft: "", problem: null, sent: null })
			return list === null ? step : step.run(focusAdd(list))
		},
		PressedEscapeInDraft: ($) => {
			const list = formList($.model)
			const step = $.evolve({ adding: null, draft: "", problem: null, sent: null })
			return list === null ? step : step.run(focusAdd(list))
		},
		ClickedRemove: ($, { list, id }) =>
			removable($.props, list, id) ? $.emit(PlainRulesEvents.RequestedRemove({ list, id })).run(focusAdd(list)) : $.model,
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
			!canEdit(props) &&
				h.p.attrs({ role: "note", ...sx(styles.note) }).children(props.readOnlyReason ?? t(h, "rules.youCanTChange")),
			refusalIn(props.outcomes) !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusalIn(props.outcomes)),
			h.div.attrs(sx(styles.lists)).children(
				...props.lists.map((list) => {
					const listId = `${base}-${list.id}`
					const adding = model.adding === list.id
					const isFull = full(list)
					const over = model.draft.trim().length > max
					const sending = sentState(props, model, list)
					// a refused rule comes back as an open form with the words as they were
					const formOpen = adding || sending?._tag === "refused"
					const problem = model.problem ?? (sending?._tag === "refused" ? sending.reason : null)
					return h.section.key(list.id).attrs({ "aria-labelledby": `${listId}-title`, ...sx(styles.list) }).children(
						h.div
							.attrs(sx(styles.listHead))
							.children(
								h.h4.attrs({ id: `${listId}-title`, ...sx(styles.listTitle) }).children(list.label),
								list.limit !== undefined &&
									h.span
										.attrs({
											"aria-label": t(h, "rules.lengthOfLimitRules", { length: list.rules.length, limit: list.limit }),
											...sx(styles.count, isFull && styles.countFull),
										})
										.children(`${list.rules.length} / ${list.limit}`),
							),
						list.description !== undefined && h.p.attrs(sx(styles.description)).children(list.description),
						list.rules.length === 0 && sending?._tag !== "adding"
							? h.p.attrs(sx(styles.empty)).children(t(h, "rules.noRulesYet"))
							: h.ul.attrs(sx(styles.rules)).children(
									...list.rules.map((rule) =>
										h.li
											.key(rule.id)
											.attrs({
												"aria-busy": isPending(props.outcomes, rule.id) ? "true" : undefined,
												...sx(styles.rule, isPending(props.outcomes, rule.id) && styles.rulePending),
											})
											.children(
												h.div
													.attrs(sx(styles.ruleText))
													.children(
														h.p.attrs(sx(styles.sentence)).children(rule.text),
														(rule.actor !== undefined || rule.at !== undefined) &&
															h.p
																.attrs(sx(styles.byline))
																.children(
																	[
																		rule.actor === undefined ? undefined : `Added by ${rule.actor.name}`,
																		rule.at === undefined ? undefined : formatTime(rule.at, props, { month: "short", day: "numeric" }),
																	]
																		.filter((p) => p !== undefined)
																		.join(" · "),
																),
													),
												canEdit(props) &&
													(isPending(props.outcomes, rule.id)
														? h.span.attrs(sx(styles.byline)).children(t(h, "rules.removing"))
														: Button(h, { size: "sm", emphasis: "ghost", style: styles.touch })
																.attrs({ "aria-label": t(h, "rules.removeRuleText", { text: rule.text.slice(0, 60) }) })
																.on("click", PlainRulesMessage.ClickedRemove({ list: list.id, id: rule.id }))
																.children(t(h, "rules.remove"))),
											),
									),
									// the rule just asked for, in place at once, until the app's list has it
									sending?._tag === "adding" &&
										h.li
											.key("sending")
											.attrs({ "aria-busy": "true", ...sx(styles.rule, styles.rulePending) })
											.children(
												h.div
													.attrs(sx(styles.ruleText))
													.children(
														h.p.attrs(sx(styles.sentence)).children(sending.text),
														h.p.attrs(sx(styles.byline)).children(t(h, "rules.adding")),
													),
											),
								),
						formOpen
							? h.form
									.attrs(sx(styles.form))
									.on("submit", () => PlainRulesMessage.SubmittedRule({ list: list.id, text: model.draft }))
									.children(
										h.label.attrs({ for: `${listId}-draft`, ...sx(field.label) }).children(t(h, "rules.newRuleForLabel", { label: list.label })),
										h.textarea
											.ref(RuleDraft)
											.attrs({
												id: `${listId}-draft`,
												name: "rule",
												rows: "3",
												required: "",
												placeholder: list.placeholder,
												"aria-invalid": problem === null && !over ? undefined : "true",
												"aria-describedby": `${listId}-chars${problem === null ? "" : ` ${listId}-problem`}`,
												"aria-keyshortcuts": "Control+Enter Meta+Enter",
												...sx(field.input, styles.textarea),
											})
											.value(model.draft)
											.on("input", ({ value }) => PlainRulesMessage.UpdatedDraft({ text: value }))
											// Escape leaves the form; Ctrl or Cmd+Enter adds the rule, as the button does
											.on(
												"keydown",
												({ key, ctrl, meta, composing }) =>
													composing
														? undefined
														: key === "Escape"
															? PlainRulesMessage.PressedEscapeInDraft()
															: key === "Enter" && (ctrl || meta)
																? PlainRulesMessage.SubmittedRule({ list: list.id, text: model.draft })
																: undefined,
												{ preventDefault: true },
											),
										problem !== null &&
											h.p.attrs({ id: `${listId}-problem`, role: "alert", ...sx(styles.error) }).children(problem),
										h.div
											.attrs(sx(styles.formFoot))
											.children(
												Button(h, { size: "sm", tone: "primary", type: "submit", style: styles.touch }).children(t(h, "rules.addRule")),
												Button(h, { size: "sm", emphasis: "ghost", style: styles.touch })
													.on("click", PlainRulesMessage.ClickedCancel())
													.children(t(h, "rules.cancel")),
												h.span
													.attrs({ id: `${listId}-chars`, ...sx(styles.chars, over && styles.charsOver) })
													.children(`${number(model.draft.trim().length)} / ${number(max)}`),
											),
									)
							: canEdit(props) &&
								h.div.children(
									Button(h, { size: "sm", style: styles.touch })
										.ref(AddButton.at(list.id))
										.disabled(isFull)
										.attrs({ "aria-describedby": isFull ? `${listId}-full` : undefined })
										.on("click", PlainRulesMessage.ClickedAdd({ list: list.id }))
										.children(t(h, "rules.addToLabel", { label: list.label })),
									isFull &&
										h.span
											.attrs({ id: `${listId}-full`, ...sx(styles.note) })
											.children(t(h, "rules.fullRemoveARule")),
								),
					)
				}),
			),
			recent.length > 0 &&
				h.section
					.attrs({ "aria-labelledby": `${base}-recent`, ...sx(styles.recent) })
					.children(
						h.h4.attrs({ id: `${base}-recent`, ...sx(styles.recentTitle) }).children(t(h, "rules.recentlyHeldOrStopped")),
						...recent.map((c) => {
							const target = listOf(props, c.list)
							return h.div
								.key(c.id)
								.attrs(sx(styles.case))
								.children(
									h.p
										.attrs(sx(styles.caseText))
										.children(c.text, h.span.attrs(sx(styles.outcome)).children(` · ${c.result}`)),
									canEdit(props) &&
										target !== undefined &&
										Button(h, { size: "sm", emphasis: "ghost", tone: "primary", style: styles.touch })
											.disabled(full(target))
											.on("click", PlainRulesMessage.ClickedCase({ id: c.id }))
											.children(t(h, "rules.addToLabel", { label: target.label })),
								)
						}),
					),
		)
	},
})
