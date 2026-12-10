import { Component, Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../Button.ts"
import { sx } from "../../Sx.ts"
import { anchoredTo, anchorName, followAnchor, withAttr } from "../../Anchor.ts"
import { color, corner, elevation, font, leading, motion, space, stroke, tracking, weight, family } from "../../tokens.stylex.ts"
import { PathIcon, xIcon } from "./Icons.ts"
import { localeSource } from "../../Locale.ts"

// A product tour: one hint at a time, pointing at a real control on the page by its id. The hint
// sits beside its target (CSS anchor positioning, flipping above when there's no room below) and
// rings the target so the eye finds it: each target takes `tourTarget(id, showing)` in its styles; on a phone it docks to the bottom of the screen instead. The
// hint doesn't trap focus or dim the page: the person can use the control it points at. Next takes
// focus when a hint opens, Escape ends the tour, and the app decides when a tour runs.

export const TourStep = /* @__PURE__ */ Schema.Struct({
	/** the id of the element the hint points at */
	target: Schema.String,
	title: Schema.String,
	body: Schema.String,
})
export type TourStep = typeof TourStep.Type

export const TourHintProps = /* @__PURE__ */ Schema.Struct({
	steps: Schema.Array(TourStep),
	/** the step showing, or null when no tour runs */
	step: Schema.NullOr(Schema.Number),
})
export type TourHintProps = typeof TourHintProps.Type

export const TourHintMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ClickedNext: {}, ClickedBack: {}, ClickedEnd: {}, PressedKey: { key: Schema.String } })

export const TourHintEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedStep: { step: Schema.Number },
	/** the tour ended: `finished` when the last step's Done was pressed, otherwise skipped */
	RequestedEnd: { finished: Schema.Boolean },
})

/** Scrolls the hint's target into view and gives the hint's main button (this node) focus. */
const ShowTarget = /* @__PURE__ */ Mount.make("TourHint.ShowTarget", { args: { target: Schema.String } }, (node: HTMLElement, args) =>
	Effect.sync(() => {
		node.ownerDocument.getElementById(args.target)?.scrollIntoView({ block: "nearest", inline: "nearest" })
		node.focus({ preventScroll: true })
	}).pipe(Effect.as(Component.noop)),
)

const ring = stylex.create({
	target: { outlineWidth: 2, outlineStyle: "solid", outlineColor: color.fg, outlineOffset: stroke.focusGap },
})

/**
 * For each element a tour points at: names it as the hint's anchor, and rings it while the hint for
 * it shows. `id` is the element's id, the step's `target`.
 *
 *   Button(h, { style: tourTarget("new-project", tourStep?.target === "new-project") }).attr("id", "new-project")
 */
export const tourTarget = (id: string, showing: boolean) => [anchorName(`tour-${id}`), showing && ring.target]

const styles = stylex.create({
	hint: {
		boxSizing: "border-box",
		position: "fixed",
		inset: "auto",
		top: { default: "anchor(bottom)", "@media (max-width: 520px)": "auto" },

		bottom: { default: "auto", "@media (max-width: 520px)": space.lg },
		insetInlineStart: { default: "anchor(self-start)", "@media (max-width: 520px)": space.lg },
		insetInlineEnd: { default: "auto", "@media (max-width: 520px)": space.lg },
		positionTryFallbacks: "flip-block, flip-inline",
		margin: 0,
		marginTop: { default: space.lg, "@media (max-width: 520px)": 0 },
		width: { default: 320, "@media (max-width: 520px)": "auto" },
		maxWidth: "calc(100vw - 24px)",
		padding: space.xl,
		display: "grid",
		gap: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		fontFamily: family.sans,
		// enters from its target's side; leaves faster
		opacity: { default: 0, ":popover-open": { default: 1, "@starting-style": 0 } },
		transform: { default: `translateY(calc(-1 * ${motion.shift})) scale(${motion.pop})`, ":popover-open": { default: "none", "@starting-style": `translateY(calc(-1 * ${motion.shift})) scale(${motion.pop})` } },
		transitionProperty: "opacity, transform, display, overlay",
		transitionDuration: { default: motion.exit, ":popover-open": motion.enter },
		transitionTimingFunction: motion.easeOut,
		transitionBehavior: "allow-discrete",
	},
	top: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	count: { fontSize: font.xs, fontWeight: weight.medium, color: color.muted, fontVariantNumeric: "tabular-nums", letterSpacing: tracking.label },
	dots: { display: "flex", gap: space.xs },
	dot: { width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.lineStrong },
	dotOn: { backgroundColor: color.fg },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, letterSpacing: tracking.title },
	body: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	foot: { display: "flex", alignItems: "center", gap: space.sm, marginTop: space.xs },
	skip: { marginInlineEnd: "auto" },
	close: { marginInlineEnd: `calc(-1 * ${space.sm})`, marginTop: -6 },
})

