import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { sx, visuallyHidden } from "../Sx.ts"
import { color, corner, density, font, motion, space, stroke, state } from "../tokens.stylex.ts"
import { areaAtZoom, clampArea, coverArea, CropArea, panArea, placement, type Size, zoomArea, zoomOf } from "./crop.ts"
import { iconStroke } from "../IconStroke.ts"
import { labels, localeSource } from "../Locale.ts"
import { imageCropLabels } from "../locale/en/imageCrop.ts"
import { sheen } from "../Motion.ts"

const { t } = labels(imageCropLabels)

// Image Crop: choose the part of a picture to keep. Drag to move it, pinch, scroll or use the
// slider to zoom, or, from the keyboard, move with the arrow keys (Shift for bigger steps), zoom
// with + and −, and press 0 to start over. The frame keeps its aspect (`aspect`, or a circle for a
// profile photo), the picture always covers it, and what's outside is dimmed so you see what you
// lose.
//
// The crop is the app's: it passes `value` (null until there is one) and gets `RequestedCrop` with
// the area in the image's own pixels for every move, including the first, centered one once the
// picture loads. `cropImage` turns a source and an area into a file to upload.

const CropMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	LoadedImage: { src: Schema.String, width: Schema.Number, height: Schema.Number },
	FailedImage: { src: Schema.String },
	StartedGesture: {},
	/** a drag, pinch or scroll moved the picture: by a fraction of the frame, and zoomed by `scale` around (`ax`, `ay`) */
	MovedImage: { dx: Schema.Number, dy: Schema.Number, scale: Schema.Number, ax: Schema.Number, ay: Schema.Number },
	EndedGesture: {},
	PressedKey: { key: Schema.String, shift: Schema.Boolean },
	ChangedZoom: { zoom: Schema.Number },
	ClickedZoomOut: {},
	ClickedZoomIn: {},
})
type CropMessage = typeof CropMessage.Type

export const ImageCropEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the area to keep, in the image's pixels */
	RequestedCrop: { area: CropArea },
})

export const ImageCropProps = /* @__PURE__ */ Schema.Struct({
	/** the picture: a URL, or an object URL for a file the person just chose */
	src: Schema.String,
	/** what's being cropped, as the control's name: "Profile photo" */
	label: Schema.String,
	/** the area kept, in the image's pixels; null to start centered */
	value: Schema.NullOr(CropArea),
	/** the frame's width ÷ height; 1 by default */
	aspect: Schema.optional(Schema.Number),
	/** a circle mask for a profile photo (its aspect is 1) */
	shape: Schema.optional(Schema.Literals(["rect", "circle"])),
	/** how far in it can go, from the whole picture; 4 by default */
	maxZoom: Schema.optional(Schema.Number),
	/** shows the crop and takes no changes */
	disabled: Schema.optional(Schema.Boolean),
})
export type ImageCropProps = typeof ImageCropProps.Type

