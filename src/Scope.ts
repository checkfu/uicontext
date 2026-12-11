import { UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { allows, Can } from "./domain/Permission.ts"
import { field } from "./FormControls.ts"
import { sx, liveRegion } from "./Sx.ts"
import { formatNumber } from "./domain/Format.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { scopeLabels } from "./locale/en/scope.ts"

const { t, tParts } = labels(scopeLabels)

// Inherited Settings: settings that inherit downward (organization → workspace → team or channel), showing
// which level a value comes from, with an override control.
//
// - `resolveScope(levels)`: the value that applies, the level it comes from, what would be inherited,
//   and whether an upper level enforces it.
// - `ScopeSetting`: one setting at one level: "Inherit (On, from Organization)" or a value set here,
//   as a native radio group or select. Enforced from above, it's read-only and says by whom.
// - `ScopeTree`: a view of nested links over the scopes, marking those that override something.
//
// Values are strings: "on", "mention-only", "7". The app maps its own types to them.

export const ScopeLevel = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** "Organization", "Engineering team", "#design" */
	label: Schema.String,
	/** the value set at this level; left out to inherit */
	value: Schema.optional(Schema.String),
	/** lower levels can't override it */
	enforced: Schema.optional(Schema.Boolean),
	/** the level's own settings page */
	href: Schema.optional(Schema.String),
})
export type ScopeLevel = typeof ScopeLevel.Type

export interface ResolvedScope {
	/** what applies here; null when no level sets anything */
	readonly value: string | null
	/** the level it comes from */
	readonly source: ScopeLevel | null
	/** what this level would get if it didn't set its own */
	readonly inherited: { readonly value: string; readonly from: ScopeLevel } | null
	/** this level sets a value of its own */
	readonly setHere: boolean
	/** this level's value differs from what it would inherit */
	readonly overridden: boolean
	/** an upper level enforces its value */
	readonly enforcedBy: ScopeLevel | null
}

/** The value at the last level of `levels` (top first), and where it comes from. */
export const resolveScope = (levels: ReadonlyArray<ScopeLevel>): ResolvedScope => {
	const here = levels.at(-1)
	const above = levels.slice(0, -1)
	const enforcedBy = above.find((l) => l.enforced === true && l.value !== undefined) ?? null
	const fromAbove = above.findLast((l) => l.value !== undefined)
	const inherited =
		enforcedBy !== null
			? { value: enforcedBy.value as string, from: enforcedBy }
			: fromAbove === undefined
				? null
				: { value: fromAbove.value as string, from: fromAbove }
	const setHere = here?.value !== undefined && enforcedBy === null
	if (setHere && here !== undefined) {
		return {
			value: here.value as string,
			source: here,
			inherited,
			setHere,
			overridden: inherited !== null && inherited.value !== here.value,
			enforcedBy,
		}
	}
	return {
		value: inherited?.value ?? null,
		source: inherited?.from ?? null,
		inherited,
		setHere: false,
		overridden: false,
		enforcedBy,
	}
}

export const ScopeOption = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** an example of what it does: "Replies only when someone @-mentions it" */
	description: Schema.optional(Schema.String),
	/** why it can't be chosen here: "Your organization requires review" */
	lockedReason: Schema.optional(Schema.String),
})
export type ScopeOption = typeof ScopeOption.Type

export const ScopeSettingProps = /* @__PURE__ */ Schema.Struct({
	/** this setting's id for agents, unique on the page: "scope-design-participation" */
	agentId: Schema.optional(Schema.String),
	/** "Respond automatically" */
	label: Schema.String,
	/** a sentence under the label about what the setting does */
	description: Schema.optional(Schema.String),
	/** the values to choose from, each with an example and why it may be locked */
	options: Schema.Array(ScopeOption),
	/** top level first; the last is the level being edited */
	levels: Schema.NonEmptyArray(ScopeLevel),
	/** radios for a few options, a select for many */
	control: Schema.optional(Schema.Literals(["radio", "select"])),
	/** what the viewer may do here: "edit" changes the value at this level */
	can: Can(["edit"]),
	/** why it's read-only: "Only owners change this" */
	readOnlyReason: Schema.optional(Schema.String),
	/** what an agent's change is: consequential (the default) for settings that change what others get */
	consequential: Schema.optional(Schema.Boolean),
	/**
	 * the app's answer to the last request: "inherit" for `RequestedInherit`, "value" for
	 * `RequestedChange`. Pending shows "Saving…"; a refusal shows its reason.
	 */
	outcome: Schema.optional(Outcome),
})
export type ScopeSettingProps = typeof ScopeSettingProps.Type

const canEdit = (props: ScopeSettingProps) => allows(props.can, "edit")

