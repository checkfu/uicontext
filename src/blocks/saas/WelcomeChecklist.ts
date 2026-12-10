import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button, buttonStyle } from "../../Button.ts"
import { formatCount } from "../../domain/Format.ts"
import { sx } from "../../Sx.ts"
import { color, corner, elevation, font, leading, motion, space, stroke, tracking, weight, typography, family } from "../../tokens.stylex.ts"
import { PathIcon, checkIcon, type IconPaths, fileIcon, compassIcon, chatIcon, folderIcon } from "./Icons.ts"
import { localeSource } from "../../Locale.ts"

// The first screen of an empty workspace: a short checklist that gets it useful, with how far along
// it is. One step is open at a time, the first one not done, with what it's for and the button
// that does it. A step can be ticked by hand (some happen elsewhere), and the whole list hidden.
// Beside it, a few ways to get help. The app owns what's done: the list asks and reads props.

export const ChecklistStep = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	description: Schema.String,
	/** how long it takes: "2 min" */
	duration: Schema.optional(Schema.String),
	action: Schema.Struct({ label: Schema.String, href: Schema.optional(Schema.String) }),
	done: Schema.Boolean,
})
export type ChecklistStep = typeof ChecklistStep.Type

export const HelpLink = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	description: Schema.String,
	href: Schema.String,
	icon: Schema.Literals(["file", "compass", "chat", "folder"]),
})
export type HelpLink = typeof HelpLink.Type

export const WelcomeChecklistProps = /* @__PURE__ */ Schema.Struct({
	/** the person's first name */
	name: Schema.String,
	workspace: Schema.String,
	steps: Schema.Array(ChecklistStep),
	help: Schema.optional(Schema.Array(HelpLink)),
})
export type WelcomeChecklistProps = typeof WelcomeChecklistProps.Type

export const WelcomeChecklistMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedStep: { id: Schema.String },
	ClickedAction: { id: Schema.String },
	ClickedTick: { id: Schema.String, done: Schema.Boolean },
	ClickedHide: {},
})

