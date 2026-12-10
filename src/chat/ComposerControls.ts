import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Menu } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { motionStyles } from "../Motion.ts"
import { sx } from "../Sx.ts"
import { tint } from "../tints.stylex.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, weight } from "../tokens.stylex.ts"
import { iconStroke } from "../IconStroke.ts"
import { only } from "../Emit.ts"
import { labels, localeSource } from "../Locale.ts"
import { composerControlsLabels } from "../locale/en/composerControls.ts"
import { Effort } from "../domain/Chat.ts"

export { Effort }

const english = composerControlsLabels
const { t } = labels(english)
type LabelKey = keyof typeof english

// Composer Controls: the switches that sit in a chat composer beside the model. `ResearchToggle`
// turns research on for the next message: the assistant searches and reads many sources and writes
// a report that cites them. `EffortPicker` sets how hard a reasoning model thinks before it answers:
// a quick answer, or a slower, more careful one. Both are controlled: the app keeps the values.
//
//   Composer(h, { slots: { tools: [
//     ResearchToggle(h, { on: model.research, onToggle: Msg.ToggledResearch({ on: !model.research }) }),
//     EffortPicker(h, { props: { value: model.effort }, onEmit: { RequestedChange: ({ effort }) => Msg.PickedEffort({ effort }) } }),
//   ] } })

const styles = stylex.create({
	pill: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 0,
		height: { default: 32, "@media (pointer: coarse)": density.control },
		minWidth: { default: null, "@media (pointer: coarse)": density.control },
		justifyContent: "center",
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":is([aria-pressed=true])": tint.infoEdge },
		borderRadius: corner.pill,
		backgroundColor: {
			default: "transparent",
			"@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover },
			":is([aria-pressed=true])": tint.infoWash,
		},
		color: { default: color.muted, ":is([aria-pressed=true])": color.info, ":disabled": color.faint },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "background-color, border-color, color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	// on a narrow composer the pill keeps its mark and drops its word
	pillText: { display: { default: "inline", "@container (max-width: 420px)": "none" } },
	trigger: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 0,
		height: density.control,
		minWidth: { default: null, "@media (pointer: coarse)": density.control },
		justifyContent: "center",
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":is([aria-expanded=true])": color.hover },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	bars: { display: "inline-flex", alignItems: "flex-end", gap: space.xxs, height: 12 },
	bar: { width: 3, borderRadius: `calc(${corner.tag} - 5px)`, backgroundColor: color.lineStrong },
	bar0: { height: 5 },
	bar1: { height: 8 },
	bar2: { height: 11 },
	barOn: { backgroundColor: "currentColor" },
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", outline: "none" },
	popup: {
		boxSizing: "border-box",
		width: "min(17rem, calc(100vw - 16px))",
		padding: space.xs,
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		outline: "none",
	},
	heading: { paddingInline: space.md, paddingTop: space.xs, paddingBottom: space.xs, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	item: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) 16px",
		alignItems: "center",
		columnGap: space.md,
		minHeight: { default: `calc(${density.control} + 12px)`, "@media (pointer: coarse)": 52 },
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		cursor: "default",
		outline: "none",
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
	},
	itemText: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0 },
	itemName: { fontSize: font.sm, fontWeight: weight.medium },
	itemHint: { color: color.muted, fontSize: font.xs, lineHeight: leading.label },
	check: { width: 14, height: 14, color: color.fg },
})

const Svg = <M>(h: Html.H<M>, d: string, size = 14) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: String(size), height: String(size), fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
	)

/**
 * "Research", a pill that stays pressed while research is on. `onToggle` is the message a press
 * sends; the app flips its own value.
 */
export const ResearchToggle = <M>(
	h: Html.H<M>,
	options: {
		readonly on: boolean
		readonly onToggle: M
		readonly disabled?: boolean | undefined
		/** "Research" by default */
		readonly label?: string | undefined
	},
) => {
	const label = options.label ?? "Research"
	return h.button
		.attrs({
			type: "button",
			"aria-pressed": options.on ? "true" : "false",
			title: options.on ? t(h, "composerControls.labelIsOnThe", { label }) : t(h, "composerControls.labelSearchAndRead", { label }),
			...sx(styles.pill),
		})
		.disabled(options.disabled === true)
		.on("click", options.onToggle)
		.children(Svg(h, "M7 2.75a4.25 4.25 0 1 0 0 8.5 4.25 4.25 0 0 0 0-8.5z M10.1 10.1l3.15 3.15 M5.25 8.25v-1 M7 8.25V5.5 M8.75 8.25v-2"), h.span.attrs(sx(styles.pillText)).children(label))
}

// --- effort ----------------------------------------------------------------------------------------

export const effortLevels: ReadonlyArray<{ readonly id: Effort; readonly label: LabelKey; readonly hint: LabelKey }> = [
	{ id: "low", label: "composerControls.low", hint: "composerControls.answersAtOnceFor" },
	{ id: "medium", label: "composerControls.medium", hint: "composerControls.thinksFirstRightFor" },
	{ id: "high", label: "composerControls.high", hint: "composerControls.thinksLongestForHardProblems" },
]