export const ScopeSettingMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedInherit: {},
	PickedValue: { value: Schema.String },
})

export const ScopeSettingEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** stop setting a value here */
	RequestedInherit: {},
	/** set this value at the level being edited */
	RequestedChange: { value: Schema.String },
})

const INHERIT = "\u0000inherit"

const optionLabel = (props: ScopeSettingProps, value: string | null) =>
	value === null ? "Not set" : (props.options.find((o) => o.value === value)?.label ?? value)

const here = (props: ScopeSettingProps) => props.levels.at(-1) as ScopeLevel

const editable = (props: ScopeSettingProps) =>
	canEdit(props) && pendingOf(props.outcome) === null && resolveScope(props.levels).enforcedBy === null

const valueProblem = (props: ScopeSettingProps, value: string) => {
	const option = props.options.find((o) => o.value === value)
	if (option === undefined) {
		return `There's no option ${value}.`
	}
	return option.lockedReason
}

/** Agents read the value, where it comes from and what's inherited, and can set or clear it here. */
const ScopeSettingAgent = Agent.contract({
	component: "ScopeSetting",
	message: ScopeSettingMessage,
	id: (props: ScopeSettingProps) => props.agentId ?? `scope:${here(props).id}:${props.label}`,
	label: (_model: null, props) => `${props.label} for ${here(props).label}`,
	snapshot: {
		schema: Schema.Struct({
			value: Schema.NullOr(Schema.String),
			from: Schema.NullOr(Schema.String),
			setHere: Schema.Boolean,
			inherited: Schema.NullOr(Schema.Struct({ value: Schema.String, from: Schema.String })),
			enforcedBy: Schema.NullOr(Schema.String),
			readOnly: Schema.NullOr(Schema.String),
		}),
		from: (_model, props) => {
			const resolved = resolveScope(props.levels)
			return {
				value: resolved.value,
				from: resolved.source?.label ?? null,
				setHere: resolved.setHere,
				inherited:
					resolved.inherited === null ? null : { value: resolved.inherited.value, from: resolved.inherited.from.label },
				enforcedBy: resolved.enforcedBy?.label ?? null,
				readOnly: canEdit(props) ? null : (props.readOnlyReason ?? "Read-only"),
			}
		},
	},
	choices: (_model, props) =>
		props.options.flatMap((o) => (o.lockedReason === undefined ? [{ value: o.value, label: o.label }] : [])),
	actions: {
		PickedValue: {
			description: "Set a value at this level (value from page_query). Target: { value, setHere } as in the snapshot.",
			consequential: (_model, props) => props.consequential !== false,
			target: (_model, props) => {
				const resolved = resolveScope(props.levels)
				return { value: resolved.value, setHere: resolved.setHere }
			},
			enabled: (_model, props) => editable(props),
			check: (_model, props, message: { readonly value: string }) => valueProblem(props, message.value),
			settled: (_model, props, message: { readonly value: string }) =>
				(here(props).value === message.value && pendingOf(props.outcome) === null) || refusalOf(props.outcome) !== null,
		},
		PickedInherit: {
			description: "Stop setting it here and take the inherited value. Target: { value, setHere }.",
			consequential: (_model, props) => props.consequential !== false,
			target: (_model, props) => {
				const resolved = resolveScope(props.levels)
				return { value: resolved.value, setHere: resolved.setHere }
			},
			enabled: (_model, props) => editable(props) && props.levels.length > 1 && here(props).value !== undefined,
			settled: (_model, props) => (here(props).value === undefined && pendingOf(props.outcome) === null) || refusalOf(props.outcome) !== null,
		},
	},
})