const ImageCropModel = /* @__PURE__ */ Schema.Struct({
	/** the picture's own size, once it loads */
	natural: Schema.NullOr(Schema.Struct({ src: Schema.String, width: Schema.Number, height: Schema.Number })),
	failed: Schema.NullOr(Schema.String),
	/** a finger or pointer is on it: the thirds show */
	gesturing: Schema.Boolean,
})
type ImageCropModel = typeof ImageCropModel.Type

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minWidth: 0 },
	// the stage holds the frame with room around it; what's outside the frame shows dimmed
	stage: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		containerType: "size",
		inlineSize: "100%",
		overflow: "hidden",
		borderRadius: corner.card,
		backgroundColor: color.mediaStage,
		cursor: { default: "grab", ":active": "grabbing" },
		touchAction: "none",
		userSelect: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	stageAspect: (ratio: string) => ({ aspectRatio: ratio }),
	stageDisabled: { cursor: "default" },
	frame: {
		position: "relative",
		boxShadow: `0 0 0 100vmax ${color.mediaScrim}`,
		zIndex: 1,
		pointerEvents: "none",
	},
	frameSize: (width: string, ratio: string) => ({ inlineSize: width, aspectRatio: ratio }),
	circle: { borderRadius: "50%" },
	ring: {
		position: "absolute",
		inset: 0,
		borderRadius: "inherit",
		boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.7)",
	},
	// rule-of-thirds lines while the picture moves, to line up a face or a horizon
	thirds: {
		position: "absolute",
		inset: 0,
		borderRadius: "inherit",
		overflow: "hidden",
		backgroundImage:
			"linear-gradient(to right, transparent calc(33.333% - 0.5px), rgb(255 255 255 / 0.45) calc(33.333% - 0.5px), rgb(255 255 255 / 0.45) calc(33.333% + 0.5px), transparent calc(33.333% + 0.5px), transparent calc(66.666% - 0.5px), rgb(255 255 255 / 0.45) calc(66.666% - 0.5px), rgb(255 255 255 / 0.45) calc(66.666% + 0.5px), transparent calc(66.666% + 0.5px)), linear-gradient(to bottom, transparent calc(33.333% - 0.5px), rgb(255 255 255 / 0.45) calc(33.333% - 0.5px), rgb(255 255 255 / 0.45) calc(33.333% + 0.5px), transparent calc(33.333% + 0.5px), transparent calc(66.666% - 0.5px), rgb(255 255 255 / 0.45) calc(66.666% - 0.5px), rgb(255 255 255 / 0.45) calc(66.666% + 0.5px), transparent calc(66.666% + 0.5px))",
		opacity: 0,
		transitionProperty: "opacity",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
	},
	thirdsOn: { opacity: 1 },
	image: {
		position: "absolute",
		maxWidth: "none",
		maxHeight: "none",
		pointerEvents: "none",
		userSelect: "none",
		// below the frame's dimming, so it reads as one picture with the outside darkened
		zIndex: 0,
	},
	// eslint-disable-next-line no-restricted-syntax -- a region of the image, which doesn't mirror
	place: (width: string, height: string, left: string, top: string) => ({ width, height, left, top }),
	hidden: { visibility: "hidden" },
	loading: {
		position: "absolute",
		inset: 0,
		backgroundColor: "rgb(255 255 255 / 0.04)",
	},
	error: {
		position: "absolute",
		inset: 0,
		zIndex: 2,
		display: "grid",
		placeItems: "center",
		padding: space.xl,
		color: color.onMediaMuted,
		fontSize: font.sm,
		textAlign: "center",
	},
	controls: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	step: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		cursor: { default: "pointer", ":disabled": "default" },
		opacity: { default: 1, ":disabled": state.disabled },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "background-color, color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	slider: {
		flexGrow: 1,
		minWidth: 0,
		margin: 0,
		accentColor: color.fg,
		height: { default: 28, "@media (pointer: coarse)": density.control },
		cursor: { default: "pointer", ":disabled": "default" },
	},
	zoom: { minWidth: "4ch", color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums", textAlign: "end" },
})

type Gesture =
	| { readonly _tag: "Started" }
	| { readonly _tag: "Moved"; readonly dx: number; readonly dy: number; readonly scale: number; readonly ax: number; readonly ay: number }
	| { readonly _tag: "Ended" }

/**
 * Turns pointers, pinches and the wheel on the stage into moves of the picture, as fractions of the
 * frame. Moves are gathered and sent once a frame, so a fast drag costs one update per frame. A
 * third finger is ignored; lifting one of two goes on as a drag with the other.
 */