export const WelcomeChecklistEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** start a step: its action has no link, so the app opens it */
	RequestedStep: { id: Schema.String },
	/** mark a step done or not done by hand */
	RequestedDone: { id: Schema.String, done: Schema.Boolean },
	/** hide the checklist for good */
	RequestedHide: {},
})

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		boxSizing: "border-box",
		inlineSize: "100%",
		minHeight: "100%",
		color: color.fg,
		fontFamily: family.sans,
	},
	column: { display: "grid", gap: space.xxl, maxWidth: 1040, marginInline: "auto", padding: { default: space.xl, "@container (min-width: 720px)": 40 } },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.xl, flexWrap: "wrap" },
	headText: { display: "grid", gap: space.xs, minWidth: 0 },
	title: { margin: 0, fontSize: font.xxl, fontWeight: weight.semibold, letterSpacing: tracking.display, lineHeight: leading.title, overflowWrap: "anywhere" },
	lede: { margin: 0, fontSize: font.base, color: color.muted, overflowWrap: "anywhere" },
	grid: {
		display: "grid",
		gap: space.xl,
		alignItems: "start",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 820px)": "minmax(0, 1.7fr) minmax(0, 1fr)" },
	},
	card: {
		display: "grid",
		minWidth: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		overflow: "hidden",
	},
	cardHead: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		paddingInline: space.xl,
		paddingBlock: space.lg,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	cardTitle: { margin: 0, fontSize: font.base, fontFamily: typography.cardTitleFamily, fontWeight: typography.cardTitleWeight, letterSpacing: typography.cardTitleTracking, flexGrow: 1 },
	count: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	meter: { display: "block", height: 4, backgroundColor: color.line, overflow: "hidden" },
	meterFill: (fraction: number) => ({
		transform: `scaleX(${fraction})`,
	}),
	meterBar: {
		display: "block",
		height: "100%",
		backgroundColor: color.success,
		transformOrigin: { default: "left", ":dir(rtl)": "right" },
		transitionProperty: "transform",
		transitionDuration: motion.slow,
		transitionTimingFunction: motion.easeOut,
	},
	list: { margin: 0, padding: 0, listStyle: "none" },
	item: { borderBottomWidth: { default: 1, ":last-child": 0 }, borderBottomStyle: "solid", borderBottomColor: color.line },
	row: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", gap: space.lg, paddingInline: space.xl, paddingBlock: space.lg, alignItems: "start" },
	tick: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: 24,
		height: 24,
		marginTop: -1,
		padding: 0,
		borderWidth: 1.5,
		borderStyle: { default: "dashed", ":is([aria-checked=true])": "solid" },
		borderColor: { default: color.controlLine, ":is([aria-checked=true])": color.success },
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":is([aria-checked=true])": color.success },
		color: color.panel,
		cursor: "pointer",
		transitionProperty: "background-color, border-color, transform",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		// a finger gets a bigger target than the drawn circle
		position: "relative",
		"::after": { content: '""', position: "absolute", inset: -8 },
	},
	main: { display: "grid", gap: space.md, minWidth: 0 },
	summary: {
		display: "flex",
		alignItems: "baseline",
		justifyContent: "space-between",
		gap: space.md,
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: "inherit",
		fontFamily: "inherit",
		textAlign: "start",
		cursor: "pointer",
		borderRadius: corner.tag,
		minHeight: { default: null, "@media (pointer: coarse)": 32 },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	stepTitle: { fontSize: font.base, fontWeight: weight.medium, overflowWrap: "anywhere" },
	stepDone: { color: color.muted },
	duration: { fontSize: font.sm, color: color.muted, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	description: { margin: 0, maxWidth: "60ch", fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap" },
	side: { display: "grid", gap: space.md, minWidth: 0 },
	sideTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted },
	help: {
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr)",
		gap: space.lg,
		padding: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		borderRadius: corner.card,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.raised } },
		color: color.fg,
		textDecoration: "none",
		transitionProperty: "background-color, border-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	helpIcon: {
		display: "grid",
		placeItems: "center",
		width: 36,
		height: 36,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		color: color.muted,
	},
	helpText: { display: "grid", gap: space.xxs, minWidth: 0 },
	helpTitle: { fontSize: font.base, fontWeight: weight.medium },
	helpDescription: { fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	doneCard: { display: "grid", justifyItems: "center", gap: space.md, padding: 40, textAlign: "center" },
	doneIcon: { display: "grid", placeItems: "center", width: 48, height: 48, borderRadius: corner.pill, backgroundColor: color.success, color: color.panel },
})

/** The step open by default: the first not done. */
export const firstOpen = (steps: ReadonlyArray<ChecklistStep>) => steps.find((s) => !s.done)?.id ?? null

const helpIcons: Record<HelpLink["icon"], IconPaths> = { file: fileIcon, compass: compassIcon, chat: chatIcon, folder: folderIcon }