export const EffortPickerProps = /* @__PURE__ */ Schema.Struct({
	value: Effort,
	disabled: Schema.optional(Schema.Boolean),
	/** this picker's id for agents, unique on the page */
	agentId: Schema.optional(Schema.String),
	/** open upward, as from a composer at the bottom of the screen */
	side: Schema.optional(Schema.Literals(["top", "bottom"])),
})
export type EffortPickerProps = typeof EffortPickerProps.Type

const EffortPickerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedOpenMenu: {},
	RequestedCloseMenu: {},
	PickedEffort: { value: Schema.String },
})

export const EffortPickerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedChange: { effort: Effort },
})

const EffortPickerModel = /* @__PURE__ */ Schema.Struct({ open: Schema.Boolean })
type EffortPickerModel = typeof EffortPickerModel.Type

const EffortPickerAgent = Agent.contract({
	component: "EffortPicker",
	message: EffortPickerMessage,
	id: (props: EffortPickerProps) => props.agentId ?? "effort-picker",
	label: () => "Effort",
	snapshot: { schema: Schema.Struct({ value: Effort }), from: (_model: EffortPickerModel, props) => ({ value: props.value }) },
	choices: () => effortLevels.map((l) => ({ value: l.id, label: english[l.label] })),
	actions: {
		PickedEffort: {
			description: "Set how hard the model thinks before it answers: low, medium or high",
			enabled: (_model, props) => props.disabled !== true,
			check: (_model, _props, m: { readonly value: string }) => (effortLevels.some((l) => l.id === m.value) ? undefined : `${m.value} isn't an effort level.`),
			settled: (_model, props, m: { readonly value: string }) => props.value === m.value,
		},
	},
})

/** "Medium", with three bars filled to the level; a menu of the levels, each with what it's for. */
export const EffortPicker = /* @__PURE__ */ Html.component({
	name: "EffortPicker",
	props: EffortPickerProps,
	model: EffortPickerModel,
	message: EffortPickerMessage,
	events: EffortPickerEvents,
	reads: { locale: localeSource },
	restore: () => ({ open: false }),
}).make({
	init: () => ({ open: false }),
	subscriptions: ($) => [EffortPickerAgent($)],
	update: {
		RequestedOpenMenu: ($) => ($.props.disabled === true ? $.model : $.evolve({ open: true })),
		RequestedCloseMenu: ($) => $.evolve({ open: false }),
		PickedEffort: ($, { value }) => {
			const level = effortLevels.find((l) => l.id === value)
			return level === undefined || level.id === $.props.value || $.props.disabled === true
				? $.evolve({ open: false })
				: $.evolve({ open: false }).emit(EffortPickerEvents.RequestedChange({ effort: level.id }))
		},
	},
	view: (h, model) => {
		const index = Math.max(0, effortLevels.findIndex((l) => l.id === h.props.value))
		const current = effortLevels[index]!
		return Menu(h, {
			props: {
				open: model.open,
				items: effortLevels.map((l) => ({ value: l.id, label: t(h, l.label), checked: l.id === h.props.value })),
				side: h.props.side ?? "top",
				align: "start",
				sideOffset: 6,
			},
			onEmit: only({
				RequestedOpen: () => EffortPickerMessage.RequestedOpenMenu(),
				RequestedClose: () => EffortPickerMessage.RequestedCloseMenu(),
				Picked: ({ value }) => EffortPickerMessage.PickedEffort({ value }),
			}),
			view: (menu) =>
				h.div.children(
					menu
						.trigger({ element: h.button })
						.attrs({ "aria-label": t(h, "composerControls.effortLabel", { label: t(h, current.label) }), title: t(h, "composerControls.howHardTheModel"), "aria-disabled": h.props.disabled === true ? "true" : undefined, ...sx(styles.trigger) })
						.children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.bars) }).children(
								...[styles.bar0, styles.bar1, styles.bar2].map((height, i) => h.span.key(String(i)).attrs(sx(styles.bar, height, i <= index && styles.barOn))),
							),
							// the bars say it on a narrow composer; the label names it for screen readers
							h.span.attrs(sx(styles.pillText)).children(t(h, current.label)),
						),
					menu.positioner(h.div).attrs(sx(styles.positioner)).children(
						menu.popup(h.div).attrs(sx(motionStyles.popup, styles.popup)).children(
							h.div.attrs({ "aria-hidden": "true", ...sx(styles.heading) }).children(t(h, "composerControls.effort")),
							...effortLevels.map((l) =>
								menu.item({ element: h.div, value: l.id }).key(l.id).attrs(sx(styles.item)).children(
									h.span.attrs(sx(styles.itemText)).children(
										h.span.attrs(sx(styles.itemName)).children(t(h, l.label)),
										h.span.attrs(sx(styles.itemHint)).children(t(h, l.hint)),
									),
									l.id === h.props.value
										? h.svg.attrs({ viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.check) }).children(
											h.path.attrs({ d: "M3.5 8.5l3 3 6-7", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w160) }),
										)
										: h.span,
								),
							),
						),
					),
				),
		})
	},
})
