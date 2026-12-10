import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { direction, inlineKey } from "./Direction.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { sx } from "./Sx.ts"
import { color, corner, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { imageCompareLabels } from "./locale/en/imageCompare.ts"

const { t } = labels(imageCompareLabels)

// ImageCompare: two pictures of the same thing, one over the other, with a line to drag between
// them: a photo before and after editing, a page before and after a redesign, a screenshot from the
// last build against this one. Press anywhere on the picture to move the line there and drag; the
// line's handle is a slider, so the arrows move it a step, Shift a tenth, Home and End to the ends.
// Before sits at the start of the line, so it's on the right in right-to-left pages. `vertical`
// stacks them; `modes` adds Side by side, for when a line would hide the difference.
//
//   ImageCompare(h, { props: { label: "Kitchen, before and after",
//     before: { src: old.url, alt: "Kitchen with brown cabinets" },
//     after: { src: now.url, alt: "Kitchen with blue cabinets" }, width: 1600, height: 1100 } })

export const ComparePicture = /* @__PURE__ */ Schema.Struct({
	src: Schema.String,
	alt: Schema.String,
	/** The chip over it: "Before", "v1.4"; Before and After by default. */
	label: Schema.optional(Schema.String),
})
export type ComparePicture = typeof ComparePicture.Type

export const ImageCompareProps = /* @__PURE__ */ Schema.Struct({
	/** What's compared: "Kitchen, before and after". Names the slider and the figure. */
	label: Schema.String,
	before: ComparePicture,
	after: ComparePicture,
	/** The pictures' own size, for the shape of the frame before they load. */
	width: Schema.Number,
	height: Schema.Number,
	/** Where the line starts, 0 to 100 from the start; 50 by default. */
	start: Schema.optional(Schema.Number),
	/** Before above and After below, with the line across. */
	vertical: Schema.optional(Schema.Boolean),
	/** Offer Side by side as well as the line. */
	modes: Schema.optional(Schema.Boolean),
	/** Starts the ids inside it, unique on the page; "compare" by default. */
	id: Schema.optional(Schema.String),
})
export type ImageCompareProps = typeof ImageCompareProps.Type

const ImageCompareMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	Dragged: { at: Schema.Number },
	PressedKey: { key: Schema.String, shift: Schema.Boolean },
	PickedMode: { mode: Schema.Literals(["slide", "side"]) },
})