const TrackGestures = /* @__PURE__ */ Mount.makeStream("ImageCrop.TrackGestures", { args: { disabled: Schema.Boolean } }, (node: HTMLElement, args, changes) =>
	Stream.callback<Gesture>((queue) =>
		Effect.gen(function* () {
			let disabled = args.disabled
			const pointers = new Map<number, { x: number; y: number }>()
			let pending = { dx: 0, dy: 0, scale: 1, ax: 0.5, ay: 0.5 }
			let frame = 0
			const box = () => (node.querySelector("[data-crop-frame]") ?? node).getBoundingClientRect()
			const flush = () => {
				frame = 0
				if (pending.dx === 0 && pending.dy === 0 && pending.scale === 1) return
				Queue.offerUnsafe(queue, { _tag: "Moved", ...pending })
				pending = { dx: 0, dy: 0, scale: 1, ax: pending.ax, ay: pending.ay }
			}
			const add = (dx: number, dy: number, scale: number, ax: number, ay: number) => {
				pending = { dx: pending.dx + dx, dy: pending.dy + dy, scale: pending.scale * scale, ax, ay }
				if (frame === 0) frame = requestAnimationFrame(flush)
			}
			const centerOf = () => {
				const points = [...pointers.values()]
				return {
					x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
					y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
					spread: points.length < 2 ? 0 : Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y),
				}
			}
			const down = (event: PointerEvent) => {
				if (disabled || (event.pointerType === "mouse" && event.button !== 0) || pointers.size >= 2) return
				event.preventDefault()
				// a press focuses it for the keys that follow, without the keyboard's ring
				node.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
				node.setPointerCapture(event.pointerId)
				if (pointers.size === 0) Queue.offerUnsafe(queue, { _tag: "Started" })
				pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
			}
			const move = (event: PointerEvent) => {
				if (!pointers.has(event.pointerId)) return
				const before = centerOf()
				pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
				const after = centerOf()
				const rect = box()
				const scale = before.spread > 0 && after.spread > 0 ? after.spread / before.spread : 1
				add((after.x - before.x) / rect.width, (after.y - before.y) / rect.height, scale, (after.x - rect.left) / rect.width, (after.y - rect.top) / rect.height)
			}
			const up = (event: PointerEvent) => {
				if (!pointers.delete(event.pointerId)) return
				if (pointers.size === 0) {
					if (frame !== 0) cancelAnimationFrame(frame)
					flush()
					Queue.offerUnsafe(queue, { _tag: "Ended" })
				}
			}
			const wheel = (event: WheelEvent) => {
				if (disabled) return
				event.preventDefault()
				const rect = box()
				// a trackpad pinch arrives as a wheel with Ctrl held and small steps
				const speed = event.ctrlKey ? 0.01 : 0.0015
				const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
				add(0, 0, Math.exp(-delta * speed), (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
			}
			yield* Effect.acquireRelease(
				Effect.sync(() => {
					node.addEventListener("pointerdown", down)
					node.addEventListener("pointermove", move)
					node.addEventListener("pointerup", up)
					node.addEventListener("pointercancel", up)
					node.addEventListener("wheel", wheel, { passive: false })
				}),
				() =>
					Effect.sync(() => {
						if (frame !== 0) cancelAnimationFrame(frame)
						node.removeEventListener("pointerdown", down)
						node.removeEventListener("pointermove", move)
						node.removeEventListener("pointerup", up)
						node.removeEventListener("pointercancel", up)
						node.removeEventListener("wheel", wheel)
					}),
			)
			yield* Stream.runForEach(changes, (next) => Effect.sync(() => {
				disabled = next.disabled
			}))
		}),
	),
)

/** Reads the picture's own size once it loads, or reports that it can't be drawn. */
const MeasureImage = /* @__PURE__ */ Mount.make("ImageCrop.MeasureImage", { args: { src: Schema.String } }, (node: HTMLImageElement, args) =>
	Effect.callback<CropMessage>((resume) => {
		const done = () =>
			resume(Effect.succeed(
				node.naturalWidth > 0
					? CropMessage.LoadedImage({ src: args.src, width: node.naturalWidth, height: node.naturalHeight })
					: CropMessage.FailedImage({ src: args.src }),
			))
		const failed = () => resume(Effect.succeed(CropMessage.FailedImage({ src: args.src })))
		if (node.complete && node.naturalWidth > 0) {
			done()
			return
		}
		node.addEventListener("load", done, { once: true })
		node.addEventListener("error", failed, { once: true })
		return Effect.sync(() => {
			node.removeEventListener("load", done)
			node.removeEventListener("error", failed)
		})
	}),
)

const fromGesture = (gesture: Gesture): CropMessage =>
	gesture._tag === "Started"
		? CropMessage.StartedGesture()
		: gesture._tag === "Ended"
			? CropMessage.EndedGesture()
			: CropMessage.MovedImage({ dx: gesture.dx, dy: gesture.dy, scale: gesture.scale, ax: gesture.ax, ay: gesture.ay })

const aspectOf = (props: ImageCropProps) => (props.shape === "circle" ? 1 : Math.max(0.05, props.aspect ?? 1))
const maxZoomOf = (props: ImageCropProps) => Math.max(1, props.maxZoom ?? 4)

/** The image's size, when it's the picture `src` names. */
const imageOf = (model: ImageCropModel, props: ImageCropProps): Size | null =>
	model.natural !== null && model.natural.src === props.src ? model.natural : null

/** The area shown: the app's, kept to the rules, or cover until it has one. */
const currentArea = (image: Size, props: ImageCropProps) =>
	props.value === null ? coverArea(image, aspectOf(props)) : clampArea(image, aspectOf(props), props.value, maxZoomOf(props))

const NUDGE = 0.02
const STEP = 1.1

export const ImageCrop = /* @__PURE__ */ Html.component({
	name: "ImageCrop",
	props: ImageCropProps,
	model: ImageCropModel,
	message: CropMessage,
	events: ImageCropEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, gesturing: false }),
}).make({
	init: () => ({ natural: null, failed: null, gesturing: false }),
	update: {
		LoadedImage: ($, { src, width, height }) => {
			if (src !== $.props.src) return $.model
			const step = $.evolve({ natural: { src, width, height }, failed: null })
			return $.props.value === null ? step.emit(ImageCropEvents.RequestedCrop({ area: coverArea({ width, height }, aspectOf($.props)) })) : step
		},
		FailedImage: ($, { src }) => (src === $.props.src ? $.evolve({ failed: src }) : $.model),
		StartedGesture: ($) => ($.props.disabled === true ? $.model : $.evolve({ gesturing: true })),
		EndedGesture: ($) => $.evolve({ gesturing: false }),
		MovedImage: ($, { dx, dy, scale, ax, ay }) => {
			const image = imageOf($.model, $.props)
			if (image === null || $.props.disabled === true) return $.model
			const aspect = aspectOf($.props)
			const max = maxZoomOf($.props)
			const moved = panArea(image, aspect, currentArea(image, $.props), dx, dy, max)
			const area = scale === 1 ? moved : zoomArea(image, aspect, moved, scale, ax, ay, max)
			return $.emit(ImageCropEvents.RequestedCrop({ area }))
		},
		PressedKey: ($, { key, shift }) => {
			const image = imageOf($.model, $.props)
			if (image === null || $.props.disabled === true) return $.model
			const aspect = aspectOf($.props)
			const max = maxZoomOf($.props)
			const area = currentArea(image, $.props)
			const by = shift ? NUDGE * 5 : NUDGE
			const next =
				// physical arrows: they pan the crop over the image, whose pixels never mirror
				key === "ArrowLeft" ? panArea(image, aspect, area, -by, 0, max)
				: key === "ArrowRight" ? panArea(image, aspect, area, by, 0, max)
				: key === "ArrowUp" ? panArea(image, aspect, area, 0, -by, max)
				: key === "ArrowDown" ? panArea(image, aspect, area, 0, by, max)
				: key === "+" || key === "=" ? zoomArea(image, aspect, area, shift ? STEP * STEP : STEP, 0.5, 0.5, max)
				: key === "-" || key === "_" ? zoomArea(image, aspect, area, 1 / (shift ? STEP * STEP : STEP), 0.5, 0.5, max)
				: key === "0" ? coverArea(image, aspect)
				: null
			return next === null ? $.model : $.emit(ImageCropEvents.RequestedCrop({ area: next }))
		},
		ChangedZoom: ($, { zoom }) => {
			const image = imageOf($.model, $.props)
			if (image === null || $.props.disabled === true || !Number.isFinite(zoom)) return $.model
			return $.emit(ImageCropEvents.RequestedCrop({ area: areaAtZoom(image, aspectOf($.props), currentArea(image, $.props), zoom, maxZoomOf($.props)) }))
		},
		ClickedZoomOut: ($) => {
			const image = imageOf($.model, $.props)
			if (image === null || $.props.disabled === true) return $.model
			return $.emit(ImageCropEvents.RequestedCrop({ area: zoomArea(image, aspectOf($.props), currentArea(image, $.props), 1 / 1.25, 0.5, 0.5, maxZoomOf($.props)) }))
		},
		ClickedZoomIn: ($) => {
			const image = imageOf($.model, $.props)
			if (image === null || $.props.disabled === true) return $.model
			return $.emit(ImageCropEvents.RequestedCrop({ area: zoomArea(image, aspectOf($.props), currentArea(image, $.props), 1.25, 0.5, 0.5, maxZoomOf($.props)) }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const aspect = aspectOf(props)
		const max = maxZoomOf(props)
		const image = imageOf(model, props)
		const failed = model.failed === props.src
		const area = image === null ? null : currentArea(image, props)
		const zoom = image === null || area === null ? 1 : zoomOf(image, aspect, area)
		const place = image === null || area === null ? null : placement(image, area)
		const disabled = props.disabled === true
		const hintId = h.id("hint")
		const percent = Math.round(zoom * 100)
		// a tall frame gets a square stage, a wide one a stage a little taller than itself
		const stageRatio = aspect >= 1 ? `${Math.max(4 / 3, aspect * 0.9)}` : "1"
		const frameWidth = `min(100cqw - 48px, (100cqh - 48px) * ${aspect})`
		return h.div.attrs(sx(styles.root)).children(
			h.div
				.key("stage")
				.attrs({
					role: "group",
					"aria-roledescription": t(h, "imageCrop.imageCropper"),
					"aria-label": props.label,
					"aria-describedby": hintId,
					tabindex: disabled ? undefined : "0",
					...sx(styles.stage, styles.stageAspect(stageRatio), disabled && styles.stageDisabled),
				})
				.onMount(TrackGestures({ disabled }).pipe(Mount.map(fromGesture)))
				.on("keydown", ({ key, shift }) =>
					["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "=", "-", "_", "0"].includes(key) ? CropMessage.PressedKey({ key, shift }) : undefined, { preventDefault: true })
				.children(
					h.img
						.key(props.src)
						.attrs({
							src: props.src,
							alt: "",
							draggable: "false",
							...sx(styles.image, place === null ? styles.hidden : styles.place(`${place.width}%`, `${place.height}%`, `${place.left}%`, `${place.top}%`)),
						})
						.onMount(MeasureImage({ src: props.src })),
					h.div
						.key("frame")
						.attrs({ "data-crop-frame": "", ...sx(styles.frame, styles.frameSize(frameWidth, String(aspect)), props.shape === "circle" && styles.circle) })
						.children(
							h.span.attrs(sx(styles.thirds, model.gesturing && styles.thirdsOn)),
							h.span.attrs(sx(styles.ring)),
							image === null && !failed && h.span.attrs(sx(styles.loading, sheen)),
						),
					failed && h.p.key("error").attrs({ role: "alert", ...sx(styles.error) }).children(t(h, "imageCrop.thisImageCanT")),
					h.span.attrs({ id: hintId, ...sx(visuallyHidden) }).children(t(h, "imageCrop.dragOrUseThe")),
				),
			h.div.key("controls").attrs(sx(styles.controls)).children(
				h.button
					.attrs({ type: "button", "aria-label": t(h, "imageCrop.zoomOut"), title: t(h, "imageCrop.zoomOut"), ...sx(styles.step) })
					.disabled(disabled || image === null || zoom <= 1.001)
					.on("click", CropMessage.ClickedZoomOut())
					.children(ZoomIcon(h, false)),
				h.input
					.attrs({
						type: "range",
						min: "1",
						max: String(max),
						step: "0.01",
						"aria-label": t(h, "imageCrop.zoom"),
						"aria-valuetext": `${percent}%`,
						...sx(styles.slider),
					})
					.disabled(disabled || image === null)
					.value(String(zoom))
					.on("input", ({ value }) => CropMessage.ChangedZoom({ zoom: Number(value) })),
				h.button
					.attrs({ type: "button", "aria-label": t(h, "imageCrop.zoomIn"), title: t(h, "imageCrop.zoomIn"), ...sx(styles.step) })
					.disabled(disabled || image === null || zoom >= max - 0.001)
					.on("click", CropMessage.ClickedZoomIn())
					.children(ZoomIcon(h, true)),
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.zoom) }).children(`${percent}%`),
			),
		)
	},
})

const ZoomIcon = <M>(h: Html.H<M>, plus: boolean) =>
	h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "aria-hidden": "true", ...sx(iconStroke.w160) })
		.children(h.path.attr("d", plus ? "M3.5 8h9M8 3.5v9" : "M3.5 8h9"))

