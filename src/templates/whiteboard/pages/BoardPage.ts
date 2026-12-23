import { Command, Component, Mount, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Queue, Schema, Stream } from "effect"
import * as Agent from "../../../agent/Agent.ts"
import { Button } from "../../../Button.ts"
import { Camera, initialCamera, toWorld } from "../../../canvas/Camera.ts"
import { answerCanvas, CanvasState, canvasState, changeCanvas, commandCanvas } from "../../../canvas/Editor.ts"
import { canvasMenuEntries, canvasMenuPick } from "../../../canvas/CanvasMenu.ts"
import { canRedo, canUndo, storeImages } from "../../../canvas/History.ts"
import { alignChanges, type CanvasCommand, distributeChanges, indexScene, isLocked, patch, Shape, topmost } from "../../../canvas/Scene.ts"
import { CanvasTool, CanvasViewport, CanvasViewportEvents, DrawStyle } from "../../../canvas/Viewport.ts"
import { direction, inlineKey } from "../../../Direction.ts"
import { Outcome } from "../../../domain/Outcome.ts"
import { Avatar } from "../../../Glyph.ts"
import { Comments, CommentsEvents } from "../../../Comments.ts"
import { makeRequestNonce } from "../../../RequestNonce.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../../ContextMenu.ts"
import { Menu } from "../../../Menu.ts"
import { sx, liveRegion } from "../../../Sx.ts"
import { touchArea } from "../../../touch.stylex.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, weight, family } from "../../../tokens.stylex.ts"
import { chrome } from "../components/chrome.ts"
import { diagramExamples, diagramShapes, diagramSummary, parseDiagram } from "../components/diagram.ts"
import { type ExportFormat, ExportDialog, HelpDialog, ShareDialog } from "../components/Dialogs.ts"
import { exportBounds, sceneToSvg, svgDataUrl } from "../../../canvas/Export.ts"
import { copyExport, downloadExport, extensionOf } from "../../../canvas/ExportFile.ts"
import { Icon } from "../components/icons.ts"
import { itemBounds, itemFrom, LibraryItem, librarySets, placeShapes } from "../components/library.ts"
import { AssistantPanel, LibraryPanel } from "../components/Panels.ts"
import { peersAt } from "../components/presence.ts"
import { realShape } from "../components/real.ts"
import { applyPick, boardStyle, styleOf, type StylePick, styleRows } from "../components/style.ts"
import { type ArrangeAction, BoardStylePanel } from "../components/StylePanel.ts"
import { BoardToolbar, toolForDigit } from "../components/Toolbar.ts"
import { Board, type BoardSummary, BoardThread, LinkAccess } from "../domain/Board.ts"
import { Boards, BoardsLive } from "../services/Boards.ts"
import { presenceTicks } from "../../shared/clock.ts"
import { iconStroke } from "../../../IconStroke.ts"
import { isTypingTarget } from "../../../PageKeys.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// The board: the canvas fills the window and every control floats over it. The Toolbar sits at the
// top with a digit per tool; the Style panel shows on the left while something is selected or a
// drawing tool is picked; people, comments, the Library and Share are top right; undo and help bottom
// left; zoom and the minimap bottom right. The Assistant drafts diagrams and makes sketches real, as
// previews to accept or reject. Frames present as slides. Collaborators' cursors move live and any of
// them can be followed. Every edit is one undo step and saves in the background.

export const BoardPageProps = Schema.Struct({
	initialBoard: Board,
	boards: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, team: Schema.String, shapes: Schema.Number })),
	/** a frame to bring into view */
	section: Schema.optional(Schema.String),
	now: Schema.String,
})

const Panel = Schema.Literals(["none", "library", "comments", "assistant"])
type Panel = typeof Panel.Type
const DialogName = Schema.Literals(["none", "share", "export", "help"])

const BoardPageModel = Schema.Struct({
	canvas: CanvasState,
	style: DrawStyle,
	sketch: Schema.Boolean,
	access: LinkAccess,
	name: Schema.String,
	renaming: Schema.Boolean,
	toolLocked: Schema.Boolean,
	threads: Schema.Array(BoardThread),
	activeThread: Schema.NullOr(Schema.String),
	draftPin: Schema.NullOr(Schema.Struct({ x: Schema.Number, y: Schema.Number, shape: Schema.NullOr(Schema.String) })),
	outcomes: Schema.Array(Outcome),
	showResolved: Schema.Boolean,
	panel: Panel,
	dialog: DialogName,
	exportBackground: Schema.Boolean,
	exportDark: Schema.Boolean,
	exportScale: Schema.Number,
	exportFormat: Schema.Literals(["png", "jpeg", "webp", "svg", "pdf"]),
	exportSelected: Schema.Boolean,
	/** the canvas's right-click menu */
	canvasMenu: ContextMenuState,
	invite: Schema.String,
	invites: Schema.Array(Schema.String),
	prompt: Schema.String,
	assistant: Schema.Literals(["idle", "thinking", "preview"]),
	assistantKind: Schema.Literals(["diagram", "real"]),
	proposal: Schema.Array(Shape),
	proposalTitle: Schema.String,
	proposalSummary: Schema.String,
	request: Schema.Number,
	presenting: Schema.NullOr(Schema.Number),
	following: Schema.NullOr(Schema.String),
	clipboard: Schema.Array(Shape),
	pastes: Schema.Number,
	camera: Camera,
	stage: Schema.Struct({ w: Schema.Number, h: Schema.Number }),
	image: Schema.NullOr(Schema.Struct({ src: Schema.String, w: Schema.Number, h: Schema.Number, uploading: Schema.optional(Schema.Boolean) })),
	library: Schema.Array(LibraryItem),
	notice: Schema.NullOr(Schema.String),
	noticeSeq: Schema.Number,
	phone: Schema.Boolean,
	/** the board shows in dark mode: its chrome turns to plain dark surfaces */
	dark: Schema.Boolean,
	styleOpen: Schema.Boolean,
	reveal: Schema.NullOr(Schema.String),
	save: Schema.Literals(["saved", "saving", "failed"]),
	saveSeq: Schema.Number,
	tick: Schema.Number,
	nonce: Schema.String,
	made: Schema.Number,
})
type BoardPageModel = typeof BoardPageModel.Type

const BoardPageMessage = UiSchema.TaggedEnum({
	RequestedCanvas: { event: CanvasViewportEvents },
	ChangedSection: { section: Schema.String },
	PickedTool: { tool: CanvasTool },
	ToggledToolLock: {},
	PickedStyle: { pick: Schema.Unknown, group: Schema.optional(Schema.String) },
	PickedArrange: { action: Schema.String },
	ClickedUndo: {},
	ClickedRedo: {},
	PressedBoardKey: { key: Schema.String, mod: Schema.Boolean, shift: Schema.Boolean, alt: Schema.Boolean },
	ChangedCanvasMenu: { menu: ContextMenuState },
	RequestedComments: { event: CommentsEvents },
	ClickedThread: { id: Schema.String },
	ClickedCloseThread: {},
	ToggledShowResolved: { on: Schema.Boolean },
	ClickedPanel: { panel: Panel },
	PickedMainMenu: { value: Schema.String },
	ToggledMainMenu: { value: Schema.String, checked: Schema.Boolean },
	PickedBoardMenu: { value: Schema.String },
	ClickedCloseDialog: {},
	ClickedName: {},
	UpdatedName: { name: Schema.String },
	FinishedName: {},
	ToggledExportBackground: { on: Schema.Boolean },
	ToggledExportDark: { on: Schema.Boolean },
	ToggledExportSelected: { on: Schema.Boolean },
	PickedExportScale: { scale: Schema.Number },
	PickedExportFormat: { format: Schema.Literals(["png", "jpeg", "webp", "svg", "pdf"]) },
	ClickedDownload: {},
	ClickedCopyImage: {},
	CopiedImage: { ok: Schema.Boolean },
	SucceededDownload: { file: Schema.String },
	FailedDownload: { file: Schema.String },
	PickedAccess: { access: LinkAccess },
	UpdatedInvite: { text: Schema.String },
	SubmittedInvite: {},
	UpdatedPrompt: { text: Schema.String },
	ClickedDraw: {},
	/** for agents: describe a diagram and start drawing it */
	RequestedDiagram: { text: Schema.String },
	ClickedMakeReal: {},
	CompletedThinking: { request: Schema.Number },
	ClickedAccept: {},
	ClickedReject: {},
	ClickedPresent: {},
	ClickedNextSlide: {},
	ClickedPreviousSlide: {},
	ClickedStopPresenting: {},
	ClickedPerson: { id: Schema.String },
	ClickedStopFollowing: {},
	ClickedLibraryItem: { set: Schema.String, item: Schema.String },
	/** `src` is a local preview of the file, stored meanwhile */
	PickedImageFile: { src: Schema.String, name: Schema.String, w: Schema.Number, h: Schema.Number },
	/** a picture is stored: `src` replaces its local `preview` */
	StoredImage: { preview: Schema.String, src: Schema.String },
	FailedImageFile: {},
	ExpiredNotice: { seq: Schema.Number },
	ClickedStyleToggle: {},
	SucceededSave: { seq: Schema.Number },
	FailedSave: { seq: Schema.Number },
	MeasuredStage: { w: Schema.Number, h: Schema.Number },
	ChangedScheme: { dark: Schema.Boolean },
	Ticked: {},
})
type BoardPageMessage = typeof BoardPageMessage.Type

export const BoardPageEvents = UiSchema.TaggedEnum({
	/** open another board */
	RequestedBoard: { id: Schema.String },
	/** start a blank board */
	RequestedNewBoard: {},
	/** All boards, from the board menu */
	RequestedAllBoards: {},
})

// --- commands -------------------------------------------------------------------------------------

export class SaveShapes extends Command.Service<SaveShapes>()("whiteboard/SaveShapes", {
	args: { id: Schema.String, shapes: Schema.Array(Shape), seq: Schema.Number },
	success: BoardPageMessage,
	mode: "switch",
}) {
	static readonly layer = this.toLayer(Boards.useSync((boards) => ({ id, shapes, seq }) =>
		// a burst of strokes saves once, after it settles
		Effect.andThen(Effect.sleep("700 millis"), boards.saveShapes(id, shapes)).pipe(Effect.match({
			onSuccess: () => BoardPageMessage.SucceededSave({ seq }),
			onFailure: () => BoardPageMessage.FailedSave({ seq }),
		}))))
}

