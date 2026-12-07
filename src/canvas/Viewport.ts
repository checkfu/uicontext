import { Component, Mount, Subscription, UiSchema, type View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Can } from "../domain/Permission.ts"
import { Menu } from "../Menu.ts"
import { isTypingTarget } from "../PageKeys.ts"
import { makeRequestNonce } from "../RequestNonce.ts"
import { sx } from "../Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "../tokens.stylex.ts"
import { touchArea } from "../touch.stylex.ts"
import {
	boxToScreen, Camera, centerOn, fitBounds, fitWidth, gridSpacing, initialCamera, panBy, stepZoom, toScreen, toWorld, visibleBounds,
	wheelZoom, zoomAt, zoomLabel,
} from "./Camera.ts"
import { canvasColor } from "./canvas.stylex.ts"
import { isLight, parseHex, toCss } from "./Color.ts"
import { type Box, box, boxFromPoints, center, containsPoint, inkPath, intersects, type Point, rotatePoint, round, thinPoints, union } from "./Geometry.ts"
import {
	ancestorsOf, ArrowHead, boundsOf, type CanvasChange, CanvasChange as CanvasChangeSchema, CanvasCommand, connectorEnds, connectorVia, create, Dash, descendantsOf, FillStyle,
	HandleName, handles, indexScene, isConnector, isContainer, isHidden, isInside, isLocked, moveChanges, nextName, patch, reparent,
	resizeBox, resizeChanges, runCommand, type SceneIndex, selectionBounds, Shape, type ShapeKind, topmost,
} from "./Scene.ts"
import { headPath, inkOutline, routePath, shapePaths, sketchRoute } from "./Sketch.ts"
import { type Gap, type Guide, type Measure, measureBetween, snapEdges, snapMove } from "./Snap.ts"
import { countLabel, labels, localeSource, withNotes } from "../Locale.ts"
import { viewportLabels } from "../locale/en/viewport.ts"

const { t } = labels(viewportLabels)

// CanvasViewport: the infinite canvas every canvas product starts from. It draws a scene of shapes
// (frames, shapes, text, sticky notes, ink, connectors, images, components) on a dotted plane, and
// owns everything about looking and pointing: the camera, hover, the selection box with its resize
// and rotate handles, marquee selection, smart guides, Alt measurements, drawing with each tool,
// text editing in place, collaborators' cursors and selections, comment pins and prototype wires.
//
// Navigation: Space-drag, middle-drag or the hand tool pans; two-finger scroll pans; pinch or
// Mod-scroll zooms at the cursor; Shift+0 is 100%, Shift+1 fits everything, Shift+2 fits the
// selection, Mod+= and Mod+- step the zoom. Pan and zoom follow the input frame by frame: the
// camera is a pure value in the Model and the plane moves by a transform alone.
//
// Selection: click selects the shape under the pointer (a top-level frame's children directly),
// Shift adds or removes, Mod selects the deepest shape, a drag on empty space draws a marquee,
// Enter selects the children and Shift+Enter the parent, double-click enters a group or edits text.
//
// The app owns the scene, the selection and the tool: every change is a request it applies (with
// `applyChanges` and `History` from Scene.ts and History.ts) and passes back through props.

export const CanvasTool = Schema.Literals([
	"select", "hand", "frame", "rect", "ellipse", "line", "arrow", "text", "sticky", "pen", "highlighter", "eraser", "comment", "laser",
	"diamond", "image",
])
export type CanvasTool = typeof CanvasTool.Type

export const CanvasMode = Schema.Literals(["design", "prototype", "inspect"])
export type CanvasMode = typeof CanvasMode.Type

/** Someone else in the file: their cursor and what they have selected. */
export const CanvasPeer = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** their color, as CSS: "#e5484d" */
	color: Schema.String,
	/** where their pointer is, in world units; null when it's off the canvas */
	cursor: Schema.optional(Schema.NullOr(Schema.Struct({ x: Schema.Number, y: Schema.Number }))),
	selection: Schema.optional(Schema.Array(Schema.String)),
})
export type CanvasPeer = typeof CanvasPeer.Type

/** A comment thread pinned to the canvas. */
export const CanvasPin = Schema.Struct({
	id: Schema.String,
	x: Schema.Number,
	y: Schema.Number,
	/** who started the thread */
	author: Schema.String,
	color: Schema.optional(Schema.String),
	/** how many comments the thread holds */
	count: Schema.Number,
	/** the first comment, for the pin's name */
	preview: Schema.optional(Schema.String),
	resolved: Schema.optional(Schema.Boolean),
})
export type CanvasPin = typeof CanvasPin.Type

/** A prototype link: tapping `from` goes to the frame `to`. */
export const CanvasWire = Schema.Struct({
	id: Schema.String,
	from: Schema.String,
	to: Schema.String,
	/** "On tap → Smart animate" */
	label: Schema.optional(Schema.String),
})
export type CanvasWire = typeof CanvasWire.Type

/** How new strokes, shapes and notes look: the whiteboard's style panel sets it. */
export const DrawStyle = Schema.Struct({
	stroke: Schema.String,
	/** null leaves shapes unfilled */
	fill: Schema.NullOr(Schema.String),
	strokeWidth: Schema.Number,
	dash: Dash,
	fontSize: Schema.Number,
	sticky: Schema.String,
	route: Schema.Literals(["straight", "elbow", "curved"]),
	/** solid by default; hatching for a hand-drawn fill */
	fillStyle: Schema.optional(FillStyle),
	/** 0 to 1 */
	opacity: Schema.optional(Schema.Number),
	/** the font family new text and notes take */
	font: Schema.optional(Schema.String),
	/** what new arrows start and end in */
	startHead: Schema.optional(ArrowHead),
	endHead: Schema.optional(ArrowHead),
})
export type DrawStyle = typeof DrawStyle.Type

export const CanvasViewportProps = Schema.Struct({
	/** the canvas's accessible name: "Habit app — v2, Flows" */
	label: Schema.String,
	shapes: Schema.Array(Shape),
	selection: Schema.Array(Schema.String),
	tool: CanvasTool,
	/** design edits; prototype draws and links wires; inspect only selects and measures */
	mode: Schema.optional(CanvasMode),
	/** edit and comment by default; leave "edit" out for view and comment only */
	can: Schema.optional(Can(["edit", "comment"])),
	peers: Schema.optional(Schema.Array(CanvasPeer)),
	pins: Schema.optional(Schema.Array(CanvasPin)),
	/** the open pin: drawn raised */
	activePin: Schema.optional(Schema.NullOr(Schema.String)),
	wires: Schema.optional(Schema.Array(CanvasWire)),
	/** the style new shapes take; design defaults when absent */
	drawStyle: Schema.optional(DrawStyle),
	background: Schema.optional(Schema.Literals(["dots", "plain"])),
	/** snap to edges, centres and equal gaps while moving and resizing; on by default */
	snap: Schema.optional(Schema.Boolean),
	minimap: Schema.optional(Schema.Boolean),
	/**
	 * Fit a shape (its id) or everything ("all") into view. Each new value moves the camera once;
	 * add a suffix after a colon ("home:2") to ask again for the same shape.
	 */
	reveal: Schema.optional(Schema.NullOr(Schema.String)),
	/** top-level frames an agent is drawing: outlined in the agent's color, titled "Generating" */
	generating: Schema.optional(Schema.Array(Schema.String)),
	/** report `MovedPointer` for presence */
	reportPointer: Schema.optional(Schema.Boolean),
	/** prefix for the ids of new shapes */
	idPrefix: Schema.optional(Schema.String),
	/**
	 * Draw shapes, connectors and ink by hand (true) or clean (false): a whiteboard's look. Left out,
	 * shapes draw as a design tool's boxes.
	 */
	sketch: Schema.optional(Schema.Boolean),
	/** the picture the image tool places, at its natural size */
	image: Schema.optional(Schema.NullOr(Schema.Struct({ src: Schema.String, w: Schema.Number, h: Schema.Number }))),
	/** keep this world point in the middle of the view: following someone's cursor */
	follow: Schema.optional(Schema.NullOr(Schema.Struct({ x: Schema.Number, y: Schema.Number }))),
	agentId: Schema.optional(Schema.String),
})
export type CanvasViewportProps = typeof CanvasViewportProps.Type

// --- gestures -------------------------------------------------------------------------------------

const P = Schema.Struct({ x: Schema.Number, y: Schema.Number })
const B = Schema.Struct({ x: Schema.Number, y: Schema.Number, w: Schema.Number, h: Schema.Number })
const GuideS = Schema.Struct({ axis: Schema.Literals(["x", "y"]), at: Schema.Number, from: Schema.Number, to: Schema.Number })
const GapS = Schema.Struct({ axis: Schema.Literals(["x", "y"]), at: Schema.Number, from: Schema.Number, to: Schema.Number, size: Schema.Number })

const Gesture = Schema.Union([
	Schema.TaggedStruct("Idle", {}),
	Schema.TaggedStruct("Panning", { last: P }),
	/** pressed on a shape; becomes a move past a few pixels */
	Schema.TaggedStruct("Moving", {
		ids: Schema.Array(Schema.String), start: P, current: P, started: Schema.Boolean, duplicate: Schema.Boolean,
		dx: Schema.Number, dy: Schema.Number, guides: Schema.Array(GuideS), gaps: Schema.Array(GapS),
		/** a click on a selected shape narrows a multi-selection to it on release */
		pick: Schema.NullOr(Schema.String), drop: Schema.NullOr(Schema.String),
	}),
	Schema.TaggedStruct("Resizing", { ids: Schema.Array(Schema.String), handle: HandleName, start: P, from: B, to: B, guides: Schema.Array(GuideS) }),
	Schema.TaggedStruct("Rotating", { id: Schema.String, origin: P, startAngle: Schema.Number, from: Schema.Number, angle: Schema.Number }),
	Schema.TaggedStruct("Marquee", { start: P, current: P, base: Schema.Array(Schema.String), scope: Schema.NullOr(Schema.String) }),
	Schema.TaggedStruct("Creating", { kind: Schema.String, start: P, current: P, from: Schema.NullOr(Schema.String), to: Schema.NullOr(Schema.String) }),
	Schema.TaggedStruct("Drawing", { points: Schema.Array(Schema.Tuple([Schema.Number, Schema.Number])) }),
	Schema.TaggedStruct("Erasing", { ids: Schema.Array(Schema.String) }),
	Schema.TaggedStruct("Linking", { from: Schema.String, current: P, to: Schema.NullOr(Schema.String) }),
	Schema.TaggedStruct("Lasering", { points: Schema.Array(Schema.Tuple([Schema.Number, Schema.Number])) }),
])
type Gesture = typeof Gesture.Type
const idle: Gesture = { _tag: "Idle" }

const CanvasViewportModel = Schema.Struct({
	camera: Camera,
	size: Schema.Struct({ w: Schema.Number, h: Schema.Number }),
	gesture: Gesture,
	/** the shape the pointer is over, as a click would pick it */
	hover: Schema.NullOr(Schema.String),
	pointer: Schema.NullOr(P),
	space: Schema.Boolean,
	alt: Schema.Boolean,
	/** the container entered with Enter or a double-click; clicks pick its children */
	scope: Schema.NullOr(Schema.String),
	/** the text or note being edited, and what it says so far */
	editing: Schema.NullOr(Schema.String),
	draft: Schema.String,
	/** the last `reveal` acted on, and one waiting for the first measure */
	revealed: Schema.NullOr(Schema.String),
	pendingReveal: Schema.NullOr(Schema.String),
	/** the laser's fading trail, kept briefly after release */
	trail: Schema.Array(Schema.Tuple([Schema.Number, Schema.Number])),
	nonce: Schema.String,
	counter: Schema.Number,
})
type CanvasViewportModel = typeof CanvasViewportModel.Type

const Modifiers = { shift: Schema.Boolean, alt: Schema.Boolean, mod: Schema.Boolean }

const CanvasViewportMessage = UiSchema.TaggedEnum({
	PressedPointer: { x: Schema.Number, y: Schema.Number, button: Schema.Number, clicks: Schema.Number, target: Schema.NullOr(Schema.String), handle: Schema.NullOr(Schema.String), label: Schema.Boolean, ...Modifiers },
	MovedPointer: { x: Schema.Number, y: Schema.Number, target: Schema.NullOr(Schema.String), pressed: Schema.Boolean, ...Modifiers },
	ReleasedPointer: { x: Schema.Number, y: Schema.Number, target: Schema.NullOr(Schema.String), ...Modifiers },
	CancelledPointer: {},
	LeftViewport: {},
	ScrolledWheel: { x: Schema.Number, y: Schema.Number, dx: Schema.Number, dy: Schema.Number, zoom: Schema.Boolean },
	MeasuredViewport: { w: Schema.Number, h: Schema.Number },
	PressedKey: { key: Schema.String, repeat: Schema.Boolean, ...Modifiers },
	ReleasedKey: { key: Schema.String },
	ChangedReveal: { reveal: Schema.String },
	ChangedFollow: { x: Schema.Number, y: Schema.Number },
	FadedTrail: {},
	UpdatedDraft: { text: Schema.String },
	FinishedDraft: {},
	PressedDraftKey: { key: Schema.String, mod: Schema.Boolean },
	ClickedZoomOut: {},
	ClickedZoomIn: {},
	PickedZoom: { value: Schema.String },
	ClickedPin: { id: Schema.String },
	PressedMinimap: { x: Schema.Number, y: Schema.Number },
	/** for agents: select shapes by id */
	PickedShapes: { ids: Schema.Array(Schema.String) },
	/** for agents: run a command on the selection */
	PickedCommand: { command: CanvasCommand },
	/** for agents: add a shape */
	AddedShape: { kind: Schema.String, x: Schema.Number, y: Schema.Number, w: Schema.Number, h: Schema.Number, text: Schema.optional(Schema.String), parent: Schema.optional(Schema.String) },
	/** for agents: move the selection */
	NudgedSelection: { dx: Schema.Number, dy: Schema.Number },
})
type CanvasViewportMessage = typeof CanvasViewportMessage.Type

export const CanvasViewportEvents = UiSchema.TaggedEnum({
	/** select these shapes, in order (empty clears) */
	RequestedSelect: { ids: Schema.Array(Schema.String) },
	/** apply these changes as one undo step; edits sharing a `group` (a burst of nudges) may merge */
	RequestedChange: { changes: Schema.Array(CanvasChangeSchema), group: Schema.optional(Schema.String) },
	RequestedCommand: { command: CanvasCommand },
	RequestedTool: { tool: CanvasTool },
	RequestedUndo: {},
	RequestedRedo: {},
	/** Mod+C: keep these shapes to paste; the app holds the clipboard (`copyShapes` in Editor.ts) */
	RequestedCopy: { ids: Schema.Array(Schema.String) },
	/** Mod+X: copy these shapes, then delete them */
	RequestedCut: { ids: Schema.Array(Schema.String) },
	/** Mod+V: paste what was copied (`pasteCanvas` in Editor.ts) */
	RequestedPaste: {},
	/** start a comment thread at a world point, on the shape there if any */
	RequestedComment: { x: Schema.Number, y: Schema.Number, shape: Schema.NullOr(Schema.String) },
	RequestedOpenPin: { id: Schema.String },
	/** link a prototype hotspot to a frame */
	RequestedLink: { from: Schema.String, to: Schema.String },
	/** where the pointer is, for presence; only with `reportPointer` */
	MovedPointer: { x: Schema.Number, y: Schema.Number },
	LeftPointer: {},
	/** the camera settled after a pan or zoom */
	RequestedMoveCamera: { camera: Camera },
})
type CanvasViewportEvents = typeof CanvasViewportEvents.Type
type ViewportEvent = CanvasViewportEvents

// --- the pointer, wheel and keys, in a mount -------------------------------------------------------

type TrackMessage = CanvasViewportMessage

/**
 * A collaborator's cursor glides to each position it's told, whatever the update rate: a critically
 * damped spring, stepped once a frame, so a cursor heard ten times a second moves as smoothly as one
 * heard sixty. It moves in canvas coordinates, so panning and zooming stay instant. With reduced
 * motion it jumps.
 */
