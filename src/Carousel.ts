import { Mount, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { color, corner, density, elevation, motion, space, stroke } from "./tokens.stylex.ts"
import { direction, inlineKey, mirrorInRtl } from "./Direction.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeSource } from "./Locale.ts"
import { carouselLabels } from "./locale/en/carousel.ts"

const { t } = labels(carouselLabels)

// Carousel: a row of slides you swipe, scroll or step through: product shots, onboarding cards,
// templates to start from. It's a native scroll-snap row, so a finger, a trackpad and a scroll wheel
// move it with the platform's own momentum; the arrows, the dots and the arrow keys snap to a slide.
// The carousel keeps which slide is in view, read from the scroll position, so swiping and the
// buttons never disagree.
//
//   Carousel(h, { label: "Templates", items: templates, itemKey: (t) => t.id,
//     slide: (t) => TemplateCard(h, t), perView: 3 })
//
// In a narrow container a multi-slide row shows one slide and a peek of the next.

const CarouselMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	Scrolled: { index: Schema.Number, atStart: Schema.Boolean, atEnd: Schema.Boolean },
	ClickedPrevious: {},
	ClickedNext: {},
	ClickedDot: { index: Schema.Number },
	PressedKey: { key: Schema.String },
})

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches

const slidesOf = (track: HTMLElement) => [...track.children].filter((c): c is HTMLElement => c instanceof HTMLElement)

/**
 * Reports which slide is in view as the row scrolls, and scrolls to the slide `target` names each
 * time `nonce` changes. The first args are where it starts, so a fresh mount doesn't scroll.
 */
const TrackCarousel = /* @__PURE__ */ Mount.makeStream(
	"Carousel.TrackCarousel",
	{ args: { target: Schema.Number, nonce: Schema.Number } },
	(track: HTMLElement, _args, changes) =>
		Stream.callback<typeof CarouselMessage.Type>((queue) =>
			Effect.gen(function*() {
				let frame = 0
				let last = ""
				const report = () => {
					frame = 0
					const slides = slidesOf(track)
					const left = Math.abs(track.scrollLeft)
					const origin = slides[0]?.offsetLeft ?? 0
					let index = 0
					let best = Infinity
					slides.forEach((slide, i) => {
						// slides run leftward in right-to-left text, so offsets count from the first either way
						const distance = Math.abs(Math.abs(slide.offsetLeft - origin) - left)
						if (distance < best) {
							best = distance
							index = i
						}
					})
					const atStart = left <= 1
					const atEnd = left + track.clientWidth >= track.scrollWidth - 1
					const key = `${index}:${atStart}:${atEnd}`
					if (key === last) return
					last = key
					Queue.offerUnsafe(queue, CarouselMessage.Scrolled({ index, atStart, atEnd }))
				}
				const onScroll = () => {
					if (frame === 0) frame = requestAnimationFrame(report)
				}
				const resize = new ResizeObserver(onScroll)
				yield* Effect.acquireRelease(
					Effect.sync(() => {
						track.addEventListener("scroll", onScroll, { passive: true })
						resize.observe(track)
						report()
					}),
					() =>
						Effect.sync(() => {
							track.removeEventListener("scroll", onScroll)
							resize.disconnect()
							cancelAnimationFrame(frame)
						}),
				)
				yield* Effect.forkScoped(
					Stream.runForEach(Stream.drop(changes, 1), ({ target }) =>
						Effect.sync(() => {
							const slides = slidesOf(track)
							const slide = slides[Math.max(0, Math.min(slides.length - 1, target))]
							if (slide === undefined) return
							track.scrollTo({ left: slide.offsetLeft - (slides[0]?.offsetLeft ?? 0), behavior: reduced() ? "auto" : "smooth" })
						})),
				)
			})
		),
)

/** The slide a move starts from: where a scroll under way is headed, or the one in view. */
const from = (model: { readonly index: number; readonly target: number; readonly moving: boolean }) => (model.moving ? model.target : model.index)

/**
 * The headless carousel: it keeps the slide in view and draws nothing. Apply its parts to your own
 * markup: `root`, `track` around the slides, `slide` on each, and `previous`, `next` and `dot` buttons.
 */