export const TourHint = /* @__PURE__ */ Html.component({
	name: "TourHint",
	props: TourHintProps,
	model: Schema.Null,
	message: TourHintMessage,
	events: TourHintEvents,
	reads: { locale: localeSource },
}).make({
	init: () => null,
	update: {
		ClickedNext: ($) => {
			const step = $.props.step
			if (step === null) return $.model
			return step >= $.props.steps.length - 1
				? $.emit(TourHintEvents.RequestedEnd({ finished: true }))
				: $.emit(TourHintEvents.RequestedStep({ step: step + 1 }))
		},
		ClickedBack: ($) => ($.props.step === null || $.props.step === 0 ? $.model : $.emit(TourHintEvents.RequestedStep({ step: $.props.step - 1 }))),
		ClickedEnd: ($) => $.emit(TourHintEvents.RequestedEnd({ finished: false })),
		PressedKey: ($, { key }) => (key === "Escape" ? $.emit(TourHintEvents.RequestedEnd({ finished: false })) : $.model),
	},
	view: (h) => {
		const { steps, step } = h.props
		const current = step === null ? undefined : steps[step]
		if (current === undefined || step === null) return h.div.attr("hidden", "")
		const last = step === steps.length - 1
		const titleId = `tour-title-${step}`
		return h.div
			.key(`${step}:${current.target}`)
			.attrs({ role: "dialog", "aria-modal": "false", "aria-labelledby": titleId, "aria-describedby": `tour-body-${step}`, ...sx(styles.hint, anchoredTo(`tour-${current.target}`)) })
			.popover("manual", true)
			.on("keydown", ({ key }) => TourHintMessage.PressedKey({ key }))
			.onMount(followAnchor(withAttr("id", current.target), { side: "bottom", align: "start", sideOffset: 12, unless: "(max-width: 520px)" }))
			.children(
				h.div.attrs(sx(styles.top)).children(
					h.span.attrs(sx(styles.count)).children(`${step + 1} of ${steps.length}`),
					Button(h, { emphasis: "ghost", size: "sm", iconOnly: true, style: styles.close })
						.attr("aria-label", "End tour")
						.on("click", TourHintMessage.ClickedEnd())
						.children(PathIcon(h, xIcon, 14)),
				),
				h.h2.attrs({ id: titleId, ...sx(styles.title) }).children(current.title),
				h.p.attrs({ id: `tour-body-${step}`, ...sx(styles.body) }).children(current.body),
				h.div.attrs(sx(styles.foot)).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.dots, styles.skip) }).children(steps.map((_, i) => h.span.key(String(i)).attrs(sx(styles.dot, i === step && styles.dotOn)))),
					step > 0 && Button(h, { emphasis: "ghost", size: "sm" }).on("click", TourHintMessage.ClickedBack()).children("Back"),
					Button(h, { tone: "primary", size: "sm" }).onMount(ShowTarget({ target: current.target })).on("click", TourHintMessage.ClickedNext()).children(last ? "Done" : "Next"),
				),
			)
	},
})