const GlideCursor = Mount.make(
	"CanvasViewport.GlideCursor",
	{ args: { x: Schema.Number, y: Schema.Number, cx: Schema.Number, cy: Schema.Number, zoom: Schema.Number } },
	(node: HTMLElement, first, changes) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const reduce = window.matchMedia("(prefers-reduced-motion: reduce)")
				let target = first
				const pos = { x: first.x, y: first.y }
				const vel = { x: 0, y: 0 }
				let frame = 0
				let last = 0
				const draw = () => {
					node.style.transform = `translate(${round((pos.x - target.cx) * target.zoom, 1)}px, ${round((pos.y - target.cy) * target.zoom, 1)}px)`
					node.style.opacity = "1"
				}
				const step = (now: number) => {
					const dt = Math.min(0.05, last === 0 ? 1 / 60 : (now - last) / 1000)
					last = now
					// ω = 12: settles in about a third of a second without overshoot
					const w = 12
					for (const axis of ["x", "y"] as const) {
						const accel = w * w * (target[axis] - pos[axis]) - 2 * w * vel[axis]
						vel[axis] += accel * dt
						pos[axis] += vel[axis] * dt
					}
					draw()
					const resting = Math.abs(target.x - pos.x) < 0.05 && Math.abs(target.y - pos.y) < 0.05 && Math.hypot(vel.x, vel.y) < 0.5
					if (resting) {
						pos.x = target.x
						pos.y = target.y
						vel.x = vel.y = 0
						draw()
						frame = 0
						last = 0
					} else frame = requestAnimationFrame(step)
				}
				const to = (next: typeof first) => {
					target = next
					if (reduce.matches) {
						pos.x = next.x
						pos.y = next.y
						draw()
						return
					}
					draw()
					if (frame === 0) frame = requestAnimationFrame(step)
				}
				draw()
				return { to, stop: () => cancelAnimationFrame(frame) }
			}),
			({ stop }) => Effect.sync(stop),
		).pipe(
			Effect.andThen(({ to }) => Stream.runForEach(changes, (next) => Effect.sync(() => to(next)))),
			Effect.as(Component.noop),
		),
)

/**
 * Follows the pointer, the wheel, the keys and the viewport's size. Moves and wheel deltas are
 * folded into one message per animation frame, so the Model changes at most once a frame however
 * fast the input arrives. The pointer is captured on press, so a drag keeps tracking outside.
 */
const Track = Mount.makeStream("CanvasViewport.Track", {}, (node: HTMLElement) =>
	Stream.callback<TrackMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const offer = (message: TrackMessage) => Queue.offerUnsafe(queue, message)
				const local = (event: { clientX: number; clientY: number }) => {
					const rect = node.getBoundingClientRect()
					return { x: event.clientX - rect.left, y: event.clientY - rect.top }
				}
				const mods = (event: MouseEvent | KeyboardEvent) => ({ shift: event.shiftKey, alt: event.altKey, mod: event.metaKey || event.ctrlKey })
				const targetOf = (event: Event) => {
					const el = (event.target as Element | null)?.closest?.("[data-shape]")
					return el === null || el === undefined ? null : el.getAttribute("data-shape")
				}
				const ui = (event: Event) => (event.target as Element | null)?.closest?.("[data-canvas-ui]") != null
				let pressed: number | null = null
				let pendingMove: PointerEvent | null = null
				let frame = 0
				const flush = () => {
					frame = 0
					if (pendingMove !== null) {
						const e = pendingMove
						pendingMove = null
						offer(CanvasViewportMessage.MovedPointer({ ...local(e), target: pressed === null ? targetOf(e) : hitAt(e), pressed: pressed !== null, ...mods(e) }))
					}
					if (wheel.dx !== 0 || wheel.dy !== 0) {
						offer(CanvasViewportMessage.ScrolledWheel({ ...wheel.at, dx: wheel.dx, dy: wheel.dy, zoom: wheel.zoom }))
						wheel.dx = 0; wheel.dy = 0
					}
				}
				const schedule = () => { if (frame === 0) frame = requestAnimationFrame(flush) }
				// while captured, the event target is the viewport: find what's under the pointer instead
				const hitAt = (e: PointerEvent) => {
					const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-shape]")
					return el === null || el === undefined || !node.contains(el) ? null : el.getAttribute("data-shape")
				}
				let minimap: Element | null = null
				let lastPress = { x: 0, y: 0, t: -Infinity, n: 0 }
				const onMinimap = (e: PointerEvent) => {
					const rect = minimap!.getBoundingClientRect()
					offer(CanvasViewportMessage.PressedMinimap({ x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height }))
				}
				const down = (e: PointerEvent) => {
					const map = (e.target as Element | null)?.closest?.("[data-minimap]") ?? null
					if (map !== null && e.button === 0) {
						e.preventDefault()
						minimap = map
						pressed = e.pointerId
						node.setPointerCapture(e.pointerId)
						onMinimap(e)
						return
					}
					if (ui(e) || pressed !== null) return
					if (e.button !== 0 && e.button !== 1) return
					e.preventDefault()
					node.focus({ preventScroll: true })
					pressed = e.pointerId
					node.setPointerCapture(e.pointerId)
					const handle = (e.target as Element | null)?.closest?.("[data-handle]")?.getAttribute("data-handle") ?? null
					const label = (e.target as Element | null)?.closest?.("[data-label]") != null
					// pointer events carry no click count: a press near the last one, soon after, counts up
					const near = Math.hypot(e.clientX - lastPress.x, e.clientY - lastPress.y) < 6 && e.timeStamp - lastPress.t < 450
					lastPress = { x: e.clientX, y: e.clientY, t: e.timeStamp, n: near ? lastPress.n + 1 : 1 }
					offer(CanvasViewportMessage.PressedPointer({ ...local(e), button: e.button, clicks: lastPress.n, target: targetOf(e), handle, label, ...mods(e) }))
				}
				const move = (e: PointerEvent) => {
					if (pressed !== null && e.pointerId !== pressed) return
					if (minimap !== null) { onMinimap(e); return }
					if (pressed === null && ui(e)) return
					pendingMove = e
					schedule()
				}
				const up = (e: PointerEvent) => {
					if (e.pointerId !== pressed) return
					if (minimap !== null) { minimap = null; pressed = null; return }
					if (pendingMove !== null) { cancelAnimationFrame(frame); flush() }
					pressed = null
					offer(CanvasViewportMessage.ReleasedPointer({ ...local(e), target: hitAt(e), ...mods(e) }))
				}
				const cancel = (e: PointerEvent) => {
					if (e.pointerId !== pressed) return
					pressed = null
					minimap = null
					pendingMove = null
					offer(CanvasViewportMessage.CancelledPointer())
				}
				const leave = () => { if (pressed === null) offer(CanvasViewportMessage.LeftViewport()) }
				const wheel = { dx: 0, dy: 0, zoom: false, at: { x: 0, y: 0 } }
				const onWheel = (e: WheelEvent) => {
					if (ui(e) && (e.target as Element).closest("[data-canvas-scroll]") != null) return
					e.preventDefault()
					const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? node.clientHeight : 1
					const zoom = e.ctrlKey || e.metaKey
					// a burst switching between zoom and pan starts a new message
					if (zoom !== wheel.zoom && (wheel.dx !== 0 || wheel.dy !== 0)) flush()
					wheel.zoom = zoom
					wheel.at = local(e)
					wheel.dx += (e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX) * scale
					wheel.dy += (e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY) * scale
					schedule()
				}
				let hovered = false
				const enter = () => { hovered = true }
				const exit = () => { hovered = false }
				// keys reach the canvas while it has focus, or while the pointer is over it and no field
				// has the caret: shortcuts work with the inspector focused, as people expect
				const active = () => node.contains(document.activeElement) || hovered
				const handled = (e: KeyboardEvent) => {
					const mod = e.metaKey || e.ctrlKey
					if (e.key === " " || e.key === "Backspace" || e.key === "Delete" || e.key.startsWith("Arrow") || e.key === "Escape" || e.key === "Enter") return true
					if (mod && /^[zydgacxv=+\-0[\]]$/iu.test(e.key)) return true
					if (e.shiftKey && /^[012]$/u.test(e.code.replace(/^Digit/u, ""))) return true
					return false
				}
				const keydown = (e: KeyboardEvent) => {
					if (e.defaultPrevented || e.isComposing || isTypingTarget(e.target) || !active()) return
					if ((e.target as Element | null)?.closest?.("[data-canvas-ui]") != null && e.key !== " ") return
					if (handled(e)) e.preventDefault()
					// Shift+digit arrives as "!" or ")"; read the digit from the key's code
					const key = e.shiftKey && /^Digit\d$/u.test(e.code) ? e.code.slice(5) : e.key
					offer(CanvasViewportMessage.PressedKey({ key, repeat: e.repeat, ...mods(e) }))
				}
				const keyup = (e: KeyboardEvent) => {
					if (e.key === " " || e.key === "Alt" || e.key === "Shift") offer(CanvasViewportMessage.ReleasedKey({ key: e.key }))
				}
				const blur = () => {
					offer(CanvasViewportMessage.ReleasedKey({ key: " " }))
					offer(CanvasViewportMessage.ReleasedKey({ key: "Alt" }))
				}
				// Safari's own pinch: cancel it so the page doesn't zoom; the wheel carries ctrlKey for it elsewhere
				const gesture = (e: Event) => e.preventDefault()
				const observer = new ResizeObserver(() => offer(CanvasViewportMessage.MeasuredViewport({ w: node.clientWidth, h: node.clientHeight })))
				observer.observe(node)
				node.addEventListener("pointerdown", down)
				node.addEventListener("pointermove", move)
				node.addEventListener("pointerup", up)
				node.addEventListener("pointercancel", cancel)
				node.addEventListener("pointerleave", leave)
				node.addEventListener("pointerenter", enter)
				node.addEventListener("pointerleave", exit)
				node.addEventListener("wheel", onWheel, { passive: false })
				node.addEventListener("gesturestart", gesture)
				node.addEventListener("auxclick", gesture)
				document.addEventListener("keydown", keydown)
				document.addEventListener("keyup", keyup)
				window.addEventListener("blur", blur)
				return () => {
					cancelAnimationFrame(frame)
					observer.disconnect()
					node.removeEventListener("pointerdown", down)
					node.removeEventListener("pointermove", move)
					node.removeEventListener("pointerup", up)
					node.removeEventListener("pointercancel", cancel)
					node.removeEventListener("pointerleave", leave)
					node.removeEventListener("pointerenter", enter)
					node.removeEventListener("pointerleave", exit)
					node.removeEventListener("wheel", onWheel)
					node.removeEventListener("gesturestart", gesture)
					node.removeEventListener("auxclick", gesture)
					document.removeEventListener("keydown", keydown)
					document.removeEventListener("keyup", keyup)
					window.removeEventListener("blur", blur)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

const DraftRef = Html.ref("CanvasViewport.draft", "textarea")
const silent = () => Component.noop

// --- picking --------------------------------------------------------------------------------------

/** Whether a top-level frame acts as a board: its children are picked directly. */
const isBoard = (shape: Shape) => (shape.kind === "frame" || shape.kind === "component") && (shape.parent ?? null) === null

/**
 * The shape a click on `leaf` selects: inside the entered container, its child; Mod picks the leaf;
 * otherwise the topmost shape, or a board's child. A board's empty area picks nothing.
 */
export const pickTarget = (index: SceneIndex, leafId: string | null, scope: string | null, deep: boolean): string | null => {
	if (leafId === null) return null
	const leaf = index.byId.get(leafId)
	if (leaf === undefined || isLocked(index, leaf)) return null
	const chain = [leaf, ...ancestorsOf(index, leaf.id)]
	if (deep) return leaf.id
	if (scope !== null) {
		const at = chain.findIndex((s) => s.id === scope)
		if (at > 0) return chain[at - 1]!.id
		if (at === 0) return null
	}
	const root = chain[chain.length - 1]!
	if (isBoard(root)) {
		if (chain.length > 1) {
			const child = chain[chain.length - 2]!
			// a component set is a board whose components are boards of their own
			if (root.componentSet === true && chain.length > 2) return chain[chain.length - 3]!.id
			return child.id
		}
		return (index.children.get(root.id) ?? []).length === 0 ? root.id : null
	}
	return root.id
}

/** The shapes a marquee in `scope` can select: the scope's children, or the page's (boards open up). */
const marqueeCandidates = (index: SceneIndex, scope: string | null) =>
	(index.children.get(scope) ?? []).filter((s) => !isHidden(index, s) && !isLocked(index, s))

const canEdit = (props: CanvasViewportProps) => (props.can ?? ["edit", "comment"]).includes("edit") && (props.mode ?? "design") !== "inspect"
const canComment = (props: CanvasViewportProps) => (props.can ?? ["edit", "comment"]).includes("comment")

const toolKeys: Record<string, CanvasTool> = {
	v: "select", h: "hand", f: "frame", a: "frame", r: "rect", o: "ellipse", l: "line", "shift+l": "arrow", t: "text", s: "sticky",
	p: "pen", "shift+p": "highlighter", e: "eraser", c: "comment", k: "laser",
}
const editTools: ReadonlySet<CanvasTool> = new Set(["frame", "rect", "ellipse", "diamond", "image", "line", "arrow", "text", "sticky", "pen", "highlighter", "eraser"])
/** Tools that stay picked after use: drawing again shouldn't take a trip to the toolbar. */
const stickyTools: ReadonlySet<CanvasTool> = new Set(["hand", "pen", "highlighter", "eraser", "comment", "laser"])

// --- update ---------------------------------------------------------------------------------------

const SNAP_PX = 5
const DRAG_PX = 3
/** A world point on the pixel grid: everything drawn lands on whole pixels. */
const whole = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) })

const snapTargets = (index: SceneIndex, ids: ReadonlyArray<string>, view: Box): ReadonlyArray<Box> => {
	const moving = new Set(ids.flatMap((id) => [id, ...descendantsOf(index, id).map((d) => d.id)]))
	const parents = new Set(ids.map((id) => index.byId.get(id)?.parent ?? null))
	const out: Array<Box> = []
	for (const parent of parents) {
		for (const s of index.children.get(parent) ?? []) {
			if (moving.has(s.id) || isHidden(index, s)) continue
			const b = boundsOf(index, s)
			if (intersects(b, view)) out.push(b)
		}
		if (parent !== null) {
			const p = index.byId.get(parent)
			if (p !== undefined) out.push(box(p.x, p.y, p.w, p.h))
		}
	}
	return out
}

/** The board under a world point, ignoring the moving shapes: where a drop lands. */
const boardAt = (index: SceneIndex, point: Point, moving: ReadonlySet<string>) => {
	const boards = (index.children.get(null) ?? []).filter((s) => isBoard(s) && s.componentSet !== true && !moving.has(s.id) && !isHidden(index, s))
	for (let i = boards.length - 1; i >= 0; i--) if (containsPoint(boards[i]!, point)) return boards[i]!.id
	return null
}

const anchorOf = (b: Box, handle: string, fromCenter: boolean): Point => {
	if (fromCenter) return center(b)
	return {
		x: handle.includes("w") ? b.x + b.w : handle.includes("e") ? b.x : b.x + b.w / 2,
		y: handle.includes("n") ? b.y + b.h : handle.includes("s") ? b.y : b.y + b.h / 2,
	}
}

/** Resizing one turned shape: work in its own axes, then keep the opposite handle where it was. */
const resizeTurned = (from: Box, rotation: number, handle: HandleName, dx: number, dy: number, options: { keepRatio: boolean; fromCenter: boolean }): Box => {
	const local = rotatePoint({ x: dx, y: dy }, { x: 0, y: 0 }, -rotation)
	const next = resizeBox(from, handle, local.x, local.y, options)
	const before = rotatePoint(anchorOf(from, handle, options.fromCenter), center(from), rotation)
	const after = rotatePoint(anchorOf(next, handle, options.fromCenter), center(next), rotation)
	return { ...next, x: next.x + before.x - after.x, y: next.y + before.y - after.y }
}

const defaultFont = { family: "Inter", size: 16, weight: 400, lineHeight: 1.4, letterSpacing: 0, align: "left" as const }

const faded = (style: DrawStyle | undefined) => (style?.opacity !== undefined && style.opacity < 1 ? { opacity: style.opacity } : {})

/** How tall a note must be to hold `text`: it grows past square as lines wrap, and never below. */
export const stickyHeight = (shape: Pick<Shape, "w" | "font">, text: string) => {
	const size = shape.font?.size ?? 18
	const lh = size * (shape.font?.lineHeight ?? 1.35)
	const perLine = Math.max(1, Math.floor((shape.w - 32) / (size * 0.52)))
	const lines = text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0)
	return Math.max(shape.w, Math.ceil(lines * lh + 40))
}