const styles = stylex.create({
	root: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		minWidth: 0,
		margin: 0,
		padding: 0,
		borderWidth: 0,
		color: color.fg,
		fontSize: font.base,
	},
	head: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", padding: 0 },
	label: { fontWeight: weight.medium, fontSize: font.sm },
	description: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	source: {
		display: "inline-flex",
	// a finger gets 44px around it
	position: { default: null, "@media (pointer: coarse)": "relative" },
	"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		alignItems: "center",
		height: 20,
		paddingInline: space.sm,
		borderRadius: corner.pill,
		fontSize: font.xs,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
		backgroundColor: color.selected,
		color: color.muted,
	},
	sourceHere: {
		backgroundColor: tint.accentSoft,
		color: color.accent,
	},
	sourceEnforced: {
		backgroundColor: tint.warningSoft,
		color: color.warning,
	},
	options: { display: "flex", flexDirection: "column", gap: space.xxs },
	option: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.md,
		minBlockSize: { default: null, "@media (pointer: coarse)": density.control },
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		cursor: "pointer",
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	optionChecked: {
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.raised } },
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	optionDisabled: { cursor: "not-allowed", color: color.faint, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "transparent" } } },
	radio: {
		flexShrink: 0,
		width: 14,
		height: 14,
		marginBlock: space.xxs,
		marginInline: 0,
		accentColor: color.accent,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	optionText: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0 },
	optionLabel: { fontSize: font.sm, fontWeight: weight.medium, lineHeight: leading.label },
	optionHint: { color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	optionLocked: { color: color.faint, fontSize: font.sm },
	inheritLabel: { color: color.muted },
	strong: { color: color.fg, fontWeight: weight.medium },
	chipLink: {
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	select: { alignSelf: "flex-start", minWidth: 220, height: density.control, borderRadius: corner.control },
	note: { margin: 0, color: color.faint, fontSize: font.sm, lineHeight: leading.body },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	// tree
	tree: { margin: 0, paddingInlineStart: 0, listStyle: "none", fontSize: font.sm },
	subtree: { margin: 0, paddingInlineStart: space.xl, listStyle: "none" },
	node: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minHeight: 32,
		paddingInline: space.sm,
		borderRadius: corner.control,
		color: color.fg,
		textDecoration: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	nodeCurrent: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } }, fontWeight: weight.medium },
	nodeLabel: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	overrides: {
		flexShrink: 0,
		paddingInline: space.sm,
		borderRadius: corner.pill,
		backgroundColor: color.selected,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: weight.medium,
		lineHeight: leading.prose,
		fontVariantNumeric: "tabular-nums",
	},
})

/** One setting at one level: inherit, or set a value here. Enforced from above, it's read-only. */
export const ScopeSetting = /* @__PURE__ */ Html.component({
	name: "ScopeSetting",
	props: ScopeSettingProps,
	model: Schema.Null,
	message: ScopeSettingMessage,
	events: ScopeSettingEvents,
	reads: { locale: localeSource },
}).make({
	init: () => null,
	subscriptions: ($) => [ScopeSettingAgent($)],
	update: {
		PickedInherit: ($) =>
			editable($.props) && $.props.levels.length > 1 && here($.props).value !== undefined
				? $.emit(ScopeSettingEvents.RequestedInherit())
				: $.model,
		PickedValue: ($, { value }) =>
			editable($.props) && valueProblem($.props, value) === undefined && here($.props).value !== value
				? $.emit(ScopeSettingEvents.RequestedChange({ value }))
				: $.model,
	},
	view: (h) => {
		const props = h.props
		const level = here(props)
		const resolved = resolveScope(props.levels)
		const canInherit = props.levels.length > 1
		const disabled = !editable(props)
		const base = (props.agentId ?? `scope-${level.id}-${props.label}`).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()
		const describedBy = props.description === undefined ? undefined : `${base}-description`
		const chosen = resolved.setHere ? (level.value as string) : INHERIT
		// the level a value comes from links to that level's settings, from the chip (never inside a label)
		const chip = (l: ScopeLevel, text: string, ...extra: ReadonlyArray<typeof styles.sourceHere>) =>
			l.href === undefined
				? h.span.attrs(sx(styles.source, ...extra)).children(text)
				: h.a.attrs({ href: l.href, ...sx(styles.source, styles.chipLink, ...extra) }).children(text)
		const sourceChip =
			resolved.enforcedBy !== null
				? chip(resolved.enforcedBy, `Enforced by ${resolved.enforcedBy.label}`, styles.sourceEnforced)
				: resolved.setHere
					? resolved.overridden && resolved.inherited !== null
						? chip(resolved.inherited.from, `Overrides ${resolved.inherited.from.label}`, styles.sourceHere)
						: h.span.attrs(sx(styles.source, styles.sourceHere)).children(t(h, "scope.setHere"))
					: resolved.source !== null && chip(resolved.source, `From ${resolved.source.label}`)
		const inheritText = (plain: boolean) =>
			resolved.inherited === null
				? "Inherit (not set above)"
				: plain
					? `Inherit: ${optionLabel(props, resolved.inherited.value)} (from ${resolved.inherited.from.label})`
					: [
							...tParts(h, "scope.inheritValueFrom", { value: h.span.attrs(sx(styles.strong)).children(optionLabel(props, resolved.inherited.value)), label: resolved.inherited.from.label })
								.map((part) => (typeof part === "string" ? h.span.attrs(sx(styles.inheritLabel)).children(part) : part)),
						]
		const radio = (value: string, label: unknown, hint: string | undefined, locked: string | undefined) => {
			const checked = chosen === value
			const off = disabled || locked !== undefined
			return h.label
				.key(value)
				.attrs(sx(styles.option, checked && styles.optionChecked, off && !checked && styles.optionDisabled))
				.children(
					h.input
						.attrs({ type: "radio", name: base, value, ...sx(styles.radio) })
						.checked(checked)
						.disabled(off)
						.on("change", () =>
							value === INHERIT ? ScopeSettingMessage.PickedInherit() : ScopeSettingMessage.PickedValue({ value }),
						),
					h.span
						.attrs(sx(styles.optionText))
						.children(
							h.span.attrs(sx(styles.optionLabel)).children(label as string),
							hint !== undefined && h.span.attrs(sx(styles.optionHint)).children(hint),
							locked !== undefined && h.span.attrs(sx(styles.optionLocked)).children(locked),
						),
				)
		}
		const control =
			props.control === "select"
				? h.select
						.attrs({
							"aria-labelledby": `${base}-label`,
							"aria-describedby": describedBy,
							...sx(field.input, styles.select),
						})
						.disabled(disabled)
						.on("change", ({ value }) =>
							value === INHERIT ? ScopeSettingMessage.PickedInherit() : ScopeSettingMessage.PickedValue({ value }),
						)
						.children(
							canInherit &&
								h.option.attrs({ value: INHERIT }).selected(chosen === INHERIT).children(inheritText(true)),
							...props.options.map((o) =>
								h.option
									.key(o.value)
									.attrs({ value: o.value })
									.selected(chosen === o.value)
									.disabled(o.lockedReason !== undefined)
									.children(o.lockedReason === undefined ? o.label : `${o.label} (${o.lockedReason})`),
							),
						)
				: h.div
						.attrs(sx(styles.options))
						.children(
							canInherit && radio(INHERIT, inheritText(false), undefined, undefined),
							...props.options.map((o) => radio(o.value, o.label, o.description, o.lockedReason)),
						)
		return h.fieldset
			.attrs({
				"aria-describedby": describedBy,
				"aria-busy": pendingOf(props.outcome) !== null ? "true" : undefined,
				...sx(styles.root),
			})
			.children(
				h.legend
					.attrs(sx(styles.head))
					.children(h.span.attrs({ id: `${base}-label`, ...sx(styles.label) }).children(props.label), sourceChip),
				props.description !== undefined &&
					h.p.attrs({ id: describedBy, ...sx(styles.description) }).children(props.description),
				control,
				resolved.enforcedBy !== null &&
					h.p
						.attrs(sx(styles.note))
						.children(t(h, "scope.labelSetsThisFor", { label: resolved.enforcedBy.label })),
				resolved.enforcedBy === null &&
					!canEdit(props) &&
					h.p.attrs(sx(styles.note)).children(props.readOnlyReason ?? t(h, "scope.youCanTChange")),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.note) }).children(pendingOf(props.outcome) !== null ? t(h, "scope.saving") : null),
				refusalOf(props.outcome) !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusalOf(props.outcome)),
			)
	},
})