/** Stores a picture dropped, pasted or picked; until it answers, the board shows the local preview. */
export class StoreImage extends Command.Service<StoreImage>()("whiteboard/StoreImage", {
	args: { preview: Schema.String, name: Schema.String },
	success: BoardPageMessage,
}) {
	static readonly layer = this.toLayer(Boards.useSync((boards) => ({ preview, name }) =>
		// not stored: the preview stays, for as long as the page is open
		boards.storeImage(preview, name).pipe(Effect.orElseSucceed(() => preview), Effect.map((src) => BoardPageMessage.StoredImage({ preview, src })))))
}

/** Saves the board's look, link access, name and Library: settings that don't need a reply. */
export class SaveSettings extends Command.Service<SaveSettings>()("whiteboard/SaveSettings", {
	args: { id: Schema.String, sketch: Schema.Boolean, access: LinkAccess, name: Schema.String, library: Schema.Array(LibraryItem) },
	mode: "switch",
}) {
	static readonly layer = this.toLayer(Boards.useSync((boards) => ({ id, sketch, access, name, library }) =>
		Effect.all([boards.saveLook(id, { sketch, access }), boards.rename(id, name), boards.saveLibrary(id, library)]).pipe(Effect.ignore)))
}

/** The Assistant's pause before it shows a draft: long enough to read as work, short enough to wait for. */
const Think = Command.make("whiteboard/Think", { args: { request: Schema.Number }, mode: "switch" }, ({ request }) =>
	Effect.as(Effect.sleep("1100 millis"), BoardPageMessage.CompletedThinking({ request })))

const WaitForNotice = Command.make("whiteboard/WaitForNotice", { args: { seq: Schema.Number }, mode: "switch" }, ({ seq }) =>
	Effect.as(Effect.sleep("2400 millis"), BoardPageMessage.ExpiredNotice({ seq })))

/** Copies the export as a PNG at the chosen scale. */
const CopyImage = Command.make("whiteboard/CopyImage", {
	args: { svg: Schema.String, w: Schema.Number, h: Schema.Number, scale: Schema.Number },
	mode: "switch",
}, (args) => copyExport(args).pipe(Effect.match({ onSuccess: () => BoardPageMessage.CopiedImage({ ok: true }), onFailure: () => BoardPageMessage.CopiedImage({ ok: false }) })))

/** Writes the export to a file: the SVG as it is, or painted onto a PNG, JPG or WebP at the chosen scale. */
const DownloadExport = Command.make("whiteboard/DownloadExport", {
	args: { svg: Schema.String, w: Schema.Number, h: Schema.Number, scale: Schema.Number, format: Schema.Literals(["png", "jpeg", "webp", "svg", "pdf"]), file: Schema.String, background: Schema.optional(Schema.String) },
	mode: "switch",
}, (args) =>
	downloadExport(args).pipe(Effect.match({ onSuccess: () => BoardPageMessage.SucceededDownload({ file: args.file }), onFailure: () => BoardPageMessage.FailedDownload({ file: args.file }) })))

// --- mounts ---------------------------------------------------------------------------------------

const ImageInputRef = Html.ref("BoardPage.image", "input")

/** Reads a picked picture: its address and natural size, so the image tool can place it. */
const ReadImage = Mount.makeStream("BoardPage.ReadImage", {}, (node: HTMLInputElement) =>
	Stream.callback<BoardPageMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const change = () => {
					const file = node.files?.[0]
					if (file === undefined) return
					// a local preview while the app stores it: the board, its undo and its saves hold a short address
					const src = URL.createObjectURL(file)
					const image = new Image()
					image.onload = () => Queue.offerUnsafe(queue, BoardPageMessage.PickedImageFile({ src, name: file.name.replace(/\.[^.]+$/u, "") || "Image", w: image.naturalWidth || 320, h: image.naturalHeight || 240 }))
					image.onerror = () => {
						URL.revokeObjectURL(src)
						Queue.offerUnsafe(queue, BoardPageMessage.FailedImageFile())
					}
					image.src = src
					node.value = ""
				}
				node.addEventListener("change", change)
				return () => node.removeEventListener("change", change)
			}),
			(cleanup) => Effect.sync(cleanup),
		)))

/**
 * Whether the board shows in dark mode, as it mounts and on each change: the page's pick, an
 * ancestor's color-scheme or the device's. The probe's color resolves light-dark() for its place.
 */
const TrackScheme = Mount.makeStream("BoardPage.TrackScheme", {}, (node: HTMLElement) =>
	Stream.callback<boolean>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let last: boolean | undefined
				const check = () => {
					const dark = getComputedStyle(node).color === "rgb(255, 255, 255)"
					if (dark === last) return
					last = dark
					Queue.offerUnsafe(queue, dark)
				}
				check()
				const media = window.matchMedia("(prefers-color-scheme: dark)")
				media.addEventListener("change", check)
				// a scheme picked on the page lands on an ancestor's attributes
				const observer = new MutationObserver(check)
				for (let at = node.parentElement; at !== null; at = at.parentElement) observer.observe(at, { attributes: true, attributeFilter: ["class", "style", "data-scheme", "data-appearance"] })
				return () => {
					media.removeEventListener("change", check)
					observer.disconnect()
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		)))

/**
 * The board's own keys, beside the canvas's: tool digits, D for the diamond, Q for the tool lock,
 * copy, cut and paste, export, help, and the slide keys while presenting. Fields keep their keys.
 */
const TrackKeys = Mount.makeStream("BoardPage.TrackKeys", {}, (node: HTMLElement) =>
	Stream.callback<BoardPageMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const keydown = (e: KeyboardEvent) => {
					if (isTypingTarget(e.target) || e.isComposing) return
					if ((e.target as Element | null)?.closest?.("[role=dialog], [role=menu]") != null) return
					if (!node.contains(document.activeElement) && document.activeElement !== document.body) return
					// while presenting or following, the slide keys and Escape are the board's, whatever the canvas did with them
					const steering = node.hasAttribute("data-presenting") || node.hasAttribute("data-following")
					if (e.defaultPrevented && !(steering && ["ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Escape", " "].includes(e.key))) return
					const mod = e.metaKey || e.ctrlKey
					const key = /^Digit\d$/u.test(e.code) && !mod && !e.altKey ? e.code.slice(5) : e.key
					const ours = (!mod && !e.altKey && (/^\d$/u.test(key) && !e.shiftKey || key === "d" || key === "q" || key === "?"))
						|| (mod && /^[cxv]$/iu.test(key) && !e.shiftKey)
						|| (mod && e.shiftKey && key.toLowerCase() === "e")
						// undo and redo from anywhere on the board; the canvas handles its own
						|| (mod && (key.toLowerCase() === "z" || key.toLowerCase() === "y") && (e.target as Element | null)?.closest?.("[data-canvas]") == null)
						|| ["ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Escape", " "].includes(key)
					if (!ours) return
					if (!["ArrowLeft", "ArrowRight", "Escape", " "].includes(key)) e.preventDefault()
					Queue.offerUnsafe(queue, BoardPageMessage.PressedBoardKey({ key, mod, shift: e.shiftKey, alt: e.altKey }))
				}
				document.addEventListener("keydown", keydown)
				return () => document.removeEventListener("keydown", keydown)
			}),
			(cleanup) => Effect.sync(cleanup),
		)))

const MeasureStage = Mount.makeStream("BoardPage.MeasureStage", {}, (node: HTMLElement) =>
	Stream.callback<BoardPageMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const observer = new ResizeObserver(() => Queue.offerUnsafe(queue, BoardPageMessage.MeasuredStage({ w: node.clientWidth, h: node.clientHeight })))
				observer.observe(node)
				return observer
			}),
			(observer) => Effect.sync(() => observer.disconnect()),
		)))

/** A new comment's box takes focus as it opens, so people type at once. */
const FocusComposer = Mount.makeStream("BoardPage.FocusComposer", { args: { open: Schema.String } }, (node: HTMLElement, _args, changes) =>
	changes.pipe(
		Stream.tap(({ open }) => Effect.sync(() => {
			if (open === "") return
			requestAnimationFrame(() => node.querySelector<HTMLTextAreaElement>("textarea")?.focus())
		})),
		Stream.drain,
	))

// --- pure helpers ---------------------------------------------------------------------------------

/** The frames that present as slides: top-level frames, in reading order. */
export const slidesOf = (shapes: ReadonlyArray<Shape>) =>
	shapes.filter((s) => s.kind === "frame" && (s.parent ?? null) === null && s.hidden !== true)
		.sort((a, b) => Math.round(a.y / 240) - Math.round(b.y / 240) || a.x - b.x)

const drawingTools: ReadonlySet<string> = new Set(["rect", "ellipse", "diamond", "arrow", "line", "pen", "text", "sticky"])

const fileName = (name: string, format: ExportFormat) => `${name.trim().toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") || "board"}.${extensionOf(format)}`

const hints: Record<string, string> = {
	// Select is where the board rests: no tip under the toolbar until a tool is picked
	select: "",
	hand: "Drag to move around the board.",
	rect: "Drag to draw. Hold Shift for a square.",
	diamond: "Drag to draw a decision.",
	ellipse: "Drag to draw. Hold Shift for a circle.",
	arrow: "Drag from one shape to another to connect them.",
	line: "Drag to draw a line.",
	pen: "Draw freehand. Slow strokes come out heavier.",
	text: "Click to type.",
	image: "Click to place the image.",
	eraser: "Drag over what you want to erase.",
	sticky: "Click to add a sticky note.",
	frame: "Drag to draw a frame. Frames present as slides.",
	laser: "Point at things while you talk.",
	comment: "Click to leave a comment.",
}

// --- styles ---------------------------------------------------------------------------------------