/** A new shape from a creation drag, styled by the draw style or the design defaults. */
const newShape = (props: CanvasViewportProps, kind: ShapeKind, id: string, b: Box, extra: Partial<Shape> = {}): Shape => {
	const style = props.drawStyle
	const name = nextName(props.shapes, kind)
	const base = { id, kind, name, parent: null, ...b }
	switch (kind) {
		case "frame":
			return { ...base, fills: [{ id: `${id}-f`, color: "#FFFFFF" }], clip: true, ...extra }
		case "rect":
		case "ellipse":
		case "diamond":
			return style === undefined
				? { ...base, fills: [{ id: `${id}-f`, color: "#D9D9D9" }], ...extra }
				: {
					...base, fills: style.fill === null ? [] : [{ id: `${id}-f`, color: style.fill }], strokes: [{ id: `${id}-s`, color: style.stroke }], strokeWidth: style.strokeWidth, dash: style.dash, radius: kind === "rect" ? 8 : 0,
					...(style.fillStyle !== undefined && style.fillStyle !== "solid" && { fillStyle: style.fillStyle }), ...faded(style), ...extra,
				}
		case "text":
			return { ...base, text: "", fills: [{ id: `${id}-f`, color: style?.stroke ?? "#18181B" }], font: { ...defaultFont, size: style?.fontSize ?? 16, ...(style?.font !== undefined && { family: style.font }) }, ...faded(style), ...extra }
		case "sticky":
			return { ...base, name: "Sticky", text: "", fills: [{ id: `${id}-f`, color: style?.sticky ?? "#FFE58F" }], font: { ...defaultFont, size: 18, lineHeight: 1.35, ...(style?.font !== undefined && { family: style.font }) }, ...extra }
		case "image":
			return { ...base, ...extra }
		default:
			return {
				...base, strokes: [{ id: `${id}-s`, color: style?.stroke ?? "#18181B" }], strokeWidth: style?.strokeWidth ?? 2, dash: style?.dash ?? "solid",
				...((kind === "arrow" || kind === "line") && style?.startHead !== undefined && { startHead: style.startHead }),
				...((kind === "arrow" || kind === "line") && style?.endHead !== undefined && { endHead: style.endHead }),
				...faded(style), ...extra,
			}
	}
}

type Result = { readonly model: CanvasViewportModel; readonly events: ReadonlyArray<ViewportEvent>; readonly focusDraft?: boolean; readonly fadeTrail?: boolean }

const settleCamera = (model: CanvasViewportModel, camera: Camera): Result => ({ model: { ...model, camera, pendingReveal: null }, events: [CanvasViewportEvents.RequestedMoveCamera({ camera })] })