/** Where on the picture the pointer is, 0 to 100 from the start of the line (or the top), while it's held. */
const HearDrag = /* @__PURE__ */ Mount.makeStream("ImageCompare.HearDrag", {}, (node: HTMLElement) =>
	Stream.callback<typeof ImageCompareMessage.Type>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let held = -1
				let frame = 0
				let last = 0
				const at = (event: PointerEvent) => {
					const r = node.getBoundingClientRect()
					if (node.dataset.vertical !== undefined) return ((event.clientY - r.top) / r.height) * 100
					const f = ((event.clientX - r.left) / r.width) * 100
					return getComputedStyle(node).direction === "rtl" ? 100 - f : f
				}
				const send = (event: PointerEvent) => {
					last = Math.min(100, Math.max(0, at(event)))
					if (frame !== 0) return
					frame = requestAnimationFrame(() => {
						frame = 0
						Queue.offerUnsafe(queue, ImageCompareMessage.Dragged({ at: last }))
					})
				}
				const down = (event: PointerEvent) => {
					if (event.button !== 0) return
					held = event.pointerId
					node.setPointerCapture(event.pointerId)
					send(event)
					// the handle keeps focus, so the keys go on from where the drag ended
					node.querySelector<HTMLElement>("[role=slider]")?.focus({ preventScroll: true })
					event.preventDefault()
				}
				const move = (event: PointerEvent) => {
					if (event.pointerId === held) send(event)
				}
				const up = (event: PointerEvent) => {
					if (event.pointerId === held) held = -1
				}
				node.addEventListener("pointerdown", down)
				node.addEventListener("pointermove", move)
				node.addEventListener("pointerup", up)
				node.addEventListener("pointercancel", up)
				return () => {
					cancelAnimationFrame(frame)
					node.removeEventListener("pointerdown", down)
					node.removeEventListener("pointermove", move)
					node.removeEventListener("pointerup", up)
					node.removeEventListener("pointercancel", up)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	))

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, margin: 0, minInlineSize: 0 },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm },
	caption: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	stage: {
		position: "relative",
		overflow: "hidden",
		borderRadius: corner.card,
		backgroundColor: color.hover,
		cursor: "ew-resize",
		// a vertical swipe still scrolls the page; a sideways one moves the line
		touchAction: "pan-y",
		userSelect: "none",
		WebkitTapHighlightColor: "transparent",
	},
	stageVertical: { cursor: "ns-resize", touchAction: "pan-x" },
	ratio: (r: string) => ({ aspectRatio: r }),
	img: { position: "absolute", inset: 0, display: "block", inlineSize: "100%", blockSize: "100%", objectFit: "cover", pointerEvents: "none" },
	clip: (rest: string) => ({ clipPath: { default: `inset(0 ${rest} 0 0)`, ":dir(rtl)": `inset(0 0 0 ${rest})` } }),
	clipVertical: (rest: string) => ({ clipPath: `inset(0 0 ${rest} 0)` }),
	line: { position: "absolute", insetBlock: 0, inlineSize: 2, marginInlineStart: -1, backgroundColor: color.onMedia, boxShadow: `0 0 0 ${stroke.hairline} ${color.mediaScrim}`, pointerEvents: "none" },
	lineVertical: { insetBlock: "auto", insetInline: 0, inlineSize: "auto", blockSize: 2, marginInlineStart: 0, marginBlockStart: -1 },
	along: (start: string) => ({ insetInlineStart: start }),
	down: (top: string) => ({ insetBlockStart: top }),
	handle: {
		position: "absolute",
		insetBlockStart: "50%",
		display: "grid",
		placeItems: "center",
		inlineSize: 44,
		blockSize: 44,
		marginInlineStart: -22,
		marginBlockStart: -22,
		borderRadius: corner.pill,
		backgroundColor: color.onMedia,
		color: color.mediaStage,
		boxShadow: elevation.raised,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
	},
	handleVertical: { insetBlockStart: "auto", insetInlineStart: "50%" },
	chip: {
		position: "absolute",
		insetBlockStart: space.md,
		paddingBlock: space.xxs,
		paddingInline: space.sm,
		borderRadius: corner.tag,
		backgroundColor: color.mediaScrim,
		color: color.onMedia,
		fontSize: font.xs,
		fontWeight: weight.medium,
		pointerEvents: "none",
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
	},
	chipStart: { insetInlineStart: space.md },
	chipEnd: { insetInlineEnd: space.md },
	chipBottom: { insetBlockStart: "auto", insetBlockEnd: space.md, insetInlineStart: space.md },
	chipHidden: { opacity: 0 },
	side: { display: "grid", gridTemplateColumns: { default: "1fr 1fr", "@media (max-width: 520px)": "1fr" }, gap: space.sm },
	sideFigure: { display: "grid", gap: space.xs, margin: 0 },
	sideImg: { display: "block", inlineSize: "100%", blockSize: "auto", borderRadius: corner.card, objectFit: "cover" },
	sideCaption: { fontSize: font.xs, color: color.muted },
})

const arrows = <M>(h: Html.H<M>, vertical: boolean) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "18", height: "18", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d: vertical ? "M5 6l3-3 3 3M5 10l3 3 3-3" : "M6 5L3 8l3 3M10 5l3 3-3 3", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" }),
	)

const clamp = (n: number) => Math.min(100, Math.max(0, n))

