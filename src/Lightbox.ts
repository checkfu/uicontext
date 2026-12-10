import { Component, Mount } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Stream } from "effect"
import { Dialog } from "./Dialog.ts"
import { inlineKey, mirrorInRtl } from "./Direction.ts"
import { LightboxCoreMessage, LightboxEvents, LightboxItem, LightboxLogic, LightboxProps, ZOOM } from "./Lightbox.core.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "./tokens.stylex.ts"
import { labels } from "./Locale.ts"
import { lightboxLabels } from "./locale/en/lightbox.ts"

const { t } = labels(lightboxLabels)

// Lightbox: pictures as thumbnails that open full size, one at a time: a listing's photos, a design
// review's screens, attachments in a thread, a product's gallery. Arrows, a swipe or the strip
// underneath move between them; a click or + zooms in where it lands and moving the pointer looks
// around, while a click again or − zooms out. Escape closes and focus goes back to the thumbnail.
// Each picture has its alt text, a caption and where it came from, and the next and previous load
// ahead.
//
//   Lightbox(h, { props: { label: "Photos of the flat", items: photos },
//     onEmit: { ViewedItem: ({ id }) => Msg.Viewed({ id }) } })

export { LightboxEvents, LightboxItem, LightboxProps }

const Thumb = /* @__PURE__ */ Html.ref("Lightbox.thumb", "button")
const StripThumb = /* @__PURE__ */ Html.ref("Lightbox.strip", "button")
const silent = () => Component.noop
const VIEWER_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "+", "=", "-", "0"])