const reduce = (props: CanvasViewportProps, model: CanvasViewportModel, message: CanvasViewportMessage): Result => {
	const m = model
	const none: Result = { model: m, events: [] }
	const index = indexScene(props.shapes)
	const mode = props.mode ?? "design"
	const edit = canEdit(props)
	const select = (ids: ReadonlyArray<string>): ViewportEvent => CanvasViewportEvents.RequestedSelect({ ids })
	const change = (changes: ReadonlyArray<CanvasChange>, group?: string): ViewportEvent =>
		CanvasViewportEvents.RequestedChange(group === undefined ? { changes } : { changes, group })
	const idAt = (n: number) => `${props.idPrefix ?? "shape"}-${m.nonce.slice(0, 6)}-${m.counter + n}`
	const world = (x: number, y: number) => toWorld(m.camera, { x, y })
	const view = visibleBounds(m.camera, m.size)
	const finishDraft = (): Result => {
		if (m.editing === null) return none
		const shape = index.byId.get(m.editing)
		const next = { ...m, editing: null, draft: "" }
		if (shape === undefined) return { model: next, events: [] }
		const text = m.draft
		if (text.trim() === "" && shape.kind === "text") return { model: next, events: [change([{ _tag: "Remove", ids: [shape.id] }]), select([])] }
		if (text === (shape.text ?? "")) return { model: next, events: [] }
		// a connector's label; a note grows to hold its lines, and shrinks back while it was sized by them
		if (isConnector(shape)) return { model: next, events: [change([patch([{ id: shape.id, patch: { text: text.trim() } }])])] }
		if (shape.kind === "sticky") {
			const needed = stickyHeight(shape, text)
			const h = shape.h === stickyHeight(shape, shape.text ?? "") ? needed : Math.max(shape.h, needed)
			return { model: next, events: [change([patch([{ id: shape.id, patch: { text, h } }])])] }
		}
		const lines = text.split("\n")
		const fontSize = shape.font?.size ?? 16
		const lh = fontSize * (shape.font?.lineHeight ?? 1.4)
		// a text box grows to fit its lines; a note keeps its size
		const grow = shape.kind === "text" ? {
			h: Math.ceil(Math.max(shape.h, lines.length * lh)),
			w: Math.ceil(Math.max(shape.w, ...lines.map((l) => l.length * fontSize * 0.56 + 4))),
		} : {}
		return { model: next, events: [change([patch([{ id: shape.id, patch: { text, ...grow } }])])] }
	}
	const startEditing = (id: string): Result => {
		const found = index.byId.get(id)
		// a box with one label edits the label: flowchart shapes are a shape and its text
		const label = found !== undefined && found.kind !== "text" && found.kind !== "sticky" ? (index.children.get(id) ?? []).filter((c) => c.kind === "text") : []
		const shape = label.length === 1 ? label[0] : found
		// on a whiteboard a connector takes a label too
		const labelled = shape !== undefined && isConnector(shape) && props.sketch !== undefined
		if (shape === undefined || !edit || (shape.kind !== "text" && shape.kind !== "sticky" && !labelled)) return none
		return { model: { ...m, editing: shape.id, draft: shape.text ?? "", gesture: idle }, events: [select([id])], focusDraft: true }
	}
	const fitTo = (target: string, size: { readonly w: number; readonly h: number }): Camera | null => {
		const bounds = target === "all"
			? union((index.children.get(null) ?? []).filter((s) => !isHidden(index, s)).map((s) => boundsOf(index, s)))
			: index.byId.has(target) ? boundsOf(index, index.byId.get(target)!) : null
		if (bounds === null || size.w === 0) return null
		// a tall, narrow viewport fits a wide board by its width
		const narrow = size.w < 560 && size.h > size.w && bounds.w / bounds.h > size.w / size.h
		// …but not below half size: a wide board fitted whole on a phone is too small to read
		if (target === "all" && narrow) return fitWidth(bounds, size, { maxZoom: 1, minZoom: 0.5 })
		return fitBounds(bounds, size, { maxZoom: target === "all" ? 1 : 8, padding: Math.min(64, size.w / 8) })
	}
	const fit = (target: string): Camera | null => {
		const bounds = target === "all"
			? union((index.children.get(null) ?? []).filter((s) => !isHidden(index, s)).map((s) => boundsOf(index, s)))
			: target === "selection" ? selectionBounds(index, props.selection)
			: index.byId.has(target) ? boundsOf(index, index.byId.get(target)!) : null
		if (bounds === null || m.size.w === 0) return null
		return fitBounds(bounds, m.size, { maxZoom: target === "all" ? 1 : 8 })
	}
	const zoomCenter = (zoom: number) => zoomAt(m.camera, { x: m.size.w / 2, y: m.size.h / 2 }, zoom)
	const moved = (camera: Camera): Result => ({ model: { ...m, camera, pendingReveal: null }, events: [CanvasViewportEvents.RequestedMoveCamera({ camera })] })

	switch (message._tag) {
		case "MeasuredViewport": {
			const first = m.size.w === 0
			const next = { ...m, size: { w: message.w, h: message.h } }
			// keep a camera restored from history; otherwise start with everything in view, and keep
			// fitting as the viewport settles into its size until the person moves the camera
			const keep = m.camera.x !== initialCamera.x || m.camera.y !== initialCamera.y || m.camera.zoom !== initialCamera.zoom
			const target = first && m.pendingReveal === null && !keep ? "all" : m.pendingReveal
			if (target === null) return { model: next, events: [] }
			const camera = fitTo(target.split(":")[0]!, next.size)
			return camera === null ? { model: { ...next, pendingReveal: null }, events: [] } : { model: { ...next, camera, pendingReveal: target }, events: [CanvasViewportEvents.RequestedMoveCamera({ camera })] }
		}
		case "ChangedReveal": {
			if (message.reveal === m.revealed) return none
			if (m.size.w === 0) return { model: { ...m, pendingReveal: message.reveal, revealed: message.reveal }, events: [] }
			const camera = fitTo(message.reveal.split(":")[0]!, m.size)
			return camera === null ? { model: { ...m, revealed: message.reveal }, events: [] } : { model: { ...m, camera, revealed: message.reveal, pendingReveal: message.reveal }, events: [CanvasViewportEvents.RequestedMoveCamera({ camera })] }
		}
		case "ChangedFollow":
			return m.size.w === 0 ? none : { model: { ...m, camera: centerOn(m.camera, message, m.size), pendingReveal: null }, events: [] }
		case "ScrolledWheel": {
			if (message.zoom) return settleCamera(m, wheelZoom(m.camera, message, message.dy))
			return settleCamera(m, panBy(m.camera, -message.dx, -message.dy))
		}
		case "LeftViewport":
			return { model: { ...m, hover: null, pointer: null }, events: props.reportPointer === true ? [CanvasViewportEvents.LeftPointer()] : [] }
		case "PressedPointer": {
			const p = world(message.x, message.y)
			const base: CanvasViewportModel = { ...m, pointer: p }
			// pressing elsewhere finishes the text being edited first
			const finished = m.editing !== null && message.target !== m.editing ? finishDraft() : null
			const pre = finished === null ? base : { ...base, editing: null, draft: "" }
			const preEvents = finished?.events ?? []
			const out = (model: CanvasViewportModel, events: ReadonlyArray<ViewportEvent> = []): Result => ({ model, events: [...preEvents, ...events] })
			if (message.button === 1 || m.space || props.tool === "hand") return out({ ...pre, gesture: { _tag: "Panning", last: { x: message.x, y: message.y } } })
			const tool = props.tool
			if (tool === "comment") {
				if (!canComment(props)) return out(pre)
				const leaf = message.target === null ? null : index.byId.get(message.target)
				return out(pre, [CanvasViewportEvents.RequestedComment({ x: round(p.x), y: round(p.y), shape: leaf?.id ?? null })])
			}
			if (tool === "laser") return out({ ...pre, gesture: { _tag: "Lasering", points: [[p.x, p.y]] }, trail: [] })
			if (edit && (tool === "pen" || tool === "highlighter")) return out({ ...pre, gesture: { _tag: "Drawing", points: [[p.x, p.y]] } })
			if (edit && tool === "eraser") {
				const hit = pickTarget(index, message.target, null, true)
				const top = hit === null ? undefined : [index.byId.get(hit)!, ...ancestorsOf(index, hit)].reverse().find((s) => !isBoard(s))
				return out({ ...pre, gesture: { _tag: "Erasing", ids: top === undefined ? [] : [top.id] } })
			}
			if (edit && editTools.has(tool)) {
				const leaf = message.target === null ? null : pickTarget(index, message.target, null, false)
				return out({ ...pre, gesture: { _tag: "Creating", kind: tool, start: whole(p), current: whole(p), from: tool === "arrow" || tool === "line" ? leaf : null, to: null } })
			}
			// the select tool
			if (message.handle !== null && message.handle !== "") {
				if (message.handle === "link" && mode === "prototype" && props.selection.length === 1) {
					return out({ ...pre, gesture: { _tag: "Linking", from: props.selection[0]!, current: p, to: null } })
				}
				if (!edit) return out(pre)
				const ids = topmost(index, props.selection).filter((id) => !isLocked(index, index.byId.get(id)!))
				if (ids.length === 0) return out(pre)
				if (message.handle === "rotate" && ids.length === 1) {
					const s = index.byId.get(ids[0]!)!
					const origin = center(box(s.x, s.y, s.w, s.h))
					const startAngle = (Math.atan2(p.y - origin.y, p.x - origin.x) * 180) / Math.PI
					return out({ ...pre, gesture: { _tag: "Rotating", id: s.id, origin, startAngle, from: s.rotation ?? 0, angle: s.rotation ?? 0 } })
				}
				const decoded = Schema.decodeUnknownOption(HandleName)(message.handle)
				if (decoded._tag === "None") return out(pre)
				const single = ids.length === 1 ? index.byId.get(ids[0]!)! : null
				const from = single !== null && (single.rotation ?? 0) !== 0 && !isConnector(single) ? box(single.x, single.y, single.w, single.h) : selectionBounds(index, ids)!
				return out({ ...pre, gesture: { _tag: "Resizing", ids, handle: decoded.value, start: p, from, to: from, guides: [] } })
			}
			const deep = message.mod || mode === "inspect"
			const pick = message.label && message.target !== null ? message.target : pickTarget(index, message.target, m.scope, deep)
			if (message.clicks >= 2 && pick !== null) {
				const shape = index.byId.get(pick)!
				const labels = (index.children.get(pick) ?? []).filter((c) => c.kind === "text")
				if (shape.kind === "text" || shape.kind === "sticky" || (!isContainer(shape) && labels.length === 1) || (isConnector(shape) && props.sketch !== undefined)) return startEditing(pick)
				// on a whiteboard, double-clicking a bare shape starts its label
				if (props.sketch !== undefined && edit && (shape.kind === "rect" || shape.kind === "ellipse" || shape.kind === "diamond") && labels.length === 0 && !isLocked(index, shape)) {
					const id = idAt(0)
					const size = props.drawStyle?.fontSize ?? 20
					const lh = Math.ceil(size * 1.3)
					const label = newShape(props, "text", id, { x: shape.x + 8, y: Math.round(shape.y + shape.h / 2 - lh / 2), w: Math.max(20, shape.w - 16), h: lh }, {
						parent: shape.id, name: "Label",
						font: { ...defaultFont, size, lineHeight: 1.3, align: "center", ...(props.drawStyle?.font !== undefined && { family: props.drawStyle.font }) },
					})
					return { ...out({ ...pre, counter: m.counter + 1, editing: id, draft: "", gesture: idle }, [change([create([label])]), select([shape.id])]), focusDraft: true }
				}
				if (isContainer(shape) && props.selection.includes(pick)) {
					const inner = pickTarget(index, message.target, pick, false)
					return out({ ...pre, scope: pick }, inner === null ? [] : [select([inner])])
				}
			}
			if (pick === null) {
				if (message.clicks >= 2 && m.scope !== null) return out({ ...pre, scope: null })
				// a board's empty area, or the page: draw a marquee there
				const leaf = message.target === null ? null : index.byId.get(message.target)
				const scope = leaf !== null && leaf !== undefined && isBoard(leaf) && !isLocked(index, leaf) ? leaf.id : m.scope
				const base = message.shift ? props.selection : []
				return out({ ...pre, gesture: { _tag: "Marquee", start: p, current: p, base, scope } }, !message.shift && props.selection.length > 0 ? [select([])] : [])
			}
			// leaving the entered container when clicking outside it
			const scope = m.scope !== null && !isInside(index, pick, m.scope) ? null : pre.scope
			if (message.shift) {
				const selection = props.selection.includes(pick) ? props.selection.filter((id) => id !== pick) : [...props.selection, pick]
				return out({ ...pre, scope }, [select(selection)])
			}
			const already = props.selection.includes(pick)
			const ids = already ? props.selection : [pick]
			const movable = edit && mode !== "inspect"
			return out(
				{ ...pre, scope, gesture: movable ? { _tag: "Moving", ids, start: p, current: p, started: false, duplicate: message.alt, dx: 0, dy: 0, guides: [], gaps: [], pick: already && props.selection.length > 1 ? pick : null, drop: null } : idle },
				already ? [] : [select([pick])],
			)
		}
		case "MovedPointer": {
			const p = world(message.x, message.y)
			const presence = props.reportPointer === true ? [CanvasViewportEvents.MovedPointer({ x: round(p.x), y: round(p.y) })] : []
			const g = m.gesture
			const base = { ...m, pointer: p, alt: message.alt }
			switch (g._tag) {
				case "Idle": {
					const hover = props.tool === "select" || props.tool === "comment" ? pickTarget(index, message.target, m.scope, message.mod || mode === "inspect") : null
					return { model: { ...base, hover }, events: presence }
				}
				case "Panning":
					return { model: { ...base, camera: panBy(m.camera, message.x - g.last.x, message.y - g.last.y), pendingReveal: null, gesture: { ...g, last: { x: message.x, y: message.y } } }, events: presence }
				case "Moving": {
					let dx = p.x - g.start.x, dy = p.y - g.start.y
					const started = g.started || Math.hypot(dx, dy) * m.camera.zoom > DRAG_PX
					if (!started) return { model: base, events: presence }
					if (message.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 }
					const ids = topmost(index, g.ids)
					const bounds = selectionBounds(index, ids)
					let guides: ReadonlyArray<Guide> = [], gaps: ReadonlyArray<Gap> = []
					if (bounds !== null && props.snap !== false && !message.mod) {
						const snapped = snapMove({ ...bounds, x: bounds.x + dx, y: bounds.y + dy }, snapTargets(index, ids, view), SNAP_PX / m.camera.zoom)
						dx += snapped.dx; dy += snapped.dy
						guides = snapped.guides; gaps = snapped.gaps
					}
					// land on whole pixels, as the inspector shows them
					if (bounds !== null) { dx = Math.round(bounds.x + dx) - bounds.x; dy = Math.round(bounds.y + dy) - bounds.y }
					const moving = new Set(ids.flatMap((id) => [id, ...descendantsOf(index, id).map((d) => d.id)]))
					const drop = boardAt(index, p, moving)
					return { model: { ...base, hover: null, gesture: { ...g, current: p, started: true, dx, dy, guides, gaps, drop, duplicate: g.duplicate || message.alt } }, events: presence }
				}
				case "Resizing": {
					const dx = p.x - g.start.x, dy = p.y - g.start.y
					const single = g.ids.length === 1 ? index.byId.get(g.ids[0]!) : undefined
					const rotation = single?.rotation ?? 0
					const keepRatio = message.shift || single?.kind === "image"
					const options = { keepRatio: single?.kind === "image" ? !message.shift : keepRatio, fromCenter: message.alt }
					if (rotation !== 0 && single !== undefined && !isConnector(single)) {
						const turned = resizeTurned(g.from, rotation, g.handle, dx, dy, options)
						return { model: { ...base, gesture: { ...g, to: { x: Math.round(turned.x), y: Math.round(turned.y), w: Math.max(1, Math.round(turned.w)), h: Math.max(1, Math.round(turned.h)) }, guides: [] } }, events: presence }
					}
					let to = resizeBox(g.from, g.handle, dx, dy, options)
					let guides: ReadonlyArray<Guide> = []
					if (props.snap !== false && !options.keepRatio && !options.fromCenter && !message.mod) {
						const flippedX = (g.handle.includes("e") && to.x < g.from.x) || (g.handle.includes("w") && to.x + to.w > g.from.x + g.from.w)
						const flippedY = (g.handle.includes("s") && to.y < g.from.y) || (g.handle.includes("n") && to.y + to.h > g.from.y + g.from.h)
						const sideX = g.handle.includes("e") ? (flippedX ? "start" : "end") : g.handle.includes("w") ? (flippedX ? "end" : "start") : null
						const sideY = g.handle.includes("s") ? (flippedY ? "start" : "end") : g.handle.includes("n") ? (flippedY ? "end" : "start") : null
						const snapped = snapEdges(to, snapTargets(index, g.ids, view), SNAP_PX / m.camera.zoom, { x: sideX, y: sideY })
						to = snapped.box
						guides = snapped.guides
					}
					const x0 = Math.round(to.x), y0 = Math.round(to.y)
					to = { x: x0, y: y0, w: Math.round(to.x + to.w) - x0, h: Math.round(to.y + to.h) - y0 }
					return { model: { ...base, gesture: { ...g, to, guides } }, events: presence }
				}
				case "Rotating": {
					const a = (Math.atan2(p.y - g.origin.y, p.x - g.origin.x) * 180) / Math.PI
					let angle = g.from + a - g.startAngle
					angle = ((angle % 360) + 540) % 360 - 180
					if (message.shift) angle = Math.round(angle / 15) * 15
					return { model: { ...base, gesture: { ...g, angle: round(angle, 1) } }, events: presence }
				}
				case "Marquee":
					return { model: { ...base, gesture: { ...g, current: p } }, events: presence }
				case "Creating": {
					let current = whole(p)
					if (message.shift) {
						const dx = p.x - g.start.x, dy = p.y - g.start.y
						if (g.kind === "line" || g.kind === "arrow") {
							const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
							const len = Math.hypot(dx, dy)
							current = whole({ x: g.start.x + Math.cos(angle) * len, y: g.start.y + Math.sin(angle) * len })
						} else {
							const s = Math.max(Math.abs(dx), Math.abs(dy))
							current = { x: g.start.x + Math.sign(dx || 1) * s, y: g.start.y + Math.sign(dy || 1) * s }
						}
					}
					const to = g.kind === "arrow" || g.kind === "line" ? pickTarget(index, message.target, null, false) : null
					return { model: { ...base, gesture: { ...g, current, to: to === g.from ? null : to } }, events: presence }
				}
				case "Drawing":
					return { model: { ...base, gesture: { ...g, points: thinPoints([...g.points, [p.x, p.y]], 1.5 / m.camera.zoom) } }, events: presence }
				case "Erasing": {
					const hit = pickTarget(index, message.target, null, true)
					const root = hit === null ? null : topmost(index, [hit])[0] ?? hit
					// the eraser takes what's on a section, never the section itself
					const top = root === null ? null : [index.byId.get(root)!, ...ancestorsOf(index, root)].reverse().find((s) => !isBoard(s))?.id ?? null
					return { model: { ...base, gesture: top === null || g.ids.includes(top) ? g : { ...g, ids: [...g.ids, top] } }, events: presence }
				}
				case "Linking": {
					const to = boardAt(index, p, new Set([g.from, ...ancestorsOf(index, g.from).map((a) => a.id)]))
					return { model: { ...base, gesture: { ...g, current: p, to } }, events: presence }
				}
				case "Lasering":
					return { model: { ...base, gesture: { ...g, points: [...g.points, [p.x, p.y]].slice(-60) as Array<[number, number]> } }, events: presence }
			}
			return none
		}
		case "ReleasedPointer": {
			const g = m.gesture
			const done = { ...m, gesture: idle }
			const nextTool = (tool: CanvasTool): ReadonlyArray<ViewportEvent> => stickyTools.has(tool) ? [] : [CanvasViewportEvents.RequestedTool({ tool: "select" })]
			switch (g._tag) {
				case "Idle":
					return none
				case "Panning":
					return { model: done, events: [CanvasViewportEvents.RequestedMoveCamera({ camera: m.camera })] }
				case "Moving": {
					if (!g.started) return { model: done, events: g.pick !== null ? [select([g.pick])] : [] }
					const ids = topmost(index, g.ids)
					if (g.duplicate) {
						const copy = runCommand(props.shapes, ids, "duplicate", idAt)
						const created = copy.changes.flatMap((c) => (c._tag === "Create" ? c.shapes : []))
						const shifted = created.map((s) => ({
							...s, x: s.x + g.dx, y: s.y + g.dy,
							...(s.from && { from: { ...s.from, x: s.from.x + g.dx, y: s.from.y + g.dy } }),
							...(s.to && { to: { ...s.to, x: s.to.x + g.dx, y: s.to.y + g.dy } }),
						}))
						return { model: { ...done, counter: m.counter + created.length }, events: [change([create(shifted)]), select(copy.selection)] }
					}
					const changes: Array<CanvasChange> = [moveChanges(props.shapes, ids, g.dx, g.dy)]
					// dropping onto a board moves shapes into it; dragging out of one moves them onto the page
					const movable = ids.filter((id) => {
						const s = index.byId.get(id)!
						const parent = s.parent ?? null
						if (isBoard(s)) return false
						if (parent === null) return true
						const p = index.byId.get(parent)
						return p !== undefined && isBoard(p) && p.layout === undefined && p.componentSet !== true
					})
					const leaving = movable.filter((id) => (index.byId.get(id)!.parent ?? null) !== g.drop)
					if (leaving.length > 0) changes.push(reparent(leaving, g.drop, null))
					return { model: done, events: [change(changes)] }
				}
				case "Resizing": {
					if (g.to.x === g.from.x && g.to.y === g.from.y && g.to.w === g.from.w && g.to.h === g.from.h) return { model: done, events: [] }
					return { model: done, events: [change([resizeChanges(props.shapes, g.ids, g.from, { ...g.to, w: Math.max(1, g.to.w), h: Math.max(1, g.to.h) })])] }
				}
				case "Rotating":
					return { model: done, events: g.angle === g.from ? [] : [change([patch([{ id: g.id, patch: { rotation: g.angle } }])])] }
				case "Marquee": {
					const area = boxFromPoints(g.start, g.current)
					if (area.w * m.camera.zoom < DRAG_PX && area.h * m.camera.zoom < DRAG_PX) return { model: { ...done, scope: g.scope === m.scope ? m.scope : m.scope }, events: [] }
					const hits = marqueeCandidates(index, g.scope).filter((s) => intersects(boundsOf(index, s), area)).map((s) => s.id)
					return { model: done, events: [select([...g.base, ...hits.filter((id) => !g.base.includes(id))])] }
				}
				case "Creating": {
					const kind = g.kind as ShapeKind
					const id = idAt(0)
					const drag = Math.hypot(g.current.x - g.start.x, g.current.y - g.start.y) * m.camera.zoom > DRAG_PX
					let shape: Shape
					if (kind === "line" || kind === "arrow") {
						if (!drag) return { model: done, events: [] }
						const from = { x: g.start.x, y: g.start.y, ...(g.from !== null && { shape: g.from }) }
						const to = { x: g.current.x, y: g.current.y, ...(g.to !== null && { shape: g.to }) }
						shape = newShape(props, kind, id, boxFromPoints(g.start, g.current), { from, to, route: props.drawStyle?.route ?? "straight" })
					} else if (kind === "image") {
						const image = props.image
						if (image === undefined || image === null) return { model: done, events: [...nextTool(props.tool)] }
						// a click places the picture at its size, up to 480 wide; a drag sets the size
						const scale = Math.min(1, 480 / Math.max(1, image.w))
						const w = Math.round(image.w * scale), h = Math.round(image.h * scale)
						const b = drag ? boxFromPoints(g.start, g.current) : box(g.start.x - w / 2, g.start.y - h / 2, w, h)
						shape = newShape(props, "image", id, { x: Math.round(b.x), y: Math.round(b.y), w: Math.max(1, Math.round(b.w)), h: Math.max(1, Math.round(b.h)) }, { src: image.src, name: nextName(props.shapes, "image") })
					} else {
						const sizes: Partial<Record<ShapeKind, readonly [number, number]>> = { frame: [100, 100], rect: [100, 100], ellipse: [100, 100], diamond: [120, 100], text: [120, 24], sticky: [200, 200] }
						const [w, h] = sizes[kind] ?? [100, 100]
						const b = drag ? boxFromPoints(g.start, g.current) : kind === "text" ? box(g.start.x, g.start.y - 12, w, h) : box(g.start.x - w / 2, g.start.y - h / 2, w, h)
						shape = newShape(props, kind, id, { x: Math.round(b.x), y: Math.round(b.y), w: Math.max(1, Math.round(b.w)), h: Math.max(1, Math.round(b.h)) })
					}
					const board = kind === "frame" ? null : boardAt(index, g.start, new Set())
					// default text reads on what it's placed on: light ink on a dark frame or shape
					if (kind === "text" && props.drawStyle === undefined && board !== null) {
						const under = [index.byId.get(board), ...(index.children.get(board) ?? [])].filter((s): s is Shape => s !== undefined && s.kind !== "text" && containsPoint(s, g.start))
						const fill = visiblePaints(under.at(-1)?.fills)[0]?.color
						if (fill !== undefined && !isLight(fill)) shape = { ...shape, fills: [{ id: `${id}-f`, color: "#FFFFFF" }] }
					}
					const changes: Array<CanvasChange> = [create([board === null ? shape : { ...shape, parent: board }])]
					const next = { ...done, counter: m.counter + 1 }
					const events = [change(changes), select([id]), ...nextTool(props.tool)]
					if (kind === "text" || kind === "sticky") return { model: { ...next, editing: id, draft: "" }, events, focusDraft: true }
					return { model: next, events }
				}
				case "Drawing": {
					if (g.points.length < 2) return { model: done, events: [] }
					const xs = g.points.map((q) => q[0]), ys = g.points.map((q) => q[1])
					const x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys))
					const id = idAt(0)
					const highlight = props.tool === "highlighter"
					const shape = newShape(props, "draw", id, { x, y, w: Math.max(1, Math.ceil(Math.max(...xs)) - x), h: Math.max(1, Math.ceil(Math.max(...ys)) - y) }, {
						points: g.points.map(([px, py]) => [round(px - x), round(py - y)] as const),
						...(highlight && { highlight: true, strokeWidth: (props.drawStyle?.strokeWidth ?? 2) * 6, strokes: [{ id: `${id}-s`, color: "#FFD43B", opacity: 0.5 }] }),
					})
					const board = boardAt(index, { x: g.points[0]![0], y: g.points[0]![1] }, new Set())
					return { model: { ...done, counter: m.counter + 1 }, events: [change([create([board === null ? shape : { ...shape, parent: board }])])] }
				}
				case "Erasing":
					return { model: done, events: g.ids.length === 0 ? [] : [change([{ _tag: "Remove", ids: g.ids.filter((id) => !isLocked(index, index.byId.get(id)!)) }])] }
				case "Linking":
					return { model: done, events: g.to === null ? [] : [CanvasViewportEvents.RequestedLink({ from: g.from, to: g.to })] }
				case "Lasering":
					return { model: { ...done, trail: g.points }, events: [], fadeTrail: true }
			}
			return none
		}
		case "CancelledPointer":
			return { model: { ...m, gesture: idle }, events: [] }
		case "FadedTrail":
			return { model: { ...m, trail: [] }, events: [] }
		case "PressedKey": {
			const k = message.key
			const g = m.gesture
			if (k === " ") return m.space ? none : { model: { ...m, space: true }, events: [] }
			if (k === "Alt") return { model: { ...m, alt: true }, events: [] }
			if (m.editing !== null) return none
			const ids = props.selection
			const shortcut = `${message.mod ? "mod+" : ""}${message.alt ? "alt+" : ""}${message.shift ? "shift+" : ""}${k.toLowerCase()}`
			if (k === "Escape") {
				if (g._tag !== "Idle") return { model: { ...m, gesture: idle }, events: [] }
				if (props.tool !== "select") return { model: m, events: [CanvasViewportEvents.RequestedTool({ tool: "select" })] }
				const parents = [...new Set(ids.map((id) => index.byId.get(id)?.parent ?? null))].filter((x): x is string => x !== null && !isBoard(index.byId.get(x)!))
				if (parents.length > 0) return { model: { ...m, scope: index.byId.get(parents[0]!)?.parent ?? null }, events: [select(parents)] }
				return { model: { ...m, scope: null }, events: ids.length > 0 ? [select([])] : [] }
			}
			if (g._tag !== "Idle") return none
			switch (shortcut) {
				case "shift+0": return moved(zoomCenter(1))
				case "shift+1": { const c = fit("all"); return c === null ? none : moved(c) }
				case "shift+2": { const c = fit("selection"); return c === null ? none : moved(c) }
				case "mod+=": case "mod++": case "mod+shift+=": case "mod+shift++": return moved(zoomCenter(stepZoom(m.camera.zoom, 1)))
				case "mod+-": return moved(zoomCenter(stepZoom(m.camera.zoom, -1)))
				case "mod+z": return { model: m, events: edit ? [CanvasViewportEvents.RequestedUndo()] : [] }
				case "mod+shift+z": case "mod+y": return { model: m, events: edit ? [CanvasViewportEvents.RequestedRedo()] : [] }
				case "mod+c": return ids.length === 0 ? none : { model: m, events: [CanvasViewportEvents.RequestedCopy({ ids })] }
				case "mod+x": return ids.length === 0 || !edit ? none : { model: m, events: [CanvasViewportEvents.RequestedCut({ ids })] }
				case "mod+v": return edit ? { model: m, events: [CanvasViewportEvents.RequestedPaste()] } : none
				case "mod+a": {
					const all = marqueeCandidates(index, m.scope).map((s) => s.id)
					// in a single board, Mod+A picks its contents
					const inBoard = m.scope === null && ids.length > 0 ? index.byId.get(ids[0]!)?.parent ?? null : m.scope
					const scoped = inBoard !== null && index.byId.has(inBoard) ? marqueeCandidates(index, inBoard).map((s) => s.id) : all
					return { model: m, events: [select(scoped)] }
				}
			}
			if (k === "Enter" && !message.mod) {
				if (message.shift) {
					const parents = [...new Set(ids.map((id) => index.byId.get(id)?.parent ?? null))].filter((x): x is string => x !== null)
					if (parents.length === 0) return none
					return { model: { ...m, scope: index.byId.get(parents[0]!)?.parent ?? null }, events: [select(parents)] }
				}
				if (ids.length === 1) {
					const s = index.byId.get(ids[0]!)
					if (s === undefined) return none
					if (s.kind === "text" || s.kind === "sticky" || (!isContainer(s) && (index.children.get(s.id) ?? []).filter((c) => c.kind === "text").length === 1) || (isConnector(s) && props.sketch !== undefined)) return startEditing(s.id)
					const kids = (index.children.get(s.id) ?? []).filter((c) => !isHidden(index, c)).map((c) => c.id)
					return kids.length === 0 ? none : { model: { ...m, scope: s.id }, events: [select(kids)] }
				}
				return none
			}
			if (k === "Tab" && ids.length > 0) return none
			if (!edit) {
				if (!message.mod && !message.alt && toolKeys[shortcut] !== undefined) {
					const tool = toolKeys[shortcut]!
					if (tool === "select" || tool === "hand" || (tool === "comment" && canComment(props)) || tool === "laser") return { model: m, events: [CanvasViewportEvents.RequestedTool({ tool })] }
				}
				return none
			}
			if (k.startsWith("Arrow") && ids.length > 0) {
				const step = message.shift ? 10 : 1
				// physical arrows: they nudge shapes in canvas coordinates, which run left to right in every direction
				const dx = k === "ArrowLeft" ? -step : k === "ArrowRight" ? step : 0
				const dy = k === "ArrowUp" ? -step : k === "ArrowDown" ? step : 0
				return { model: m, events: [change([moveChanges(props.shapes, ids, dx, dy)], "nudge")] }
			}
			const commands: Record<string, CanvasCommand> = {
				backspace: "delete", delete: "delete", "mod+d": "duplicate", "mod+g": "group", "mod+shift+g": "ungroup", "mod+alt+g": "frame",
				"mod+]": "forward", "mod+[": "backward", "mod+alt+]": "front", "mod+alt+[": "back", "]": "front", "[": "back",
				"mod+shift+h": "hide", "mod+shift+l": "lock", "shift+h": "flip-x", "shift+v": "flip-y",
			}
			const command = commands[shortcut]
			if (command !== undefined) return ids.length === 0 ? none : { model: m, events: [CanvasViewportEvents.RequestedCommand({ command })] }
			if (!message.mod && !message.alt && !message.repeat) {
				const tool = toolKeys[shortcut]
				if (tool !== undefined) return { model: m, events: [CanvasViewportEvents.RequestedTool({ tool })] }
			}
			return none
		}
		case "ReleasedKey":
			if (message.key === " ") return { model: { ...m, space: false, gesture: m.gesture._tag === "Panning" ? idle : m.gesture }, events: [] }
			if (message.key === "Alt") return { model: { ...m, alt: false }, events: [] }
			return none
		case "UpdatedDraft":
			return { model: { ...m, draft: message.text }, events: [] }
		case "FinishedDraft":
			return finishDraft()
		case "PressedDraftKey":
			return message.key === "Escape" || (message.key === "Enter" && message.mod) ? finishDraft() : none
		case "ClickedZoomIn":
			return moved(zoomCenter(stepZoom(m.camera.zoom, 1)))
		case "ClickedZoomOut":
			return moved(zoomCenter(stepZoom(m.camera.zoom, -1)))
		case "PickedZoom": {
			if (message.value === "in") return moved(zoomCenter(stepZoom(m.camera.zoom, 1)))
			if (message.value === "out") return moved(zoomCenter(stepZoom(m.camera.zoom, -1)))
			if (message.value === "fit" || message.value === "selection") {
				const c = fit(message.value === "fit" ? "all" : "selection")
				return c === null ? none : moved(c)
			}
			const zoom = Number(message.value)
			return Number.isFinite(zoom) && zoom > 0 ? moved(zoomCenter(zoom)) : none
		}
		case "ClickedPin":
			return { model: m, events: [CanvasViewportEvents.RequestedOpenPin({ id: message.id })] }
		case "PressedMinimap": {
			const all = union((index.children.get(null) ?? []).map((s) => boundsOf(index, s)))
			if (all === null) return none
			const pad = minimapFrame(all)
			const point = { x: pad.x + message.x * pad.w, y: pad.y + message.y * pad.h }
			return moved(centerOn(m.camera, point, m.size))
		}
		case "PickedShapes":
			return { model: m, events: [select(message.ids.filter((id) => index.byId.has(id)))] }
		case "PickedCommand":
			return edit ? { model: m, events: [CanvasViewportEvents.RequestedCommand({ command: message.command })] } : none
		case "NudgedSelection":
			return edit && props.selection.length > 0 ? { model: m, events: [change([moveChanges(props.shapes, props.selection, message.dx, message.dy)])] } : none
		case "AddedShape": {
			const decoded = Schema.decodeUnknownOption(Shape.fields.kind)(message.kind)
			if (!edit || decoded._tag === "None") return none
			const id = idAt(0)
			const shape = newShape(props, decoded.value, id, { x: message.x, y: message.y, w: message.w, h: message.h },
				{ ...(message.text !== undefined && { text: message.text }), ...(message.parent !== undefined && index.byId.has(message.parent) && { parent: message.parent }) })
			return { model: { ...m, counter: m.counter + 1 }, events: [change([create([shape])]), select([id])] }
		}
	}
}

