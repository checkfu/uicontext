import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { Dialog } from "./Dialog.ts"
import { direction, inlineKey, mirrorInRtl } from "./Direction.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space } from "./tokens.stylex.ts"

// Lightbox: pictures as thumbnails that open full size, one at a time: a listing's photos, a design
// review's screens, attachments in a thread, a product's gallery. Arrows, a swipe or the strip
// underneath move between them; a click or + zooms in where it lands and moving the pointer looks
// around, while a click again or − zooms out. Escape closes and focus goes back to the thumbnail.
// Each picture has its alt text, a caption and where it came from, and the next and previous load
// ahead.
//
//   Lightbox(h, { props: { label: "Photos of the flat", items: photos },
//     onEmit: { ViewedItem: ({ id }) => Msg.Viewed({ id }) } })

export const LightboxItem = Schema.Struct({
	id: Schema.String,
	src: Schema.String,
	/** What the picture shows, for people who can't see it. */
	alt: Schema.String,
	/** A smaller copy for the thumbnail; `src` by default. */
	thumb: Schema.optional(Schema.String),
	caption: Schema.optional(Schema.String),
	/** Who took it or where it's from. */
	credit: Schema.optional(Schema.String),
	/** Pixels, so the space is kept while it loads. */
	width: Schema.Number,
	height: Schema.Number,
})
export type LightboxItem = typeof LightboxItem.Type

export const LightboxProps = Schema.Struct({
	/** What the pictures are: "Photos of the flat". */
	label: Schema.String,
	items: Schema.Array(LightboxItem),
	/** Thumbnails a row; 4 by default, 2 on a phone. */
	columns: Schema.optional(Schema.Number),
	/** Starts the ids inside it, unique on the page; "lightbox" by default. */
	id: Schema.optional(Schema.String),
})
export type LightboxProps = typeof LightboxProps.Type

export const LightboxEvents = UiSchema.TaggedEnum({
	/** A picture was shown full size. */
	ViewedItem: { id: Schema.String },
})

const LightboxMessage = UiSchema.TaggedEnum({
	OpenedAt: { index: Schema.Number },
	ChangedOpen: { open: Schema.Boolean },
	Went: { index: Schema.Number },
	PressedKey: { key: Schema.String },
	ClickedStage: { x: Schema.Number, y: Schema.Number },
	MovedOnStage: { x: Schema.Number, y: Schema.Number },
	Swiped: { by: Schema.Number },
	ClickedZoom: { zoom: Schema.Boolean },
})

const Thumb = Html.ref("Lightbox.thumb", "button")
const StripThumb = Html.ref("Lightbox.strip", "button")
const silent = () => Component.noop
const ZOOM = 2.5