/**
 * Draws `area` of the picture at `src` into a new file of `size` pixels on its longer side (512 by
 * default), as PNG or JPEG: a profile photo or a logo ready to upload. Fails when the picture can't
 * be read.
 */
export const cropImage = (options: {
	readonly src: string
	readonly area: CropArea
	readonly name: string
	readonly size?: number | undefined
	readonly type?: "image/png" | "image/jpeg" | "image/webp" | undefined
	/** a circle crop: corners outside it are transparent (PNG and WebP) */
	readonly circle?: boolean | undefined
}): Effect.Effect<File, Error> =>
	Effect.callback<File, Error>((resume) => {
		const image = new Image()
		image.decoding = "async"
		image.onload = () => {
			const longer = options.size ?? 512
			const { area } = options
			const scale = longer / Math.max(area.width, area.height)
			const canvas = document.createElement("canvas")
			canvas.width = Math.max(1, Math.round(area.width * scale))
			canvas.height = Math.max(1, Math.round(area.height * scale))
			const context = canvas.getContext("2d")
			if (context === null) {
				resume(Effect.fail(new Error("Couldn't draw the image.")))
				return
			}
			context.imageSmoothingQuality = "high"
			if (options.circle === true && options.type !== "image/jpeg") {
				context.beginPath()
				context.arc(canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) / 2, 0, Math.PI * 2)
				context.clip()
			}
			context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height)
			const type = options.type ?? "image/png"
			canvas.toBlob((blob) => {
				if (blob === null) resume(Effect.fail(new Error("Couldn't draw the image.")))
				else resume(Effect.succeed(new File([blob], options.name.replace(/\.[^.]+$/u, "") + (type === "image/png" ? ".png" : type === "image/jpeg" ? ".jpg" : ".webp"), { type })))
			}, type, 0.92)
		}
		image.onerror = () => resume(Effect.fail(new Error("Couldn't read the image.")))
		image.src = options.src
	})