// The board's chrome floats like the kit's other panels, whatever the theme draws elsewhere: hairline
// borders and a soft drop, so the hand-drawn board is the loudest thing on screen. The shapes and
// sticky notes draw their own strokes and shadows, so they keep the theme's hand. The values are the
// kit's default depths.
const calmChrome = stylex.createTheme(elevation, {
	control: "0 1px 2px light-dark(rgb(24 24 27 / 0.05), rgb(0 0 0 / 0.5))",
	card: "0 1px 2px light-dark(rgb(24 24 27 / 0.05), rgb(0 0 0 / 0.5))",
	raised: "0 0 0 1px light-dark(rgb(24 24 27 / 0.04), rgb(255 255 255 / 0.06)), 0 1px 2px light-dark(rgb(24 24 27 / 0.04), rgb(0 0 0 / 0.4)), 0 4px 12px -2px light-dark(rgb(24 24 27 / 0.06), rgb(0 0 0 / 0.5))",
	menu: "0 0 0 1px light-dark(rgb(24 24 27 / 0.05), rgb(255 255 255 / 0.08)), 0 8px 16px -4px light-dark(rgb(24 24 27 / 0.08), rgb(0 0 0 / 0.4)), 0 24px 48px -12px light-dark(rgb(24 24 27 / 0.16), rgb(0 0 0 / 0.7))",
	modal: "0 0 0 1px light-dark(rgb(24 24 27 / 0.05), rgb(255 255 255 / 0.08)), 0 8px 16px -4px light-dark(rgb(24 24 27 / 0.08), rgb(0 0 0 / 0.4)), 0 24px 48px -12px light-dark(rgb(24 24 27 / 0.16), rgb(0 0 0 / 0.7))",
	blur: "0px",
	opacity: "1",
})
const calmStroke = stylex.createTheme(stroke, { hairline: "1px", control: "1px" })

const narrowTop = "@container (max-width: 1199px)"