// The viewer's keys, Left and Right turned to reading order by the direction the viewer is laid out in.
const HearKeys = /* @__PURE__ */ Mount.makeStream("Lightbox.HearKeys", {}, (node: HTMLElement) =>
	Stream.callback<LightboxCoreMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const keydown = (event: KeyboardEvent) => {
					const target = event.target as HTMLElement | null
					if (!VIEWER_KEYS.has(event.key) || target?.isContentEditable === true || target?.matches("input, textarea, select") === true) return
					event.preventDefault()
					const rtl = getComputedStyle(node).direction === "rtl"
					Queue.offerUnsafe(queue, LightboxCoreMessage.PressedKey({ key: inlineKey(event.key, { direction: rtl ? "rtl" : "ltr" }) }))
				}
				node.addEventListener("keydown", keydown)
				return () => node.removeEventListener("keydown", keydown)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

// Where the pointer is on the picture, as fractions, and whether a press was a swipe. The stage only
// measures; the view draws the zoom from the Model.
const HearStage = /* @__PURE__ */ Mount.makeStream("Lightbox.HearStage", {}, (node: HTMLElement) =>
	Stream.callback<LightboxCoreMessage>((queue) =>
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
					Queue.offerUnsafe(queue, LightboxCoreMessage.Swiped({ by: (dx < 0) !== rtl ? 1 : -1 }))
				}
				// the click that ends a swipe isn't a zoom
				const click = (event: MouseEvent) => {
					if (swiped) {
						swiped = false
						return
					}
					Queue.offerUnsafe(queue, LightboxCoreMessage.ClickedStage(at(event)))
				}
				let frame = 0
				const move = (event: PointerEvent) => {
					if (node.dataset.zoomed === undefined || frame !== 0) return
					const p = at(event)
					frame = requestAnimationFrame(() => {
						frame = 0
						Queue.offerUnsafe(queue, LightboxCoreMessage.MovedOnStage(p))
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
		gap: space.sm,
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	columns: (template: string) => ({ gridTemplateColumns: { default: template, "@media (max-width: 520px)": "repeat(2, minmax(0, 1fr))" } }),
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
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
		inlineSize: { default: "min(100% - 2rem, 1200px)", "@media (max-width: 639px)": "100%" },
		maxInlineSize: "none",
		blockSize: { default: "calc(100dvh - 2rem)", "@media (max-width: 639px)": "100dvh" },
		maxBlockSize: "none",
		padding: 0,
		backgroundColor: color.mediaStage,
		color: color.onMedia,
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
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.mediaWash } },
		color: { default: "inherit", ":disabled": color.mediaWash },
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.onMedia}` },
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
		backgroundColor: { default: color.mediaScrim, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.mediaScrimStrong } },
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
		borderColor: { default: "transparent", ":is([aria-current=true])": color.onMedia },
		borderRadius: corner.tag,
		overflow: "hidden",
		opacity: { default: 0.55, ":is([aria-current=true])": 1, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": 1 } },
		backgroundColor: "transparent",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.onMedia}` },
		outlineOffset: stroke.focusGap,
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
export const Lightbox = /* @__PURE__ */ Html.component(LightboxLogic).make({
	// the core decides what shows; these run after it and move the browser's focus and scroll
	update: {
		ChangedOpen: ($, { open }) => (open ? $.model : $.run(HtmlCommand.focus(Thumb.at(String($.model.index)), silent))),
		Went: ($) => ($.props.items.length === 0 ? $.model : $.run(HtmlCommand.scrollIntoView(StripThumb.at(String($.model.index)), silent, { block: "nearest", inline: "nearest" }))),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "lightbox"
		const items = props.items
		const n = items.length
		const item = items[model.index]
		// with two pictures the next is also the previous: fetch it once
		const near = n < 2 ? [] : n === 2 ? [items[(model.index + 1) % n]!] : [items[(model.index + 1) % n]!, items[(model.index - 1 + n) % n]!]
		return h.div.children(
			h.ul.attrs({ "aria-label": props.label, ...sx(styles.grid, styles.columns(`repeat(${props.columns ?? 4}, minmax(0, 1fr))`)) }).children(
				items.map((it, i) =>
					h.li.key(it.id).children(
						h.button
							.ref(Thumb.at(String(i)))
							.attrs({ type: "button", "aria-haspopup": "dialog", "aria-label": t(h, "lightbox.altOpenFullSize", { alt: it.alt }), ...sx(styles.thumb) })
							.on("click", LightboxCoreMessage.OpenedAt({ index: i }))
							.children(h.img.attrs({ src: it.thumb ?? it.src, alt: "", loading: "lazy", decoding: "async", width: String(it.width), height: String(it.height), ...sx(styles.thumbImg) })),
					)),
			),
			Dialog(h, {
				key: `${base}-viewer`,
				open: model.open,
				onOpenChange: (open) => LightboxCoreMessage.ChangedOpen({ open }),
				title: props.label,
				hideTitle: true,
				size: "lg",
				style: styles.dialog,
				children: item === undefined
					? []
					: h.div.attrs({ tabindex: "-1", ...sx(styles.viewer) }).onMount(HearKeys({})).children(
						h.div.attrs(sx(styles.bar)).children(
							h.span.attrs({ "aria-live": "polite", ...sx(styles.count) }).children(t(h, "lightbox.nOfN", { n: model.index + 1, n2: n })),
							h.button
								.attrs({ type: "button", "aria-label": model.zoomed ? t(h, "lightbox.zoomOut") : t(h, "lightbox.zoomIn"), "aria-pressed": model.zoomed ? "true" : "false", title: model.zoomed ? t(h, "lightbox.zoomOut2") : t(h, "lightbox.zoomIn2"), ...sx(styles.tool) })
								.on("click", LightboxCoreMessage.ClickedZoom({ zoom: !model.zoomed }))
								.children(icon(h, model.zoomed ? "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM14 14l-3.5-3.5M5 7h4" : "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM14 14l-3.5-3.5M5 7h4M7 5v4")),
							h.a.attrs({ href: item.src, download: "", "aria-label": t(h, "lightbox.download"), title: t(h, "lightbox.download"), ...sx(styles.tool) }).children(icon(h, "M8 2v8M4.5 6.5L8 10l3.5-3.5M3 13h10")),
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
							n < 2 ? null : h.button.attrs({ type: "button", "aria-label": t(h, "lightbox.previous"), ...sx(styles.tool, styles.side, styles.prev) }).on("click", LightboxCoreMessage.Went({ index: model.index - 1 })).children(icon(h, "M10 3L5 8l5 5", true)),
							n < 2 ? null : h.button.attrs({ type: "button", "aria-label": t(h, "lightbox.next"), ...sx(styles.tool, styles.side, styles.next) }).on("click", LightboxCoreMessage.Went({ index: model.index + 1 })).children(icon(h, "M6 3l5 5-5 5", true)),
						),
						h.div.attrs(sx(styles.caption)).children(
							h.span.children(item.caption ?? item.alt),
							item.credit === undefined ? null : h.span.attrs(sx(styles.credit)).children(item.credit),
						),
						n < 2
							? null
							: h.ul.attrs({ "aria-label": t(h, "lightbox.allPictures"), ...sx(styles.strip) }).children(
								items.map((it, i) =>
									h.li.key(it.id).children(
										h.button
											.ref(StripThumb.at(String(i)))
											.attrs({ type: "button", "aria-label": `${i + 1}: ${it.alt}`, "aria-current": i === model.index ? "true" : undefined, ...sx(styles.stripThumb) })
											.on("click", LightboxCoreMessage.Went({ index: i }))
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