// --- view -----------------------------------------------------------------------------------------

const px = (n: number) => `${round(n, 3)}px`

const pulse = stylex.keyframes({ "0%": { opacity: 1 }, "50%": { opacity: 0.45 }, "100%": { opacity: 1 } })

const styles = stylex.create({
	root: {
		position: "relative",
		overflow: "hidden",
		width: "100%",
		height: "100%",
		minHeight: 240,
		backgroundColor: canvasColor.stage,
		touchAction: "none",
		userSelect: "none",
		WebkitUserSelect: "none",
		overscrollBehavior: "none",
		// a ring inside the edge when the keyboard brings focus here; none for a click
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
		fontFamily: font.sans,
		color: color.fg,
	},
	select: { cursor: "default" },
	hand: { cursor: "grab" },
	grabbing: { cursor: "grabbing" },
	cross: { cursor: "crosshair" },
	text: { cursor: "text" },
	comment: { cursor: "cell" },
	// eslint-disable-next-line no-restricted-syntax -- canvas coordinates run left to right in every direction
	plane: { position: "absolute", left: 0, top: 0, width: 0, height: 0, transformOrigin: "0 0" },
	layer: { position: "absolute", inset: 0, pointerEvents: "none" },
	shape: { position: "absolute", boxSizing: "border-box", transformOrigin: "center" },
	clip: { overflow: "hidden" },
	textBody: { whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: 0 },
	// fixed shape: a sticky note is drawn on the canvas, the same paper in every theme
	sticky: { boxSizing: "border-box", padding: 16, boxShadow: "0 1px 2px rgb(0 0 0 / 0.12), 0 6px 16px -6px rgb(0 0 0 / 0.25)", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center" },
	svg: { position: "absolute", overflow: "visible", pointerEvents: "none" },
	hit: { pointerEvents: "stroke" },
	// eslint-disable-next-line no-restricted-syntax -- canvas coordinates run left to right in every direction
	shapeSvg: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%", overflow: "visible", pointerEvents: "none" },
	labelHalo: { fill: canvasColor.stage, pointerEvents: "all" },
	labelHit: { pointerEvents: "all" },
	labelText: { pointerEvents: "all", userSelect: "none" },
	// a followed view glides between the positions it's told, as the person's cursor does
	// eslint-disable-next-line no-restricted-syntax -- a steady glide timed to how often positions arrive, not a UI duration
	following: { transitionProperty: { default: "transform", "@media (prefers-reduced-motion: reduce)": "none" }, transitionDuration: "420ms", transitionTimingFunction: "linear" },
	editorLabel: { textAlign: "center", backgroundColor: canvasColor.stage, borderRadius: `calc(${corner.tag} - 2px)` },
	componentSet: { outlineWidth: 1, outlineStyle: "dashed", outlineColor: canvasColor.component, outlineOffset: 0, borderRadius: `calc(${corner.tag} - 2px)` },
	image: { backgroundSize: "cover", backgroundPosition: "center" },
	overlay: { position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", pointerEvents: "none" },
	handle: { pointerEvents: "all" },
	label: {
		position: "absolute",
		// eslint-disable-next-line no-restricted-syntax -- canvas coordinates run left to right in every direction
		left: 0,
		top: 0,
		maxWidth: 400,
		overflow: "hidden",
		whiteSpace: "nowrap",
		textOverflow: "ellipsis",
		fontSize: font.xs,
		lineHeight: "16px",
		color: { default: canvasColor.frameLabel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		pointerEvents: "auto",
		cursor: "default",
	},
	labelSelected: { color: { default: canvasColor.selection, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": canvasColor.selection } } },
	labelComponent: { color: { default: canvasColor.component, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": canvasColor.component } } },
	labelAgent: { color: { default: canvasColor.agent, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": canvasColor.agent } }, fontWeight: 500 },
	generating: {
		animationName: { default: pulse, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1.6s",
		animationIterationCount: "infinite",
		animationTimingFunction: motion.easeInOut,
	},
	pill: {
		position: "absolute",
		// eslint-disable-next-line no-restricted-syntax -- canvas coordinates run left to right in every direction
		left: 0,
		top: 0,
		translate: "-50% 0",
		paddingInline: 5,
		borderRadius: `calc(${corner.tag} - 2px)`,
		fontSize: font.xs,
		lineHeight: "16px",
		fontVariantNumeric: "tabular-nums",
		whiteSpace: "nowrap",
		color: canvasColor.selectionFg,
		backgroundColor: canvasColor.selection,
		pointerEvents: "none",
	},
	pillGuide: { backgroundColor: canvasColor.guide },
	pillMeasure: { backgroundColor: canvasColor.measure },
	pillComponent: { backgroundColor: canvasColor.component },
	pillCenter: { translate: "-50% -50%" },
	// eslint-disable-next-line no-restricted-syntax -- canvas coordinates run left to right in every direction
	cursor: { position: "absolute", left: 0, top: 0, pointerEvents: "none", willChange: "transform", opacity: 0 },
	cursorTag: {
		position: "absolute",
		// eslint-disable-next-line no-restricted-syntax -- canvas coordinates run left to right in every direction
		left: 14,
		top: 16,
		paddingInline: 6,
		paddingBlock: 2,
		borderRadius: corner.pill,
		fontSize: font.xs,
		fontWeight: 500,
		lineHeight: "16px",
		whiteSpace: "nowrap",
		color: "#fff",
	},
	pinInitials: { "::before": { content: "attr(data-initials)" } },
	// fixed shape: a comment pin on the canvas keeps its teardrop in every theme
	pin: {
		position: "absolute",
		// eslint-disable-next-line no-restricted-syntax -- canvas coordinates run left to right in every direction
		left: 0,
		top: 0,
		display: "grid",
		placeItems: "center",
		width: 28,
		height: 28,
		padding: 0,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: color.panel,
		borderStartStartRadius: 14,
		borderStartEndRadius: 14,
		borderEndEndRadius: 14,
		borderEndStartRadius: 2,
		translate: "0 -100%",
		color: "#fff",
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 600,
		boxShadow: elevation.raised,
		cursor: "pointer",
		pointerEvents: "auto",
		transitionProperty: "scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		scale: { default: 1, ":active": 0.94 },
		transformOrigin: "0 100%",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		"::before": { content: "''", position: "absolute", inset: `min(-6px, ${touchArea.reach})` },
	},
	pinActive: { scale: 1.15 },
	pinResolved: { opacity: 0.55 },
	editor: {
		position: "absolute",
		// eslint-disable-next-line no-restricted-syntax -- canvas coordinates run left to right in every direction
		left: 0,
		top: 0,
		margin: 0,
		padding: 0,
		borderWidth: 0,
		resize: "none",
		overflow: "hidden",
		backgroundColor: "transparent",
		outline: "none",
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
		transformOrigin: "0 0",
		pointerEvents: "auto",
		caretColor: canvasColor.selection,
	},
	editorSticky: { textAlign: "center", padding: 16, boxSizing: "border-box" },
	chrome: {
		position: "absolute",
		insetInlineEnd: space.lg,
		// a narrow canvas keeps the bottom for the tools: the zoom moves to the top
		bottom: { default: space.lg, "@container (max-width: 640px)": "auto" },
		top: { default: "auto", "@container (max-width: 640px)": space.lg },
		display: "flex",
		alignItems: "flex-end",
		// stacked, so the corner stays narrow beside a centred toolbar
		flexDirection: "column",
		gap: space.md,
		pointerEvents: "none",
	},
	zoom: {
		display: "flex",
		alignItems: "center",
		height: density.control,
		padding: 2,
		borderRadius: corner.control,
		backgroundColor: color.overlay,
		boxShadow: elevation.raised,
		pointerEvents: "auto",
	},
	// the level keeps one width from 10% to 999%, so the buttons beside it stay under a pointer
	// that presses them again and again
	zoomLevel: { display: "flex", justifyContent: "center", minInlineSize: "4.5rem", fontVariantNumeric: "tabular-nums" },
	zoomButton: {
		display: "grid",
		placeItems: "center",
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.muted,
		fontSize: font.base,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transitionProperty: "scale",
		transitionDuration: motion.fast,
		scale: { default: 1, ":active": 0.94 },
	},
	minimap: {
		display: { default: "block", "@container (max-width: 560px)": "none" },
		overflow: "hidden",
		width: 176,
		height: 120,
		borderRadius: corner.control,
		backgroundColor: color.overlay,
		boxShadow: elevation.raised,
		pointerEvents: "auto",
		cursor: "pointer",
		touchAction: "none",
	},
	sr: { position: "absolute", width: 1, height: 1, margin: -1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	host: { containerType: "size", position: "relative", width: "100%", height: "100%", minHeight: 0 },
})

/** A person's color, deepened so white text on it reads at 4.5:1 whatever the hue. */
const deepen = (tone: string) => `color-mix(in oklab, ${tone} 72%, black)`

const dyn = stylex.create({
	transform: (transform: string) => ({ transform }),
	// eslint-disable-next-line no-restricted-syntax -- canvas coordinates
	place: (left: string, top: string, width: string, height: string) => ({ left, top, width, height }),
	turn: (rotate: string) => ({ rotate }),
	look: (backgroundImage: string, outlineWidth: string, outlineStyle: "solid" | "dashed" | "dotted" | "none", outlineColor: string, outlineOffset: string, boxShadow: string, borderRadius: string, opacity: string, filter: string) =>
		({ backgroundImage, outlineWidth, outlineStyle, outlineColor, outlineOffset, boxShadow, borderRadius, opacity, filter }),
	type: (fontFamily: string, fontSize: string, fontWeight: string, lineHeight: string, letterSpacing: string, textAlign: "left" | "center" | "right", color: string) =>
		({ fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, textAlign, color }),
	dots: (backgroundImage: string, backgroundSize: string, backgroundPosition: string) => ({ backgroundImage, backgroundSize, backgroundPosition }),
	image: (backgroundImage: string) => ({ backgroundImage }),
	tint: (backgroundColor: string) => ({ backgroundColor }),
	at: (transform: string) => ({ transform }),
	max: (maxWidth: string) => ({ maxWidth }),
	fade: (opacity: string) => ({ opacity }),
})

const visiblePaints = (paints: Shape["fills"]) => (paints ?? []).filter((p) => p.visible !== false)

/** A shape's top fill as CSS: what a label sitting on it knocks out its line with. */
/**
 * A whiteboard's neutral paints follow the scheme: its paper (white) turns to the panel and its ink
 * (near-black) to the foreground in dark mode, so frames and plain text don't glare or vanish. Every
 * other color is the person's choice and stays as picked.
 */
const boardCss = (hex: string, opacity = 1) => {
	const c = parseHex(hex)
	if (c === null) return toCss(hex, opacity)
	const gray = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < 12
	if (gray && Math.min(c.r, c.g, c.b) > 245 && opacity === 1) return `light-dark(${toCss(hex)}, ${color.panel})`
	if (gray && Math.max(c.r, c.g, c.b) < 48) return `light-dark(${toCss(hex, opacity)}, ${color.fg})`
	return toCss(hex, opacity)
}
type Css = (hex: string, opacity?: number) => string

const backgroundColorOf = (shape: Shape, css: Css = toCss) => {
	const fill = visiblePaints(shape.fills).at(-1)
	return fill === undefined ? null : css(fill.color, fill.opacity ?? 1)
}

/** Stacked fills as one CSS background: the last paint is on top. */
const backgroundOf = (shape: Shape, css: Css = toCss) => {
	const fills = visiblePaints(shape.fills)
	if (fills.length === 0) return "none"
	return [...fills].reverse().map((f) => `linear-gradient(${css(f.color, f.opacity ?? 1)}, ${css(f.color, f.opacity ?? 1)})`).join(", ")
}

const strokeOf = (shape: Shape, css: Css = toCss) => {
	const stroke = visiblePaints(shape.strokes)[0]
	const width = shape.strokeWidth ?? 1
	if (stroke === undefined || width <= 0) return { width: "0px", style: "none" as const, color: "transparent", offset: "0px" }
	return { width: `${width}px`, style: shape.dash ?? "solid", color: css(stroke.color, stroke.opacity ?? 1), offset: `${-width}px` }
}

const effectsOf = (shape: Shape) => {
	const effects = (shape.effects ?? []).filter((e) => e.visible !== false)
	const shadows = effects.filter((e) => e.kind !== "blur").map((e) => `${e.kind === "inner-shadow" ? "inset " : ""}${e.x}px ${e.y}px ${e.blur}px ${e.spread}px ${toCss(e.color)}`)
	const blur = effects.find((e) => e.kind === "blur")
	return { shadow: shadows.length === 0 ? "none" : shadows.join(", "), filter: blur === undefined ? "none" : `blur(${blur.blur}px)` }
}

const minimapFrame = (all: Box): Box => {
	const pad = Math.max(all.w, all.h) * 0.1
	return { x: all.x - pad, y: all.y - pad, w: all.w + pad * 2, h: all.h + pad * 2 }
}

const cursorFor = (props: CanvasViewportProps, model: CanvasViewportModel) => {
	if (model.gesture._tag === "Panning") return styles.grabbing
	if (model.space || props.tool === "hand") return styles.hand
	if (props.tool === "text") return styles.text
	if (props.tool === "comment") return styles.comment
	if (props.tool !== "select" && props.tool !== "laser") return styles.cross
	return styles.select
}

const arrowHead = (a: Point, b: Point, size: number) => {
	const angle = Math.atan2(b.y - a.y, b.x - a.x)
	const left = { x: b.x - size * Math.cos(angle - Math.PI / 7), y: b.y - size * Math.sin(angle - Math.PI / 7) }
	const right = { x: b.x - size * Math.cos(angle + Math.PI / 7), y: b.y - size * Math.sin(angle + Math.PI / 7) }
	return `M${left.x} ${left.y} L${b.x} ${b.y} L${right.x} ${right.y}`
}

const connectorPath = (a: Point, b: Point, route: Shape["route"]) => {
	if (route === "elbow") {
		if (Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)) {
			const mx = (a.x + b.x) / 2
			return { d: `M${a.x} ${a.y} L${mx} ${a.y} L${mx} ${b.y} L${b.x} ${b.y}`, last: { x: mx, y: b.y } }
		}
		const my = (a.y + b.y) / 2
		return { d: `M${a.x} ${a.y} L${a.x} ${my} L${b.x} ${my} L${b.x} ${b.y}`, last: { x: b.x, y: my } }
	}
	if (route === "curved") {
		const dx = Math.max(40, Math.abs(b.x - a.x) / 2)
		const c1 = { x: a.x + dx * Math.sign(b.x - a.x || 1), y: a.y }
		const c2 = { x: b.x - dx * Math.sign(b.x - a.x || 1), y: b.y }
		return { d: `M${a.x} ${a.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`, last: c2 }
	}
	return { d: `M${a.x} ${a.y} L${b.x} ${b.y}`, last: a }
}

type H = Html.H<CanvasViewportMessage>

/** One shape and what's inside it, placed relative to its parent at `ox`, `oy`. */
/** A connector's label: its lines, and the box they need, at `size`. */
export const labelBox = (text: string, size: number) => {
	const lines = text.split("\n")
	return { lines, w: Math.max(...lines.map((l) => l.length)) * size * 0.56 + 12, h: lines.length * size * 1.25 + 6 }
}

/** How thick freehand ink draws for a stroke width: a pen's line, a little heavier than a shape's. */
export const inkSize = (width: number) => width * 1.6 + 1

const ShapeView = (h: H, index: SceneIndex, shape: Shape, ox: number, oy: number, preview: ReadonlyMap<string, Shape>, editing: string | null, sketch?: boolean, ground: string | null = null): View.Content<CanvasViewportMessage> | null => {
	const s = preview.get(shape.id) ?? shape
	if (s.hidden === true) return null
	const kids = index.children.get(s.id) ?? []
	const attrs = { "data-shape": s.id }
	const board = sketch !== undefined
	const css: Css = board ? boardCss : toCss
	if (isConnector(s)) {
		const [a0, b0] = connectorEnds({ ...index, byId: new Map([...index.byId, ...preview]) }, s)
		const a = { x: a0.x - ox, y: a0.y - oy }, b = { x: b0.x - ox, y: b0.y - oy }
		const stroke = visiblePaints(s.strokes)[0]
		const width = s.strokeWidth ?? 2
		const ink = css(stroke === undefined ? "#18181B" : stroke.color, stroke?.opacity ?? 1)
		const via = connectorVia(s)?.map((p) => ({ x: p.x - ox, y: p.y - oy }))
		const path = routePath(a, b, s.route, via)
		const dash = s.dash === "dashed" ? `${width * 3} ${width * 2}` : s.dash === "dotted" ? `0 ${width * 2}` : undefined
		const heads = [
			headPath(s.startHead ?? "none", path.after, a, width),
			headPath(s.endHead ?? (s.kind === "arrow" ? "arrow" : "none"), path.before, b, width),
		].filter((head) => head.d !== "")
		const text = editing === s.id ? "" : s.text ?? ""
		const size = s.font?.size ?? 16
		const label = text === "" ? null : labelBox(text, size)
		return h.svg.key(s.id).attrs({ ...attrs, ...sx(styles.svg, dyn.place("0px", "0px", "1px", "1px")), width: "1", height: "1", ...(s.opacity !== undefined && s.opacity < 1 && { opacity: String(s.opacity) }) }).children(
			h.path.attrs({ d: path.d, fill: "none", stroke: "transparent", "stroke-width": String(Math.max(12, width + 10)), ...sx(styles.hit) }),
			h.path.attrs({ d: sketch === true ? sketchRoute(s.id, a, b, s.route, 1, via) : path.d, fill: "none", stroke: ink, "stroke-width": String(width), "stroke-linecap": "round", "stroke-linejoin": "round", ...(dash !== undefined && { "stroke-dasharray": dash }) }),
			heads.map((head, i) => h.path.key(`head-${i}`).attrs({ d: head.d, fill: head.filled ? ink : "none", stroke: ink, "stroke-width": String(width), "stroke-linecap": "round", "stroke-linejoin": "round" })),
			label !== null && h.g.key("label").children(
				h.rect.attrs({ x: String(round(path.mid.x - label.w / 2)), y: String(round(path.mid.y - label.h / 2)), width: String(round(label.w)), height: String(round(label.h)), rx: "4", ...(ground === null ? sx(styles.labelHalo) : { fill: ground, ...sx(styles.labelHit) }) }),
				h.svgText.attrs({ x: String(round(path.mid.x)), y: String(round(path.mid.y - ((label.lines.length - 1) * size * 1.25) / 2)), "text-anchor": "middle", "dominant-baseline": "central", fill: ink, "font-size": String(size), "font-family": s.font?.family ?? "inherit", ...sx(styles.labelText) })
					.children(label.lines.map((line, i) => h.tspan.key(`l${i}`).attrs({ x: String(round(path.mid.x)), dy: i === 0 ? "0" : `${size * 1.25}` }).children(line))),
			),
		)
	}
	const rotation = s.rotation ?? 0
	const place = dyn.place(px(s.x - ox), px(s.y - oy), px(s.w), px(s.h))
	const turn = rotation === 0 ? null : dyn.turn(`${rotation}deg`)
	if (s.kind === "draw") {
		const stroke = visiblePaints(s.strokes)[0]
		const width = s.strokeWidth ?? 2
		const d = inkPath(s.points ?? [])
		const ink = css(stroke === undefined ? "#18181B" : stroke.color, stroke?.opacity ?? 1)
		// a whiteboard's pen draws a filled outline that swells and thins with speed
		const outline = board && s.highlight !== true
		return h.svg.key(s.id).attrs({ ...attrs, ...sx(styles.svg, place, turn), viewBox: `0 0 ${Math.max(1, s.w)} ${Math.max(1, s.h)}`, preserveAspectRatio: "none", ...(s.opacity !== undefined && s.opacity < 1 && { opacity: String(s.opacity) }) }).children(
			h.path.attrs({ d, fill: "none", stroke: "transparent", "stroke-width": String(Math.max(12, width + 8)), "stroke-linecap": "round", ...sx(styles.hit) }),
			outline
				? h.path.attrs({ d: inkOutline(s.points ?? [], inkSize(width)), fill: ink, stroke: "none" })
				: h.path.attrs({ d, fill: "none", stroke: ink, "stroke-width": String(width), "stroke-linecap": "round", "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" }),
		)
	}
	// a whiteboard draws boxes, ellipses and diamonds as paths: hand-drawn, hatched or both
	if ((s.kind === "rect" || s.kind === "ellipse" || s.kind === "diamond") && (board || s.kind === "diamond" || (s.fillStyle ?? "solid") !== "solid")) {
		const paths = shapePaths(s, sketch === true)
		const fill = visiblePaints(s.fills)[0]
		const ink = visiblePaints(s.strokes)[0]
		const width = s.strokeWidth ?? (ink === undefined ? 0 : 1)
		const fillCss = fill === undefined ? null : css(fill.color, fill.opacity ?? 1)
		const hatch = paths.hatch !== "" && fillCss !== null
		const dash = s.dash === "dashed" ? `${width * 3} ${width * 2.5}` : s.dash === "dotted" ? `0 ${width * 2.2}` : undefined
		const clip = `clip-${s.id}`
		return h.div.key(s.id).attrs({ ...attrs, ...sx(styles.shape, place, turn, s.opacity !== undefined && dyn.fade(String(s.opacity))) }).children(
			h.svg.attrs({ "aria-hidden": "true", viewBox: `0 0 ${round(Math.max(1, s.w))} ${round(Math.max(1, s.h))}`, ...sx(styles.shapeSvg) }).children(
				hatch && h.defs.children(h.clipPath.attrs({ id: clip }).children(h.path.attrs({ d: paths.area }))),
				fillCss !== null && !hatch && h.path.attrs({ d: paths.area, fill: fillCss, stroke: "none" }),
				hatch && h.path.attrs({ d: paths.hatch, fill: "none", stroke: fillCss, "stroke-width": String(Math.max(1, Math.min(2, width / 2 + 0.5))), "stroke-linecap": "round", "clip-path": `url(#${clip})` }),
				ink !== undefined && width > 0 && h.path.attrs({ d: paths.stroke, fill: "none", stroke: css(ink.color, ink.opacity ?? 1), "stroke-width": String(width), "stroke-linecap": "round", "stroke-linejoin": "round", ...(dash !== undefined && { "stroke-dasharray": dash }) }),
			),
			kids.map((k) => ShapeView(h, index, k, s.x, s.y, preview, editing, sketch, ground)),
		)
	}
	const fx = effectsOf(s)
	const stroke = strokeOf(s, css)
	const radiusValue = s.kind === "ellipse" ? "50%" : px(s.radius ?? 0)
	const look = s.kind === "group" ? null : dyn.look(
		s.kind === "text" ? "none" : backgroundOf(s, css), stroke.width, stroke.style, stroke.color, stroke.offset, s.kind === "sticky" ? "0 1px 2px rgb(0 0 0 / 0.12), 0 6px 16px -6px rgb(0 0 0 / 0.25)" : fx.shadow,
		radiusValue, String(s.opacity ?? 1), fx.filter,
	)
	const font = s.font ?? defaultFont
	const textColor = s.kind === "sticky" ? (isLight(s.fills?.[0]?.color ?? "#FFE58F") ? "#18181B" : "#FFFFFF") : css(visiblePaints(s.fills)[0]?.color ?? "#18181B", visiblePaints(s.fills)[0]?.opacity ?? 1)
	const type = s.kind === "text" || s.kind === "sticky"
		? dyn.type(`${font.family}, ${"Inter, ui-sans-serif, system-ui, sans-serif"}`, px(font.size), String(font.weight), String(font.lineHeight), px(font.letterSpacing), s.kind === "sticky" ? "center" : font.align, textColor)
		: null
	const body = s.kind === "text" || s.kind === "sticky"
		? editing === s.id ? null : h.p.attrs(sx(styles.textBody)).children(s.text ?? "")
		: null
	return h.div.key(s.id).attrs({
		...attrs,
		...(s.kind === "component" || s.kind === "instance" ? { "data-kind": s.kind } : {}),
		...sx(
			styles.shape, place, turn, look, type,
			s.clip && styles.clip,
			s.kind === "sticky" && styles.sticky,
			s.componentSet && styles.componentSet,
			s.kind === "image" && styles.image,
			s.kind === "image" && s.src !== undefined && dyn.image(`url("${s.src.replaceAll("\"", "%22")}")`),
		),
	}).children(body, kids.map((k) => ShapeView(h, index, k, s.x, s.y, preview, editing, sketch, s.kind === "frame" ? backgroundColorOf(s, css) ?? ground : ground)))
}

/** The four corners of a shape's box, turned with it, in screen units. */
const cornersOnScreen = (camera: Camera, b: Box, rotation: number): ReadonlyArray<Point> => {
	const c = center(b)
	return [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }]
		.map((p) => toScreen(camera, rotatePoint(p, c, rotation)))
}

const polygon = (points: ReadonlyArray<Point>) => points.map((p) => `${round(p.x, 1)},${round(p.y, 1)}`).join(" ")

// a curved arrow for the rotate zones; StyleX types list cursor keywords only, so the url passes as one
const rotateCursor = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M7 15a6 6 0 1 0 2-8.5L7 8' fill='none' stroke='white' stroke-width='4' stroke-linecap='round'/%3E%3Cpath d='M7 15a6 6 0 1 0 2-8.5L7 8' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round'/%3E%3Cpath d='M6 4v4h4' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E\") 12 12, crosshair" as "alias"
const handleStyles = stylex.create({
	n: { cursor: "ns-resize" }, s: { cursor: "ns-resize" }, e: { cursor: "ew-resize" }, w: { cursor: "ew-resize" },
	ne: { cursor: "nesw-resize" }, sw: { cursor: "nesw-resize" }, nw: { cursor: "nwse-resize" }, se: { cursor: "nwse-resize" },
	rotate: { cursor: rotateCursor },
	link: { cursor: "crosshair" },
})

/** The selection's box, its eight handles and the rotate zones beyond the corners. */
const SelectionBox = (h: H, camera: Camera, b: Box, rotation: number, options: { readonly resizable: boolean; readonly rotatable: boolean; readonly link: boolean }) => {
	const corners = cornersOnScreen(camera, b, rotation)
	const c = toScreen(camera, center(b))
	const mid = (a: Point, z: Point) => ({ x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 })
	const at: Record<HandleName, Point> = {
		nw: corners[0]!, ne: corners[1]!, se: corners[2]!, sw: corners[3]!,
		n: mid(corners[0]!, corners[1]!), e: mid(corners[1]!, corners[2]!), s: mid(corners[2]!, corners[3]!), w: mid(corners[3]!, corners[0]!),
	}
	const edgeLine = (name: HandleName, a: Point, z: Point) =>
		h.line.key(`edge-${name}`).attrs({ x1: String(a.x), y1: String(a.y), x2: String(z.x), y2: String(z.y), stroke: "transparent", "stroke-width": "8", "data-handle": name, ...sx(styles.handle, handleStyles[name]) })
	return h.g.key("selection").children(
		h.polygon.attrs({ points: polygon(corners), fill: "none", stroke: "currentColor", "stroke-width": "1.5" }),
		options.resizable && [
			edgeLine("n", corners[0]!, corners[1]!), edgeLine("e", corners[1]!, corners[2]!), edgeLine("s", corners[2]!, corners[3]!), edgeLine("w", corners[3]!, corners[0]!),
		],
		options.rotatable && (["nw", "ne", "se", "sw"] as const).map((name) => {
			const p = at[name]
			const dir = { x: p.x - c.x, y: p.y - c.y }
			const len = Math.hypot(dir.x, dir.y) || 1
			return h.circle.key(`rot-${name}`).attrs({ cx: String(p.x + (dir.x / len) * 10), cy: String(p.y + (dir.y / len) * 10), r: "10", fill: "transparent", "data-handle": "rotate", ...sx(styles.handle, handleStyles.rotate) })
		}),
		options.resizable && handles.filter((name) => name.length === 2).map((name) => {
			const p = at[name]
			return h.rect.key(`handle-${name}`).attrs({
				x: String(p.x - 4), y: String(p.y - 4), width: "8", height: "8", rx: "1.5", fill: "white", stroke: "currentColor", "stroke-width": "1.5",
				"data-handle": name, ...sx(styles.handle, handleStyles[name]),
			})
		}),
		options.link && (() => {
			const p = at.e
			return h.g.key("link").attrs({ "data-handle": "link", ...sx(styles.handle, handleStyles.link) }).children(
				h.circle.attrs({ cx: String(p.x + 14), cy: String(p.y), r: "8", fill: "currentColor", stroke: "white", "stroke-width": "1.5" }),
				h.path.attrs({ d: `M${p.x + 10} ${p.y} h8 M${p.x + 14} ${p.y - 4} v8`, stroke: "white", "stroke-width": "1.5", "stroke-linecap": "round" }),
			)
		})(),
	)
}

// geometry is whole pixels; the pill says so even for a layer imported with fractions
const formatSize = (n: number) => new Intl.NumberFormat("en-US").format(Math.round(n))
const formatAngle = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(n)

const GuideLines = (h: H, camera: Camera, guides: ReadonlyArray<Guide>, gaps: ReadonlyArray<Gap>) => [
	...guides.map((g, i) => {
		const a = toScreen(camera, g.axis === "x" ? { x: g.at, y: g.from } : { x: g.from, y: g.at })
		const z = toScreen(camera, g.axis === "x" ? { x: g.at, y: g.to } : { x: g.to, y: g.at })
		return h.line.key(`guide-${i}`).attrs({ x1: String(a.x), y1: String(a.y), x2: String(z.x), y2: String(z.y), stroke: "currentColor", "stroke-width": "1", "data-tone": "guide" })
	}),
	...gaps.map((g, i) => {
		const a = toScreen(camera, g.axis === "x" ? { x: g.from, y: g.at } : { x: g.at, y: g.from })
		const z = toScreen(camera, g.axis === "x" ? { x: g.to, y: g.at } : { x: g.at, y: g.to })
		const tick = (p: Point) => g.axis === "x" ? `M${p.x} ${p.y - 4} v8` : `M${p.x - 4} ${p.y} h8`
		return h.path.key(`gap-${i}`).attrs({ d: `M${a.x} ${a.y} L${z.x} ${z.y} ${tick(a)} ${tick(z)}`, stroke: "currentColor", "stroke-width": "1", fill: "none" })
	}),
]

const MeasureLines = (h: H, camera: Camera, measures: ReadonlyArray<Measure>) => measures.map((m, i) => {
	const a = toScreen(camera, m.axis === "x" ? { x: m.from, y: m.at } : { x: m.at, y: m.from })
	const z = toScreen(camera, m.axis === "x" ? { x: m.to, y: m.at } : { x: m.at, y: m.to })
	return h.line.key(`measure-${i}`).attrs({ x1: String(a.x), y1: String(a.y), x2: String(z.x), y2: String(z.y), stroke: "currentColor", "stroke-width": "1" })
})

const overlayTone = stylex.create({
	agent: { color: canvasColor.agent },
	selection: { color: canvasColor.selection },
	guide: { color: canvasColor.guide },
	measure: { color: canvasColor.measure },
	component: { color: canvasColor.component },
})

/** Preview shapes while a gesture moves, resizes or rotates them, so the scene follows the pointer. */
const previewOf = (props: CanvasViewportProps, index: SceneIndex, g: Gesture): ReadonlyMap<string, Shape> => {
	const out = new Map<string, Shape>()
	const apply = (changes: ReadonlyArray<CanvasChange>) => {
		for (const c of changes) if (c._tag === "Patch") for (const p of c.patches) {
			const s = out.get(p.id) ?? index.byId.get(p.id)
			if (s !== undefined) out.set(p.id, { ...s, ...p.patch })
		}
	}
	if (g._tag === "Moving" && g.started && !g.duplicate) apply([moveChanges(props.shapes, g.ids, g.dx, g.dy)])
	if (g._tag === "Resizing") apply([resizeChanges(props.shapes, g.ids, g.from, { ...g.to, w: Math.max(1, g.to.w), h: Math.max(1, g.to.h) })])
	if (g._tag === "Rotating") apply([patch([{ id: g.id, patch: { rotation: g.angle } }])])
	return out
}

const CanvasViewportAgent = Agent.contract({
	component: "CanvasViewport",
	message: CanvasViewportMessage,
	id: (props: CanvasViewportProps) => props.agentId ?? `canvas-viewport:${props.label}`,
	label: (_m: CanvasViewportModel, props: CanvasViewportProps) => props.label,
	snapshot: {
		schema: Schema.Struct({
			shapes: Schema.Array(Schema.Struct({ id: Schema.String, kind: Schema.String, name: Schema.String, parent: Schema.NullOr(Schema.String), box: Schema.String, text: Schema.optional(Schema.String) })),
			more: Schema.Number,
			selection: Schema.Array(Schema.String),
			tool: Schema.String,
			mode: Schema.String,
			zoom: Schema.String,
		}),
		from: (m: CanvasViewportModel, p: CanvasViewportProps) => ({
			shapes: p.shapes.slice(0, 80).map((s) => ({
				id: s.id, kind: s.kind, name: s.name, parent: s.parent ?? null, box: `${round(s.x)},${round(s.y)} ${round(s.w)}×${round(s.h)}`,
				...(s.text !== undefined && { text: s.text.slice(0, 80) }),
			})),
			more: Math.max(0, p.shapes.length - 80),
			selection: p.selection,
			tool: p.tool,
			mode: p.mode ?? "design",
			zoom: zoomLabel(m.camera.zoom),
		}),
	},
	choices: (_m, p: CanvasViewportProps) => p.shapes.slice(0, 200).map((s) => ({ value: s.id, label: s.name })),
	actions: {
		PickedShapes: { description: "Select shapes by id (an empty list clears the selection)" },
		PickedCommand: { description: "Run a command on the selection: delete, duplicate, group, ungroup, frame, forward, backward, front, back, hide, lock, flip-x, flip-y", enabled: (_m, p) => canEdit(p) && p.selection.length > 0, consequential: (_m, _p, message: { readonly command: string }) => message.command === "delete" },
		AddedShape: { description: "Add a shape: kind is frame, rect, ellipse, text, sticky; x, y, w, h in canvas units; text for text and sticky notes; parent is a frame id", enabled: (_m, p) => canEdit(p) },
		NudgedSelection: { description: "Move the selection by dx, dy canvas units", enabled: (_m, p) => canEdit(p) && p.selection.length > 0 },
		PickedZoom: { description: "Zoom: in, out, fit (everything), selection, or a factor such as 1 for 100%" },
	},
})

/**
 * The infinite canvas. Put it in a container with a height; it fills it.
 *
 *   CanvasViewport(h, { props: { label: "Flows", shapes, selection, tool },
 *     onEmit: { RequestedSelect: ..., RequestedChange: ..., RequestedTool: ..., RequestedCommand: ... } })
 */
export const CanvasViewport = Html.component({
	name: "CanvasViewport",
	props: CanvasViewportProps,
	model: CanvasViewportModel,
	message: CanvasViewportMessage,
	events: CanvasViewportEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, gesture: idle, hover: null, pointer: null, space: false, alt: false, editing: null, draft: "", trail: [], nonce: makeRequestNonce(), counter: 0, size: { w: 0, h: 0 }, pendingReveal: null }),
}).make({
	init: () => ({
		camera: initialCamera, size: { w: 0, h: 0 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
		editing: null, draft: "", revealed: null, pendingReveal: null, trail: [], nonce: makeRequestNonce(), counter: 0,
	}),
	subscriptions: ($) => [
		CanvasViewportAgent($),
		$.props.reveal !== undefined && $.props.reveal !== null && Subscription.make("CanvasViewport.reveal", $.props.reveal, () => Stream.make(CanvasViewportMessage.ChangedReveal({ reveal: $.props.reveal! }))),
		$.props.follow !== undefined && $.props.follow !== null && $.model.size.w > 0 && Subscription.make("CanvasViewport.follow", `${$.props.follow.x},${$.props.follow.y}`, () => Stream.make(CanvasViewportMessage.ChangedFollow($.props.follow!))),
		$.model.trail.length > 0 && Subscription.make("CanvasViewport.fade", String($.model.trail.length), () => Stream.fromEffect(Effect.as(Effect.sleep("700 millis"), CanvasViewportMessage.FadedTrail()))),
	],
	update: ($, message: CanvasViewportMessage) => {
		const result = reduce($.props, $.model, message)
		const step = $.set(result.model).emit(...result.events)
		return result.focusDraft === true ? step.run(HtmlCommand.focus(DraftRef, silent)) : step
	},
	view: (h, model) => {
		const props = h.props
		const index = indexScene(props.shapes)
		const { camera, gesture } = model
		const mode = props.mode ?? "design"
		const edit = canEdit(props)
		const moving = previewOf(props, index, gesture)
		// a note being typed into grows with its lines as they wrap
		const typing = model.editing === null ? undefined : index.byId.get(model.editing)
		const preview: ReadonlyMap<string, Shape> = typing?.kind === "sticky" && props.sketch !== undefined
			? new Map([...moving, [typing.id, { ...typing, h: Math.max(typing.h, stickyHeight(typing, model.draft)) }]])
			: moving
		const live: SceneIndex = preview.size === 0 ? index : indexScene(props.shapes.map((s) => preview.get(s.id) ?? s))
		const top = index.children.get(null) ?? []
		const view = visibleBounds(camera, model.size)
		const spacing = gridSpacing(camera.zoom)
		const dots = props.background !== "plain" && camera.zoom >= 0.05
		const pixelGrid = camera.zoom >= 8
		const bgImage = [
			dots ? `radial-gradient(circle, ${canvasColor.dot} 1px, transparent 1.2px)` : "",
			pixelGrid ? `linear-gradient(to right, ${canvasColor.pixel} 1px, transparent 1px), linear-gradient(to bottom, ${canvasColor.pixel} 1px, transparent 1px)` : "",
		].filter((x) => x !== "").join(", ")
		const ox = -camera.x * camera.zoom, oy = -camera.y * camera.zoom
		const bgSize = [dots ? `${spacing}px ${spacing}px` : "", pixelGrid ? `${camera.zoom}px ${camera.zoom}px, ${camera.zoom}px ${camera.zoom}px` : ""].filter((x) => x !== "").join(", ")
		const bgPos = [dots ? `${ox}px ${oy}px` : "", pixelGrid ? `${ox}px ${oy}px, ${ox}px ${oy}px` : ""].filter((x) => x !== "").join(", ")

		// what the overlay outlines
		const selection = topmost(index, props.selection).filter((id) => index.byId.has(id))
		const selectionShape = selection.length === 1 ? live.byId.get(selection[0]!) : undefined
		const turned = selectionShape !== undefined && (selectionShape.rotation ?? 0) !== 0 && !isConnector(selectionShape)
		const selBox = turned ? box(selectionShape.x, selectionShape.y, selectionShape.w, selectionShape.h) : selectionBounds(live, selection)
		const selRotation = turned ? selectionShape.rotation ?? 0 : 0
		const hover = model.hover !== null && !props.selection.includes(model.hover) && gesture._tag === "Idle" ? live.byId.get(model.hover) : undefined
		const marqueeArea = gesture._tag === "Marquee" ? boxFromPoints(gesture.start, gesture.current) : null
		const marqueeHits = marqueeArea === null ? [] : marqueeCandidates(index, gesture._tag === "Marquee" ? gesture.scope : null).filter((s) => intersects(boundsOf(index, s), marqueeArea))
		const measuring = (model.alt || mode === "inspect") && selBox !== null && gesture._tag === "Idle" && model.hover !== null && !props.selection.includes(model.hover)
		const measureTarget = measuring ? live.byId.get(model.hover!) : undefined
		const measures = measureTarget === undefined || selBox === null ? [] : measureBetween(selBox, boundsOf(live, measureTarget))
		const parentMeasure = (model.alt || mode === "inspect") && selBox !== null && gesture._tag === "Idle" && measureTarget === undefined && selection.length === 1
			? (() => {
				const parent = index.byId.get(index.byId.get(selection[0]!)?.parent ?? "")
				return parent === undefined ? [] : measureBetween(selBox, box(parent.x, parent.y, parent.w, parent.h))
			})()
			: []
		const allMeasures = [...measures, ...parentMeasure]
		const resizing = gesture._tag === "Resizing" ? gesture : null
		const showHandles = mode === "design" && edit && gesture._tag !== "Moving" && selection.every((id) => !isLocked(index, index.byId.get(id)!))
		const singleConnector = selectionShape !== undefined && isConnector(selectionShape)
		const guides = gesture._tag === "Moving" ? gesture.guides : resizing?.guides ?? []
		const gaps = gesture._tag === "Moving" ? gesture.gaps : []
		const selScreen = selBox === null ? null : boxToScreen(camera, turned ? (() => {
			const c = cornersOnScreen(camera, selBox, selRotation).map((p) => toWorld(camera, p))
			return union(c.map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 })))!
		})() : selBox)

		const frameLabels = top.filter((s) => (s.kind === "frame" || s.kind === "component") && s.hidden !== true && intersects(boundsOf(live, s), view))
		const peers = props.peers ?? []
		const generating = new Set(props.generating ?? [])
		const pins = (props.pins ?? [])
		const wires = mode === "prototype" ? props.wires ?? [] : []
		const editingShape = model.editing === null ? undefined : index.byId.get(model.editing)
		const drop = gesture._tag === "Moving" && gesture.started ? gesture.drop : null
		const dropShape = drop === null ? undefined : index.byId.get(drop)

		// the minimap shows only once part of the board is out of view: with everything on screen it is chrome with nothing to say
		const content = props.minimap === true ? union(top.map((s) => boundsOf(index, s))) : null
		const allBounds = content !== null && (content.x < view.x || content.y < view.y || content.x + content.w > view.x + view.w || content.y + content.h > view.y + view.h) ? content : null
		const mini = allBounds === null ? null : minimapFrame(allBounds)
		const miniScale = mini === null ? 1 : Math.min(176 / mini.w, 120 / mini.h)

		const announce = props.selection.length === 0 ? "Nothing selected"
			: props.selection.length === 1 ? `${index.byId.get(props.selection[0]!)?.name ?? ""} selected`
			: `${props.selection.length} layers selected`

		return h.div.attrs(sx(styles.host)).children(h.div.attrs({
			tabindex: "0",
			role: "application",
			"aria-roledescription": t(h, "viewport.canvas"),
			"aria-label": props.label,
			"data-canvas": "",
			"data-tool": props.tool,
			...sx(styles.root, cursorFor(props, model), dyn.dots(bgImage === "" ? "none" : bgImage, bgSize === "" ? "auto" : bgSize, bgPos === "" ? "0 0" : bgPos)),
		}).onMount(Track()).children(
			h.div.key("plane").attrs(sx(styles.plane, props.follow !== undefined && props.follow !== null && styles.following, dyn.transform(`translate(${round(ox, 2)}px, ${round(oy, 2)}px) scale(${camera.zoom})`))).children(
				top.filter((s) => intersects(boundsOf(live, s), { x: view.x - 200 / camera.zoom, y: view.y - 200 / camera.zoom, w: view.w + 400 / camera.zoom, h: view.h + 400 / camera.zoom }) || preview.has(s.id))
					.map((s) => ShapeView(h, index, s, 0, 0, preview, model.editing, props.sketch)),
				// a new stroke draws as the pointer moves
				gesture._tag === "Drawing" && h.svg.key("ink").attrs({ ...sx(styles.svg, dyn.place("0px", "0px", "1px", "1px")), width: "1", height: "1", ...(props.drawStyle?.opacity !== undefined && { opacity: String(props.drawStyle.opacity) }) }).children(
					props.sketch !== undefined && props.tool === "pen"
						? h.path.attrs({ d: inkOutline(gesture.points, inkSize(props.drawStyle?.strokeWidth ?? 2)), fill: props.drawStyle?.stroke ?? "#18181B", stroke: "none" })
						: h.path.attrs({
							d: inkPath(gesture.points), fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round",
							stroke: props.tool === "highlighter" ? "rgb(255 212 59 / 0.5)" : props.drawStyle?.stroke ?? "#18181B",
							"stroke-width": String((props.drawStyle?.strokeWidth ?? 2) * (props.tool === "highlighter" ? 6 : 1)),
						}),
				),
			),
			// the overlay, in screen units so its lines and handles keep their size at any zoom
			h.svg.key("overlay").attrs({ "aria-hidden": "true", ...sx(styles.overlay) }).children(
				wires.length > 0 && h.g.key("wires").attrs(sx(overlayTone.selection)).children(wires.map((w) => {
					const from = live.byId.get(w.from), to = live.byId.get(w.to)
					if (from === undefined || to === undefined) return null
					const a = toScreen(camera, { x: from.x + from.w, y: from.y + from.h / 2 })
					const b = toScreen(camera, { x: to.x, y: to.y + Math.min(to.h / 2, 80) })
					const path = connectorPath(a, b, "curved")
					return h.g.key(w.id).children(
						h.circle.attrs({ cx: String(a.x), cy: String(a.y), r: "4", fill: "currentColor" }),
						h.path.attrs({ d: path.d, fill: "none", stroke: "currentColor", "stroke-width": "1.5" }),
						h.path.attrs({ d: arrowHead(path.last, b, 9), fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round" }),
					)
				})),
				gesture._tag === "Linking" && h.g.key("linking").attrs(sx(overlayTone.selection)).children((() => {
					const from = live.byId.get(gesture.from)
					if (from === undefined) return null
					const a = toScreen(camera, { x: from.x + from.w, y: from.y + from.h / 2 })
					const target = gesture.to === null ? undefined : live.byId.get(gesture.to)
					const b = target === undefined ? toScreen(camera, gesture.current) : toScreen(camera, { x: target.x, y: target.y + Math.min(target.h / 2, 80) })
					return [
						target !== undefined && h.polygon.attrs({ points: polygon(cornersOnScreen(camera, box(target.x, target.y, target.w, target.h), 0)), fill: "none", stroke: "currentColor", "stroke-width": "2" }),
						h.path.attrs({ d: connectorPath(a, b, "curved").d, fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-dasharray": target === undefined ? "4 3" : "none" }),
					]
				})()),
				peers.map((peer) => h.g.key(`peer-sel-${peer.id}`).children((peer.selection ?? []).map((id) => {
					const s = live.byId.get(id)
					if (s === undefined) return null
					return h.polygon.key(id).attrs({ points: polygon(cornersOnScreen(camera, box(s.x, s.y, s.w, s.h), s.rotation ?? 0)), fill: "none", stroke: peer.color, "stroke-width": "1.5" })
				}))),
				generating.size > 0 && h.g.key("generating").attrs(sx(overlayTone.agent)).children([...generating].map((id) => {
					const s = live.byId.get(id)
					return s === undefined ? null : h.polygon.key(id).attrs({ points: polygon(cornersOnScreen(camera, box(s.x, s.y, s.w, s.h), 0)), fill: "none", stroke: "currentColor", "stroke-width": "2", ...sx(styles.generating) })
				})),
				dropShape !== undefined && h.polygon.key("drop").attrs({ points: polygon(cornersOnScreen(camera, box(dropShape.x, dropShape.y, dropShape.w, dropShape.h), 0)), fill: "none", stroke: "currentColor", "stroke-width": "1", ...sx(overlayTone.selection) }),
				h.g.key("hover").attrs(sx(overlayTone.selection)).children(
					hover !== undefined && h.polygon.attrs({ points: polygon(cornersOnScreen(camera, isConnector(hover) ? boundsOf(live, hover) : box(hover.x, hover.y, hover.w, hover.h), isConnector(hover) ? 0 : hover.rotation ?? 0)), fill: "none", stroke: "currentColor", "stroke-width": "1.5" }),
					marqueeHits.map((s) => h.polygon.key(`mq-${s.id}`).attrs({ points: polygon(cornersOnScreen(camera, box(s.x, s.y, s.w, s.h), s.rotation ?? 0)), fill: "none", stroke: "currentColor", "stroke-width": "1" })),
					selection.length > 1 && selection.map((id) => {
						const s = live.byId.get(id)
						return s === undefined ? null : h.polygon.key(`each-${id}`).attrs({ points: polygon(cornersOnScreen(camera, boundsOf(live, s), 0)), fill: "none", stroke: "currentColor", "stroke-width": "1" })
					}),
				),
				selBox !== null && gesture._tag !== "Marquee" && h.g.key("sel").attrs(sx(selectionShape?.kind === "component" || selectionShape?.kind === "instance" ? overlayTone.component : overlayTone.selection)).children(
					singleConnector
						? (() => {
							const [a, b] = connectorEnds(live, selectionShape)
							return [a, b].map((p, i) => {
								const s = toScreen(camera, p)
								return h.circle.key(`end-${i}`).attrs({ cx: String(s.x), cy: String(s.y), r: "4.5", fill: "white", stroke: "currentColor", "stroke-width": "1.5" })
							})
						})()
						: SelectionBox(h, camera, selBox, selRotation, {
							resizable: showHandles,
							rotatable: showHandles && selection.length === 1,
							link: mode === "prototype" && selection.length === 1 && gesture._tag === "Idle",
						}),
				),
				marqueeArea !== null && h.rect.key("marquee").attrs({
					...(() => { const b = boxToScreen(camera, marqueeArea); return { x: String(b.x), y: String(b.y), width: String(b.w), height: String(b.h) } })(),
					fill: "rgb(11 132 243 / 0.08)", stroke: "currentColor", "stroke-width": "1", ...sx(overlayTone.selection),
				}),
				gesture._tag === "Creating" && (() => {
					const b = boxToScreen(camera, boxFromPoints(gesture.start, gesture.current))
					const a = toScreen(camera, gesture.start), z = toScreen(camera, gesture.current)
					// the shapes an arrow will attach to light up as it reaches them
					const bound = [gesture.from, gesture.to].flatMap((id) => { const s = id === null ? undefined : live.byId.get(id); return s === undefined ? [] : [s] })
					return h.g.key("creating").attrs(sx(overlayTone.selection)).children(
						bound.map((s) => h.polygon.key(`bind-${s.id}`).attrs({ points: polygon(cornersOnScreen(camera, box(s.x, s.y, s.w, s.h), s.rotation ?? 0)), fill: "none", stroke: "currentColor", "stroke-width": "2" })),
						gesture.kind === "line" || gesture.kind === "arrow"
							? h.line.attrs({ x1: String(a.x), y1: String(a.y), x2: String(z.x), y2: String(z.y), stroke: "currentColor", "stroke-width": "1.5" })
							: gesture.kind === "diamond"
								? h.polygon.attrs({ points: polygon([{ x: b.x + b.w / 2, y: b.y }, { x: b.x + b.w, y: b.y + b.h / 2 }, { x: b.x + b.w / 2, y: b.y + b.h }, { x: b.x, y: b.y + b.h / 2 }]), fill: "none", stroke: "currentColor", "stroke-width": "1.5" })
							: gesture.kind === "ellipse"
								? h.ellipse.attrs({ cx: String(b.x + b.w / 2), cy: String(b.y + b.h / 2), rx: String(b.w / 2), ry: String(b.h / 2), fill: "none", stroke: "currentColor", "stroke-width": "1.5" })
								: h.rect.attrs({ x: String(b.x), y: String(b.y), width: String(b.w), height: String(b.h), fill: "none", stroke: "currentColor", "stroke-width": "1.5" }),
					)
				})(),
				h.g.key("guides").attrs(sx(overlayTone.guide)).children(GuideLines(h, camera, guides, gaps)),
				h.g.key("measures").attrs(sx(overlayTone.measure)).children(MeasureLines(h, camera, allMeasures)),
				(gesture._tag === "Lasering" || model.trail.length > 0) && h.path.key("laser").attrs({
					d: inkPath((gesture._tag === "Lasering" ? gesture.points : model.trail).map(([x, y]) => { const s = toScreen(camera, { x, y }); return [s.x, s.y] as const })),
					fill: "none", stroke: "#ff3b30", "stroke-width": "4", "stroke-linecap": "round", "stroke-linejoin": "round", opacity: gesture._tag === "Lasering" ? "0.9" : "0",
				}),
			),
			// labels: frame names, the size pill, gap and distance values
			h.div.key("labels").attrs(sx(styles.layer)).children(
				frameLabels.map((f) => {
					const at = toScreen(camera, { x: f.x, y: f.y })
					const width = f.w * camera.zoom
					if (width < 24) return null
					const selected = props.selection.includes(f.id)
					const busy = generating.has(f.id)
					return h.div.key(`label-${f.id}`).attrs({
						"data-shape": f.id, "data-label": "",
						...sx(styles.label, selected && styles.labelSelected, (f.kind === "component" || f.componentSet === true) && styles.labelComponent, busy && styles.labelAgent,
							dyn.at(`translate(${round(at.x, 1)}px, ${round(at.y - 20, 1)}px)`), dyn.max(px(width))),
					}).children(busy ? t(h, "viewport.generatingName", { name: f.name }) : (f.componentSet === true ? `❖ ${f.name}` : (f.kind === "component" ? `◇ ${f.name}` : f.name)))
				}),
				selScreen !== null && gesture._tag !== "Marquee" && !singleConnector && (() => {
					const b = selBox!
					const label = gesture._tag === "Rotating" ? `${formatAngle(gesture.angle)}°` : `${formatSize(b.w)} × ${formatSize(b.h)}`
					return h.div.key("pill").attrs({ ...sx(styles.pill, (selectionShape?.kind === "component" || selectionShape?.kind === "instance") && styles.pillComponent, dyn.at(`translate(${round(selScreen.x + selScreen.w / 2, 1)}px, ${round(selScreen.y + selScreen.h + 8, 1)}px)`)) }).children(label)
				})(),
				gaps.map((g, i) => {
					const mid = toScreen(camera, g.axis === "x" ? { x: (g.from + g.to) / 2, y: g.at } : { x: g.at, y: (g.from + g.to) / 2 })
					return h.div.key(`gap-${i}`).attrs(sx(styles.pill, styles.pillGuide, styles.pillCenter, dyn.at(`translate(${round(mid.x, 1)}px, ${round(mid.y, 1)}px)`))).children(formatSize(g.size))
				}),
				allMeasures.map((m, i) => {
					const mid = toScreen(camera, m.axis === "x" ? { x: (m.from + m.to) / 2, y: m.at } : { x: m.at, y: (m.from + m.to) / 2 })
					return h.div.key(`measure-${i}`).attrs(sx(styles.pill, styles.pillMeasure, styles.pillCenter, dyn.at(`translate(${round(mid.x, 1)}px, ${round(mid.y, 1)}px)`))).children(formatSize(m.size))
				}),
				peers.filter((peer) => peer.cursor !== undefined && peer.cursor !== null).map((peer) => {
					const at = peer.cursor!
					return h.div.key(`cursor-${peer.id}`).attrs(sx(styles.cursor)).onMount(GlideCursor({ x: at.x, y: at.y, cx: camera.x, cy: camera.y, zoom: camera.zoom })).children(
						h.svg.attrs({ width: "18", height: "20", viewBox: "0 0 18 20", "aria-hidden": "true" }).children(
							h.path.attrs({ d: "M1.5 1.5 L1.5 16 L5.6 12.2 L8.4 18.4 L11 17.2 L8.3 11.2 L14 11 Z", fill: peer.color, stroke: "white", "stroke-width": "1.4", "stroke-linejoin": "round" }),
						),
						h.span.attrs(sx(styles.cursorTag, dyn.tint(deepen(peer.color)))).children(peer.name),
					)
				}),
			),
			// pins and the text editor take the pointer themselves
			h.div.key("pins").attrs(sx(styles.layer)).children(
				pins.map((pin) => {
					const at = toScreen(camera, pin)
					const initials = pin.author.split(/\s+/u).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase()
					const count = countLabel(h, pin.count, "comment")
					return h.button.key(`pin-${pin.id}`).attrs({
						type: "button",
						"data-canvas-ui": "",
						"aria-label": withNotes(h, t(h, "viewport.pinLabel", { author: pin.author, preview: pin.preview ?? t(h, "viewport.comment"), count }), [pin.resolved === true && t(h, "viewport.resolved")]),
						"aria-pressed": props.activePin === pin.id ? "true" : "false",
						// the initials are drawn: the pin is named by its comment
						"data-initials": initials,
						...sx(styles.pin, styles.pinInitials, dyn.tint(deepen(pin.color ?? "#3d7eff")), props.activePin === pin.id && styles.pinActive, pin.resolved && styles.pinResolved, dyn.at(`translate(${round(at.x, 1)}px, ${round(at.y, 1)}px)`)),
					}).on("click", CanvasViewportMessage.ClickedPin({ id: pin.id }))
				}),
				editingShape !== undefined && (() => {
					const s = live.byId.get(editingShape.id) ?? editingShape
					const conn = isConnector(s)
					const font = s.font ?? (conn ? { ...defaultFont, lineHeight: 1.25 } : defaultFont)
					// a label types at its connector's middle, over the line
					const mid = conn ? (() => { const [a, b] = connectorEnds(live, s); return routePath(a, b, s.route, connectorVia(s)).mid })() : null
					const lines = Math.max(1, model.draft.split("\n").length)
					const box0 = mid === null
						? { x: s.x, y: s.y, w: Math.max(s.w, 40), h: Math.max(s.h, font.size * font.lineHeight) }
						: { x: mid.x - 110, y: mid.y - (lines * font.size * 1.25) / 2, w: 220, h: lines * font.size * 1.25 }
					const at = toScreen(camera, { x: box0.x, y: box0.y })
					const textColor = s.kind === "sticky" ? (isLight(s.fills?.[0]?.color ?? "#FFE58F") ? "#18181B" : "#FFFFFF")
						: conn ? toCss(s.strokes?.[0]?.color ?? "#18181B") : toCss(s.fills?.[0]?.color ?? "#18181B")
					return h.textarea.key(`editor-${s.id}`).ref(DraftRef).attrs({
						"data-canvas-ui": "",
						"aria-label": s.kind === "sticky" ? t(h, "viewport.noteText") : (conn ? t(h, "viewport.label") : t(h, "viewport.text")),
						spellcheck: "false",
						rows: "1",
						...sx(
							styles.editor, s.kind === "sticky" && styles.editorSticky, conn && styles.editorLabel,
							dyn.place("0px", "0px", px(box0.w), px(box0.h)),
							dyn.at(`translate(${round(at.x, 1)}px, ${round(at.y, 1)}px) scale(${camera.zoom})`),
							dyn.type(`${font.family}, Inter, ui-sans-serif, system-ui, sans-serif`, px(font.size), String(font.weight), String(font.lineHeight), px(font.letterSpacing), s.kind === "sticky" || conn ? "center" : font.align, textColor),
						) }).value(model.draft)
						.on("input", ({ value }) => CanvasViewportMessage.UpdatedDraft({ text: value }))
						.on("blur", () => CanvasViewportMessage.FinishedDraft())
						.on("keydown", ({ key, meta, ctrl }) => key === "Escape" || (key === "Enter" && (meta || ctrl)) ? CanvasViewportMessage.PressedDraftKey({ key, mod: meta || ctrl }) : undefined, { preventDefault: true })
				})(),
			),
			h.div.key("chrome").attrs({ "data-canvas-ui": "", ...sx(styles.chrome) }).children(
				mini !== null && h.svg.key("minimap").attrs({ role: "img", "aria-label": t(h, "viewport.minimap"), "data-minimap": "", viewBox: `0 0 176 120`, ...sx(styles.minimap) })
					.children(
						top.filter((s) => s.hidden !== true).map((s) => {
							const b = boundsOf(index, s)
							return h.rect.key(s.id).attrs({ x: String((b.x - mini.x) * miniScale), y: String((b.y - mini.y) * miniScale), width: String(Math.max(1, b.w * miniScale)), height: String(Math.max(1, b.h * miniScale)), rx: "1", fill: "currentColor", opacity: "0.18" })
						}),
						h.rect.key("view").attrs({ x: String((view.x - mini.x) * miniScale), y: String((view.y - mini.y) * miniScale), width: String(view.w * miniScale), height: String(view.h * miniScale), fill: "none", stroke: "currentColor", "stroke-width": "1.5", ...sx(overlayTone.selection) }),
					),
				h.div.key("zoom").attrs({ role: "group", "aria-label": t(h, "viewport.zoom"), ...sx(styles.zoom) }).children(
					h.button.attrs({ type: "button", "aria-label": t(h, "viewport.zoomOut"), title: t(h, "viewport.zoomOut"), ...sx(styles.zoomButton) }).on("click", CanvasViewportMessage.ClickedZoomOut()).children("−"),
					h.div.attrs(sx(styles.zoomLevel)).children(Menu(h, {
						props: {
							label: zoomLabel(camera.zoom),
							emphasis: "ghost",
							size: "sm",
							align: "end",
							entries: [
								{ _tag: "Item", value: "in", label: t(h, "viewport.zoomIn"), shortcut: "mod+=" },
								{ _tag: "Item", value: "out", label: t(h, "viewport.zoomOut"), shortcut: "mod+-" },
								{ _tag: "Separator" },
								{ _tag: "Item", value: "fit", label: t(h, "viewport.zoomToFit"), shortcut: "shift+1" },
								{ _tag: "Item", value: "selection", label: t(h, "viewport.zoomToSelection"), shortcut: "shift+2", disabled: props.selection.length === 0 },
								{ _tag: "Separator" },
								{ _tag: "Item", value: "0.5", label: "50%" },
								{ _tag: "Item", value: "1", label: "100%", shortcut: "shift+0" },
								{ _tag: "Item", value: "2", label: "200%" },
							],
						},
						onEmit: (event) => (event._tag === "RequestedPick" ? CanvasViewportMessage.PickedZoom({ value: event.value }) : undefined),
					})),
					h.button.attrs({ type: "button", "aria-label": t(h, "viewport.zoomIn"), title: t(h, "viewport.zoomIn"), ...sx(styles.zoomButton) }).on("click", CanvasViewportMessage.ClickedZoomIn()).children("+"),
				),
			),
			h.div.key("status").attrs({ role: "status", ...sx(styles.sr) }).children(announce),
		))
	},
})

/** The size presets frames offer, by device. */
export const framePresets = [
	{ value: "phone", label: "Phone", w: 390, h: 844 },
	{ value: "phone-small", label: "Phone small", w: 360, h: 640 },
	{ value: "tablet", label: "Tablet", w: 834, h: 1194 },
	{ value: "laptop", label: "Laptop", w: 1280, h: 832 },
	{ value: "desktop", label: "Desktop", w: 1440, h: 1024 },
	{ value: "slide", label: "Slide 16:9", w: 1920, h: 1080 },
] as const

/** A size preset's name in the reader's language: "Phone", or "Telefon" under German labels. */
export const framePresetLabel = (from: object, preset: (typeof framePresets)[number]) => t(from, `viewport.device.${preset.value}`)

export { round as roundCanvas }
export type { Box, Point }