// Where the pointer is on the picture, as fractions, and whether a press was a swipe. The stage only
// measures; the view draws the zoom from the Model.
const HearStage = Mount.makeStream("Lightbox.HearStage", {}, (node: HTMLElement) =>
	Stream.callback<typeof LightboxMessage.Type>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const at = (event: MouseEvent) => {
					const img = node.querySelector("img")
					const r = (img ?? node).getBoundingClientRect()
					return { x: Math.min(1, Math.max(0, (event.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (event.clientY - r.top) / r.height)) }
				}
				let start: { x: number; y: number } | null = null
				let swiped = false
				const down = (event: PointerEvent) => {
					start = { x: event.clientX, y: event.clientY }
					swiped = false
				}
				const up = (event: PointerEvent) => {
					if (start === null) return
					const dx = event.clientX - start.x
					const dy = event.clientY - start.y
					start = null
					if (node.dataset.zoomed !== undefined || Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return
					swiped = true
					// a swipe toward the start of the line goes on, in either direction of text
					const rtl = getComputedStyle(node).direction === "rtl"
					Queue.offerUnsafe(queue, LightboxMessage.Swiped({ by: (dx < 0) !== rtl ? 1 : -1 }))
				}
				// the click that ends a swipe isn't a zoom
				const click = (event: MouseEvent) => {
					if (swiped) {
						swiped = false
						return
					}
					Queue.offerUnsafe(queue, LightboxMessage.ClickedStage(at(event)))
				}
				let frame = 0
				const move = (event: PointerEvent) => {
					if (node.dataset.zoomed === undefined || frame !== 0) return
					const p = at(event)
					frame = requestAnimationFrame(() => {
						frame = 0
						Queue.offerUnsafe(queue, LightboxMessage.MovedOnStage(p))
					})
				}
				node.addEventListener("pointerdown", down)
				node.addEventListener("pointerup", up)
				node.addEventListener("click", click)
				node.addEventListener("pointermove", move)
				return () => {
					cancelAnimationFrame(frame)
					node.removeEventListener("pointerdown", down)
					node.removeEventListener("pointerup", up)
					node.removeEventListener("click", click)
					node.removeEventListener("pointermove", move)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

const styles = stylex.create({
	grid: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(var(--lightbox-columns), minmax(0, 1fr))", "@media (max-width: 520px)": "repeat(2, minmax(0, 1fr))" },
		gap: space.sm,
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	columns: (n: string) => ({ "--lightbox-columns": n }),
	thumb: {
		display: "block",
		inlineSize: "100%",
		aspectRatio: "4 / 3",
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		overflow: "hidden",
		backgroundColor: color.hover,
		cursor: "zoom-in",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
	},
	thumbImg: {
		display: "block",
		inlineSize: "100%",
		blockSize: "100%",
		objectFit: "cover",
		transitionProperty: "transform",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":is(button:hover > *)": { default: null, "@media (hover: hover) and (pointer: fine)": "scale(1.03)" } },
	},
	// the viewer: dark in both themes, so pictures read as they are
	dialog: {
		inlineSize: { default: "min(100% - 2rem, 1200px)", "@media (max-width: 640px)": "100%" },
		maxInlineSize: "none",
		blockSize: { default: "calc(100dvh - 2rem)", "@media (max-width: 640px)": "100dvh" },
		maxBlockSize: "none",
		padding: 0,
		backgroundColor: "#0d0d0f",
		color: "#f4f4f5",
		colorScheme: "dark",
	},
	viewer: { display: "grid", gridTemplateRows: "auto minmax(0, 1fr) auto auto", blockSize: "100%", minBlockSize: 0, outline: "none" },
	bar: { display: "flex", alignItems: "center", gap: space.sm, paddingBlock: space.sm, paddingInline: space.md },
	count: { flexGrow: 1, fontSize: font.sm, fontVariantNumeric: "tabular-nums", opacity: 0.8 },
	tool: {
		display: "inline-grid",
		placeItems: "center",
		inlineSize: { default: density.control, "@media (pointer: coarse)": 44 },
		blockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": "rgb(255 255 255 / 0.12)" } },
		color: { default: "inherit", ":disabled": "rgb(255 255 255 / 0.35)" },
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": "2px solid #8ab4ff" },
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
	},
	stageWrap: { position: "relative", display: "grid", minBlockSize: 0 },
	stage: { display: "grid", placeItems: "center", minBlockSize: 0, overflow: "hidden", touchAction: "pan-y pinch-zoom", userSelect: "none", cursor: "zoom-in" },
	stageZoomed: { cursor: "zoom-out", touchAction: "none" },
	img: {
		maxInlineSize: "100%",
		maxBlockSize: "100%",
		objectFit: "contain",
		transitionProperty: "transform",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
		"@media (prefers-reduced-motion: reduce)": { transitionDuration: "0s" },
	},
	zoom: (origin: string) => ({ transformOrigin: origin, transform: `scale(${ZOOM})` }),
	side: {
		position: "absolute",
		insetBlockStart: "50%",
		transform: "translateY(-50%)",
		inlineSize: 44,
		blockSize: 44,
		borderRadius: corner.pill,
		backgroundColor: { default: "rgb(0 0 0 / 0.45)", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": "rgb(0 0 0 / 0.7)" } },
		display: { default: "inline-grid", "@media (pointer: coarse)": "none" },
	},
	prev: { insetInlineStart: space.md },
	next: { insetInlineEnd: space.md },
	caption: { display: "grid", gap: space.xxs, paddingBlock: space.sm, paddingInline: space.md, minBlockSize: "2.75rem", fontSize: font.sm, textAlign: "center" },
	credit: { fontSize: font.xs, opacity: 0.7 },
	strip: { display: "flex", gap: space.xs, overflowX: "auto", overscrollBehavior: "contain", paddingBlock: space.sm, paddingInline: space.md, margin: 0, listStyle: "none", scrollbarWidth: "thin", justifyContent: "safe center" },
	stripThumb: {
		flexShrink: 0,
		inlineSize: 56,
		blockSize: 44,
		padding: 0,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: { default: "transparent", ":is([aria-current=true])": "#f4f4f5" },
		borderRadius: corner.tag,
		overflow: "hidden",
		opacity: { default: 0.55, ":is([aria-current=true])": 1, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": 1 } },
		backgroundColor: "transparent",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": "2px solid #8ab4ff" },
		outlineOffset: 1,
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
	},
	stripImg: { display: "block", inlineSize: "100%", blockSize: "100%", objectFit: "cover" },
	ahead: { display: "none" },
})

const icon = <M>(h: Html.H<M>, d: string, mirror = false) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "18", height: "18", fill: "none", "aria-hidden": "true", ...sx(mirror && mirrorInRtl) }).children(
		h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round" }),
	)

/** Thumbnails that open full size in a dark viewer, one at a time, with arrows, swipes, zoom and a strip. */
export const Lightbox = Html.component({
	name: "Lightbox",
	props: LightboxProps,
	model: Schema.Struct({
		open: Schema.Boolean,
		index: Schema.Number,
		zoomed: Schema.Boolean,
		// where the zoom centers, as fractions of the picture
		x: Schema.Number,
		y: Schema.Number,
	}),
	message: LightboxMessage,
	events: LightboxEvents,
	reads: { direction },
}).make({
	init: () => ({ open: false, index: 0, zoomed: false, x: 0.5, y: 0.5 }),
	update: {
		OpenedAt: ($, { index }) => {
			const item = $.props.items[index]
			return item === undefined ? $.model : $.evolve({ open: true, index, zoomed: false }).emit(LightboxEvents.ViewedItem({ id: item.id }))
		},
		ChangedOpen: ($, { open }) => (open ? $.model : $.evolve({ open: false, zoomed: false }).run(HtmlCommand.focus(Thumb.at(String($.model.index)), silent))),
		Went: ($, { index }) => {
			const n = $.props.items.length
			if (n === 0) return $.model
			const i = ((index % n) + n) % n
			return $.evolve({ index: i, zoomed: false, x: 0.5, y: 0.5 })
				.emit(LightboxEvents.ViewedItem({ id: $.props.items[i]!.id }))
				.run(HtmlCommand.scrollIntoView(StripThumb.at(String(i)), silent, { block: "nearest", inline: "nearest" }))
		},
		Swiped: ($, { by }) => {
			const n = $.props.items.length
			const i = (($.model.index + by) % n + n) % n
			return n === 0 ? $.model : $.evolve({ index: i, zoomed: false }).emit(LightboxEvents.ViewedItem({ id: $.props.items[i]!.id }))
		},
		PressedKey: ($, { key }) => {
			const n = $.props.items.length
			const k = inlineKey(key, $.reads.direction)
			const go = (i: number) => {
				const at = ((i % n) + n) % n
				return $.evolve({ index: at, zoomed: false, x: 0.5, y: 0.5 }).emit(LightboxEvents.ViewedItem({ id: $.props.items[at]!.id }))
			}
			if (n === 0) return $.model
			if (k === "ArrowRight") return go($.model.index + 1)
			if (k === "ArrowLeft") return go($.model.index - 1)
			if (k === "Home") return go(0)
			if (k === "End") return go(n - 1)
			if (key === "+" || key === "=") return $.evolve({ zoomed: true })
			if (key === "-" || key === "0") return $.evolve({ zoomed: false, x: 0.5, y: 0.5 })
			// Left and Right stay for moving between pictures; Up and Down look around a zoomed one
			if ($.model.zoomed && key === "ArrowUp") return $.evolve({ y: Math.max(0, $.model.y - 0.1) })
			if ($.model.zoomed && key === "ArrowDown") return $.evolve({ y: Math.min(1, $.model.y + 0.1) })
			return $.model
		},
		ClickedStage: ($, { x, y }) => ($.model.zoomed ? $.evolve({ zoomed: false }) : $.evolve({ zoomed: true, x, y })),
		MovedOnStage: ($, { x, y }) => ($.model.zoomed ? $.evolve({ x, y }) : $.model),
		ClickedZoom: ($, { zoom }) => $.evolve({ zoomed: zoom, ...(zoom ? {} : { x: 0.5, y: 0.5 }) }),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "lightbox"
		const items = props.items
		const n = items.length
		const item = items[model.index]
		const near = n < 2 ? [] : [items[(model.index + 1) % n]!, items[(model.index - 1 + n) % n]!]
		return h.div.children(
			h.ul.attrs({ "aria-label": props.label, ...sx(styles.grid, styles.columns(String(props.columns ?? 4))) }).children(
				items.map((it, i) =>
					h.li.key(it.id).children(
						h.button
							.ref(Thumb.at(String(i)))
							.attrs({ type: "button", "aria-haspopup": "dialog", "aria-label": `${it.alt}, open full size`, ...sx(styles.thumb) })
							.on("click", LightboxMessage.OpenedAt({ index: i }))
							.children(h.img.attrs({ src: it.thumb ?? it.src, alt: "", loading: "lazy", decoding: "async", width: String(it.width), height: String(it.height), ...sx(styles.thumbImg) })),
					)),
			),
			Dialog(h, {
				key: `${base}-viewer`,
				open: model.open,
				onOpenChange: (open) => LightboxMessage.ChangedOpen({ open }),
				title: props.label,
				hideTitle: true,
				size: "lg",
				style: styles.dialog,
				children: item === undefined
					? []
					: h.div.attrs({ tabindex: "-1", ...sx(styles.viewer) }).on("keydown", ({ key, editable }) => (!editable && (key.startsWith("Arrow") || key === "Home" || key === "End" || key === "+" || key === "=" || key === "-" || key === "0") ? LightboxMessage.PressedKey({ key }) : undefined), { preventDefault: true }).children(
						h.div.attrs(sx(styles.bar)).children(
							h.span.attrs({ "aria-live": "polite", ...sx(styles.count) }).children(`${model.index + 1} of ${n}`),
							h.button
								.attrs({ type: "button", "aria-label": model.zoomed ? "Zoom out" : "Zoom in", "aria-pressed": model.zoomed ? "true" : "false", title: model.zoomed ? "Zoom out (−)" : "Zoom in (+)", ...sx(styles.tool) })
								.on("click", LightboxMessage.ClickedZoom({ zoom: !model.zoomed }))
								.children(icon(h, model.zoomed ? "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM14 14l-3.5-3.5M5 7h4" : "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM14 14l-3.5-3.5M5 7h4M7 5v4")),
							h.a.attrs({ href: item.src, download: "", "aria-label": "Download", title: "Download", ...sx(styles.tool) }).children(icon(h, "M8 2v8M4.5 6.5L8 10l3.5-3.5M3 13h10")),
						),
						h.div.attrs(sx(styles.stageWrap)).children(
							h.div
								.attrs({ "data-zoomed": model.zoomed ? "" : undefined, ...sx(styles.stage, model.zoomed && styles.stageZoomed) })
								.onMount(HearStage({}))
								.children(
									h.img.key(item.id).attrs({
										src: item.src,
										alt: item.alt,
										width: String(item.width),
										height: String(item.height),
										draggable: "false",
										...sx(styles.img, model.zoomed && styles.zoom(`${Math.round(model.x * 100)}% ${Math.round(model.y * 100)}%`)),
									}),
								),
							n < 2 ? null : h.button.attrs({ type: "button", "aria-label": "Previous", ...sx(styles.tool, styles.side, styles.prev) }).on("click", LightboxMessage.Went({ index: model.index - 1 })).children(icon(h, "M10 3L5 8l5 5", true)),
							n < 2 ? null : h.button.attrs({ type: "button", "aria-label": "Next", ...sx(styles.tool, styles.side, styles.next) }).on("click", LightboxMessage.Went({ index: model.index + 1 })).children(icon(h, "M6 3l5 5-5 5", true)),
						),
						h.div.attrs(sx(styles.caption)).children(
							h.span.children(item.caption ?? item.alt),
							item.credit === undefined ? null : h.span.attrs(sx(styles.credit)).children(item.credit),
						),
						n < 2
							? null
							: h.ul.attrs({ "aria-label": "All pictures", ...sx(styles.strip) }).children(
								items.map((it, i) =>
									h.li.key(it.id).children(
										h.button
											.ref(StripThumb.at(String(i)))
											.attrs({ type: "button", "aria-label": `${i + 1}: ${it.alt}`, "aria-current": i === model.index ? "true" : undefined, ...sx(styles.stripThumb) })
											.on("click", LightboxMessage.Went({ index: i }))
											.children(h.img.attrs({ src: it.thumb ?? it.src, alt: "", loading: "lazy", ...sx(styles.stripImg) })),
									)),
							),
						// the next and the previous, fetched ahead
						near.map((it) => h.img.key(`ahead-${it.id}`).attrs({ src: it.src, alt: "", "aria-hidden": "true", fetchpriority: "low", ...sx(styles.ahead) })),
					),
			}),
		)
	},
})