/** Two pictures with a line between them to drag, or side by side. */
export const ImageCompare = /* @__PURE__ */ Html.component({
	name: "ImageCompare",
	props: ImageCompareProps,
	model: Schema.Struct({ at: Schema.Number, mode: Schema.Literals(["slide", "side"]) }),
	message: ImageCompareMessage,
	reads: { locale: localeSource, direction },
}).make({
	init: ({ props }) => ({ at: clamp(props.start ?? 50), mode: "slide" }),
	update: {
		Dragged: ($, { at }) => $.evolve({ at: Math.round(clamp(at) * 10) / 10 }),
		PressedKey: ($, { key, shift }) => {
			// stacked, Up moves the line up; along the line, the arrows follow reading direction
			const k = $.props.vertical === true ? (key === "ArrowUp" ? "ArrowLeft" : key === "ArrowDown" ? "ArrowRight" : key) : inlineKey(key, $.reads.direction)
			const by = shift ? 10 : 1
			const at = $.model.at
			const next = k === "ArrowRight" || k === "ArrowUp" ? at + by
				: k === "ArrowLeft" || k === "ArrowDown" ? at - by
				: k === "PageUp" ? at + 10
				: k === "PageDown" ? at - 10
				: k === "Home" ? 0
				: k === "End" ? 100
				: at
			return $.evolve({ at: clamp(Math.round(next)) })
		},
		PickedMode: ($, { mode }) => $.evolve({ mode }),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "compare"
		const vertical = props.vertical === true
		const beforeLabel = props.before.label ?? "Before"
		const afterLabel = props.after.label ?? "After"
		const at = `${model.at}%`
		const rest = `${(100 - model.at).toFixed(1)}%`
		const ratio = `${props.width} / ${props.height}`
		return h.figure.attrs({ "aria-labelledby": `${base}-label`, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.figcaption.attrs({ id: `${base}-label`, ...sx(styles.caption) }).children(props.label),
				props.modes === true
					? SegmentedControl(h, {
						key: `${base}-mode`,
						label: t(h, "imageCompare.compareBy"),
						size: "sm",
						value: model.mode,
						options: [{ value: "slide", label: t(h, "imageCompare.slider") }, { value: "side", label: t(h, "imageCompare.sideBySide") }],
						onChange: (v) => ImageCompareMessage.PickedMode({ mode: v === "side" ? "side" : "slide" }),
					})
					: null,
			),
			model.mode === "side"
				? h.div.attrs(sx(styles.side)).children(
					[props.before, props.after].map((p, i) =>
						h.figure.key(String(i)).attrs(sx(styles.sideFigure)).children(
							h.img.attrs({ src: p.src, alt: p.alt, width: String(props.width), height: String(props.height), draggable: "false", ...sx(styles.sideImg, styles.ratio(ratio)) }),
							h.figcaption.attrs(sx(styles.sideCaption)).children(i === 0 ? beforeLabel : afterLabel),
						)),
				)
				: h.div
					.attrs({ ...(vertical ? { "data-vertical": "" } : {}), ...sx(styles.stage, vertical && styles.stageVertical, styles.ratio(ratio)) })
					.onMount(HearDrag({}))
					.children(
						h.img.key("after").attrs({ src: props.after.src, alt: props.after.alt, draggable: "false", ...sx(styles.img) }),
						h.img.key("before").attrs({ src: props.before.src, alt: props.before.alt, draggable: "false", ...sx(styles.img, vertical ? styles.clipVertical(rest) : styles.clip(rest)) }),
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.chip, styles.chipStart, model.at < 12 && styles.chipHidden) }).children(beforeLabel),
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.chip, vertical ? styles.chipBottom : styles.chipEnd, model.at > 88 && styles.chipHidden) }).children(afterLabel),
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.line, vertical ? styles.lineVertical : null, vertical ? styles.down(at) : styles.along(at)) }),
						h.div
							.attrs({
								role: "slider",
								tabindex: "0",
								"aria-label": t(h, "imageCompare.labelHowMuchOf", { label: props.label, beforeLabel }),
								"aria-orientation": vertical ? "vertical" : "horizontal",
								"aria-valuemin": "0",
								"aria-valuemax": "100",
								"aria-valuenow": String(Math.round(model.at)),
								"aria-valuetext": `${Math.round(model.at)}% ${beforeLabel}, ${100 - Math.round(model.at)}% ${afterLabel}`,
								...sx(styles.handle, vertical && styles.handleVertical, vertical ? styles.down(at) : styles.along(at)),
							})
							.on("keydown", ({ key, shift }) => (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(key) ? ImageCompareMessage.PressedKey({ key, shift }) : undefined), { preventDefault: true })
							.children(arrows(h, vertical)),
					),
		)
	},
})