export const WelcomeChecklist = /* @__PURE__ */ Html.component({
	name: "WelcomeChecklist",
	props: WelcomeChecklistProps,
	/** the step the person opened; null follows the first not done */
	model: Schema.Struct({ open: Schema.NullOr(Schema.String) }),
	message: WelcomeChecklistMessage,
	events: WelcomeChecklistEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ open: null }),
	update: {
		ClickedStep: ($, { id }) => $.evolve({ open: id }),
		ClickedAction: ($, { id }) => $.emit(WelcomeChecklistEvents.RequestedStep({ id })),
		// ticking a step done moves the list on to the next one
		ClickedTick: ($, { id, done }) => $.evolve({ open: done ? null : id }).emit(WelcomeChecklistEvents.RequestedDone({ id, done })),
		ClickedHide: ($) => $.emit(WelcomeChecklistEvents.RequestedHide()),
	},
	view: (h, { open }) => {
		const props = h.props
		const done = props.steps.filter((s) => s.done).length
		const total = props.steps.length
		const all = total > 0 && done === total
		const current = open !== null && props.steps.some((s) => s.id === open) ? open : firstOpen(props.steps)
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.column)).children(
				h.header.attrs(sx(styles.head)).children(
					h.div.attrs(sx(styles.headText)).children(
						h.h1.attrs(sx(styles.title)).children(all ? `${props.workspace} is ready` : `Welcome, ${props.name}`),
						h.p.attrs(sx(styles.lede)).children(all ? "Everything on the list is done. Your team can take it from here." : `A few steps get ${props.workspace} ready for your team.`),
					),
					Button(h, { emphasis: "ghost", size: "sm" }).on("click", WelcomeChecklistMessage.ClickedHide()).children(all ? "Hide this page" : "Hide checklist"),
				),
				h.div.attrs(sx(styles.grid)).children(
					h.section.attrs({ "aria-labelledby": "welcome-steps-title", ...sx(styles.card) }).children(
						h.div.attrs(sx(styles.cardHead)).children(
							h.h2.attrs({ id: "welcome-steps-title", ...sx(styles.cardTitle) }).children("Get started"),
							h.span.attrs(sx(styles.count)).children(`${done} of ${formatCount(total, "step")} done`),
						),
						h.span.attrs({
							role: "progressbar",
							"aria-label": "Steps done",
							"aria-valuemin": "0",
							"aria-valuemax": String(total),
							"aria-valuenow": String(done),
							...sx(styles.meter),
						}).children(h.span.attrs(sx(styles.meterBar, styles.meterFill(total === 0 ? 0 : done / total)))),
						all
							? h.div.attrs(sx(styles.doneCard)).children(
									h.span.attrs(sx(styles.doneIcon)).children(PathIcon(h, checkIcon, 24)),
									h.p.attrs(sx(styles.stepTitle)).children("All done"),
									h.p.attrs(sx(styles.description)).children("Find these steps again under Help whenever you need them."),
								)
							: h.ol.attrs(sx(styles.list)).children(
									props.steps.map((step) => {
										const expanded = step.id === current
										const panel = `welcome-step-${step.id}`
										return h.li.key(step.id).attrs(sx(styles.item)).children(
											h.div.attrs(sx(styles.row)).children(
												h.button
													.attrs({
														type: "button",
														role: "checkbox",
														"aria-checked": step.done ? "true" : "false",
														"aria-label": `${step.title}: done`,
														...sx(styles.tick),
													})
													.on("click", WelcomeChecklistMessage.ClickedTick({ id: step.id, done: !step.done }))
													.children(step.done && PathIcon(h, checkIcon, 14)),
												h.div.attrs(sx(styles.main)).children(
													h.button
														.attrs({ type: "button", "aria-expanded": expanded ? "true" : "false", "aria-controls": panel, ...sx(styles.summary) })
														.on("click", WelcomeChecklistMessage.ClickedStep({ id: step.id }))
														.children(
															h.span.attrs(sx(styles.stepTitle, step.done && styles.stepDone)).children(step.title),
															step.duration !== undefined && h.span.attrs(sx(styles.duration)).children(step.done ? "Done" : step.duration),
														),
													expanded && h.div.attrs({ id: panel, ...sx(styles.main) }).children(
														h.p.attrs(sx(styles.description)).children(step.description),
														h.div.attrs(sx(styles.actions)).children(
															step.action.href === undefined
																? Button(h, { tone: step.done ? "neutral" : "primary", size: "sm" }).on("click", WelcomeChecklistMessage.ClickedAction({ id: step.id })).children(step.action.label)
																: h.a.attrs({ href: step.action.href, ...sx(...buttonStyle({ tone: step.done ? "neutral" : "primary", size: "sm" })) }).children(step.action.label),
														),
													),
												),
											),
										)
									}),
								),
					),
					props.help !== undefined && props.help.length > 0 && h.aside.attrs({ "aria-labelledby": "welcome-help-title", ...sx(styles.side) }).children(
						h.h2.attrs({ id: "welcome-help-title", ...sx(styles.sideTitle) }).children("Need a hand?"),
						props.help.map((link) =>
							h.a.key(link.id).attrs({ href: link.href, ...sx(styles.help) }).children(
								h.span.attrs(sx(styles.helpIcon)).children(PathIcon(h, helpIcons[link.icon], 18)),
								h.span.attrs(sx(styles.helpText)).children(
									h.span.attrs(sx(styles.helpTitle)).children(link.title),
									h.span.attrs(sx(styles.helpDescription)).children(link.description),
								),
							),
						),
					),
				),
			),
		)
	},
})