// ---------------------------------------------------------------------------
// ScopeTree
// ---------------------------------------------------------------------------

export interface ScopeNode {
	readonly id: string
	readonly label: string
	readonly href: string
	/** how many settings this scope sets for itself */
	readonly overrides?: number | undefined
	readonly children?: ReadonlyArray<ScopeNode> | undefined
}

/** The scopes as nested links, the current one marked, with how many settings each overrides. */
export const ScopeTree = <M>(
	h: Html.H<M>,
	options: {
		/** what the tree is of, for screen readers: "Workspace and teams" */
		readonly label: string
		/** the scopes, top level first, each with its children */
		readonly nodes: ReadonlyArray<ScopeNode>
		/** the id of the scope being edited, marked as the current page */
		readonly current?: string | undefined
	},
) => {
	const list = (nodes: ReadonlyArray<ScopeNode>, top: boolean): View.Content<M> =>
		h.ul.attrs(sx(top ? styles.tree : styles.subtree)).children(
			...nodes.map((node) => {
				const current = node.id === options.current
				const count = node.overrides ?? 0
				return h.li.key(node.id).children(
					h.a
						.attrs({
							href: node.href,
							"aria-current": current ? "page" : undefined,
							...sx(styles.node, current && styles.nodeCurrent),
						})
						.children(
							h.span.attrs(sx(styles.nodeLabel)).children(node.label),
							count > 0 &&
								h.span
									.attrs({ "aria-label": countLabel(h, count, "override"), ...sx(styles.overrides) })
									.children(formatNumber(count)),
						),
					node.children !== undefined && node.children.length > 0 && list(node.children, false),
				)
			}),
		)
	return h.nav.attrs({ "aria-label": options.label }).children(list(options.nodes, true))
}