export const CarouselParts = /* @__PURE__ */ Html.component({
	name: "Carousel",
	props: Schema.Struct({
		/** How many slides. */
		count: Schema.Number,
		/** What the slides are, for assistive technology: "Product photos". */
		label: Schema.String,
	}),
	model: Schema.Struct({ index: Schema.Number, atStart: Schema.Boolean, atEnd: Schema.Boolean, target: Schema.Number, nonce: Schema.Number, moving: Schema.Boolean }),
	message: CarouselMessage,
	reads: { locale: localeSource, direction },
	restore: false,
}).make({
	init: () => ({ index: 0, atStart: true, atEnd: false, target: 0, nonce: 0, moving: false }),
	update: {
		Scrolled: ($, { index, atStart, atEnd }) => $.evolve({ index, atStart, atEnd, moving: (m) => m && index !== $.model.target && !(atEnd && $.model.target > index) && !(atStart && $.model.target < index) }),
		// presses faster than the scroll count from where the last one is headed, so five presses move five slides
		ClickedPrevious: ($) => $.evolve({ target: Math.max(0, from($.model) - 1), nonce: (n) => n + 1, moving: true }),
		ClickedNext: ($) => ($.model.atEnd && !$.model.moving ? $.model : $.evolve({ target: Math.min($.props.count - 1, from($.model) + 1), nonce: (n) => n + 1, moving: true })),
		ClickedDot: ($, { index }) => $.evolve({ target: index, nonce: (n) => n + 1, moving: true }),
		PressedKey: ($, { key: pressed }) => {
			const key = inlineKey(pressed, $.reads.direction)
			const last = $.props.count - 1
			const at = from($.model)
			const target = key === "ArrowLeft" ? Math.max(0, at - 1) : key === "ArrowRight" ? Math.min(last, at + 1) : key === "Home" ? 0 : last
			return $.evolve({ target, nonce: (n) => n + 1, moving: true })
		},
	},
	parts: (p, model) => ({
		index: model.index,
		atStart: model.atStart,
		atEnd: model.atEnd,
		root: p.part((b) => b.attrs({ role: "region", "aria-roledescription": t(p, "carousel.carousel"), "aria-label": p.props.label })),
		track: p.part("div", (b) =>
			b
				.attrs({ tabindex: "0", "aria-label": t(p, "carousel.labelUseTheArrow", { label: p.props.label }) })
				.on("keydown", ({ key, alt, ctrl, meta }) =>
					!alt && !ctrl && !meta && (key === "ArrowLeft" || key === "ArrowRight" || key === "Home" || key === "End") ? CarouselMessage.PressedKey({ key }) : undefined, { preventDefault: true })
				.onMount(TrackCarousel({ target: model.target, nonce: model.nonce }))),
		slide: p.part((b, index: number) =>
			b.attrs({ role: "group", "aria-roledescription": t(p, "carousel.slide"), "aria-label": t(p, "carousel.nOfCount", { n: index + 1, count: p.props.count }), "data-current": index === model.index ? "" : undefined })),
		previous: p.part("button", (b) =>
			b.attrs({ type: "button", "aria-label": t(p, "carousel.previousSlide") }).disabled(model.atStart).on("click", CarouselMessage.ClickedPrevious())),
		next: p.part("button", (b) =>
			b.attrs({ type: "button", "aria-label": t(p, "carousel.nextSlide") }).disabled(model.atEnd).on("click", CarouselMessage.ClickedNext())),
		dot: p.part("button", (b, index: number) =>
			b.attrs({ type: "button", "aria-label": t(p, "carousel.slideN", { n: index + 1 }), "aria-current": index === model.index ? "true" : undefined }).on("click", CarouselMessage.ClickedDot({ index }))),
	}),
})