const styles = stylex.create({
	// content color: reads which scheme the page is in; never shown
	schemeProbe: { position: "absolute", width: 0, height: 0, overflow: "hidden", pointerEvents: "none", color: "light-dark(#000000, #ffffff)" },
	root: {
		containerType: "inline-size",
		position: "relative",
		display: "grid",
		gridTemplateRows: "minmax(0, 1fr)",
		height: "100%",
		minHeight: 0,
		overflow: "hidden",
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: family.sans,
	},
	rootPhone: { gridTemplateRows: "52px minmax(0, 1fr)" },
	stage: { position: "relative", minWidth: 0, minHeight: 0 },
	canvasArea: { width: "100%", height: "100%" },
	ring: { position: "absolute", inset: 0, borderWidth: 3, borderStyle: "solid", pointerEvents: "none", zIndex: 3 },
	layer: { position: "absolute", inset: 0, pointerEvents: "none", zIndex: 2 },
	topStart: { position: "absolute", insetInlineStart: space.md, top: space.md, display: "flex", alignItems: "center", gap: space.xs, maxWidth: "calc(50% - 320px)", minWidth: 0 },
	// below this width the tools would run under the corners: they take a row of their own
	topCenter: { position: "absolute", insetInline: 0, top: { default: space.md, [narrowTop]: 64 }, display: "grid", justifyItems: "center", gap: space.xs, pointerEvents: "none", paddingInline: space.md },
	topEnd: { position: "absolute", insetInlineEnd: space.md, top: space.md, display: "flex", alignItems: "center", gap: space.xs },
	bottomStart: { position: "absolute", insetInlineStart: space.md, bottom: space.md, display: "flex", alignItems: "center", gap: space.xs },
	bottomStartPhone: { bottom: 76 },
	hit: { pointerEvents: "auto" },
	bottomCenter: { position: "absolute", insetInline: 0, bottom: space.md, display: "grid", justifyItems: "center", gap: space.xs, paddingInline: space.sm, pointerEvents: "none" },
	side: { position: "absolute", insetInlineStart: space.md, top: { default: 72, [narrowTop]: 124 }, bottom: 72, display: "flex", alignItems: "flex-start", maxHeight: { default: "calc(100% - 144px)", [narrowTop]: "calc(100% - 196px)" } },
	sidePanel: { position: "absolute", insetInlineEnd: space.md, top: { default: 72, [narrowTop]: 124 }, bottom: 72, width: 320, display: "grid", maxHeight: { default: "calc(100% - 144px)", [narrowTop]: "calc(100% - 196px)" } },
	sideSheet: { position: "absolute", insetInline: space.sm, bottom: 76, top: "auto", maxHeight: "60%", width: "auto" },
	styleSheet: { position: "absolute", insetInline: space.sm, bottom: 128, top: "auto", maxHeight: "50%" },
	styleSheetPanel: { width: "auto" },
	name: {
		minWidth: 0,
		maxWidth: 260,
		height: { default: 36, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		fontWeight: weight.medium,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		cursor: "text",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	nameInput: { width: 220, cursor: "text", backgroundColor: color.panel, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.controlLine}` },
	status: { fontSize: font.xs, color: color.faint, whiteSpace: "nowrap", paddingInlineEnd: space.xs },
	hint: { margin: 0, maxWidth: "100%", fontSize: font.xs, color: color.faint, textAlign: "center", textWrap: "balance" },
	contextBar: { display: "flex", alignItems: "center", gap: space.xs, paddingInline: space.sm, fontSize: font.sm },
	contextName: { maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.muted, paddingInline: space.xs },
	faces: { display: "flex", alignItems: "center", paddingInlineEnd: space.xs },
	face: {
		display: "inline-grid",
		placeItems: "center",
		// on a touch screen the faces sit a finger apart, each with 44px to tap
		marginInlineStart: { default: `calc(-1 * ${space.sm})`, ":first-child": 0, "@media (pointer: coarse)": { default: 12, ":first-child": 0 } },
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		padding: 0,
		borderWidth: 2,
		borderStyle: "solid",
		borderRadius: corner.pill,
		backgroundColor: "transparent",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		scale: { default: 1, ":active": motion.press },
		transitionProperty: "scale",
		transitionDuration: motion.fast,
	},
	count: { position: "absolute", top: 2, insetInlineEnd: 2, minWidth: 16, height: 16, paddingInline: space.xs, borderRadius: corner.pill, backgroundColor: color.accent, color: color.accentFg, fontSize: font.xxs, lineHeight: "16px", fontVariantNumeric: "tabular-nums", textAlign: "center", pointerEvents: "none" },
	// content color: white on the followed person's own color
	banner: { display: "flex", alignItems: "center", gap: space.sm, paddingBlock: space.xxs, paddingInlineStart: space.md, paddingInlineEnd: space.xxs, borderRadius: corner.pill, color: "#FFFFFF", fontSize: font.sm, fontWeight: weight.medium, pointerEvents: "auto", boxShadow: elevation.raised },
	// content color: white on the followed person's own color
	bannerButton: { height: density.chip, paddingInline: space.sm, borderWidth: 0, borderRadius: corner.pill, backgroundColor: "rgb(255 255 255 / 0.22)", color: "#FFFFFF", fontFamily: "inherit", fontSize: font.xs, fontWeight: weight.semibold, cursor: "pointer", outline: { default: "none", ":focus-visible": "2px solid #FFFFFF" } },
	slides: { display: "flex", alignItems: "center", gap: space.xs, paddingInline: space.xs, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	slideName: { minWidth: 0, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingInline: space.xs },
	notice: { paddingInline: space.md, paddingBlock: space.xs, borderRadius: corner.pill, backgroundColor: color.fg, color: color.panel, fontSize: font.sm, boxShadow: elevation.raised },
	comments: { display: "grid", gridTemplateRows: "auto auto minmax(0, 1fr)", gap: space.sm, minHeight: 0 },
	commentsWrap: { position: "relative", padding: space.xxs },
	commentsHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	commentsTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	showResolved: { display: "flex", alignItems: "center", gap: space.md, minBlockSize: { default: null, "@media (pointer: coarse)": 44 }, fontSize: font.xs, color: "inherit" },
	emptyArt: { position: "absolute", inset: 0, overflow: "visible" },
	threadList: { display: "grid", alignContent: "start", gap: space.xxs, margin: 0, padding: 0, listStyle: "none", overflowY: "auto", overscrollBehavior: "contain" },
	threadRow: {
		display: "grid",
		gap: space.xxs,
		width: "100%",
		padding: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg,
		textAlign: "start",
		fontFamily: "inherit",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	threadOn: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	threadWho: { fontSize: font.xs, fontWeight: weight.semibold },
	threadBody: { fontSize: font.sm, color: color.muted, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" },
	threadMeta: { fontSize: font.xs, color: color.faint },
	resolved: { opacity: 0.6 },
	phoneBar: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0, paddingInline: space.xs, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, backgroundColor: color.panel },
	// the name truncates inside the space left, so it never runs under the board menu beside it
	grow: { flexGrow: 1, minWidth: 0, display: "flex" },
	empty: { position: "absolute", inset: 0, pointerEvents: "none", fontFamily: "\"Comic Neue\", \"Chalkboard SE\", \"Segoe Print\", \"Bradley Hand\", cursive", color: color.faint },
	emptyCenter: { position: "absolute", insetInline: 0, top: "34%", display: "grid", justifyItems: "center", gap: space.sm, textAlign: "center" },
	emptyTitle: { margin: 0, fontSize: 44, color: color.muted },
	// fixed shape: hand lettering on the canvas, sized as a drawing is
	emptyLine: { margin: 0, fontSize: 20 },
	emptyActions: { display: "grid", gap: space.xxs, marginTop: space.md, pointerEvents: "auto", fontFamily: family.sans },
	// fixed shape: hand lettering on the canvas, sized as a drawing is
	emptyHint: { position: "absolute", display: "grid", gap: space.xxs, fontSize: 17, lineHeight: leading.title },
	hiddenInput: { position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" },
})

const dyn = stylex.create({
	tint: (backgroundColor: string) => ({ backgroundColor }),
	border: (borderColor: string) => ({ borderColor }),
	at: (insetInlineStart: string, top: string) => ({ insetInlineStart, top }),
})

// --- the agent contract ----------------------------------------------------------------------------

const BoardPageAgent = Agent.contract({
	component: "BoardPage",
	message: BoardPageMessage,
	id: () => "board",
	label: () => "Whiteboard",
	snapshot: {
		schema: Schema.Struct({ tool: Schema.String, sketch: Schema.Boolean, threads: Schema.Number, presenting: Schema.NullOr(Schema.Number), following: Schema.NullOr(Schema.String), assistant: Schema.String }),
		from: (m: BoardPageModel) => ({ tool: m.canvas.tool, sketch: m.sketch, threads: m.threads.filter((t) => t.resolved !== true).length, presenting: m.presenting, following: m.following, assistant: m.assistant }),
	},
	actions: {
		PickedTool: { description: "Pick a tool: select, hand, rect, diamond, ellipse, arrow, line, pen, text, image, eraser, sticky, frame, laser, comment" },
		RequestedDiagram: { description: "Draft a flowchart from text: steps joined by ->, one chain per line, a step ending in ? is a decision, yes: or no: labels the arrow into a step. It shows a preview to accept." },
		ClickedAccept: { description: "Accept the Assistant's preview and add it to the board", enabled: (m) => m.assistant === "preview" },
		ClickedReject: { description: "Reject the Assistant's preview", enabled: (m) => m.assistant === "preview" },
		ClickedPresent: { description: "Present the board's frames as slides" },
		ClickedPerson: { description: "Follow a person's cursor by their id, or stop when already following them" },
	},
})

// --- the component --------------------------------------------------------------------------------

/** The message a canvas menu item sends: the same one its shortcut sends. */
const boardMenuMessage = (m: BoardPageModel, value: string) => {
	const pick = canvasMenuPick(value)
	const key = (k: string) => BoardPageMessage.PressedBoardKey({ key: k, mod: true, shift: false, alt: false })
	switch (pick?._tag) {
		case "Copy": return key("c")
		case "Cut": return key("x")
		case "Paste": return key("v")
		case "SelectAll": return BoardPageMessage.RequestedCanvas({ event: CanvasViewportEvents.RequestedSelect({ ids: m.canvas.shapes.filter((x) => (x.parent ?? null) === null).map((x) => x.id) }) })
		case "Command": return BoardPageMessage.RequestedCanvas({ event: CanvasViewportEvents.RequestedCommand({ command: pick.command }) })
		default: return undefined
	}
}

export const BoardPageNoDeps = Html.component({
	name: "BoardPage",
	props: BoardPageProps,
	model: BoardPageModel,
	message: BoardPageMessage,
	events: BoardPageEvents,
	reads: { locale: localeSource, direction },
	restore: (model) => ({ ...model, draftPin: null, save: "saved" as const, tick: 0, nonce: makeRequestNonce(), assistant: model.assistant === "thinking" ? "idle" as const : model.assistant, notice: null, renaming: false, canvasMenu: contextMenuClosed }),
}).make({
	init: ($) => {
		const board = $.props.initialBoard
		return {
			canvas: canvasState(board.shapes), style: boardStyle, sketch: board.sketch, access: board.access, name: board.name, renaming: false, toolLocked: false,
			threads: board.threads, activeThread: null, draftPin: null, outcomes: [], showResolved: false,
			panel: "none" as const, dialog: "none" as const, exportBackground: true, exportDark: false, exportScale: 2, exportFormat: "png" as const, exportSelected: false, canvasMenu: contextMenuClosed, invite: "", invites: [],
			prompt: diagramExamples[0]!.text, assistant: "idle" as const, assistantKind: "diagram" as const, proposal: [], proposalTitle: "", proposalSummary: "", request: 0,
			presenting: null, following: null, clipboard: [], pastes: 0, camera: initialCamera, stage: { w: 0, h: 0 }, image: null, library: board.library,
			notice: null, noticeSeq: 0, phone: false, dark: false, styleOpen: false, reveal: $.props.section ?? null,
			save: "saved" as const, saveSeq: 0, tick: 0, nonce: makeRequestNonce(), made: 0,
		}
	},
	subscriptions: ($) => [
		BoardPageAgent($),
		$.props.section !== undefined && Subscription.make("BoardPage.section", $.props.section, () => Stream.make(BoardPageMessage.ChangedSection({ section: $.props.section! }))),
		Subscription.make("BoardPage.presence", null, () => presenceTicks("400 millis").pipe(Stream.map(() => BoardPageMessage.Ticked()))),
	],
	update: ($, message: BoardPageMessage) => {
		const m = $.model
		const p = $.props
		const board = p.initialBoard
		const editable = !m.phone || true
		const prefix = () => `${board.id}-${m.nonce.slice(0, 4)}-${m.made}`
		const save = (next: BoardPageModel) => {
			const seq = next.saveSeq + 1
			return $.set({ ...next, save: "saving", saveSeq: seq }).run(SaveShapes.make({ id: board.id, shapes: next.canvas.shapes, seq }))
		}
		const settings = (next: BoardPageModel) => $.set(next).run(SaveSettings.make({ id: board.id, sketch: next.sketch, access: next.access, name: next.name, library: next.library }))
		const notify = (next: BoardPageModel, notice: string) => {
			const seq = next.noticeSeq + 1
			return { model: { ...next, notice, noticeSeq: seq }, command: WaitForNotice.make({ seq }) }
		}
		const say = (next: BoardPageModel, notice: string) => {
			const n = notify(next, notice)
			return $.set(n.model).run(n.command)
		}
		const sayAndSave = (next: BoardPageModel, notice: string) => {
			const n = notify(next, notice)
			const seq = n.model.saveSeq + 1
			return $.set({ ...n.model, save: "saving", saveSeq: seq }).run(n.command, SaveShapes.make({ id: board.id, shapes: n.model.canvas.shapes, seq }))
		}
		const center = () => m.stage.w === 0 ? { x: 400, y: 300 } : toWorld(m.camera, { x: m.stage.w / 2, y: m.stage.h / 2 })
		const pickTool = (tool: CanvasTool) => {
			if (tool === "image" && m.image === null) return $.set({ ...m, presenting: null }).run(HtmlCommand.showPicker(ImageInputRef, () => BoardPageMessage.ClickedStyleToggle()).pipe(Command.asNoop))
			return $.set({ ...m, canvas: { ...m.canvas, tool }, styleOpen: m.phone ? false : m.styleOpen })
		}
		const insert = (shapes: ReadonlyArray<Shape>, notice: string) => {
			const canvas = changeCanvas(m.canvas, [{ _tag: "Create", shapes }], { selection: topmost(indexScene(shapes), shapes.map((s) => s.id)) })
			return sayAndSave({ ...m, canvas: { ...canvas, tool: "select" }, made: m.made + 1 }, notice)
		}
		const arrange = (action: ArrangeAction) => {
			const ids = m.canvas.selection
			if (ids.length === 0) return $.set(m)
			const commands: Partial<Record<ArrangeAction, CanvasCommand>> = { back: "back", backward: "backward", forward: "forward", front: "front", duplicate: "duplicate", delete: "delete", group: "group", ungroup: "ungroup", lock: "lock" }
			const command = commands[action]
			if (command !== undefined) return save({ ...m, canvas: commandCanvas(m.canvas, command, `${prefix()}-c`), made: m.made + 1 })
			if (action === "distribute-x" || action === "distribute-y") return save({ ...m, canvas: changeCanvas(m.canvas, distributeChanges(m.canvas.shapes, ids, action === "distribute-x" ? "x" : "y")) })
			if (action === "library") {
				const item = itemFrom(m.canvas.shapes, ids, `mine-${prefix()}`, ids.length === 1 ? indexScene(m.canvas.shapes).byId.get(ids[0]!)?.name ?? "Item" : `${ids.length} shapes`)
				if (item === null) return $.set(m)
				const next = { ...m, library: [item, ...m.library], panel: "library" as const, made: m.made + 1 }
				const n = notify(next, "Added to your library")
				return settings(n.model).run(n.command)
			}
			return save({ ...m, canvas: changeCanvas(m.canvas, alignChanges(m.canvas.shapes, ids, action as "left")) })
		}
		const startThinking = (next: BoardPageModel) => $.set({ ...next, assistant: "thinking", request: next.request + 1, panel: "assistant" }).run(Think.make({ request: next.request + 1 }))
		const slides = slidesOf(m.canvas.shapes)
		const present = (index: number) => {
			const slide = slides[index]
			if (slide === undefined) return $.set({ ...m, presenting: null })
			return $.set({ ...m, presenting: index, following: null, panel: "none", dialog: "none", canvas: { ...m.canvas, selection: [] }, reveal: `${slide.id}:p${index}:${m.tick}` })
		}
		switch (message._tag) {
			case "ChangedCanvasMenu":
				return $.set({ ...m, canvasMenu: message.menu })
			case "RequestedCanvas": {
				const e = message.event
				switch (e._tag) {
					case "RequestedComment":
						return $.set({ ...m, draftPin: { x: e.x, y: e.y, shape: e.shape }, activeThread: null, panel: "comments" })
					case "RequestedOpenPin":
						return $.set({ ...m, activeThread: e.id, draftPin: null, panel: "comments" })
					case "RequestedTool":
						if (m.presenting !== null) return $.set(m)
						// a locked tool stays picked after drawing
						if (m.toolLocked && e.tool === "select" && m.canvas.tool !== "select") return $.set(m)
						return pickTool(e.tool)
					case "RequestedSelect":
						return $.set({ ...m, canvas: { ...m.canvas, selection: e.ids }, styleOpen: e.ids.length === 0 ? false : m.styleOpen })
					case "RequestedMoveCamera":
						// moving the view yourself stops following
						return $.set({ ...m, camera: e.camera, following: e.camera.zoom === m.camera.zoom && m.following !== null && m.presenting === null ? m.following : m.following })
					case "RequestedLink":
					case "MovedPointer":
					case "LeftPointer":
						return $.set(m)
					case "LostDraft":
						return say(m, `Someone removed what you were typing in. You had: “${e.text.trim()}”`)
					case "RequestedUpload":
						return $.set(m).run(StoreImage.make({ preview: e.preview, name: e.name }))
					default: {
						if (!editable || m.presenting !== null) return $.set(m)
						const canvas = answerCanvas(m.canvas, e, `${prefix()}-v`)
						// the image tool places one picture, then hands back to select
						const placed = m.canvas.tool === "image" && canvas.shapes.length > m.canvas.shapes.length
						const next = { ...m, canvas: placed ? { ...canvas, tool: "select" } : canvas, image: placed ? null : m.image, made: e._tag === "RequestedCommand" ? m.made + 1 : m.made }
						return canvas.shapes === m.canvas.shapes ? $.set(next) : save(next)
					}
				}
			}
			case "ChangedSection":
				return $.set({ ...m, reveal: `${message.section}:${m.tick}` })
			case "PickedTool":
				return pickTool(message.tool)
			case "ToggledToolLock":
				return $.set({ ...m, toolLocked: !m.toolLocked })
			case "PickedStyle": {
				const result = applyPick(m.style, m.canvas.shapes, m.canvas.selection, message.pick as StylePick)
				const next = { ...m, style: result.style }
				return result.changes.length === 0 ? $.set(next) : save({ ...next, canvas: changeCanvas(m.canvas, result.changes, message.group === undefined ? {} : { group: message.group }) })
			}
			case "PickedArrange":
				return arrange(message.action as ArrangeAction)
			case "ClickedUndo":
				return save({ ...m, canvas: answerCanvas(m.canvas, { _tag: "RequestedUndo" }, "u") })
			case "ClickedRedo":
				return save({ ...m, canvas: answerCanvas(m.canvas, { _tag: "RequestedRedo" }, "r") })
			case "PressedBoardKey": {
				const { key, mod, shift } = message
				if (m.presenting !== null) {
					if (key === "Escape") return $.set({ ...m, presenting: null, reveal: `all:${m.tick}` })
					if (inlineKey(key, $.reads.direction) === "ArrowRight" || key === "PageDown" || key === " ") return present(Math.min(slides.length - 1, m.presenting + 1))
					if (inlineKey(key, $.reads.direction) === "ArrowLeft" || key === "PageUp") return present(Math.max(0, m.presenting - 1))
					return $.set(m)
				}
				if (key === "Escape" && m.following !== null) return $.set({ ...m, following: null })
				if (m.dialog !== "none") return $.set(m)
				if (!mod && /^\d$/u.test(key)) {
					const tool = toolForDigit(key)
					return tool === undefined ? $.set(m) : pickTool(tool)
				}
				if (!mod && key === "d") return pickTool("diamond")
				if (!mod && key === "q") return $.set({ ...m, toolLocked: !m.toolLocked })
				if (key === "?") return $.set({ ...m, dialog: "help" })
				if (mod && (key.toLowerCase() === "z" || key.toLowerCase() === "y")) {
					const redo = key.toLowerCase() === "y" || shift
					return save({ ...m, canvas: answerCanvas(m.canvas, { _tag: redo ? "RequestedRedo" : "RequestedUndo" }, "k") })
				}
				if (mod && shift && key.toLowerCase() === "e") return $.set({ ...m, dialog: "export", exportSelected: m.canvas.selection.length > 0 })
				if (mod && (key.toLowerCase() === "c" || key.toLowerCase() === "x")) {
					const item = itemFrom(m.canvas.shapes, m.canvas.selection, "clip", "Clipboard")
					if (item === null) return $.set(m)
					const count = topmost(indexScene(m.canvas.shapes), m.canvas.selection).length
					const words = `${count} ${count === 1 ? "shape" : "shapes"}`
					if (key.toLowerCase() === "c") return say({ ...m, clipboard: item.shapes, pastes: 0 }, `Copied ${words}`)
					return sayAndSave({ ...m, clipboard: item.shapes, pastes: 0, canvas: commandCanvas(m.canvas, "delete", "x"), made: m.made + 1 }, `Cut ${words}`)
				}
				if (mod && key.toLowerCase() === "v") {
					if (m.clipboard.length === 0) return $.set(m)
					const at = center()
					const step = (m.pastes % 6) * 24
					const shapes = placeShapes(m.clipboard, { x: at.x + step, y: at.y + step }, (n) => `${prefix()}-p${n}`)
					const canvas = changeCanvas(m.canvas, [{ _tag: "Create", shapes }], { selection: topmost(indexScene(shapes), shapes.map((s) => s.id)) })
					return save({ ...m, canvas: { ...canvas, tool: "select" }, pastes: m.pastes + 1, made: m.made + 1 })
				}
				return $.set(m)
			}
			case "RequestedComments": {
				const e = message.event
				const me = { id: board.me.id, name: board.me.name, kind: board.me.kind }
				const accepted = (request: string) => [...m.outcomes.slice(-10), { _tag: "Accepted" as const, request }]
				switch (e._tag) {
					case "RequestedPost": {
						const comment = { id: `c-${e.request}`, actor: me, body: e.body, at: p.now, mine: true }
						if (e.thread === null) {
							if (m.draftPin === null) return $.set(m)
							const thread: BoardThread = { id: `t-${e.request}`, ...m.draftPin, comments: [comment] }
							return $.set({ ...m, threads: [...m.threads, thread], draftPin: null, activeThread: thread.id, outcomes: accepted(e.request) })
						}
						return $.set({ ...m, threads: m.threads.map((t) => (t.id === e.thread ? { ...t, comments: [...t.comments, comment] } : t)), outcomes: accepted(e.request) })
					}
					case "RequestedResolve":
						return $.set({ ...m, threads: m.threads.map((t) => (t.id === e.thread ? { ...t, resolved: e.resolved } : t)), activeThread: e.resolved ? null : m.activeThread })
					default:
						return $.set(m)
				}
			}
			case "ClickedThread": {
				const thread = m.threads.find((t) => t.id === message.id)
				return $.set({ ...m, activeThread: message.id, draftPin: null, reveal: thread?.shape === null || thread?.shape === undefined ? m.reveal : `${thread.shape}:${m.tick}` })
			}
			case "ClickedCloseThread":
				return $.set({ ...m, activeThread: null, draftPin: null })
			case "ToggledShowResolved":
				return $.set({ ...m, showResolved: message.on })
			case "ClickedPanel":
				return $.set({ ...m, panel: m.panel === message.panel ? "none" : message.panel, draftPin: null })
			case "PickedMainMenu":
				switch (message.value) {
					case "export": return $.set({ ...m, dialog: "export", exportSelected: m.canvas.selection.length > 0 })
					case "share": return $.set({ ...m, dialog: "share" })
					case "help": return $.set({ ...m, dialog: "help" })
					case "present": return present(0)
					case "library": return $.set({ ...m, panel: "library" })
					case "unlock": {
						const locked = m.canvas.shapes.filter((s) => s.locked === true)
						if (locked.length === 0) return say(m, "Nothing is locked")
						return sayAndSave({ ...m, canvas: changeCanvas(m.canvas, [patch(locked.map((s) => ({ id: s.id, patch: { locked: false } })))], { selection: locked.map((s) => s.id) }) }, `Unlocked ${locked.length} ${locked.length === 1 ? "shape" : "shapes"}`)
					}
					case "clear": {
						const top = (indexScene(m.canvas.shapes).children.get(null) ?? []).filter((s) => !isLocked(indexScene(m.canvas.shapes), s)).map((s) => s.id)
						return top.length === 0 ? $.set(m) : sayAndSave({ ...m, canvas: changeCanvas(m.canvas, [{ _tag: "Remove", ids: top }], { selection: [] }) }, "Cleared the board. Undo brings it back.")
					}
					default: return $.set(m)
				}
			case "ToggledMainMenu":
				return message.value === "sketch" ? settings({ ...m, sketch: message.checked }) : $.set(m)
			case "PickedBoardMenu":
				return message.value === "new" ? $.set(m).emit(BoardPageEvents.RequestedNewBoard()) : message.value === "all" ? $.set(m).emit(BoardPageEvents.RequestedAllBoards()) : message.value === board.id ? $.set(m) : $.set(m).emit(BoardPageEvents.RequestedBoard({ id: message.value }))
			case "ClickedCloseDialog":
				return $.set({ ...m, dialog: "none" })
			case "ClickedName":
				return $.set({ ...m, renaming: true })
			case "UpdatedName":
				return $.set({ ...m, name: message.name })
			case "FinishedName": {
				const name = m.name.trim() === "" ? board.name : m.name.trim()
				return settings({ ...m, name, renaming: false })
			}
			case "ToggledExportBackground":
				return $.set({ ...m, exportBackground: message.on })
			case "ToggledExportDark":
				return $.set({ ...m, exportDark: message.on })
			case "ToggledExportSelected":
				return $.set({ ...m, exportSelected: message.on })
			case "PickedExportScale":
				return $.set({ ...m, exportScale: message.scale })
			case "PickedExportFormat":
				return $.set({ ...m, exportFormat: message.format })
			case "ClickedDownload":
			case "ClickedCopyImage": {
				const svg = sceneToSvg(m.canvas.shapes, { sketch: m.sketch, background: m.exportBackground ? "#FFFFFF" : null, dark: m.exportDark }, m.exportSelected ? m.canvas.selection : undefined)
				if (svg === null) return $.set(m)
				if (message._tag === "ClickedCopyImage") return $.set(m).run(CopyImage.make({ ...svg, scale: m.exportScale }))
				// a JPG can't be clear: it takes the board's own color
				return $.set(m).run(DownloadExport.make({ ...svg, scale: m.exportScale, format: m.exportFormat, file: fileName(m.name, m.exportFormat), ...(m.exportDark && { background: "#121212" }) }))
			}
			case "CopiedImage":
				return message.ok ? say({ ...m, dialog: "none" }, "Copied the image") : say(m, "Couldn't copy. Download it instead.")
			case "SucceededDownload":
				return say({ ...m, dialog: "none" }, `Saved ${message.file}`)
			case "FailedDownload":
				return say(m, `Couldn't save ${message.file}. Try SVG, or a smaller scale.`)
			case "PickedAccess":
				return settings({ ...m, access: message.access })
			case "UpdatedInvite":
				return $.set({ ...m, invite: message.text })
			case "SubmittedInvite": {
				const email = m.invite.trim().toLowerCase()
				if (!/^\S+@\S+\.\S+$/u.test(email) || m.invites.includes(email)) return $.set(m)
				return say({ ...m, invites: [...m.invites, email], invite: "" }, `Invited ${email}`)
			}
			case "UpdatedPrompt":
				return $.set({ ...m, prompt: message.text })
			case "ClickedDraw":
				return m.prompt.trim() === "" || m.assistant === "thinking" ? $.set(m) : startThinking({ ...m, assistantKind: "diagram" })
			case "RequestedDiagram":
				return message.text.trim() === "" ? $.set(m) : startThinking({ ...m, prompt: message.text, assistantKind: "diagram" })
			case "ClickedMakeReal": {
				const frame = m.canvas.selection.map((id) => indexScene(m.canvas.shapes).byId.get(id)).find((s) => s?.kind === "frame")
				return frame === undefined || m.assistant === "thinking" ? $.set(m) : startThinking({ ...m, assistantKind: "real", proposal: [], proposalTitle: frame.id })
			}
			case "CompletedThinking": {
				if (message.request !== m.request || m.assistant !== "thinking") return $.set(m)
				if (m.assistantKind === "real") {
					const shape = realShape(m.canvas.shapes, m.proposalTitle, `${prefix()}-real`)
					if (shape === null) return say({ ...m, assistant: "idle" }, "That frame is gone. Select a frame and try again.")
					return $.set({ ...m, assistant: "preview", proposal: [shape], proposalTitle: `Make “${shape.name.replace(/^Preview: /u, "")}” real`, proposalSummary: "A working screen beside the sketch", made: m.made + 1 })
				}
				const diagram = parseDiagram(m.prompt)
				if (diagram.steps.length === 0) return say({ ...m, assistant: "idle" }, "Write a few steps joined by -> and try again.")
				const draft = diagramShapes(diagram, { x: 0, y: 0 }, `${prefix()}-d`, { sketch: m.sketch, stroke: "#1E1E1E" })
				// below what's on the board, so it never lands on someone's notes
				const size = itemBounds(draft)
				const content = exportBounds(m.canvas.shapes)
				const at = content === null ? center() : { x: content.x + size.w / 2, y: content.y + content.h + 120 + size.h / 2 }
				const shapes = placeShapes(draft, at, (n) => `${prefix()}-d${n}`)
				return $.set({ ...m, assistant: "preview", proposal: shapes, proposalTitle: "Add a flowchart", proposalSummary: `Adds ${diagramSummary(diagram, localeOf($, undefined) ?? "en-US")} below the board`, made: m.made + 1 })
			}
			case "ClickedAccept": {
				if (m.assistant !== "preview" || m.proposal.length === 0) return $.set(m)
				const next = { ...m, assistant: "idle" as const, proposal: [] }
				const canvas = changeCanvas(m.canvas, [{ _tag: "Create", shapes: m.proposal }], { selection: topmost(indexScene(m.proposal), m.proposal.map((s) => s.id)) })
				const first = m.proposal[0]!
				return sayAndSave({ ...next, canvas: { ...canvas, tool: "select" }, reveal: m.assistantKind === "real" ? `${first.id}:${m.tick}` : `all:${m.tick}` }, m.assistantKind === "real" ? "Added the screen beside the sketch" : "Added the flowchart. Undo removes it.")
			}
			case "ClickedReject":
				return $.set({ ...m, assistant: "idle", proposal: [] })
			case "ClickedPresent": {
				const selected = m.canvas.selection.length === 1 ? slides.findIndex((s) => s.id === m.canvas.selection[0]) : -1
				if (slides.length === 0) return say(m, "Add a frame to present. Each frame is a slide.")
				return present(Math.max(0, selected))
			}
			case "ClickedNextSlide":
				return m.presenting === null ? $.set(m) : present(Math.min(slides.length - 1, m.presenting + 1))
			case "ClickedPreviousSlide":
				return m.presenting === null ? $.set(m) : present(Math.max(0, m.presenting - 1))
			case "ClickedStopPresenting":
				return $.set({ ...m, presenting: null, reveal: `all:${m.tick}` })
			case "ClickedPerson":
				return $.set({ ...m, following: m.following === message.id ? null : board.members.some((x) => x.id === message.id) ? message.id : m.following })
			case "ClickedStopFollowing":
				return $.set({ ...m, following: null })
			case "ClickedLibraryItem": {
				const list = message.set === "mine" ? m.library : librarySets.find((s) => s.id === message.set)?.items ?? []
				const item = list.find((i) => i.id === message.item)
				if (item === undefined) return $.set(m)
				const at = center()
				const step = (m.pastes % 6) * 24
				return insert(placeShapes(item.shapes, { x: at.x + step, y: at.y + step }, (n) => `${prefix()}-l${n}`), `Added ${item.name}`)
			}
			case "PickedImageFile":
				return $.set({ ...m, image: { src: message.src, w: message.w, h: message.h, uploading: true }, canvas: { ...m.canvas, tool: "image" } })
					.run(StoreImage.make({ preview: message.src, name: message.name }))
			case "StoredImage": {
				// the stored address replaces the preview everywhere, undo too, and is saved; it isn't an undo step
				const stored = new Map([[message.preview, message.src]])
				const image = m.image?.src === message.preview ? { src: message.src, w: m.image.w, h: m.image.h } : m.image
				const canvas = storeImages(m.canvas, stored)
				return canvas.shapes === m.canvas.shapes ? $.set({ ...m, image, canvas }) : save({ ...m, image, canvas })
			}
			case "FailedImageFile":
				return say(m, "That file isn't an image this browser can open.")
			case "ExpiredNotice":
				return message.seq === m.noticeSeq ? $.set({ ...m, notice: null }) : $.set(m)
			case "ClickedStyleToggle":
				return $.set({ ...m, styleOpen: !m.styleOpen })
			case "SucceededSave":
				return message.seq === m.saveSeq ? $.set({ ...m, save: "saved" }) : $.set(m)
			case "FailedSave":
				return message.seq === m.saveSeq ? $.set({ ...m, save: "failed" }) : $.set(m)
			case "ChangedScheme":
				return message.dark === m.dark ? m : $.set({ ...m, dark: message.dark })
			case "MeasuredStage": {
				const phone = message.w < 700
				return $.set({ ...m, phone, stage: { w: message.w, h: message.h }, panel: phone !== m.phone ? "none" : m.panel })
			}
			case "Ticked":
				return $.set({ ...m, tick: m.tick + 1 })
		}
	},
	view: (h, m) => {
		const p = h.props
		const board = p.initialBoard
		const index = indexScene(m.canvas.shapes)
		const tool = m.canvas.tool as CanvasTool
		const selected = m.canvas.selection.flatMap((id) => { const s = index.byId.get(id); return s === undefined ? [] : [s] })
		const presenting = m.presenting !== null
		const slides = slidesOf(m.canvas.shapes)
		const slide = m.presenting === null ? undefined : slides[m.presenting]
		const peers = presenting ? [] : peersAt(m.canvas.shapes, board.members, m.tick)
		const followed = m.following === null ? undefined : peers.find((x) => x.id === m.following)
		const followedMember = board.members.find((x) => x.id === m.following)
		const rows = styleRows(tool, selected)
		const showStyle = !presenting && rows.any && (tool !== "select" ? drawingTools.has(tool) : selected.length > 0) && selected.every((s) => s.kind !== "image" || selected.length > 1 || true)
		const frame = selected.length === 1 && selected[0]!.kind === "frame" ? selected[0]! : null
		const openThreads = m.threads.filter((t) => t.resolved !== true)
		const thread = m.threads.find((t) => t.id === m.activeThread)
		const savedText = m.save === "saving" ? "Saving…" : m.save === "failed" ? "Couldn't save. Retrying with your next edit." : "Saved"
		const url = `https://boards.example.com/b/${board.id}`
		const exportSvg = m.dialog === "export" ? sceneToSvg(m.canvas.shapes, { sketch: m.sketch, background: m.exportBackground ? "#FFFFFF" : null, dark: m.exportDark }, m.exportSelected ? m.canvas.selection : undefined) : null
		const proposalImage = m.assistant === "preview" && m.proposal.length > 0
			? (() => { const svg = sceneToSvg(m.proposal, { sketch: m.sketch, background: "#FFFFFF", padding: 16 }); return svg === null ? "" : svgDataUrl(svg.svg) })()
			: ""
		const empty = m.canvas.shapes.length === 0 && !presenting
		const iconButton = (key: string, label: string, icon: Parameters<typeof Icon>[1], msg: BoardPageMessage, options: { readonly on?: boolean; readonly disabled?: boolean; readonly title?: string } = {}) =>
			h.button.key(key).attrs({ type: "button", "aria-label": label, title: options.title ?? label, ...(options.on !== undefined && { "aria-pressed": options.on ? "true" : "false" }), ...sx(chrome.icon, options.on === true && chrome.iconSoft) })
				.disabled(options.disabled === true).on("click", msg).children(Icon(h, icon))

		const mainMenu = Menu(h, {
			key: "main-menu",
			props: {
				label: "Menu",
				iconOnly: true,
				icon: "≡",
				emphasis: "ghost",
				entries: [
					{ _tag: "Item", value: "export", label: "Export image…", shortcut: "shift+mod+e" },
					{ _tag: "Item", value: "share", label: "Share…" },
					{ _tag: "Item", value: "present", label: "Present frames", disabled: slides.length === 0 },
					{ _tag: "Item", value: "library", label: "Library" },
					{ _tag: "Separator" },
					{ _tag: "Checkbox", value: "sketch", label: "Hand-drawn look", checked: m.sketch },
					{ _tag: "Item", value: "unlock", label: "Unlock everything" },
					{ _tag: "Item", value: "clear", label: "Clear the board" },
					{ _tag: "Separator" },
					{ _tag: "Item", value: "help", label: "Keyboard shortcuts", shortcut: "?" },
				],
			},
			onEmit: (event) => event._tag === "RequestedPick" ? BoardPageMessage.PickedMainMenu({ value: event.value }) : event._tag === "RequestedToggle" ? BoardPageMessage.ToggledMainMenu({ value: event.value, checked: event.checked }) : undefined,
		})
		const boardMenu = Menu(h, {
			key: "board-menu",
			props: {
				label: "Boards",
				iconOnly: true,
				icon: "⌄",
				emphasis: "ghost",
				size: "sm",
				entries: [
					{ _tag: "Radio", group: "board", label: "Boards", value: board.id, options: p.boards.map((b: BoardSummary) => ({ value: b.id, label: b.id === board.id ? m.name : b.name })) },
					{ _tag: "Separator" },
					{ _tag: "Item", value: "new", label: "New blank board" },
					{ _tag: "Item", value: "all", label: "All boards" },
				],
			},
			onEmit: (event) => event._tag === "RequestedPickRadio" ? BoardPageMessage.PickedBoardMenu({ value: event.value }) : event._tag === "RequestedPick" ? BoardPageMessage.PickedBoardMenu({ value: event.value }) : undefined,
		})
		const nameControl = m.renaming
			? h.input.key("name-input").attrs({ "aria-label": "Board name", autofocus: "autofocus", ...sx(styles.name, styles.nameInput) }).value(m.name)
				.on("input", ({ value }) => BoardPageMessage.UpdatedName({ name: value }))
				.on("blur", () => BoardPageMessage.FinishedName())
				.on("keydown", ({ key }) => (key === "Enter" || key === "Escape" ? BoardPageMessage.FinishedName() : undefined))
			: h.button.key("name").attrs({ type: "button", title: "Rename", "aria-label": `${m.name}, rename`, ...sx(styles.name) }).on("click", BoardPageMessage.ClickedName()).children(m.name)
		const faces = h.div.key("faces").attrs({ role: "group", "aria-label": "People here. Pick one to follow them.", ...sx(styles.faces) }).children(
			board.members.slice(0, m.phone ? 2 : 6).map((member) => h.button.key(member.id).attrs({
				type: "button",
				"aria-pressed": m.following === member.id ? "true" : "false",
				"aria-label": m.following === member.id ? `Stop following ${member.name}` : `Follow ${member.name}`,
				title: m.following === member.id ? `Following ${member.name}` : `Follow ${member.name}`,
				...sx(styles.face, dyn.border(member.color)),
			}).on("click", BoardPageMessage.ClickedPerson({ id: member.id })).children(Avatar(h, { id: member.id, name: member.name }, 28))),
		)
		const commentsButton = h.span.key("comments-wrap").attrs({ ...sx(chrome.island, styles.commentsWrap) }).children(
			iconButton("comments", `Comments, ${openThreads.length} open`, "comment", BoardPageMessage.ClickedPanel({ panel: "comments" }), { on: m.panel === "comments", title: "Comments" }),
			openThreads.length > 0 && h.span.attrs({ "aria-hidden": "true", ...sx(styles.count) }).children(String(openThreads.length)),
		)

		const toolbar = BoardToolbar(h, {
			tool,
			locked: m.toolLocked,
			onToolChange: (picked) => BoardPageMessage.PickedTool({ tool: picked }),
			onLock: BoardPageMessage.ToggledToolLock(),
			assistant: { open: m.panel === "assistant", onToggle: BoardPageMessage.ClickedPanel({ panel: "assistant" }) },
			layout: m.phone ? "phone" : "auto",
		})

		const stylePanel = showStyle && BoardStylePanel(h, {
			value: styleOf(m.style, selected),
			rows,
			selected: topmost(index, m.canvas.selection).length,
			grouped: selected.some((s) => s.kind === "group" || s.kind === "frame"),
			locked: selected.length > 0 && selected.every((s) => s.locked === true),
			onChange: (pick, group) => BoardPageMessage.PickedStyle({ pick, ...(group !== undefined && { group }) }),
			onArrange: (action) => BoardPageMessage.PickedArrange({ action }),
			...(m.phone && { style: styles.styleSheetPanel }),
		})

		const commentsPanel = h.section.attrs({ "aria-label": "Comments", ...sx(chrome.panel, styles.comments) }).onMount(FocusComposer({ open: m.draftPin === null ? "" : `${m.draftPin.x},${m.draftPin.y}` })).children(
			h.div.attrs(sx(styles.commentsHead)).children(
				h.h2.attrs(sx(styles.commentsTitle)).children("Comments"),
				iconButton("close-comments", "Close comments", "close", BoardPageMessage.ClickedPanel({ panel: "comments" })),
			),
			thread !== undefined || m.draftPin !== null
				? h.div.key("thread").children(
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", BoardPageMessage.ClickedCloseThread()).children("‹ All comments"),
					Comments(h, {
						key: m.draftPin !== null ? "new" : `thread-${m.activeThread}`,
						props: {
							label: `Comments on ${m.name}`,
							agentId: "board-comments",
							threads: thread === undefined ? [] : [thread],
							me: { id: board.me.id, name: board.me.name, kind: board.me.kind },
							mentionables: board.members.map((x) => ({ id: x.id, name: x.name, kind: x.kind })),
							newThread: m.draftPin !== null,
							outcomes: m.outcomes,
							now: p.now,
						},
						onEmit: (event) => BoardPageMessage.RequestedComments({ event }),
					}),
				)
				: [
					h.label.key("resolved").attrs(sx(styles.showResolved)).children(
						h.input.attrs({ type: "checkbox" }).checked(m.showResolved).on("change", ({ checked }) => BoardPageMessage.ToggledShowResolved({ on: checked })),
						"Show resolved",
					),
					(m.showResolved ? m.threads : openThreads).length === 0
						? h.p.key("none").attrs(sx(chrome.text)).children("No open comments. Pick the comment tool (C) and click the board to start one.")
						: h.ul.key("list").attrs({ "aria-label": "Threads", ...sx(styles.threadList) }).children((m.showResolved ? m.threads : openThreads).map((t) => {
							const first = t.comments[0]
							const replies = t.comments.length - 1
							return h.li.key(t.id).children(h.button.attrs({ type: "button", ...sx(styles.threadRow, t.id === m.activeThread && styles.threadOn, t.resolved && styles.resolved) }).on("click", BoardPageMessage.ClickedThread({ id: t.id })).children(
								h.span.attrs(sx(styles.threadWho)).children(first?.actor.name ?? ""),
								h.span.attrs(sx(styles.threadBody)).children(first?.body ?? ""),
								h.span.attrs(sx(styles.threadMeta)).children(`${replies === 0 ? "No replies" : replies === 1 ? "1 reply" : `${replies} replies`}${t.resolved === true ? " · Resolved" : ""}`),
							))
						})),
				],
		)

		const sidePanel = !presenting && m.panel !== "none" && h.div.key("side").attrs(sx(styles.sidePanel, m.phone && styles.sideSheet)).children(
			m.panel === "library" ? LibraryPanel(h, {
				sets: librarySets,
				mine: m.library,
				sketch: m.sketch,
				canSave: m.canvas.selection.length > 0,
				onInsert: (set, item) => BoardPageMessage.ClickedLibraryItem({ set, item }),
				onSave: BoardPageMessage.PickedArrange({ action: "library" }),
				onClose: BoardPageMessage.ClickedPanel({ panel: "library" }),
			})
			: m.panel === "assistant" ? AssistantPanel(h, {
				prompt: m.prompt,
				examples: diagramExamples,
				status: m.assistant,
				kind: m.assistantKind,
				proposal: m.assistant === "preview" ? { title: m.proposalTitle, summary: m.proposalSummary, image: proposalImage } : null,
				frame: frame?.name ?? null,
				onPrompt: (text) => BoardPageMessage.UpdatedPrompt({ text }),
				onDraw: BoardPageMessage.ClickedDraw(),
				onReal: BoardPageMessage.ClickedMakeReal(),
				onAccept: BoardPageMessage.ClickedAccept(),
				onReject: BoardPageMessage.ClickedReject(),
				onClose: BoardPageMessage.ClickedPanel({ panel: "assistant" }),
			})
			: commentsPanel,
		)

		const canvas = CanvasViewport(h, {
			key: `board-${board.id}`,
			props: {
				label: m.name,
				shapes: m.canvas.shapes,
				selection: m.canvas.selection,
				tool: presenting ? "laser" : tool,
				can: presenting ? [] : ["edit", "comment"],
				peers,
				pins: presenting ? [] : openThreads.map((t) => ({ id: t.id, x: t.x, y: t.y, author: t.comments[0]?.actor.name ?? "", color: board.members.find((x) => x.id === t.comments[0]?.actor.id)?.color ?? board.me.color, count: t.comments.length, preview: t.comments[0]?.body ?? "" })),
				activePin: m.activeThread,
				drawStyle: m.style,
				sketch: m.sketch,
				background: presenting ? "plain" : "dots",
				minimap: !presenting && !m.phone && m.panel === "none",
				// the bars float over the board: fitting keeps clear of them, and of the side panel when it's open
				insets: presenting ? {} : m.phone ? { top: 112, bottom: 72 } : { top: m.stage.w < 1200 ? 116 : 60, bottom: 60, left: 72, right: m.panel === "none" ? 0 : 344 },
				reveal: m.reveal,
				image: m.image,
				// a picture dropped or pasted shows from the device while it's stored
				uploads: true,
				follow: followed?.cursor ?? null,
				idPrefix: `${board.id}-${m.nonce.slice(0, 4)}`,
				agentId: "board-canvas",
			},
			onEmit: (event) => BoardPageMessage.RequestedCanvas({ event }),
		})

		const hiddenFile = h.input.key("image-input").ref(ImageInputRef).attrs({ type: "file", accept: "image/*", tabindex: "-1", "aria-hidden": "true", ...sx(styles.hiddenInput) }).onMount(ReadImage())

		const contextBar = !presenting && frame !== null && h.div.key("context").attrs({ role: "group", "aria-label": `Frame ${frame.name}`, ...sx(chrome.island, styles.contextBar) }).children(
			h.span.attrs(sx(styles.contextName)).children(frame.name),
			Button(h, { size: "sm", emphasis: "ghost" }).on("click", BoardPageMessage.ClickedPresent()).children("Present"),
			Button(h, { size: "sm", emphasis: "ghost" }).on("click", BoardPageMessage.ClickedMakeReal()).disabled(m.assistant === "thinking").children("Make it real"),
		)
		const followBanner = h.div.key("follow").attrs({ role: "status", ...sx(liveRegion.quiet, styles.banner, followedMember !== undefined && dyn.tint(followedMember.color)) }).children(
			(followedMember !== undefined && !presenting) ? [`Following ${followedMember.name.split(" ")[0]}`,
			h.button.attrs({ type: "button", ...sx(styles.bannerButton) }).on("click", BoardPageMessage.ClickedStopFollowing()).children("Stop")] : null,
		)
		const notice = m.notice !== null && h.div.key("notice").attrs(sx(styles.notice)).children(m.notice)

		const undoRedo = h.div.key("undo").attrs({ role: "group", "aria-label": "History", ...sx(chrome.island) }).children(
			iconButton("undo", "Undo", "undo", BoardPageMessage.ClickedUndo(), { disabled: !canUndo(m.canvas.history), title: "Undo (⌘Z)" }),
			iconButton("redo", "Redo", "redo", BoardPageMessage.ClickedRedo(), { disabled: !canRedo(m.canvas.history), title: "Redo (⇧⌘Z)" }),
		)

		const emptyState = empty && !m.phone && h.div.key("empty").attrs({ "aria-hidden": "false", ...sx(styles.empty) }).children(
			h.svg.attrs({ width: "100%", height: "100%", "aria-hidden": "true", ...sx(styles.emptyArt) }).children(
				h.path.attrs({ d: "M 70 150 C 50 120, 40 95, 32 64", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", ...sx(iconStroke.w200) }),
				h.path.attrs({ d: "M 24 76 L 32 62 L 42 74", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w200) }),
			),
			h.div.attrs(sx(styles.emptyHint, dyn.at("60px", "150px"))).children(h.span.children("Export, share"), h.span.children("and more")),
			h.div.attrs({ ...sx(styles.emptyHint, dyn.at("calc(50% - 60px)", "110px")) }).children(h.span.children("↑ Pick a tool and"), h.span.children("start drawing!")),
			h.div.attrs(sx(styles.emptyHint, dyn.at("24px", "calc(100% - 130px)"))).children(h.span.children("Shortcuts and help"), h.span.children("↓")),
			h.div.attrs(sx(styles.emptyCenter)).children(
				h.p.attrs(sx(styles.emptyTitle)).children(m.name),
				h.p.attrs(sx(styles.emptyLine)).children("Diagrams, retros and sketches, together."),
				h.div.attrs(sx(styles.emptyActions)).children(
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", BoardPageMessage.ClickedPanel({ panel: "library" })).children("Open the library"),
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", BoardPageMessage.ClickedPanel({ panel: "assistant" })).children("Make a diagram from text"),
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", BoardPageMessage.PickedMainMenu({ value: "help" })).children("Keyboard shortcuts"),
				),
			),
		)

		const chromeLayer = h.div.key("chrome").attrs(sx(styles.layer)).children(
			!presenting && !m.phone && h.div.key("top-start").attrs(sx(styles.topStart)).children(
				h.div.attrs(sx(chrome.island)).children(mainMenu),
				h.div.attrs(sx(chrome.island)).children(nameControl, boardMenu, h.span.attrs({ role: "status", ...sx(styles.status) }).children(savedText)),
			),
			!presenting && !m.phone && h.div.key("top-center").attrs(sx(styles.topCenter)).children(
				toolbar,
				h.p.attrs({ "aria-live": "polite", ...sx(styles.hint) }).children(tool === "image" && m.image === null ? "Choose an image to place." : hints[tool] ?? ""),
				contextBar,
				followBanner,
			),
			!presenting && !m.phone && h.div.key("top-end").attrs(sx(styles.topEnd)).children(
				h.div.attrs(sx(chrome.island)).children(faces),
				commentsButton,
				h.div.attrs(sx(chrome.island)).children(iconButton("library", "Library", "library", BoardPageMessage.ClickedPanel({ panel: "library" }), { on: m.panel === "library" })),
				Button(h, { tone: "primary", style: styles.hit }).on("click", BoardPageMessage.PickedMainMenu({ value: "share" })).children("Share"),
			),
			!presenting && !m.phone && stylePanel !== false && h.div.key("style").attrs(sx(styles.side)).children(stylePanel),
			!presenting && m.phone && stylePanel !== false && m.styleOpen && h.div.key("style-sheet").attrs(sx(styles.styleSheet)).children(stylePanel),
			sidePanel,
			!presenting && !(m.phone && m.panel !== "none") && h.div.key("bottom-start").attrs(sx(styles.bottomStart, m.phone && styles.bottomStartPhone)).children(
				undoRedo,
				!m.phone && h.div.attrs(sx(chrome.island)).children(
					iconButton("present", "Present frames", "present", BoardPageMessage.ClickedPresent(), { disabled: slides.length === 0 }),
					iconButton("help", "Keyboard shortcuts", "help", BoardPageMessage.PickedMainMenu({ value: "help" })),
				),
				m.phone && showStyle && h.div.attrs(sx(chrome.island)).children(iconButton("style", "Style", "hachure", BoardPageMessage.ClickedStyleToggle(), { on: m.styleOpen })),
			),
			h.div.key("bottom-center").attrs(sx(styles.bottomCenter)).children(
				notice,
				m.phone && !presenting && followBanner,
				m.phone && !presenting && toolbar,
				presenting && slide !== undefined && h.div.key("slides").attrs({ role: "toolbar", "aria-label": "Slides", ...sx(chrome.island, styles.slides) }).children(
					iconButton("prev", "Previous slide", "left", BoardPageMessage.ClickedPreviousSlide(), { disabled: m.presenting === 0 }),
					h.span.attrs({ role: "status", ...sx(styles.slideName) }).children(`${m.presenting! + 1} of ${slides.length} · ${slide.name}`),
					iconButton("next", "Next slide", "right", BoardPageMessage.ClickedNextSlide(), { disabled: m.presenting === slides.length - 1 }),
					h.span.attrs({ "aria-hidden": "true", ...sx(chrome.sep) }),
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", BoardPageMessage.ClickedStopPresenting()).children("Exit"),
				),
			),
			emptyState,
		)

		return h.div.attrs({ "data-board": "", ...(presenting && { "data-presenting": "" }), ...(m.following !== null && { "data-following": "" }), ...sx(styles.root, m.phone && !presenting && styles.rootPhone, calmChrome, calmStroke) }).onMount(TrackKeys()).children(
			h.div.key("scheme").attrs({ "aria-hidden": "true", ...sx(styles.schemeProbe) }).onMount(TrackScheme().pipe(Mount.map((dark) => BoardPageMessage.ChangedScheme({ dark })))),
			m.phone && !presenting && h.header.key("phone-bar").attrs(sx(styles.phoneBar)).children(
				mainMenu,
				h.div.attrs(sx(styles.grow)).children(nameControl),
				boardMenu,
				faces,
				iconButton("comments-phone", `Comments, ${openThreads.length} open`, "comment", BoardPageMessage.ClickedPanel({ panel: "comments" }), { on: m.panel === "comments" }),
				Button(h, { size: "sm", tone: "primary" }).on("click", BoardPageMessage.PickedMainMenu({ value: "share" })).children("Share"),
			),
			h.main.key("stage").attrs({ "aria-label": "Board", ...sx(styles.stage) }).onMount(MeasureStage()).children(
				ContextMenu(h, {
					key: "canvas-menu",
					state: m.canvasMenu,
					onStateChange: (menu) => BoardPageMessage.ChangedCanvasMenu({ menu }),
					entries: canvasMenuEntries({ selection: m.canvas.selection.flatMap((id) => m.canvas.shapes.filter((x) => x.id === id)), empty: m.canvas.shapes.length === 0, clipboard: { full: m.clipboard.length > 0 } }),
					onSelect: (event) => (event._tag === "RequestedPick" ? boardMenuMessage(m, event.value) : undefined),
					disabled: presenting,
					view: (area) => area(h.div, undefined, styles.canvasArea).children(canvas),
				}),
				hiddenFile,
				followedMember !== undefined && !presenting && h.div.key("ring").attrs({ "aria-hidden": "true", ...sx(styles.ring, dyn.border(followedMember.color)) }),
				chromeLayer,
			),
			ShareDialog(h, {
				open: m.dialog === "share",
				url,
				access: m.access,
				me: board.me,
				members: board.members,
				invites: m.invites,
				invite: m.invite,
				onAccess: (access) => BoardPageMessage.PickedAccess({ access }),
				onInviteText: (text) => BoardPageMessage.UpdatedInvite({ text }),
				onInvite: BoardPageMessage.SubmittedInvite(),
				onClose: BoardPageMessage.ClickedCloseDialog(),
			}),
			ExportDialog(h, {
				open: m.dialog === "export",
				preview: exportSvg === null ? null : svgDataUrl(exportSvg.svg),
				size: exportSvg === null ? null : { w: exportSvg.w, h: exportSvg.h },
				background: m.exportBackground,
				dark: m.exportDark,
				scale: m.exportScale,
				selectedOnly: m.exportSelected,
				hasSelection: m.canvas.selection.length > 0,
				onBackground: (on) => BoardPageMessage.ToggledExportBackground({ on }),
				onDark: (on) => BoardPageMessage.ToggledExportDark({ on }),
				onSelectedOnly: (on) => BoardPageMessage.ToggledExportSelected({ on }),
				onScale: (scale) => BoardPageMessage.PickedExportScale({ scale }),
				format: m.exportFormat,
				onFormat: (format) => BoardPageMessage.PickedExportFormat({ format }),
				onDownload: BoardPageMessage.ClickedDownload(),
				onCopy: BoardPageMessage.ClickedCopyImage(),
				onClose: BoardPageMessage.ClickedCloseDialog(),
			}),
			HelpDialog(h, { open: m.dialog === "help", onClose: BoardPageMessage.ClickedCloseDialog() }),
		)
	},
})

export const BoardPage = BoardPageNoDeps.pipe(Component.provide(Layer.mergeAll(SaveShapes.layer, SaveSettings.layer, StoreImage.layer).pipe(Layer.provideMerge(BoardsLive))))