const styles = stylex.create({
	root: { containerType: "inline-size", display: "grid", gap: space.md, minInlineSize: 0, inlineSize: "100%" },
	frame: { position: "relative", minInlineSize: 0 },
	track: {
		// slides measure their offsets from the track
		position: "relative",
		display: "flex",
		gap: space.lg,
		overflowX: "auto",
		overscrollBehaviorX: "contain",
		scrollSnapType: "x mandatory",
		scrollbarWidth: "none",
		"::-webkit-scrollbar": { display: "none" },
		borderRadius: corner.card,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	slide: {
		flexShrink: 0,
		minInlineSize: 0,
		scrollSnapAlign: "start",
		scrollSnapStop: "always",
	},
	// slides per view; a narrow container shows one and a peek of the next
	per1: { flexBasis: "100%" },
	per2: { flexBasis: { default: `calc((100% - ${space.lg}) / 2)`, "@container (max-width: 480px)": "85%" } },
	per3: { flexBasis: { default: `calc((100% - 2 * ${space.lg}) / 3)`, "@container (min-width: 420.02px) and (max-width: 639px)": `calc((100% - ${space.lg}) / 2)`, "@container (max-width: 420px)": "85%" } },
	per4: { flexBasis: { default: `calc((100% - 3 * ${space.lg}) / 4)`, "@container (min-width: 420.02px) and (max-width: 720px)": `calc((100% - ${space.lg}) / 2)`, "@container (max-width: 420px)": "85%" } },
	arrow: {
		position: "absolute",
		insetBlockStart: "50%",
		display: { default: "inline-flex", "@media (pointer: coarse)": "none" },
		alignItems: "center",
		justifyContent: "center",
		inlineSize: `calc(${density.row} - 4px)`,
		blockSize: `calc(${density.row} - 4px)`,
		marginBlockStart: `calc(-1 * ${space.xl})`,
		padding: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.raised,
		cursor: "pointer",
		// an arrow with nowhere to go fades out instead of sitting there disabled
		opacity: { default: 1, ":disabled": 0 },
		pointerEvents: { default: "auto", ":disabled": "none" },
		transform: { default: null, ":active": `scale(${motion.press})` },
		transitionProperty: "opacity, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	prev: { insetInlineStart: -12 },
	next: { insetInlineEnd: -12 },
	dots: { display: "flex", justifyContent: "center", gap: 0 },
	dot: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		// the dot is small; the button around it is a full target, 24px at least (40 for a finger)
		inlineSize: { default: 24, "@media (pointer: coarse)": density.control },
		blockSize: { default: 24, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		cursor: "pointer",
		WebkitTapHighlightColor: "transparent",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		borderRadius: corner.pill,
		"::after": {
			content: '""',
			inlineSize: 6,
			blockSize: 6,
			borderRadius: corner.pill,
			backgroundColor: color.lineStrong,
			transitionProperty: "background-color, transform",
			transitionDuration: motion.base,
			transitionTimingFunction: motion.easeOut,
		},
	},
	dotCurrent: { "::after": { content: '""', inlineSize: 6, blockSize: 6, borderRadius: corner.pill, backgroundColor: color.fg, transform: "scale(1.25)" } },
})

const Chevron = <M>(h: Html.H<M>, d: string) =>
	h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(mirrorInRtl) })
		.children(h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }))

export interface CarouselOptions<M, A> {
	/** Names the carousel among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What the slides are: "Product photos", "Templates". */
	readonly label: string
	readonly items: ReadonlyArray<A>
	/** A stable key for each item. */
	readonly itemKey: (item: A) => string
	readonly slide: (item: A, index: number) => View.Content<M>
	/** Slides in view at once on a wide container; 1 by default. */
	readonly perView?: 1 | 2 | 3 | 4 | undefined
	/** Dots under the row, one per slide; on by default for one slide per view. */
	readonly dots?: boolean | undefined
	/** StyleX styles applied after the carousel's own. */
	readonly style?: Style | undefined
}

const per = { 1: styles.per1, 2: styles.per2, 3: styles.per3, 4: styles.per4 } as const

export const Carousel = <M, A>(h: Html.H<M>, options: CarouselOptions<M, A>) => {
	const perView = options.perView ?? 1
	const dots = options.dots ?? perView === 1
	const count = options.items.length
	return CarouselParts(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: { count, label: options.label },
		view: (carousel) =>
			carousel.root(h.section).attrs(sx(styles.root, options.style)).children(
				h.div.attrs(sx(styles.frame)).children(
					carousel.track(h.div).attrs(sx(styles.track)).children(
						options.items.map((item, index) =>
							carousel.slide(h.div.key(options.itemKey(item)), index).attrs(sx(styles.slide, per[perView])).children(options.slide(item, index))),
					),
					count > 1 ? carousel.previous(h.button).attrs(sx(styles.arrow, styles.prev)).children(Chevron(h, "M10 4L6 8l4 4")) : null,
					count > 1 ? carousel.next(h.button).attrs(sx(styles.arrow, styles.next)).children(Chevron(h, "M6 4l4 4-4 4")) : null,
				),
				dots && count > 1
					? h.div.attrs(sx(styles.dots)).children(
							options.items.map((item, index) =>
								carousel.dot(h.button.key(options.itemKey(item)), index).attrs(sx(styles.dot, index === carousel.index && styles.dotCurrent))),
						)
					: null,
				// says where you are after a move, once, without reading every slide
				h.div.attrs({ "aria-live": "polite", ...sx(visuallyHidden) }).children(count > 1 ? t(h, "carousel.slideNOfCount", { n: carousel.index + 1, count }) : ""),
			),
	})
}
