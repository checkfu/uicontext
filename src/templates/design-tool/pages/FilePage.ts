import { Command, Component, Mount, Router, Subscription, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Queue, Schema, Stream } from "effect"
import * as Agent from "../../../agent/Agent.ts"
import { Button } from "../../../Button.ts"
import { only } from "../../../Emit.ts"
import { Suggest, type SuggestEvents } from "../../../Suggest.ts"
import { canvasColor } from "../../../canvas/canvas.stylex.ts"
import { answerCanvas, CanvasClipboard, CanvasState, canvasState, changeCanvas, clipboardWith, copyShapes, pasteCanvas } from "../../../canvas/Editor.ts"
import { layersHtml, layersJson } from "../../../canvas/Clipboard.ts"
import { canRedo, canUndo, storedShapes, storeImages } from "../../../canvas/History.ts"
import { canvasMenuEntries, canvasMenuPick } from "../../../canvas/CanvasMenu.ts"
import { InspectPanel } from "../../../canvas/InspectPanel.ts"
import { defaultGrid, GridPattern, setGridField } from "../../../canvas/LayoutGrid.ts"
import { LayerTree } from "../../../canvas/LayerTree.ts"
import { sceneToSvg } from "../../../canvas/Export.ts"
import { copyExport, copyLayers, downloadExport, downloadText, type ExportFormat, exportFormats, extensionOf } from "../../../canvas/ExportFile.ts"
import { type CodeTarget, codeTargets, exportCode } from "../../../canvas/CodeExport.ts"
import { browserClipboard } from "../../../BrowserClipboard.ts"
import { fieldChanges } from "../../../canvas/Properties.ts"
import {
	alignChanges, applyChanges, type CanvasChange, Constraint, create, distributeChanges, indexScene, Paint, patch, remove, reparent, resizeChanges, runCommand, selectionBounds, type Shape, topmost,
	type ShapePatch,
} from "../../../canvas/Scene.ts"
import { designTools, Toolbar } from "../../../canvas/Toolbar.ts"
import { VersionHistory } from "../../../canvas/VersionHistory.ts"
import { CanvasMode, CanvasTool, CanvasViewport, CanvasViewportEvents, framePresets } from "../../../canvas/Viewport.ts"
import { Badge } from "../../../Badge.ts"
import { Avatar } from "../../../Glyph.ts"
import { Comments, CommentsEvents } from "../../../Comments.ts"
import { Share } from "../../../Share.ts"
import { makeRequestNonce } from "../../../RequestNonce.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../../ContextMenu.ts"
import { Menu } from "../../../Menu.ts"
import { SegmentedControl } from "../../../SegmentedControl.ts"
import { SortableList as KitSortableList } from "effect/ui/kit"
import { moveItem } from "../../../SortableList.ts"
import { spinning } from "../../../Loop.ts"
import { sx, liveRegion, visuallyHidden } from "../../../Sx.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, weight, family } from "../../../tokens.stylex.ts"
import { touchArea } from "../../../touch.stylex.ts"
import { Outcome } from "../../../domain/Outcome.ts"
import { DesignInspector, type NumberField, type PaintListName } from "../components/DesignInspector.ts"
import { detach, followMains, instanceShapes, OverrideField, overridesOf, reinstance, resetOverride, toComponent, variantsOf, variantWith } from "../components/instances.ts"
import {
	Animation, animationNames, changeSharing, DesignFile, DesignPage, DevStatus, fileGeneral, fileLink, fileRoles, FileSharing, type Interaction, interaction, interactionLabel, PinnedThread, topFrameOf,
	BindField, bindChanges, changeTokens, colorIn, copyTokens, FileTokens, mergeTokens, shownTheme, themesOf, parseTokens, resolveTokens, shareCandidates, ShareChange, TokenChange, TokenKind, TokenMode, tokensJson, Trigger, triggerNames,
} from "../domain/Design.ts"
import { mapToTokens, matchLabel, tokenMap } from "../domain/TokenMap.ts"
import { fillable, MadeImage, useImageOn } from "../domain/Imagery.ts"
import { ImageStudio } from "../components/ImageStudio.ts"
import { besidePage } from "../../../canvas/Svg.ts"
import { AsyncResult } from "effect/reactivity"
import { IconButton } from "../../../canvas/Inspector.ts"
import { GetLibrary } from "../queries/GetLibrary.ts"
import { DesignRoute, filesHref, pageHref } from "../routes.ts"
import { Design, DesignLive } from "../services/Design.ts"
import { AgentRequest, AgentStep, DesignAgent, DesignAgentLive } from "../services/DesignAgent.ts"
import { changesBetween, marksOn, outermost, tally } from "../domain/Compare.ts"
import { batchShapes, finishedBy, keepOnly, markOf, planOf, planProgress, variationsOf } from "../domain/Batch.ts"
import { adoptComponent } from "../domain/ComponentSuggestion.ts"
import { adoptSuggestion, pendingOf, Review, reviewDone, reviewPage, settle, shownOf } from "../domain/Critique.ts"
import { presenceTicks } from "../../shared/clock.ts"
import { iconStroke } from "../../../IconStroke.ts"
import { formatCount, formatNumber } from "../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// The design editor for one file: pages, layers, assets and the agent on the left, the canvas with
// its toolbar and the agent's prompt bar in the middle, and the properties panel on the right, which
// follows the mode: design edits the selection, prototype links frames with interactions, inspect
// reads specs and code and marks frames ready for dev. The agent draws frames onto the canvas while
// people watch; its work is one undo step. Comments open from their pins, version history from the
// file menu, and the Present button plays the prototype. Edits apply at once and save in the
// background. Below 700px wide the file is view and comment only.

export const FilePageProps = Schema.Struct({
	/** the file as loaded: the page seeds its working copy from it */
	initialFile: DesignFile,
	page: Schema.String,
	/** a layer to select and bring into view */
	node: Schema.optional(Schema.String),
	now: Schema.String,
})
export type FilePageProps = typeof FilePageProps.Type

const Layout = Schema.Literals(["phone", "tablet", "desktop"])
type Layout = typeof Layout.Type

/** One request to the design agent and what it did. */
const AgentRun = Schema.Struct({
	id: Schema.String,
	prompt: Schema.String,
	page: Schema.String,
	status: Schema.Literals(["working", "done", "stopped"]),
	/** "Settings": what the frames are of */
	title: Schema.String,
	frames: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
	/** the frame it's drawing now */
	building: Schema.NullOr(Schema.String),
	layers: Schema.Number,
	log: Schema.Array(Schema.String),
	/** where its cursor is, in world units */
	cursor: Schema.NullOr(Schema.Struct({ x: Schema.Number, y: Schema.Number })),
	/** presence ticks when it started and ended, for "Worked for 5s" */
	started: Schema.Number,
	ended: Schema.NullOr(Schema.Number),
	/** kept or discarded: it leaves the prompt bar */
	settled: Schema.Boolean,
	/** frames already kept or discarded one by one, on the canvas */
	reviewed: Schema.optional(Schema.Array(Schema.String)),
	/** where its first frame goes, for a resume to draw in the same place */
	at: Schema.optional(Schema.Struct({ x: Schema.Number, y: Schema.Number })),
	/** frames it finished drawing */
	drawn: Schema.optional(Schema.Array(Schema.String)),
	/** how the batch was settled */
	outcome: Schema.optional(Schema.Literals(["kept", "reverted"])),
})
type AgentRun = typeof AgentRun.Type

const FilePageModel = Schema.Struct({
	pages: Schema.Array(DesignPage),
	page: Schema.String,
	canvas: CanvasState,
	mode: CanvasMode,
	tokenMode: TokenMode,
	left: Schema.Literals(["layers", "assets", "agent"]),
	right: Schema.Literals(["design", "comments", "history"]),
	openPaint: Schema.NullOr(Schema.String),
	paintStop: Schema.Number,
	threads: Schema.Array(PinnedThread),
	activeThread: Schema.NullOr(Schema.String),
	draftPin: Schema.NullOr(Schema.Struct({ x: Schema.Number, y: Schema.Number, shape: Schema.NullOr(Schema.String) })),
	outcomes: Schema.Array(Outcome),
	wires: DesignFile.fields.wires,
	dev: DesignFile.fields.dev,
	clipboard: CanvasClipboard,
	/** the system clipboard doesn't hold the last copy yet: its write is pending or was refused */
	clipboardBehind: Schema.optional(Schema.Boolean),
	prompt: Schema.String,
	/** a note to steer the run going, or to resume a stopped one with */
	steer: Schema.optional(Schema.String),
	runs: Schema.Array(AgentRun),
	/** the last paste from outside (a web page's HTML, an SVG): its top layers, and how many values were mapped to tokens */
	/** images the studio made, newest first */
	studioMade: Schema.optional(Schema.Array(MadeImage)),
	imported: Schema.optional(Schema.NullOr(Schema.Struct({ source: Schema.String, page: Schema.String, layers: Schema.Array(Schema.String), mapped: Schema.optional(Schema.Number) }))),
	/** the words typed in a layer someone else removed meanwhile, until they're put away */
	lost: Schema.optional(Schema.NullOr(Schema.String)),
	/** the last critique, of one page, and what's been done with its findings */
	review: Schema.NullOr(Review),
	/** frames visited while presenting, for Back */
	trail: Schema.Array(Schema.String),
	versions: DesignFile.fields.versions,
	viewing: Schema.NullOr(Schema.String),
	/** comparing the version on view with the page now: which side the canvas shows */
	compare: Schema.optional(Schema.NullOr(Schema.Literals(["before", "after"]))),
	openRuns: Schema.Array(Schema.String),
	naming: Schema.NullOr(Schema.String),
	/** the page being renamed in the pages list, and the name typed so far */
	renamingPage: Schema.NullOr(Schema.Struct({ id: Schema.String, name: Schema.String })),
	codeFormat: Schema.Literals(["css", "jsx"]),
	showLayers: Schema.Boolean,
	presenting: Schema.NullOr(Schema.String),
	shown: Schema.Record(Schema.String, Schema.String),
	save: Schema.Literals(["saved", "saving", "failed"]),
	saveSeq: Schema.Number,
	edit: Schema.Number,
	reveal: Schema.NullOr(Schema.String),
	/** a layer picked from the layers panel, brought into view without a jump */
	show: Schema.optional(Schema.NullOr(Schema.String)),
	layout: Layout,
	tick: Schema.Number,
	/** collaborators' cursor steps */
	moved: Schema.Number,
	nonce: Schema.String,
	/** how many times its size a PNG export is, and what the last export said */
	exportScale: Schema.Literals([1, 2, 3]),
	exportFormat: Schema.Literals(exportFormats),
	/** what Export as code writes: an HTML page, or a React component */
	codeTarget: Schema.Literals(codeTargets),
	exported: Schema.NullOr(Schema.String),
	/** the canvas's right-click menu */
	canvasMenu: ContextMenuState,
	/** who the file is shared with, as changed here, and whether the share dialog is open */
	sharing: FileSharing,
	sharingOpen: Schema.Boolean,
	/** the file's design tokens, as edited here */
	tokens: FileTokens,
	/** the tokens JSON being pasted in to import, while the import box is open */
	importing: Schema.NullOr(Schema.String),
	tokenNote: Schema.NullOr(Schema.String),
})
type FilePageModel = typeof FilePageModel.Type

const Field = Schema.Literals(["x", "y", "w", "h", "rotation", "radius", "opacity", "gap", "strokeWidth"])
const List = Schema.Literals(["fills", "strokes"])
const Side = Schema.Literals(["top", "right", "bottom", "left"])
const TypeFieldS = Schema.Literals(["size", "weight", "lineHeight", "letterSpacing"])

export const FilePageMessage = UiSchema.TaggedEnum({
	RequestedCanvas: { event: CanvasViewportEvents },
	RequestedLayers: { event: Schema.Union([Schema.TaggedStruct("RequestedSelect", { ids: Schema.Array(Schema.String) }), Schema.TaggedStruct("RequestedChange", { changes: Schema.Array(Schema.Any) })]) },
	ChangedPage: { page: Schema.String },
	ChangedNode: { node: Schema.String },
	PickedTool: { tool: CanvasTool },
	PickedMode: { mode: CanvasMode },
	PickedTokenMode: { mode: TokenMode },
	PickedExportScale: { scale: Schema.Literals([1, 2, 3]) },
	PickedExportFormat: { format: Schema.Literals(exportFormats) },
	PickedCodeTarget: { target: Schema.Literals(codeTargets) },
	/** Download (or Copy) the selection, or the page, as code */
	ClickedExportCode: { copy: Schema.Boolean },
	ClickedExport: {},
	ClickedCopyImage: {},
	FinishedExport: { note: Schema.String },
	PickedLeftTab: { tab: Schema.Literals(["layers", "assets", "agent"]) },
	PickedRightTab: { tab: Schema.Literals(["design", "comments", "history"]) },
	ClickedUndo: {},
	ClickedRedo: {},
	ToggledLayers: {},
	ClickedAsset: { id: Schema.String },
	ClickedInsertInstance: { id: Schema.String },
	ClickedAddPage: {},
	ReorderedPage: { from: Schema.Number, to: Schema.Number },
	StartedPageRename: { id: Schema.String },
	TypedPageName: { name: Schema.String },
	FinishedPageRename: {},
	CancelledPageRename: {},
	ClickedCreateComponent: {},
	ChangedCanvasMenu: { menu: ContextMenuState },
	// agent
	UpdatedPrompt: { prompt: Schema.String },
	/** a person pressed Enter in the prompt bar, or an agent asked for a design */
	SubmittedPrompt: { prompt: Schema.String },
	ClickedStopAgent: {},
	ClickedKeepAgent: {},
	ClickedDiscardAgent: {},
	/** the import note's Map to tokens: bind the pasted layers' values to the file's tokens */
	ClickedMapTokens: {},
	/** the image studio's Add to page and Use on layer */
	AddedImage: { image: MadeImage },
	MadeImages: { images: Schema.Array(MadeImage) },
	UsedImage: { image: MadeImage },
	DismissedImport: {},
	DismissedLost: {},
	/** Keep or Revert on a batch in the Agent tab */
	KeptBatch: { run: Schema.String },
	RevertedBatch: { run: Schema.String },
	UpdatedSteer: { note: Schema.String },
	/** Resume a stopped run, or steer the one going: it stops and picks up again with the note */
	ResumedAgent: { run: Schema.String },
	/** Keep this one, on a variation: the run's other frames are reverted */
	KeptVariation: { run: Schema.String, id: Schema.String },
	/** fit a run's variations in view, side by side */
	ComparedVariations: { run: Schema.String },
	ClickedPlanStep: { id: Schema.String },
	ReceivedAgentStep: { run: Schema.String, step: AgentStep },
	CompletedGenerateDesign: { run: Schema.String },
	ClickedCritique: {},
	/** Fix (or Dismiss) on a finding */
	DecidedFinding: { id: Schema.String, fix: Schema.Boolean },
	/** Add token (or Dismiss) on a token suggestion */
	DecidedTokenSuggestion: { id: Schema.String, accept: Schema.Boolean },
	/** Make component (or Dismiss) on a component suggestion */
	DecidedComponentSuggestion: { id: Schema.String, accept: Schema.Boolean },
	ClickedShowFinding: { id: Schema.String },
	// inspector
	EditedNumber: { field: Field, value: Schema.Number, live: Schema.Boolean },
	ShiftedNumber: { field: Field, by: Schema.Number, live: Schema.Boolean },
	PickedAlign: { edge: Schema.Literals(["left", "hcenter", "right", "top", "vcenter", "bottom"]) },
	PickedDistribute: { axis: Schema.Literals(["x", "y"]) },
	PickedSizing: { axis: Schema.Literals(["w", "h"]), value: Schema.Literals(["fixed", "hug", "fill"]) },
	PickedConstraint: { axis: Schema.Literals(["x", "y"]), value: Constraint },
	ToggledClip: { clip: Schema.Boolean },
	PickedPreset: { preset: Schema.String },
	ToggledAutoLayout: { on: Schema.Boolean },
	PickedDirection: { direction: Schema.Literals(["row", "column"]) },
	PickedLayoutAlign: { x: Schema.Literals(["start", "center", "end"]), y: Schema.Literals(["start", "center", "end"]) },
	EditedPadding: { side: Side, value: Schema.Number, live: Schema.Boolean },
	ShiftedPadding: { side: Side, by: Schema.Number, live: Schema.Boolean },
	AddedPaint: { list: List },
	RemovedPaint: { list: List, id: Schema.String },
	ToggledPaint: { list: List, id: Schema.String, visible: Schema.Boolean },
	OpenedPaint: { key: Schema.NullOr(Schema.String) },
	ColoredPaint: { list: List, id: Schema.String, color: Schema.String, live: Schema.Boolean },
	TokenedPaint: { list: List, id: Schema.String, token: Schema.String, color: Schema.String },
	FadedPaint: { list: List, id: Schema.String, opacity: Schema.Number, live: Schema.Boolean },
	ReplacedPaint: { list: List, id: Schema.String, paint: Paint, live: Schema.Boolean },
	PickedStop: { index: Schema.Number },
	AddedEffect: {},
	RemovedEffect: { id: Schema.String },
	ToggledEffect: { id: Schema.String, visible: Schema.Boolean },
	PickedEffectKind: { id: Schema.String, kind: Schema.Literals(["drop-shadow", "inner-shadow", "blur"]) },
	EditedEffect: { id: Schema.String, field: Schema.Literals(["x", "y", "blur", "spread"]), value: Schema.Number, live: Schema.Boolean },
	AddedGrid: {},
	RemovedGrid: { id: Schema.String },
	ToggledGrid: { id: Schema.String, visible: Schema.Boolean },
	PickedGridPattern: { id: Schema.String, pattern: GridPattern },
	EditedGrid: { id: Schema.String, field: Schema.Literals(["count", "gutter", "margin", "size"]), value: Schema.Number, live: Schema.Boolean },
	PickedFamily: { family: Schema.String },
	EditedType: { field: TypeFieldS, value: Schema.Number, live: Schema.Boolean },
	ShiftedType: { field: TypeFieldS, by: Schema.Number, live: Schema.Boolean },
	PickedTextAlign: { align: Schema.Literals(["left", "center", "right"]) },
	PickedVariant: { prop: Schema.String, value: Schema.String },
	ClickedDetach: {},
	ClickedResetInstance: {},
	ClickedResetField: { field: OverrideField },
	ClickedMainComponent: {},
	// prototype
	PickedLinkTarget: { from: Schema.String, to: Schema.String },
	PickedTrigger: { from: Schema.String, trigger: Trigger },
	EditedDelay: { from: Schema.String, delay: Schema.Number },
	PickedAnimation: { from: Schema.String, animation: Animation },
	ClickedPlayerBack: {},
	ClickedRestartPrototype: {},
	ElapsedPrototypeDelay: { from: Schema.String, to: Schema.String },
	// inspect
	PickedDevStatus: { frame: Schema.String, status: Schema.NullOr(DevStatus) },
	ClickedRemoveLink: { id: Schema.String },
	ClickedPresent: {},
	RequestedPlayer: { event: CanvasViewportEvents },
	ClickedClosePlayer: {},
	// inspect
	PickedCodeFormat: { format: Schema.Literals(["css", "jsx"]) },
	// comments
	RequestedComments: { event: CommentsEvents },
	ClickedCloseThread: {},
	// versions
	PickedVersion: { id: Schema.String },
	ToggledVersionRun: { first: Schema.String },
	ClickedRestore: { id: Schema.String },
	ClickedBackToCurrent: {},
	/** compare the version on view with now, show a side, or stop comparing (null) */
	PickedCompare: { side: Schema.NullOr(Schema.Literals(["before", "after"])) },
	ClickedChange: { id: Schema.String, mark: Schema.Literals(["added", "changed", "removed"]) },
	ClickedNameVersion: { id: Schema.NullOr(Schema.String) },
	UpdatedVersionName: { name: Schema.String },
	SubmittedVersionName: {},
	CancelledVersionName: {},
	SucceededSaveVersion: { saved: Schema.Boolean },
	PickedFileMenu: { value: Schema.String },
	PickedPage: { page: Schema.String },
	// saving and presence
	SucceededSave: { seq: Schema.Number },
	/** a picture dropped or pasted is stored: `src` replaces its local `preview` */
	StoredImage: { preview: Schema.String, src: Schema.String },
	FailedSave: { seq: Schema.Number },
	MeasuredWidth: { width: Schema.Number },
	ToggledShare: { open: Schema.Boolean },
	RequestedShare: { change: ShareChange },
	SavedSharing: {},
	RequestedTokens: { change: TokenChange },
	SavedTokens: {},
	ToggledImport: { open: Schema.Boolean },
	EditedImport: { text: Schema.String },
	PressedImport: {},
	PressedCopyTokens: {},
	CopiedTokens: { ok: Schema.Boolean },
	/** copy tokens from another of the team's files */
	PickedTokenSource: { file: Schema.String },
	LoadedTokens: { name: Schema.String, tokens: Schema.NullOr(FileTokens) },
	/** the system clipboard took the copied layers, or something copied elsewhere replaced them */
	CaughtUpClipboard: {},
	PickedBinding: { field: BindField, token: Schema.NullOr(Schema.String) },
	Ticked: {},
	MovedPresence: {},
})
export type FilePageMessage = typeof FilePageMessage.Type

export class SavePages extends Command.Service<SavePages>()("design-tool/SavePages", {
	args: { id: Schema.String, pages: Schema.Array(DesignPage), wires: DesignFile.fields.wires, dev: DesignFile.fields.dev, at: Schema.String, seq: Schema.Number },
	success: FilePageMessage,
	mode: "switch",
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ id, pages, wires, dev, at, seq }) =>
		// a burst of edits saves once, after it settles
		Effect.andThen(Effect.sleep("700 millis"), design.savePages(id, pages, wires, dev, at)).pipe(Effect.match({
			onSuccess: () => FilePageMessage.SucceededSave({ seq }),
			onFailure: () => FilePageMessage.FailedSave({ seq }),
		}))))
}

/** Stores a picture dropped or pasted on the canvas; until it answers, the layer shows the local preview. */
export class StoreImage extends Command.Service<StoreImage>()("design-tool/StoreImage", {
	args: { preview: Schema.String, name: Schema.String },
	success: FilePageMessage,
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ preview, name }) =>
		// not stored: the preview stays, for as long as the page is open
		design.storeImage(preview, name).pipe(Effect.orElseSucceed(() => preview), Effect.map((src) => FilePageMessage.StoredImage({ preview, src })))))
}

export class SaveVersion extends Command.Service<SaveVersion>()("design-tool/SaveVersion", {
	args: { id: Schema.String, name: Schema.String, pages: Schema.Array(DesignPage), at: Schema.String },
	success: FilePageMessage,
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ id, name, pages, at }) =>
		design.saveVersion(id, name, pages, at).pipe(Effect.match({
			onSuccess: () => FilePageMessage.SucceededSaveVersion({ saved: true }),
			onFailure: () => FilePageMessage.SucceededSaveVersion({ saved: false }),
		}))))
}

/** Saves the file's design tokens. */
export class SaveTokens extends Command.Service<SaveTokens>()("design-tool/SaveTokens", {
	args: { id: Schema.String, tokens: FileTokens },
	success: FilePageMessage,
	mode: "switch",
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ id, tokens }) =>
		design.saveTokens(id, tokens).pipe(Effect.match({ onSuccess: () => FilePageMessage.SavedTokens(), onFailure: () => FilePageMessage.SavedTokens() }))))
}

/** Another file's tokens and themes, to copy into this one. */
export class LoadTokens extends Command.Service<LoadTokens>()("design-tool/LoadTokens", {
	args: { id: Schema.String },
	success: FilePageMessage,
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ id }) =>
		design.file(id).pipe(Effect.match({
			onSuccess: (f) => FilePageMessage.LoadedTokens({ name: f.name, tokens: { colors: f.colors, numbers: f.numbers, text: f.text, ...(f.themes === undefined ? {} : { themes: f.themes }) } }),
			onFailure: () => FilePageMessage.LoadedTokens({ name: "", tokens: null }),
		}))))
}

/** Puts copied layers on the system clipboard, as HTML with their picture and as JSON. A refusal leaves the canvas's own copy. */
const CopyLayers = Command.make("design-tool/CopyLayers", { args: { html: Schema.String, json: Schema.String } }, (args) =>
	copyLayers(args).pipe(Effect.match({ onSuccess: () => FilePageMessage.CaughtUpClipboard(), onFailure: () => Component.noop })))

const systemCopy = (m: FilePageModel, clipboard: CanvasClipboard, ids: ReadonlyArray<string>) => {
	const svg = sceneToSvg(resolveTokens(m.canvas.shapes, m.tokens.colors, m.tokenMode, m.tokens), { sketch: false, look: "design", background: null, padding: 0 }, ids)
	return CopyLayers.make({ html: layersHtml(clipboard.shapes, svg?.svg ?? null), json: layersJson(clipboard.shapes) })
}

/** Puts the tokens on the clipboard as a design tokens JSON document. */
const CopyTokens = Command.make("design-tool/CopyTokens", { args: { json: Schema.String } }, ({ json }) =>
	Effect.tryPromise(() => navigator.clipboard.writeText(json)).pipe(Effect.match({ onSuccess: () => FilePageMessage.CopiedTokens({ ok: true }), onFailure: () => FilePageMessage.CopiedTokens({ ok: false }) })))

/** Saves who the file is shared with. */
export class SaveSharing extends Command.Service<SaveSharing>()("design-tool/SaveSharing", {
	args: { id: Schema.String, sharing: FileSharing },
	success: FilePageMessage,
	mode: "switch",
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ id, sharing }) =>
		design.saveSharing(id, sharing).pipe(Effect.match({
			onSuccess: () => FilePageMessage.SavedSharing(),
			onFailure: () => FilePageMessage.SavedSharing(),
		}))))
}

/** A layer's or page's name as a file: "Home — dark" at 2x is "home-dark@2x.png". */
const exportName = (name: string, format: ExportFormat, scale: number) =>
	`${name.trim().toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") || "export"}${scale === 1 || format === "svg" || format === "pdf" ? "" : `@${scale}x`}.${extensionOf(format)}`

/** Saves an export as a file. */
const ExportFile = Command.make("design-tool/ExportFile", {
	args: { svg: Schema.String, w: Schema.Number, h: Schema.Number, scale: Schema.Number, format: Schema.Literals(exportFormats), file: Schema.String },
	mode: "switch",
}, (args) => downloadExport(args).pipe(Effect.match({
	// the PDF's standard faces have no glyphs past Latin-1: say what was left out
	onSuccess: ({ missing }) => FilePageMessage.FinishedExport({ note: missing === 0 ? `Exported ${args.file}` : `Exported ${args.file}. ${formatCount(missing, "character")} had no glyph in the PDF's font.` }),
	onFailure: () => FilePageMessage.FinishedExport({ note: `Couldn't export ${args.file}.` }),
})))

const formatNames: Record<ExportFormat, string> = { png: "PNG", jpeg: "JPG", webp: "WebP", svg: "SVG", pdf: "PDF" }
const codeNames: Record<CodeTarget, string> = { effect: "Effect UI", html: "HTML", react: "React", webcomponent: "Web component" }

/** Saves code as a file. */
const ExportCode = Command.make("design-tool/ExportCode", {
	args: { text: Schema.String, file: Schema.String, type: Schema.String },
	mode: "switch",
}, (args) => downloadText(args.text, args.file, args.type).pipe(Effect.as(FilePageMessage.FinishedExport({ note: `Exported ${args.file}` }))))

/** Copies code to the clipboard. */
const CopyCode = Command.make("design-tool/CopyCode", {
	args: { text: Schema.String, what: Schema.String },
	mode: "switch",
}, (args) => browserClipboard.write(args.text).pipe(Effect.match({
	onSuccess: () => FilePageMessage.FinishedExport({ note: `Copied ${args.what}` }),
	onFailure: () => FilePageMessage.FinishedExport({ note: "Couldn't copy. Export the file instead." }),
})))

/** Copies an export to the clipboard as a PNG. */
const CopyImage = Command.make("design-tool/CopyImage", {
	args: { svg: Schema.String, w: Schema.Number, h: Schema.Number, scale: Schema.Number, name: Schema.String },
	mode: "switch",
}, (args) => copyExport(args).pipe(Effect.match({
	onSuccess: () => FilePageMessage.FinishedExport({ note: `Copied ${args.name} as PNG` }),
	onFailure: () => FilePageMessage.FinishedExport({ note: "Couldn't copy. Export the file instead." }),
})))

/** Streams the agent's steps onto the canvas as it works. Stop interrupts it; what it drew stays. */
export class GenerateDesign extends Command.Service<GenerateDesign>()("design-tool/GenerateDesign", {
	args: { run: Schema.String, request: AgentRequest },
	success: FilePageMessage,
	stream: true,
	// a steer cuts the run going and starts the new one once it has stopped
	mode: "switch",
}) {
	static readonly layer = this.toLayer(DesignAgent.useSync((agent) => ({ run, request }) =>
		agent.generate(request).pipe(
			Stream.map((step) => FilePageMessage.ReceivedAgentStep({ run, step })),
			Stream.concat(Stream.succeed(FilePageMessage.CompletedGenerateDesign({ run }))),
		)))
}

/** A page's name field takes focus with its text selected, so typing replaces it. */
const SelectOnMount = Mount.make("FilePage.SelectOnMount", { args: {} }, (node: HTMLInputElement) =>
	Effect.sync(() => {
		node.focus({ preventScroll: true })
		node.select()
	}).pipe(Effect.as(Component.noop)))

const grip = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "10", height: "14", viewBox: "0 0 10 14", fill: "currentColor", "aria-hidden": "true" }).children(
		...[3, 7, 11].flatMap((y) => [h.circle.key(`a${y}`).attrs({ cx: "3", cy: String(y), r: "1.1" }), h.circle.key(`b${y}`).attrs({ cx: "7", cy: String(y), r: "1.1" })]),
	)

/**
 * The file's pages: each a link, with a grip to drag it (or press it and use the arrow keys) into a
 * new place. Double-click a page, or press F2 on it, to rename it.
 */
const PageList = (h: Html.H<FilePageMessage>, m: FilePageModel, canEdit: boolean, file: string) =>
	KitSortableList(h, {
		key: "page-order",
		props: { items: m.pages.map((pg) => pg.id), disabled: !canEdit },
		onEmit: ({ from, to }) => FilePageMessage.ReorderedPage({ from, to }),
		view: (sortable) => {
			const said = sortable.announcement === undefined
				? ""
				: `${m.pages.find((pg) => pg.id === sortable.announcement!.id)?.name ?? ""}, ${sortable.announcement.position} of ${sortable.announcement.count}`
			return h.div.children(
				sortable.list(h.ol.attrs(sx(styles.pageList))).children(
					...m.pages.map((pg) => {
						const renaming = m.renamingPage?.id === pg.id ? m.renamingPage : null
						return sortable.item({ element: h.li.attrs(sx(styles.pageRow, stylex.defaultMarker())), id: pg.id }).children(
							canEdit
								? sortable.handle({ element: h.button.attrs({ type: "button", "aria-label": `Move ${pg.name}`, ...sx(styles.pageGrip) }), id: pg.id }).children(grip(h))
								: h.span,
							renaming !== null
								? h.input.key("name").attrs({ type: "text", "aria-label": "Page name", ...sx(styles.pageName) }).value(renaming.name)
									.onMount(SelectOnMount({}))
									.on("input", ({ value }) => FilePageMessage.TypedPageName({ name: value }))
									.on("keydown", ({ key }) => (key === "Enter" ? FilePageMessage.FinishedPageRename() : key === "Escape" ? FilePageMessage.CancelledPageRename() : undefined), { preventDefault: true })
									.on("blur", FilePageMessage.FinishedPageRename())
								: h.a.key("link").attrs({ href: pageHref(file, pg.id), "aria-current": pg.id === m.page ? "page" : undefined, ...(canEdit && { title: "Double-click to rename" }), ...sx(styles.pageLink, pg.id === m.page && styles.pageOn) })
									.on("dblclick", () => (canEdit ? FilePageMessage.StartedPageRename({ id: pg.id }) : undefined), { preventDefault: true })
									.on("keydown", ({ key }) => (canEdit && key === "F2" ? FilePageMessage.StartedPageRename({ id: pg.id }) : undefined), { preventDefault: true })
									.children(pg.name),
						)
					}),
				),
				sortable.status(h.div.attrs(sx(visuallyHidden))).children(said),
			)
		},
	})

/** A new comment's box takes focus as it opens, so people type at once. */
const FocusComposer = Mount.makeStream("FilePage.FocusComposer", { args: { open: Schema.String } }, (node: HTMLElement, _args, changes) =>
	changes.pipe(
		Stream.tap(({ open }) => Effect.sync(() => {
			if (open === "") return
			requestAnimationFrame(() => node.querySelector<HTMLTextAreaElement>("textarea")?.focus())
		})),
		Stream.drain,
	))

const MeasureWidth = Mount.makeStream("FilePage.MeasureWidth", {}, (node: HTMLElement) =>
	Stream.callback<FilePageMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const observer = new ResizeObserver(() => Queue.offerUnsafe(queue, FilePageMessage.MeasuredWidth({ width: node.clientWidth })))
				observer.observe(node)
				return observer
			}),
			(observer) => Effect.sync(() => observer.disconnect()),
		),
	).pipe(Stream.changes))

const layoutOf = (width: number): Layout => (width < 700 ? "phone" : width < 1100 ? "tablet" : "desktop")

// --- scene edits ----------------------------------------------------------------------------------

/** The message a canvas menu item sends: the same one its shortcut sends. */
const canvasMenuMessage = (m: FilePageModel, value: string) => {
	const pick = canvasMenuPick(value)
	const ids = m.canvas.selection
	const canvas = (event: typeof CanvasViewportEvents.Type) => FilePageMessage.RequestedCanvas({ event })
	switch (pick?._tag) {
		case undefined: return undefined
		case "Copy": return canvas(CanvasViewportEvents.RequestedCopy({ ids }))
		case "Cut": return canvas(CanvasViewportEvents.RequestedCut({ ids }))
		case "Paste": return canvas(CanvasViewportEvents.RequestedPaste({}))
		case "SelectAll": return canvas(CanvasViewportEvents.RequestedSelect({ ids: m.canvas.shapes.filter((s) => (s.parent ?? null) === null).map((s) => s.id) }))
		case "Component": return FilePageMessage.ClickedCreateComponent()
		case "Command": return canvas(CanvasViewportEvents.RequestedCommand({ command: pick.command }))
	}
}

const selected = (m: FilePageModel) => {
	const index = indexScene(m.canvas.shapes)
	return m.canvas.selection.flatMap((id) => {
		const s = index.byId.get(id)
		return s === undefined ? [] : [s]
	})
}

const patchSelected = (m: FilePageModel, f: (s: Shape) => ShapePatch | null): ReadonlyArray<CanvasChange> => {
	const patches = selected(m).flatMap((s) => {
		const p = f(s)
		return p === null ? [] : [{ id: s.id, patch: p }]
	})
	return patches.length === 0 ? [] : [patch(patches)]
}

const allShapes = (m: FilePageModel) => m.pages.flatMap((p) => (p.id === m.page ? m.canvas.shapes : p.shapes))

const withPages = (m: FilePageModel): ReadonlyArray<DesignPage> => m.pages.map((p) => (p.id === m.page ? { ...p, shapes: m.canvas.shapes } : p))

/**
 * Which theme the canvas shows: a segmented control for a few, a menu past three. With `canEdit`,
 * "+" adds a theme that starts from the one on show.
 */
const themeSwitch = (h: Html.H<FilePageMessage>, key: string, tokens: FileTokens, theme: TokenMode, canEdit: boolean) => {
	const themes = themesOf(tokens)
	const pick = (id: string) => FilePageMessage.PickedTokenMode({ mode: id })
	const add = canEdit && IconButton(h, { label: "New theme from this one", icon: "plus", onPress: FilePageMessage.RequestedTokens({ change: { _tag: "AddedTheme", name: `Theme ${themes.length + 1}`, from: theme } }) })
	return h.div.key(key).attrs(sx(styles.themeRow)).children(
		themes.length <= 3
			? SegmentedControl(h, { key: `${key}-control`, label: "Theme", size: "sm", fullWidth: true, value: theme, options: themes.map((t) => ({ value: t.id, label: t.name })), onChange: pick })
			: h.select.attrs({ "aria-label": "Theme", ...sx(styles.select, styles.themeSelect) }).value(theme).on("change", ({ value }) => pick(value)).children(themes.map((t) => h.option.key(t.id).attrs({ value: t.id }).children(t.name))),
		add,
	)
}

/**
 * The file's design tokens, to edit: colors (a value per theme), numbers and text styles. Each name
 * renames in place, carrying the layers that use it; the minus removes a token, leaving those
 * layers its last value. Tokens come in from a pasted design tokens JSON document and go out the same way.
 */
const tokenEditor = (h: Html.H<FilePageMessage>, tokens: FileTokens, mode: TokenMode, canEdit: boolean, importing: string | null, note: string | null, others: ReadonlyArray<{ readonly id: string; readonly name: string }>) => {
	const theme = themesOf(tokens).find((t) => t.id === mode) ?? themesOf(tokens)[0]!
	const added = theme.id !== "light" && theme.id !== "dark"
	const ask = (change: TokenChange) => FilePageMessage.RequestedTokens({ change })
	const nameField = (kind: TokenKind, name: string) =>
		h.input.attrs({ type: "text", "aria-label": `Name of ${name}`, spellcheck: "false", ...sx(styles.tokenName) }).disabled(!canEdit).value(name)
			.on("change", ({ value }) => ask({ _tag: "RenamedToken", kind, from: name, to: value }))
	const numberField = (label: string, value: number, step: number, to: (n: number) => FilePageMessage) =>
		h.input.attrs({ type: "number", "aria-label": label, step: String(step), min: "0", ...sx(styles.tokenNumber) }).disabled(!canEdit).value(String(value))
			.on("change", ({ value: v }) => (Number.isFinite(parseFloat(v)) ? to(parseFloat(v)) : undefined))
	const remove = (kind: TokenKind, name: string) => canEdit && IconButton(h, { label: `Remove ${name}`, icon: "minus", onPress: ask({ _tag: "RemovedToken", kind, name }) })
	const heading = (title: string, kind: TokenKind) => h.div.attrs(sx(styles.tokenHead)).children(
		h.p.attrs(sx(styles.sectionLabel)).children(title),
		canEdit && IconButton(h, { label: `Add ${title.toLowerCase()} token`, icon: "plus", onPress: ask({ _tag: "AddedToken", kind }) }),
	)
	return h.div.attrs(sx(styles.tokens)).children(
		heading("Color", "color"),
		themeSwitch(h, "token-theme", tokens, theme.id, canEdit),
		added && canEdit && h.div.key("theme-name").attrs(sx(styles.token)).children(
			h.input.attrs({ type: "text", "aria-label": "Theme name", spellcheck: "false", ...sx(styles.tokenName) }).value(theme.name)
				.on("change", ({ value }) => ask({ _tag: "RenamedTheme", id: theme.id, name: value })),
			IconButton(h, { label: `Remove ${theme.name} theme`, icon: "minus", onPress: ask({ _tag: "RemovedTheme", id: theme.id }) }),
		),
		tokens.colors.map((t) => h.div.key(t.name).attrs(sx(styles.token)).children(
			h.input.attrs({ type: "color", "aria-label": `${t.name}, ${theme.name}`, ...sx(styles.swatchInput) }).disabled(!canEdit).value(colorIn(t, theme.id).slice(0, 7).toLowerCase())
				.on("change", ({ value }) => ask({ _tag: "EditedColor", name: t.name, mode, value: value.toUpperCase() })),
			nameField("color", t.name),
			remove("color", t.name),
		)),
		heading("Numbers", "number"),
		tokens.numbers.map((t) => h.div.key(t.name).attrs(sx(styles.token)).children(
			numberField(`${t.name} value`, t.value, 1, (value) => ask({ _tag: "EditedNumber", name: t.name, value })),
			nameField("number", t.name),
			remove("number", t.name),
		)),
		heading("Text styles", "text"),
		tokens.text.map((t) => h.div.key(t.name).attrs(sx(styles.textToken)).children(
			h.div.attrs(sx(styles.token)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.textSample) }).children("Ag"), nameField("text", t.name), remove("text", t.name)),
			h.div.attrs(sx(styles.textFields)).children(
				numberField(`${t.name} size`, t.size, 1, (value) => ask({ _tag: "EditedText", name: t.name, field: "size", value })),
				numberField(`${t.name} weight`, t.weight, 100, (value) => ask({ _tag: "EditedText", name: t.name, field: "weight", value })),
				numberField(`${t.name} line height`, t.lineHeight, 0.05, (value) => ask({ _tag: "EditedText", name: t.name, field: "lineHeight", value })),
			),
		)),
		h.div.attrs(sx(styles.tokenActions)).children(
			canEdit && Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.ToggledImport({ open: importing === null })).children(importing === null ? "Import JSON" : "Cancel"),
			Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.PressedCopyTokens()).children("Copy JSON"),
		),
		canEdit && others.length > 0 && h.select.attrs({ "aria-label": "Copy tokens from another file", ...sx(styles.select, styles.tokenSource) }).value("")
			.on("change", ({ value }) => (value === "" ? undefined : FilePageMessage.PickedTokenSource({ file: value })))
			.children(h.option.attrs({ value: "" }).children("Copy tokens from…"), others.map((f) => h.option.key(f.id).attrs({ value: f.id }).children(f.name))),
		importing !== null && h.div.attrs(sx(styles.importBox)).children(
			h.textarea.attrs({ "aria-label": "Tokens JSON", rows: "5", placeholder: '{ "color": { "accent": { "$type": "color", "$value": "#3366FF" } } }', spellcheck: "false", ...sx(styles.importText) })
				.value(importing).on("input", ({ value }) => FilePageMessage.EditedImport({ text: value })),
			Button(h, { size: "sm", tone: "primary" }).disabled(importing.trim() === "").on("click", FilePageMessage.PressedImport()).children("Import"),
		),
		h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.tokenNote) }).children(note),
	)
}



/** The agent's color on the canvas: its cursor and the frames it's drawing. */
const AGENT = { id: "agent", name: "Design agent", color: "#5B5BD6" }

const suggestions = ["A settings screen", "Onboarding for the habit app", "A paywall with yearly and monthly plans", "A stats screen for this week"]

/** "Worked for 5s": presence ticks are 400ms apart. */
const workedFor = (run: AgentRun, tick: number, locale: string) => {
	const seconds = Math.max(1, Math.round(((run.ended ?? tick) - run.started) * 0.4))
	return `${formatNumber(seconds, locale)}s`
}

/**
 * Wraps loose layers in an auto-layout frame: a row when they sit side by side, a column when they're
 * stacked, keeping their order on the page and the average gap between them.
 */
const stackOf = (scene: ReadonlyArray<Shape>, ids: ReadonlyArray<string>, newId: (n: number) => string) => {
	const index = indexScene(scene)
	const items = ids.flatMap((id) => (index.byId.has(id) ? [index.byId.get(id)!] : []))
	const bounds = selectionBounds(index, ids)
	if (items.length === 0 || bounds === null) return []
	const spanX = Math.max(...items.map((s) => s.x + s.w)) - Math.min(...items.map((s) => s.x)) - Math.max(...items.map((s) => s.w))
	const spanY = Math.max(...items.map((s) => s.y + s.h)) - Math.min(...items.map((s) => s.y)) - Math.max(...items.map((s) => s.h))
	const row = spanX > spanY
	const sorted = [...items].sort((a, b) => (row ? a.x - b.x : a.y - b.y))
	const gaps = sorted.slice(1).map((s, i) => (row ? s.x - (sorted[i]!.x + sorted[i]!.w) : s.y - (sorted[i]!.y + sorted[i]!.h)))
	const gap = gaps.length === 0 ? 0 : Math.max(0, Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length))
	const framed = runCommand(scene, ids, "frame", newId)
	const id = framed.selection[0]!
	return [
		{ changes: framed.changes, selection: framed.selection },
		{
			changes: [
				reparent(sorted.map((s) => s.id), id, null),
				patch([{ id, patch: { name: "Stack", fills: [], clip: false, sizingW: "hug", sizingH: "hug", layout: { direction: row ? "row" : "column", gap, padding: [0, 0, 0, 0], alignX: "start", alignY: "start" } } }]),
			],
			selection: [id],
		},
	] as const
}

const defaultEffect = (id: string) => ({ id, kind: "drop-shadow" as const, x: 0, y: 4, blur: 12, spread: 0, color: "#16181D29" })

// --- presence -------------------------------------------------------------------------------------

/** Where each collaborator's cursor is at a tick: drifting around the thread they're on. */
const peerCursor = (anchor: { readonly x: number; readonly y: number }, tick: number, seed: number) => {
	const t = tick * 0.35 + seed
	return { x: anchor.x + Math.cos(t) * 60 + Math.sin(t * 0.7) * 30, y: anchor.y + Math.sin(t * 1.3) * 40 }
}

// --- the page -------------------------------------------------------------------------------------

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		position: "relative",
		display: "grid",
		gridTemplateRows: `${density.header} minmax(0, 1fr)`,
		height: "100%",
		minHeight: 0,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: family.sans,
		overflow: "hidden",
	},
	top: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minWidth: 0,
		paddingInline: space.md,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	// a long name ends in "…" before the people and Share, on a phone too
	file: { display: "flex", alignItems: "baseline", gap: space.sm, minWidth: "min(5rem, 25%)", flexShrink: 1 },
	home: {
		display: "grid", placeItems: "center", flexShrink: 0, width: density.control, height: density.control, borderRadius: corner.control, color: color.muted,
		position: "relative", "::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	fileName: { minWidth: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// on a phone the name has the row; the banner says it's view only
	fileMeta: { display: { default: "block", "@container (max-width: 639px)": "none" }, minWidth: 0, flexShrink: 9, fontSize: font.meta, color: color.faint, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontVariantNumeric: "tabular-nums" },
	spacer: { flexGrow: 1 },
	// on a phone the people give their room to the file's name; their cursors still show on the canvas
	faces: { display: { default: "flex", "@container (max-width: 639px)": "none" }, alignItems: "center" },
	face: { display: "inline-flex", marginInlineStart: { default: `calc(-1 * ${space.xs})`, ":first-child": 0 }, borderRadius: corner.pill, boxShadow: `0 0 0 2px ${color.panel}` },
	body: { position: "relative", display: "grid", gridTemplateColumns: "240px minmax(0, 1fr) 272px", minHeight: 0 },
	bodyTablet: { gridTemplateColumns: "minmax(0, 1fr) 248px" },
	bodyPhone: { gridTemplateColumns: "minmax(0, 1fr)" },
	left: {
		display: "flex",
		flexDirection: "column",
		minHeight: 0,
		borderInlineEndWidth: stroke.hairline,
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
		backgroundColor: color.panel,
	},
	leftOverlay: { position: "absolute", insetBlock: 0, insetInlineStart: 0, width: 260, zIndex: 3, boxShadow: elevation.menu },
	tabs: { paddingInline: space.md, paddingBlock: space.sm },
	pages: { display: "grid", gap: space.xxs, paddingInline: space.xs, paddingBottom: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	sectionLabel: { margin: 0, paddingInline: space.md, paddingBlock: space.xs, fontSize: font.meta, fontWeight: weight.medium, color: color.faint },
	pageLink: {
		display: "flex",
		alignItems: "center",
		height: { default: density.chip, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderRadius: corner.control,
		color: color.fg,
		fontSize: font.meta,
		textDecoration: "none",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	pageOn: { backgroundColor: color.selected, fontWeight: weight.medium },
	pageList: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	pageRow: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "16px minmax(0, 1fr)",
		alignItems: "center",
		opacity: { default: 1, ":is([data-moving])": 0.6 },
		// where a dragged page would land
		"::before": {
			content: "''",
			position: "absolute",
			insetInline: space.xs,
			height: 2,
			borderRadius: corner.pill,
			backgroundColor: color.focusRing,
			pointerEvents: "none",
			opacity: "var(--drop-shown)",
			insetBlockStart: "var(--drop-start)",
			insetBlockEnd: "var(--drop-end)",
		},
		"--drop-shown": { default: "0", ":is([data-drop-position])": "1" },
		"--drop-start": { default: "auto", ":is([data-drop-position=before])": "-2px" },
		"--drop-end": { default: "auto", ":is([data-drop-position=after])": "-2px" },
	},
	pageGrip: {
		display: "grid",
		placeItems: "center",
		width: 16,
		height: 24,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: "transparent",
		color: color.faint,
		opacity: { default: 0, ":focus-visible": 1, ":is([data-moving])": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, "@media (hover: none)": 1 },
		cursor: "grab",
		touchAction: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	pageName: {
		minWidth: 0,
		height: { default: density.chip, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.meta, "@media (pointer: coarse)": "1rem" },
		outline: `${stroke.focus} solid ${color.focusRing}`,
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	tree: { flexGrow: 1, minHeight: 0, display: "flex", flexDirection: "column" },
	assets: { display: "grid", gap: space.md, padding: space.md, overflowY: "auto", overscrollBehavior: "contain", fontSize: font.meta },
	assetButton: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		width: "100%",
		height: density.chip,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: canvasColor.component,
		fontFamily: "inherit",
		fontSize: font.meta,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	token: { display: "grid", gridTemplateColumns: "44px minmax(0, 1fr) auto", alignItems: "center", gap: space.xs, minHeight: density.control, paddingInline: space.md },
	tokens: { display: "grid", gap: space.xxs, paddingBlockEnd: space.md },
	tokenHead: { display: "flex", alignItems: "center", justifyContent: "space-between", paddingInlineEnd: space.sm, marginBlockStart: space.sm },
	tokenName: { minWidth: 0, height: density.chip, paddingInline: space.xs, borderWidth: stroke.control, borderStyle: "solid", borderColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.line }, ":focus-visible": color.focusRing }, borderRadius: corner.control, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: { default: font.meta, "@media (pointer: coarse)": "1rem" }, outline: { default: "none", ":focus-visible": "2px solid transparent" } },
	tokenNumber: { width: 44, height: density.chip, paddingInline: space.xxs, borderWidth: stroke.control, borderStyle: "solid", borderColor: { default: color.line, ":focus-visible": color.focusRing }, borderRadius: corner.control, backgroundColor: color.panel, color: color.fg, fontFamily: "inherit", fontSize: { default: font.meta, "@media (pointer: coarse)": "1rem" }, fontVariantNumeric: "tabular-nums", outline: { default: "none", ":focus-visible": "2px solid transparent" } },
	swatchInput: { width: 24, height: 20, padding: 0, borderWidth: 0, backgroundColor: "transparent", cursor: "pointer" },
	textToken: { display: "grid", gap: space.xxs },
	textSample: { fontSize: font.sm, fontWeight: weight.semibold, color: color.muted, textAlign: "center" },
	textFields: { display: "flex", gap: space.xs, paddingInlineStart: `calc(${space.md} + 44px + ${space.xs})` },
	tokenActions: { display: "flex", gap: space.xs, paddingInline: space.sm, marginBlockStart: space.sm },
	tokenSource: { marginInline: space.sm, width: "auto" },
	themeRow: { display: "flex", alignItems: "center", gap: space.xs },
	themeSelect: { flexGrow: 1, minWidth: 0 },
	importBox: { display: "grid", gap: space.xs, paddingInline: space.md },
	importText: { minHeight: 96, padding: space.xs, borderWidth: stroke.control, borderStyle: "solid", borderColor: { default: color.line, ":focus-visible": color.focusRing }, borderRadius: corner.control, backgroundColor: color.panel, color: color.fg, fontFamily: family.mono, fontSize: { default: font.meta, "@media (pointer: coarse)": "1rem" }, resize: "vertical", outline: { default: "none", ":focus-visible": "2px solid transparent" } },
	tokenNote: { margin: 0, paddingInline: space.md, fontSize: font.meta, color: color.muted },
	stage: { position: "relative", minWidth: 0, minHeight: 0 },
	canvasArea: { width: "100%", height: "100%" },
	dock: { position: "absolute", insetInline: 0, bottom: space.lg, display: "flex", justifyContent: "center", paddingInline: space.lg, pointerEvents: "none", zIndex: 2 },
	// below the toolbar on a computer, and below the zoom on a phone
	tally: { color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	changes: { display: "grid", gap: space.xs, paddingInline: space.md, paddingBlockEnd: space.md },
	changeList: { display: "grid", margin: 0, padding: 0, listStyle: "none", maxHeight: 280, overflowY: "auto", overscrollBehavior: "contain" },
	change: {
		display: "grid",
		gridTemplateColumns: "8px minmax(0, 1fr) auto",
		alignItems: "center",
		columnGap: space.sm,
		width: "100%",
		minHeight: { default: density.chip, "@media (pointer: coarse)": density.listRow },
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.meta,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	changeDot: { width: 8, height: 8, borderRadius: corner.pill },
	changeName: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	changeText: { color: color.muted, whiteSpace: "nowrap" },
	banner: {
		position: "absolute",
		top: 64,
		insetInline: 0,
		marginInline: "auto",
		width: "fit-content",
		maxWidth: "calc(100% - 32px)",
		display: "flex",
		alignItems: "center",
		gap: space.md,
		paddingBlock: space.xs,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.xs,
		borderRadius: corner.pill,
		backgroundColor: color.overlay,
		color: color.fg,
		fontSize: font.meta,
		fontWeight: weight.medium,
		boxShadow: elevation.menu,
		zIndex: 2,
	},
	right: {
		display: "flex",
		flexDirection: "column",
		minHeight: 0,
		overflowY: "auto",
		overscrollBehavior: "contain",
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		backgroundColor: color.panel,
	},
	rightSheet: {
		position: "absolute",
		insetInline: 0,
		bottom: 0,
		maxHeight: "60%",
		zIndex: 3,
		borderInlineStartWidth: 0,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		borderStartStartRadius: corner.modal,
		borderStartEndRadius: corner.modal,
		boxShadow: elevation.modal,
	},
	rightHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, paddingInline: space.md, paddingBlock: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	empty: { margin: 0, padding: space.lg, color: color.faint, fontSize: font.meta, lineHeight: leading.body },
	group: { display: "grid", gap: space.sm, padding: space.lg, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, fontSize: font.meta },
	groupTitle: { margin: 0, fontSize: font.meta, fontWeight: weight.medium },
	select: {
		width: "100%",
		height: density.chip,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.meta, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	nameInput: { height: density.chip, paddingInline: space.sm, borderWidth: stroke.control, borderStyle: "solid", borderColor: color.focusRing, borderRadius: corner.control, backgroundColor: color.panel, color: color.fg, fontFamily: "inherit", fontSize: { default: font.meta, "@media (pointer: coarse)": "1rem" } },
	player: { position: "absolute", inset: 0, zIndex: 5, display: "grid", gridTemplateRows: `${density.header} minmax(0, 1fr)`, backgroundColor: color.panel },
	playerBar: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, paddingInline: space.lg, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, fontSize: font.sm, fontWeight: weight.medium },
	hint: { color: color.faint, fontSize: font.meta },
	panelHint: { margin: 0, paddingInline: space.md, paddingBottom: space.xs, color: color.faint, fontSize: font.meta, lineHeight: leading.body },
	sectionHead: { display: "flex", alignItems: "center", justifyContent: "space-between", paddingInlineEnd: space.xs },
	iconButton: {
		display: "grid",
		placeItems: "center",
		width: { default: density.chip, "@media (pointer: coarse)": density.control },
		height: { default: density.chip, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.base,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	devRow: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minHeight: { default: density.navRow, "@media (pointer: coarse)": density.row },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.meta,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	devName: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	devHead: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	actionsRow: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs },
	fieldRow: { display: "grid", gridTemplateColumns: "88px minmax(0, 1fr)", alignItems: "center", gap: space.sm },
	number: { fontVariantNumeric: "tabular-nums" },
	assetRow: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0 },
	dockTop: { bottom: "auto", top: space.md },
	playerTitle: { fontSize: font.sm, fontWeight: weight.semibold },
	playerStage: { position: "relative", minHeight: 0, display: "grid" },
})

const FilePageAgent = Agent.contract({
	component: "FilePage",
	message: FilePageMessage,
	id: () => "design-file",
	label: (m: FilePageModel) => `Design file, ${m.pages.find((p) => p.id === m.page)?.name ?? ""}`,
	snapshot: {
		schema: Schema.Struct({
			pages: Schema.Array(Schema.String), page: Schema.String, mode: Schema.String, threads: Schema.Number, versions: Schema.Array(Schema.String),
			agent: Schema.NullOr(Schema.String), dev: Schema.Array(Schema.String),
		}),
		from: (m: FilePageModel) => ({
			pages: m.pages.map((p) => `${p.id}: ${p.name}`),
			page: m.page,
			mode: m.mode,
			threads: m.threads.filter((t) => t.resolved !== true).length,
			versions: m.versions.slice(0, 6).map((v) => `${v.id}: ${v.name ?? "Autosave"}`),
			agent: (() => { const r = m.runs[m.runs.length - 1]; return r === undefined ? null : `${r.status}: ${r.prompt}${r.frames.length > 0 ? ` (${r.frames.map((f) => f.name).join(", ")})` : ""}` })(),
			dev: Object.entries(m.dev).map(([id, status]) => `${id}: ${status}`),
		}),
	},
	actions: {
		PickedMode: { description: "Switch the editor's mode: design, prototype or inspect" },
		PickedTokenMode: { description: "Show the file's tokens in a theme, by its id: light, dark, or one the file added" },
		ClickedPresent: { description: "Play the prototype from the selected frame, or the first linked one" },
		PickedRightTab: { description: "Show the right panel's design, comments or history tab" },
		SubmittedPrompt: { description: "Ask the design agent for a screen; it draws three themed variants beside the page's frames" },
		ClickedStopAgent: { description: "Stop the design agent; what it drew stays" },
		ClickedDiscardAgent: { description: "Remove the frames the agent's last run drew" },
		KeptBatch: { description: "Keep what one agent run drew" },
		RevertedBatch: { description: "Revert one agent run: remove the frames it drew" },
		KeptVariation: { description: "Keep one frame of an agent run and revert its others" },
		ResumedAgent: { description: "Resume a stopped agent run, or steer the one going, with the note in `steer`" },
		ClickedCritique: { description: "Critique this page: findings with fixes, and colors to make tokens of" },
		PickedDevStatus: { description: "Mark a top-level frame ready for dev or completed, or back in design (status null)" },
	},
})

export const FilePageNoDeps = Html.component({
	name: "FilePage",
	props: FilePageProps,
	model: FilePageModel,
	message: FilePageMessage,
	reads: { locale: localeSource },
	queries: { library: { query: GetLibrary, args: () => ({}) } },
	restore: (model) => ({
		...model, openPaint: null, paintStop: 0, presenting: null, trail: [], naming: null, renamingPage: null, draftPin: null, save: "saved" as const, tick: 0, moved: 0, nonce: makeRequestNonce(), canvasMenu: contextMenuClosed,
		runs: model.runs.map((r) => (r.status === "working" ? { ...r, status: "stopped" as const, building: null, cursor: null, ended: r.started } : r)),
	}),
}).make({
	init: ($) => {
		const file = $.props.initialFile
		const page = file.pages.find((p) => p.id === $.props.page) ?? file.pages[0]!
		const canvas = canvasState(page.shapes)
		return {
			pages: file.pages, page: page.id, canvas: $.props.node === undefined ? canvas : { ...canvas, selection: [$.props.node] },
			mode: "design" as const, tokenMode: "light" as const, left: "layers" as const, right: "design" as const, openPaint: null, paintStop: 0,
			threads: file.threads, activeThread: null, draftPin: null, outcomes: [], wires: file.wires, dev: file.dev, clipboard: { shapes: [], pastes: 0 },
			prompt: "", runs: [], review: null, trail: [], versions: file.versions, viewing: null,
			openRuns: [], naming: null, renamingPage: null, codeFormat: "css" as const, showLayers: false, presenting: null, shown: {}, save: "saved" as const, saveSeq: 0,
			edit: 0, reveal: $.props.node ?? null, layout: "desktop" as const, tick: 0, moved: 0, nonce: makeRequestNonce(),
			exportScale: 2 as const, exportFormat: "png" as const, codeTarget: "effect" as const, exported: null, canvasMenu: contextMenuClosed, sharing: file.sharing, sharingOpen: false,
			tokens: { colors: file.colors, numbers: file.numbers, text: file.text, ...(file.themes === undefined ? {} : { themes: file.themes }) }, importing: null, tokenNote: null,
		}
	},
	subscriptions: ($) => [
		FilePageAgent($),
		Subscription.make("FilePage.page", $.props.page, () => Stream.make(FilePageMessage.ChangedPage({ page: $.props.page }))),
		// a copy elsewhere, here or in another window, replaces the layers the clipboard never took
		$.model.clipboardBehind === true && Subscription.make("FilePage.clipboard", null, () =>
			Stream.merge(Stream.fromEventListener(window, "blur"), Stream.fromEventListener(document, "copy")).pipe(Stream.take(1), Stream.map(() => FilePageMessage.CaughtUpClipboard()))),
		$.props.node !== undefined && Subscription.make("FilePage.node", $.props.node, () => Stream.make(FilePageMessage.ChangedNode({ node: $.props.node! }))),
		// the clock times the agent's runs; collaborators' cursors move on their own ticks, which stop
		// for someone who asks for less motion
		$.model.presenting === null && Subscription.make("FilePage.clock", null, () => Stream.tick("400 millis").pipe(Stream.map(() => FilePageMessage.Ticked()))),
		$.model.presenting === null && Subscription.make("FilePage.presence", null, () => presenceTicks("400 millis").pipe(Stream.map(() => FilePageMessage.MovedPresence()))),
		// a frame with an "after delay" link moves on by itself while it's shown
		(() => {
			const shown = $.model.presenting
			if (shown === null) return false
			const index = indexScene($.model.canvas.shapes)
			const wire = $.model.wires.find((w) => w.trigger === "delay" && topFrameOf(index, w.from)?.id === shown)
			return wire !== undefined && Subscription.make("FilePage.delay", `${shown}:${wire.id}:${wire.delay}`, () =>
				Stream.fromEffect(Effect.as(Effect.sleep(`${Math.max(0, wire.delay)} millis`), FilePageMessage.ElapsedPrototypeDelay({ from: shown, to: wire.to }))))
		})(),
	],
	update: ($, message: FilePageMessage) => {
		const m = $.model
		const p = $.props
		const viewOnly = m.layout === "phone" || m.viewing !== null
		const save = (edited: FilePageModel) => {
			// instances everywhere take what changed in their mains here, as part of the same edit
			const before = m.canvas.shapes
			const after = edited.canvas.shapes
			const here = before === after ? [] : followMains(before, after, after)
			const next = before === after ? edited : {
				...edited,
				canvas: here.length === 0 ? edited.canvas : { ...edited.canvas, shapes: applyChanges(after, here) },
				pages: edited.pages.map((pg) => {
					if (pg.id === edited.page) return pg
					const there = followMains(before, after, pg.shapes)
					return there.length === 0 ? pg : { ...pg, shapes: applyChanges(pg.shapes, there) }
				}),
			}
			const seq = next.saveSeq + 1
			return $.set({ ...next, save: "saving", saveSeq: seq }).run(SavePages.make({ id: p.initialFile.id, pages: withPages(next), wires: next.wires, dev: next.dev, at: p.now, seq }))
		}
		// typing a value into a field bound to a token lets the token go
		const letGo = (field: BindField): ReadonlyArray<CanvasChange> => {
			const held = selected(m).filter((s) => s.bindings?.[field] !== undefined)
			return held.length === 0 ? [] : [patch(held.map((s) => ({ id: s.id, patch: { bindings: Object.fromEntries(Object.entries(s.bindings ?? {}).filter(([f]) => f !== field)) } })))]
		}
		const apply = (changes: ReadonlyArray<CanvasChange>, live = false, group?: string) => {
			if (changes.length === 0 || viewOnly) return $.set(m)
			const canvas = changeCanvas(m.canvas, changes, group === undefined ? {} : { group })
			const next = { ...m, canvas, edit: live ? m.edit : m.edit + 1 }
			return live ? $.set(next) : save(next)
		}
		const scrubGroup = (field: string) => `${field}:${m.edit}`
		// opens the page a layer is on, selects it and brings it into view
		const goTo = (id: string) => {
			const pages = withPages(m)
			const target = pages.find((x) => x.shapes.some((y) => y.id === id))
			if (target === undefined) return $.set(m)
			if (target.id === m.page) return $.set({ ...m, canvas: { ...m.canvas, selection: [id] }, reveal: `${id}:${m.edit}:${m.tick}`, left: "layers" })
			return $.set({ ...m, left: "layers" }).run(Router.push(DesignRoute, DesignRoute.Page({ params: { file: p.initialFile.id, page: target.id }, search: { node: id } })).pipe(Command.asNoop))
		}
		const paintsOf = (list: PaintListName, f: (paints: ReadonlyArray<NonNullable<Shape["fills"]>[number]>, s: Shape) => ReadonlyArray<NonNullable<Shape["fills"]>[number]>) =>
			patchSelected(m, (s) => ({ [list]: f(s[list] ?? [], s) }))
		const paintAt = (list: PaintListName, id: string) => selected(m)[0]?.[list]?.findIndex((x) => x.id === id) ?? -1
		const newId = (n: number) => `${m.nonce.slice(0, 6)}-${m.canvas.made + n}`
		// several changes as one undo step, with the selection they leave
		const commitAll = (steps: ReadonlyArray<{ readonly changes: ReadonlyArray<CanvasChange>; readonly selection?: ReadonlyArray<string> }>) => {
			if (viewOnly || steps.every((x) => x.changes.length === 0)) return $.set(m)
			const group = `edit:${m.edit}:${m.nonce.slice(0, 4)}`
			const canvas = steps.reduce((c, x) => changeCanvas(c, x.changes, { group, ...(x.selection !== undefined && { selection: x.selection }) }), m.canvas)
			return save({ ...m, canvas: { ...canvas, made: m.canvas.made + 64 }, edit: m.edit + 1 })
		}
		const run = m.runs[m.runs.length - 1]
		const updateRun = (id: string, f: (r: AgentRun) => AgentRun) => m.runs.map((r) => (r.id === id ? f(r) : r))
		const wireFrom = (from: string, f: (w: Interaction) => Interaction) =>
			save({ ...m, wires: m.wires.map((w) => (w.from === from ? (() => { const next = f(w); return { ...next, label: interactionLabel(next) } })() : w)), edit: m.edit + 1 })
		switch (message._tag) {
			case "RequestedCanvas": {
				const e = message.event
				switch (e._tag) {
					case "RequestedComment":
						return $.set({ ...m, draftPin: { x: e.x, y: e.y, shape: e.shape }, activeThread: null, right: "comments" })
					case "RequestedOpenPin":
						return $.set({ ...m, activeThread: e.id, draftPin: null, right: "comments" })
					case "RequestedReview": {
						if (run === undefined || viewOnly) return $.set(m)
						const reviewed = [...(run.reviewed ?? []), e.id]
						const name = run.frames.find((f) => f.id === e.id)?.name ?? "frame"
						// once every frame has an answer, the run leaves the prompt bar
						const runs = updateRun(run.id, (x) => ({ ...x, reviewed, settled: x.frames.every((f) => reviewed.includes(f.id)), log: [...x.log, `${e.keep ? "Kept" : "Discarded"} ${name}`] }))
						return e.keep
							? $.set({ ...m, runs })
							: save({ ...m, runs, canvas: changeCanvas(m.canvas, [remove([e.id])], { selection: m.canvas.selection.filter((id) => id !== e.id) }), edit: m.edit + 1 })
					}
					case "RequestedLink":
						return save({ ...m, wires: [...m.wires.filter((w) => w.from !== e.from), interaction(`w-${m.nonce.slice(0, 6)}-${m.edit}`, e.from, e.to, m.wires.find((w) => w.from === e.from))], edit: m.edit + 1 })
					case "RequestedCopy": {
						const clipboard = copyShapes(m.canvas.shapes, e.ids)
						return $.set({ ...m, clipboard, clipboardBehind: true }).run(systemCopy(m, clipboard, e.ids))
					}
					case "RequestedCut": {
						if (viewOnly) return $.set(m)
						const clipboard = copyShapes(m.canvas.shapes, e.ids)
						return save({ ...m, clipboard, clipboardBehind: true, canvas: changeCanvas(m.canvas, [remove(e.ids)], { selection: [] }), edit: m.edit + 1 }).run(systemCopy(m, clipboard, e.ids))
					}
					case "RequestedPaste": {
						const clipboard = clipboardWith(m.clipboard, e.shapes)
						if (viewOnly || clipboard.shapes.length === 0) return $.set(m)
						const pasted = pasteCanvas(m.canvas, clipboard, `${m.nonce.slice(0, 6)}-v`)
						// from outside: a note offers to map what came in to the file's tokens
						const imported = e.source === undefined ? m.imported ?? null : { source: e.source, page: m.page, layers: pasted.canvas.selection }
						return save({ ...m, canvas: pasted.canvas, clipboard: pasted.clipboard, imported, edit: m.edit + 1 })
					}
					case "MovedPointer":
					case "LeftPointer":
					case "RequestedMoveCamera":
						return $.set(m)
					case "LostDraft":
						return $.set({ ...m, lost: e.text.trim() })
					case "RequestedUpload":
						return viewOnly ? $.set(m) : $.set(m).run(StoreImage.make({ preview: e.preview, name: e.name }))
					case "RequestedGuides":
						if (viewOnly) return $.set(m)
						return save({ ...m, pages: m.pages.map((x) => (x.id === m.page ? { ...x, guides: e.guides } : x)), edit: m.edit + 1 })
					case "RequestedSelect":
						return $.set({ ...m, canvas: { ...m.canvas, selection: e.ids }, openPaint: null })
					case "RequestedTool":
						return $.set({ ...m, canvas: { ...m.canvas, tool: e.tool }, shown: { ...m.shown, ...groupOf(e.tool) } })
					default: {
						if (viewOnly && (e._tag === "RequestedChange" || e._tag === "RequestedCommand" || e._tag === "RequestedUndo" || e._tag === "RequestedRedo")) return $.set(m)
						const canvas = answerCanvas(m.canvas, e, `${m.nonce.slice(0, 6)}-c`)
						return canvas.shapes === m.canvas.shapes ? $.set({ ...m, canvas }) : save({ ...m, canvas, edit: m.edit + 1 })
					}
				}
			}
			case "RequestedLayers": {
				const e = message.event
				if (e._tag === "RequestedSelect") return $.set({ ...m, canvas: { ...m.canvas, selection: e.ids }, show: e.ids.length === 1 ? `${e.ids[0]}:${m.edit}:${m.tick}` : m.show ?? null })
				return apply(e.changes as ReadonlyArray<CanvasChange>)
			}
			case "ChangedPage": {
				if (message.page === m.page) return $.set(m)
				const page = m.pages.find((x) => x.id === message.page)
				if (page === undefined) return $.set(m)
				const pages = withPages(m)
				const shapes = pages.find((x) => x.id === page.id)!.shapes
				const node = p.node !== undefined && shapes.some((s) => s.id === p.node) ? p.node : null
				const next = $.set({
					...m, pages, page: page.id, canvas: { ...canvasState(shapes), tool: m.canvas.tool, selection: node === null ? [] : [node] }, openPaint: null, activeThread: null, draftPin: null,
					reveal: node === null ? null : `${node}:${m.tick}`,
					// the agent draws on the page it was asked on: leaving stops it
					runs: run?.status === "working" ? updateRun(run.id, (x) => ({ ...x, status: "stopped", building: null, cursor: null, ended: m.tick, log: [...x.log, "Stopped: you left the page"] })) : m.runs,
				})
				return run?.status === "working" ? next.run(Command.interrupt(GenerateDesign)) : next
			}
			case "ChangedNode":
				return $.set({ ...m, canvas: { ...m.canvas, selection: [message.node] }, reveal: `${message.node}:${m.tick}` })
			case "PickedTool":
				return $.set({ ...m, canvas: { ...m.canvas, tool: message.tool }, shown: { ...m.shown, ...groupOf(message.tool) } })
			case "PickedMode":
				return $.set({ ...m, mode: message.mode, right: "design", openPaint: null })
			case "PickedTokenMode":
				return $.set({ ...m, tokenMode: shownTheme(m.tokens, message.mode) })
			case "PickedExportScale":
				return $.set({ ...m, exportScale: message.scale })
			case "PickedExportFormat":
				return $.set({ ...m, exportFormat: message.format })
			case "PickedCodeTarget":
				return $.set({ ...m, codeTarget: message.target })
			case "ClickedExportCode": {
				// the one layer picked, or the page; tokens stay custom properties, in the mode shown
				const index = indexScene(m.canvas.shapes)
				const ids = m.canvas.selection.length === 0 ? [] : topmost(index, m.canvas.selection)
				const tokens = m.tokens.colors.map((t) => ({ name: t.name, value: colorIn(t, m.tokenMode) }))
				const code = exportCode(m.canvas.shapes, ids.length === 1 ? ids[0] : undefined, m.codeTarget, tokens)
				if (code === null) return $.set({ ...m, exported: "Nothing to export on this page." })
				if (message.copy) return $.set({ ...m, exported: null }).run(CopyCode.make({ text: code.text, what: `${code.name} as ${codeNames[m.codeTarget]}` }))
				return $.set({ ...m, exported: null }).run(ExportCode.make({ text: code.text, file: code.file, type: m.codeTarget === "html" ? "text/html" : m.codeTarget === "webcomponent" ? "text/javascript" : "text/plain" }))
			}
			case "ClickedExport":
			case "ClickedCopyImage": {
				// the selection, or the whole page, as it looks in the token mode shown
				const shapes = resolveTokens(m.canvas.shapes, m.tokens.colors, m.tokenMode, m.tokens)
				const ids = m.canvas.selection.length === 0 ? undefined : topmost(indexScene(shapes), m.canvas.selection)
				const svg = sceneToSvg(shapes, { sketch: false, look: "design", background: null, padding: 0 }, ids)
				if (svg === null) return $.set({ ...m, exported: "Nothing to export on this page." })
				const name = ids?.length === 1 ? indexScene(shapes).byId.get(ids[0]!)?.name ?? "layer" : m.pages.find((x) => x.id === m.page)?.name ?? "page"
				if (message._tag === "ClickedCopyImage") return $.set({ ...m, exported: null }).run(CopyImage.make({ ...svg, scale: m.exportScale, name }))
				return $.set({ ...m, exported: null }).run(ExportFile.make({ ...svg, scale: m.exportScale, format: m.exportFormat, file: exportName(name, m.exportFormat, m.exportScale) }))
			}
			case "FinishedExport":
				return $.set({ ...m, exported: message.note })
			case "PickedLeftTab":
				return $.set({ ...m, left: message.tab })
			case "PickedRightTab":
				return $.set({ ...m, right: message.tab })
			case "ClickedUndo":
				return viewOnly ? $.set(m) : save({ ...m, canvas: answerCanvas(m.canvas, { _tag: "RequestedUndo" }, "u"), edit: m.edit + 1 })
			case "ClickedRedo":
				return viewOnly ? $.set(m) : save({ ...m, canvas: answerCanvas(m.canvas, { _tag: "RequestedRedo" }, "r"), edit: m.edit + 1 })
			case "ToggledLayers":
				return $.set({ ...m, showLayers: !m.showLayers })
			case "ClickedAsset": {
				return goTo(message.id)
			}
			case "ClickedInsertInstance": {
				const all = allShapes(m)
				const main = all.find((x) => x.id === message.id)
				if (main === undefined || viewOnly) return $.set(m)
				const index = indexScene(m.canvas.shapes)
				// into the selected frame's middle, or beside everything on the page
				const target = m.canvas.selection.length === 1 ? topFrameOf(index, m.canvas.selection[0]!) : undefined
				const frame = target?.kind === "frame" && target.componentSet !== true ? target : undefined
				const bounds = selectionBounds(index, (index.children.get(null) ?? []).map((x) => x.id))
				const x = frame !== undefined ? Math.round(frame.x + (frame.w - main.w) / 2) : Math.round((bounds?.x ?? 0) + (bounds?.w ?? 0) + 80)
				const y = frame !== undefined ? Math.round(frame.y + (frame.h - main.h) / 2) : Math.round(bounds?.y ?? 0)
				const id = newId(0)
				return commitAll([{ changes: [create(instanceShapes(all, main.id, id, x, y, frame?.id ?? null))], selection: [id] }])
			}
			case "ReorderedPage":
				if (viewOnly) return $.set(m)
				return save({ ...m, pages: moveItem(withPages(m), message.from, message.to), edit: m.edit + 1 })
			case "StartedPageRename": {
				const page = m.pages.find((x) => x.id === message.id)
				return viewOnly || page === undefined ? $.set(m) : $.set({ ...m, renamingPage: { id: page.id, name: page.name } })
			}
			case "TypedPageName":
				return $.set(m.renamingPage === null ? m : { ...m, renamingPage: { ...m.renamingPage, name: message.name } })
			case "CancelledPageRename":
				return $.set({ ...m, renamingPage: null })
			case "FinishedPageRename": {
				const r = m.renamingPage
				if (r === null) return $.set(m)
				const name = r.name.trim()
				const page = m.pages.find((x) => x.id === r.id)
				if (name === "" || page === undefined || page.name === name) return $.set({ ...m, renamingPage: null })
				return save({ ...m, renamingPage: null, pages: withPages(m).map((x) => (x.id === r.id ? { ...x, name } : x)), edit: m.edit + 1 })
			}
			case "ClickedAddPage": {
				if (viewOnly) return $.set(m)
				const id = `page-${m.nonce.slice(0, 6)}-${m.pages.length}`
				const pages = [...withPages(m), { id, name: `Page ${m.pages.length + 1}`, shapes: [] }]
				return save({ ...m, pages, edit: m.edit + 1 }).run(Router.push(DesignRoute, DesignRoute.Page({ params: { file: p.initialFile.id, page: id } })).pipe(Command.asNoop))
			}
			case "ChangedCanvasMenu":
				return $.set({ ...m, canvasMenu: message.menu })
			case "ClickedCreateComponent": {
				const ids = m.canvas.selection
				if (ids.length === 0) return $.set(m)
				if (ids.length === 1) {
					const made = toComponent(m.canvas.shapes, ids[0]!, newId(0))
					return commitAll([{ changes: made.changes, selection: [made.id] }])
				}
				// several layers become one component around them
				const framed = runCommand(m.canvas.shapes, ids, "frame", newId)
				const wrapped = changeCanvas(m.canvas, framed.changes, { selection: framed.selection })
				const made = toComponent(wrapped.shapes, framed.selection[0]!, newId(32))
				return commitAll([{ changes: framed.changes, selection: framed.selection }, { changes: [...made.changes, patch([{ id: made.id, patch: { name: "Component", fills: [], clip: false } }])], selection: [made.id] }])
			}
			case "UpdatedPrompt":
				return $.set({ ...m, prompt: message.prompt })
			case "SubmittedPrompt": {
				const prompt = message.prompt.trim()
				if (prompt === "" || viewOnly || run?.status === "working") return $.set(m)
				const index = indexScene(m.canvas.shapes)
				const bounds = selectionBounds(index, (index.children.get(null) ?? []).map((x) => x.id))
				const id = `run-${m.nonce.slice(0, 6)}-${m.runs.length}`
				const all = allShapes(m)
				const at = { x: bounds === null ? 0 : Math.round(bounds.x + bounds.w + 160), y: bounds === null ? 0 : Math.round(bounds.y) }
				const next: AgentRun = {
					id, prompt, page: m.page, status: "working", title: "", frames: [], building: null, layers: 0, log: [], cursor: null,
					started: m.tick, ended: null, settled: false, at, drawn: [],
				}
				return $.set({ ...m, prompt: "", runs: [...m.runs.slice(-9), next] }).run(GenerateDesign.make({
					run: id,
					request: { prompt, prefix: id, colors: m.tokens.colors, ...at, components: all.filter((x) => x.kind === "component" || all.some((c) => c.kind === "component" && x.parent === c.id)) },
				}))
			}
			case "UpdatedSteer":
				return $.set({ ...m, steer: message.note })
			case "ResumedAgent": {
				const r = m.runs.find((x) => x.id === message.run)
				if (r === undefined || r.settled || r.page !== m.page || viewOnly || (r.status === "working" ? r.id !== run?.id : m.runs.some((x) => x.status === "working"))) return $.set(m)
				const note = (m.steer ?? "").trim()
				if (r.status === "working" && note === "") return $.set(m)
				const all = allShapes(m)
				const resumed: AgentRun = {
					...r, status: "working", cursor: null, ended: null,
					log: [...r.log, r.status === "working" ? `Steered: ${note}` : note === "" ? "Resumed" : `Resumed: ${note}`],
				}
				return $.set({ ...m, steer: "", runs: updateRun(r.id, () => resumed) }).run(GenerateDesign.make({
					run: r.id,
					request: {
						prompt: r.prompt, prefix: r.id, colors: m.tokens.colors, x: r.at?.x ?? 0, y: r.at?.y ?? 0,
						components: all.filter((x) => x.kind === "component" || all.some((c) => c.kind === "component" && x.parent === c.id)),
						done: batchShapes(m.canvas.shapes, r.id), ...(note === "" ? {} : { note }),
					},
				}))
			}
			case "KeptVariation": {
				const r = m.runs.find((x) => x.id === message.run)
				if (r === undefined || r.status === "working" || r.settled || r.page !== m.page || viewOnly) return $.set(m)
				const kept = r.frames.find((f) => f.id === message.id)
				if (kept === undefined) return $.set(m)
				const index = indexScene(m.canvas.shapes)
				const drop = keepOnly(r.frames, r.reviewed ?? [], kept.id).filter((id) => index.byId.has(id))
				const runs = updateRun(r.id, (x) => ({ ...x, reviewed: x.frames.map((f) => f.id), settled: true, outcome: "kept", log: [...x.log, `Kept ${kept.name}`] }))
				const canvas = changeCanvas(m.canvas, drop.length === 0 ? [] : [remove(drop)], { selection: [kept.id] })
				return save({ ...m, runs, canvas, reveal: `${kept.id}:${m.edit}:${m.tick}`, edit: m.edit + 1 })
			}
			case "ComparedVariations": {
				const r = m.runs.find((x) => x.id === message.run)
				const ids = r === undefined ? [] : variationsOf(r.frames, r.reviewed ?? []).map((f) => f.id)
				return ids.length === 0 ? $.set(m) : $.set({ ...m, reveal: `${ids.join(",")}:${m.tick}` })
			}
			case "ClickedPlanStep": {
				const index = indexScene(m.canvas.shapes)
				return index.byId.has(message.id) ? $.set({ ...m, canvas: { ...m.canvas, selection: [message.id] }, reveal: `${message.id}:${m.edit}:${m.tick}` }) : $.set(m)
			}
			case "ReceivedAgentStep": {
				const r = m.runs.find((x) => x.id === message.run)
				if (r === undefined || r.status !== "working") return $.set(m)
				const step = message.step
				switch (step._tag) {
					case "Thought":
						return $.set({ ...m, runs: updateRun(r.id, (x) => ({ ...x, log: [...x.log, step.text] })) })
					case "Planned":
						return $.set({ ...m, runs: updateRun(r.id, (x) => ({ ...x, title: step.title, frames: step.frames, log: x.frames.length > 0 ? x.log : [...x.log, `Drawing ${step.frames.map((f) => f.name).join(", ")}`] })) })
					case "Finished":
						return $.set({ ...m, runs: updateRun(r.id, (x) => ({ ...x, log: [...x.log, step.summary] })) })
					case "Drew": {
						if (r.page !== m.page) return $.set(m)
						const finished = finishedBy(r.building, step.frame, step.shapes.some((x) => x.id === step.frame))
						// the agent's whole run is one undo step
						const canvas = changeCanvas(m.canvas, [create(step.shapes)], { group: `agent:${r.id}` })
						const last = step.shapes[step.shapes.length - 1]!
						const top = step.shapes.some((x) => x.id === step.frame)
						const cursor = { x: Math.round(last.x + Math.min(last.w, 240) * 0.7), y: Math.round(last.y + Math.min(last.h, 120) * 0.8) }
						const runs = updateRun(r.id, (x) => ({ ...x, building: top ? x.building : step.frame, layers: x.layers + (top ? 0 : step.shapes.length), cursor, drawn: finished === null ? x.drawn : [...(x.drawn ?? []), finished] }))
						// once the frames are in place, bring the whole row into view
						const reveal = top && step.frame === r.frames[r.frames.length - 1]?.id ? `all:${r.id}` : m.reveal
						return save({ ...m, canvas, runs, reveal, edit: m.edit + 1 })
					}
				}
				return $.set(m)
			}
			case "CompletedGenerateDesign":
				// the run reached its end: every frame it planned is drawn
				return $.set({ ...m, runs: updateRun(message.run, (x) => (x.status === "working" ? { ...x, status: "done", building: null, cursor: null, ended: m.tick, drawn: x.frames.map((f) => f.id) } : x)) })
			case "ClickedStopAgent":
				return run === undefined || run.status !== "working"
					? $.set(m)
					: $.set({ ...m, runs: updateRun(run.id, (x) => ({ ...x, status: "stopped", cursor: null, ended: m.tick, log: [...x.log, "Stopped"] })) }).run(Command.interrupt(GenerateDesign))
			case "ClickedCritique":
				return $.set({ ...m, left: "agent", review: reviewPage(m.page, m.canvas.shapes, m.tokens, `${m.nonce.slice(0, 6)}-${m.edit}`) })
			case "DecidedFinding": {
				const finding = m.review?.findings.find((f) => f.id === message.id)
				if (m.review === null || finding === undefined) return $.set(m)
				const review = settle(m.review, finding.id, message.fix ? "applied" : "dismissed")
				return message.fix && finding.fix.length > 0 && m.review.page === m.page && !viewOnly
					? save({ ...m, review, canvas: changeCanvas(m.canvas, finding.fix), edit: m.edit + 1 })
					: $.set({ ...m, review })
			}
			case "DecidedTokenSuggestion": {
				const suggestion = m.review?.suggestions.find((x) => x.id === message.id)
				if (m.review === null || suggestion === undefined) return $.set(m)
				const review = settle(m.review, suggestion.id, message.accept ? "applied" : "dismissed")
				if (!message.accept || viewOnly || m.review.page !== m.page) return $.set({ ...m, review })
				const adopted = adoptSuggestion(m.tokens, m.canvas.shapes, suggestion)
				return save({ ...m, review, tokens: adopted.tokens, canvas: changeCanvas(m.canvas, adopted.changes), edit: m.edit + 1 }).run(SaveTokens.make({ id: p.initialFile.id, tokens: adopted.tokens }))
			}
			case "DecidedComponentSuggestion": {
				const suggestion = m.review?.components.find((x) => x.id === message.id)
				if (m.review === null || suggestion === undefined) return $.set(m)
				const review = settle(m.review, suggestion.id, message.accept ? "applied" : "dismissed")
				if (!message.accept || viewOnly || m.review.page !== m.page) return $.set({ ...m, review })
				const changes = adoptComponent(m.canvas.shapes, suggestion, `${suggestion.id}-${m.edit}-`)
				return changes.length === 0 ? $.set({ ...m, review }) : save({ ...m, review, canvas: changeCanvas(m.canvas, changes), edit: m.edit + 1 })
			}
			case "ClickedShowFinding": {
				const finding = m.review?.findings.find((f) => f.id === message.id)
				const index = indexScene(m.canvas.shapes)
				const ids = finding?.layers.filter((id) => index.byId.has(id)) ?? []
				return ids.length === 0 ? $.set(m) : $.set({ ...m, canvas: { ...m.canvas, selection: ids }, reveal: `${ids[0]}:${m.edit}:${m.tick}` })
			}
			case "ClickedMapTokens": {
				const imp = m.imported
				if (imp === undefined || imp === null || viewOnly) return $.set(m)
				const map = tokenMap(m.canvas.shapes, imp.layers, m.tokens, m.tokenMode)
				const changes = mapToTokens(m.canvas.shapes, map.matches, m.tokens, m.tokenMode)
				const mapped = { ...m, imported: { ...imp, mapped: map.matches.length } }
				return changes.length === 0 ? $.set(mapped) : save({ ...mapped, canvas: changeCanvas(m.canvas, changes, {}), edit: m.edit + 1 })
			}
			case "MadeImages":
				return $.set({ ...m, studioMade: [...message.images, ...(m.studioMade ?? [])].slice(0, 12) })
			case "AddedImage": {
				if (viewOnly) return $.set(m)
				const id = `${m.nonce.slice(0, 6)}-img-${m.canvas.made}`
				const [placed] = besidePage([{ id, kind: "image", name: message.image.name, x: 0, y: 0, w: message.image.w, h: message.image.h, src: message.image.src }], m.canvas.shapes)
				return save({ ...m, canvas: { ...changeCanvas(m.canvas, [create([placed!])], { selection: [id] }), made: m.canvas.made + 1 }, reveal: `${id}:${m.edit}:${m.tick}`, edit: m.edit + 1 })
			}
			case "UsedImage": {
				const target = m.canvas.selection.length === 1 ? m.canvas.shapes.find((s) => s.id === m.canvas.selection[0]) : undefined
				if (viewOnly || target === undefined) return $.set(m)
				const change = useImageOn(target, message.image)
				return change === null ? $.set(m) : save({ ...m, canvas: changeCanvas(m.canvas, [patch([change])], {}), edit: m.edit + 1 })
			}
			case "DismissedImport":
				return $.set({ ...m, imported: null })
			case "DismissedLost":
				return $.set({ ...m, lost: null })
			case "ClickedKeepAgent":
			case "KeptBatch": {
				const r = message._tag === "KeptBatch" ? m.runs.find((x) => x.id === message.run) : run
				return r === undefined || r.status === "working" ? $.set(m) : $.set({ ...m, runs: updateRun(r.id, (x) => ({ ...x, settled: true, outcome: "kept" })) })
			}
			case "ClickedDiscardAgent":
			case "RevertedBatch": {
				const r = message._tag === "RevertedBatch" ? m.runs.find((x) => x.id === message.run) : run
				if (r === undefined || r.status === "working" || r.settled || r.page !== m.page) return $.set(m)
				const index = indexScene(m.canvas.shapes)
				// frames already kept one by one stay
				const ids = r.frames.map((f) => f.id).filter((id) => index.byId.has(id) && !(r.reviewed ?? []).includes(id))
				const runs = updateRun(r.id, (x) => ({ ...x, settled: true, outcome: "reverted", log: [...x.log, "Reverted"] }))
				return ids.length === 0 || viewOnly
					? $.set({ ...m, runs })
					: save({ ...m, runs, canvas: changeCanvas(m.canvas, [remove(ids)], { selection: m.canvas.selection.filter((id) => !ids.includes(id)) }), edit: m.edit + 1 })
			}
			case "EditedNumber":
			case "ShiftedNumber": {
				const { field, live } = message
				const changes = fieldChanges(m.canvas.shapes, selected(m).map((s) => s.id), field, (current) => (message._tag === "EditedNumber" ? message.value : current + message.by))
				return apply(field === "radius" || field === "strokeWidth" || field === "gap" ? [...letGo(field), ...changes] : changes, live, scrubGroup(field))
			}
			case "PickedAlign":
				return apply(alignChanges(m.canvas.shapes, m.canvas.selection, message.edge))
			case "PickedDistribute":
				return apply(distributeChanges(m.canvas.shapes, m.canvas.selection, message.axis))
			case "PickedSizing":
				return apply(patchSelected(m, () => (message.axis === "w" ? { sizingW: message.value } : { sizingH: message.value })))
			case "PickedConstraint":
				return apply(patchSelected(m, (s) => ({ constraints: { x: s.constraints?.x ?? "start", y: s.constraints?.y ?? "start", [message.axis]: message.value } })))
			case "ToggledClip":
				return apply(patchSelected(m, () => ({ clip: message.clip })))
			case "PickedPreset": {
				const preset = framePresets.find((x) => x.value === message.preset)
				return preset === undefined ? $.set(m) : apply(selected(m).map((s) => resizeChanges(m.canvas.shapes, [s.id], s, { ...s, w: preset.w, h: preset.h })))
			}
			case "ToggledAutoLayout": {
				const sel = selected(m)
				const loose = sel.length > 1 || sel.some((s) => s.kind !== "frame" && s.kind !== "component" && s.kind !== "instance")
				if (message.on && loose) return commitAll(stackOf(m.canvas.shapes, m.canvas.selection, newId))
				return apply(patchSelected(m, (s) => message.on
					? { layout: { direction: "column", gap: 12, padding: [16, 16, 16, 16], alignX: "start", alignY: "start" }, sizingW: s.sizingW ?? "fixed", sizingH: "hug" }
					: { layout: undefined, sizingW: undefined, sizingH: undefined }))
			}
			case "PickedDirection":
				return apply(patchSelected(m, (s) => (s.layout === undefined ? null : { layout: { ...s.layout, direction: message.direction } })))
			case "PickedLayoutAlign":
				return apply(patchSelected(m, (s) => (s.layout === undefined ? null : { layout: { ...s.layout, alignX: message.x, alignY: message.y } })))
			case "EditedPadding":
			case "ShiftedPadding": {
				const i = ["top", "right", "bottom", "left"].indexOf(message.side)
				return apply([...letGo("padding"), ...patchSelected(m, (s) => {
					if (s.layout === undefined) return null
					const padding = [...s.layout.padding] as [number, number, number, number]
					padding[i] = Math.max(0, message._tag === "EditedPadding" ? message.value : padding[i]! + message.by)
					return { layout: { ...s.layout, padding } }
				})], message.live, scrubGroup(`padding-${message.side}`))
			}
			case "AddedPaint": {
				const id = `${m.nonce.slice(0, 6)}-p${m.edit}`
				const list = message.list
				return apply(paintsOf(list, (paints) => [...paints, { id, color: list === "fills" ? "#D9D9D9" : "#16181D" }]))
			}
			case "RemovedPaint": {
				const at = paintAt(message.list, message.id)
				return apply(paintsOf(message.list, (paints) => paints.filter((_, i) => i !== at)))
			}
			case "ToggledPaint": {
				const at = paintAt(message.list, message.id)
				return apply(paintsOf(message.list, (paints) => paints.map((x, i) => (i === at ? { ...x, visible: message.visible } : x))))
			}
			case "OpenedPaint":
				return $.set({ ...m, openPaint: message.key, paintStop: 0 })
			case "PickedStop":
				return $.set({ ...m, paintStop: message.index })
			case "ReplacedPaint": {
				const at = paintAt(message.list, message.id)
				return apply(paintsOf(message.list, (paints) => paints.map((x, i) => (i === at ? message.paint : x))), message.live, scrubGroup(`paint-${message.id}`))
			}
			case "ColoredPaint": {
				const at = paintAt(message.list, message.id)
				return apply(paintsOf(message.list, (paints) => paints.map((x, i) => (i === at ? { id: x.id, color: message.color, ...(x.opacity !== undefined && { opacity: x.opacity }), ...(x.visible !== undefined && { visible: x.visible }) } : x))), message.live, scrubGroup(`paint-${message.id}`))
			}
			case "TokenedPaint": {
				const at = paintAt(message.list, message.id)
				return apply(paintsOf(message.list, (paints) => paints.map((x, i) => (i === at ? { ...x, color: message.color, token: message.token } : x))))
			}
			case "FadedPaint": {
				const at = paintAt(message.list, message.id)
				return apply(paintsOf(message.list, (paints) => paints.map((x, i) => (i === at ? { ...x, opacity: Math.round(message.opacity * 100) / 100 } : x))), message.live, scrubGroup(`fade-${message.id}`))
			}
			case "AddedEffect":
				return apply(patchSelected(m, (s) => ({ effects: [...(s.effects ?? []), defaultEffect(`${m.nonce.slice(0, 6)}-e${m.edit}`)] })))
			case "RemovedEffect":
				return apply(patchSelected(m, (s) => ({ effects: (s.effects ?? []).filter((e) => e.id !== message.id) })))
			case "ToggledEffect":
				return apply(patchSelected(m, (s) => ({ effects: (s.effects ?? []).map((e) => (e.id === message.id ? { ...e, visible: message.visible } : e)) })))
			case "PickedEffectKind":
				return apply(patchSelected(m, (s) => ({ effects: (s.effects ?? []).map((e) => (e.id === message.id ? { ...e, kind: message.kind } : e)) })))
			case "EditedEffect":
				return apply(patchSelected(m, (s) => ({ effects: (s.effects ?? []).map((e) => (e.id === message.id ? { ...e, [message.field]: message.field === "blur" ? Math.max(0, message.value) : message.value } : e)) })), message.live, scrubGroup(`effect-${message.id}-${message.field}`))
			case "AddedGrid":
				return apply(patchSelected(m, (s) => (s.kind === "frame" || s.kind === "component" ? { grids: [...(s.grids ?? []), defaultGrid(`${m.nonce.slice(0, 6)}-g${m.edit}`, s)] } : null)))
			case "RemovedGrid":
				return apply(patchSelected(m, (s) => (s.grids === undefined ? null : { grids: s.grids.filter((g) => g.id !== message.id) })))
			case "ToggledGrid":
				return apply(patchSelected(m, (s) => (s.grids === undefined ? null : { grids: s.grids.map((g) => (g.id === message.id ? { ...g, visible: message.visible } : g)) })))
			case "PickedGridPattern":
				return apply(patchSelected(m, (s) => (s.grids === undefined ? null : { grids: s.grids.map((g) => (g.id === message.id ? { ...g, pattern: message.pattern } : g)) })))
			case "EditedGrid":
				return apply(patchSelected(m, (s) => (s.grids === undefined ? null : { grids: s.grids.map((g) => (g.id === message.id ? setGridField(g, message.field, message.value) : g)) })), message.live, scrubGroup(`grid-${message.id}-${message.field}`))
			case "PickedFamily":
				return apply(patchSelected(m, (s) => (s.font === undefined ? null : { font: { ...s.font, family: message.family } })))
			case "EditedType":
			case "ShiftedType": {
				const field = message.field
				return apply([...(field === "letterSpacing" ? [] : letGo("text")), ...patchSelected(m, (s) => {
					if (s.font === undefined) return null
					const v = message._tag === "EditedType" ? message.value : s.font[field] + message.by
					const font = { ...s.font, [field]: field === "size" ? Math.max(1, v) : v }
					// a text box grows with its type, so nothing gets cut off
					return field === "size" || field === "lineHeight" ? { font, h: Math.max(s.h, font.size * font.lineHeight * Math.max(1, (s.text ?? "").split("\n").length)) } : { font }
				})], message.live, scrubGroup(`type-${field}`))
			}
			case "PickedTextAlign":
				return apply(patchSelected(m, (s) => (s.font === undefined ? null : { font: { ...s.font, align: message.align } })))
			case "PickedVariant": {
				const s = selected(m)[0]
				if (s === undefined || s.component === undefined) return $.set(m)
				const next = variantWith(allShapes(m), s.component, message.prop, message.value)
				return next === undefined ? $.set(m) : apply(reinstance(m.canvas.shapes, allShapes(m), s.id, next.id))
			}
			case "ClickedResetField":
				return apply(resetOverride(allShapes(m), selected(m), message.field))
			case "ClickedResetInstance": {
				const s = selected(m)[0]
				return s?.component === undefined ? $.set(m) : apply(reinstance(m.canvas.shapes, allShapes(m), s.id, s.component))
			}
			case "ClickedDetach": {
				const s = selected(m)[0]
				return s === undefined ? $.set(m) : apply(detach(m.canvas.shapes, s.id))
			}
			case "ClickedMainComponent": {
				const main = selected(m)[0]?.component
				return main === undefined ? $.set(m) : goTo(main)
			}
			case "PickedLinkTarget":
				return save({ ...m, wires: [...m.wires.filter((w) => w.from !== message.from), ...(message.to === "" ? [] : [interaction(`w-${m.nonce.slice(0, 6)}-${m.edit}`, message.from, message.to, m.wires.find((w) => w.from === message.from))])], edit: m.edit + 1 })
			case "PickedTrigger":
				return wireFrom(message.from, (w) => ({ ...w, trigger: message.trigger }))
			case "EditedDelay":
				return wireFrom(message.from, (w) => ({ ...w, delay: Math.max(0, Math.round(message.delay)) }))
			case "PickedAnimation":
				return wireFrom(message.from, (w) => ({ ...w, animation: message.animation }))
			case "ElapsedPrototypeDelay":
				return m.presenting === message.from ? $.set({ ...m, presenting: message.to, trail: [...m.trail, message.from] }) : $.set(m)
			case "ClickedPlayerBack": {
				const back = m.trail[m.trail.length - 1]
				return back === undefined ? $.set(m) : $.set({ ...m, presenting: back, trail: m.trail.slice(0, -1) })
			}
			case "ClickedRestartPrototype": {
				const first = m.trail[0]
				return first === undefined ? $.set(m) : $.set({ ...m, presenting: first, trail: [] })
			}
			case "PickedDevStatus": {
				const { [message.frame]: _, ...rest } = m.dev
				return save({ ...m, dev: message.status === null ? rest : { ...rest, [message.frame]: message.status }, edit: m.edit + 1 })
			}
			case "ClickedRemoveLink":
				return save({ ...m, wires: m.wires.filter((w) => w.id !== message.id), edit: m.edit + 1 })
			case "ClickedPresent": {
				const index = indexScene(m.canvas.shapes)
				const frames = (index.children.get(null) ?? []).filter((s) => s.kind === "frame")
				const sel = selected(m)[0]
				const top = sel === undefined ? undefined : [sel, ...frames].find((f) => f.parent === null || f.parent === undefined)
				const start = top?.kind === "frame" ? top.id : (frames.find((f) => m.wires.some((w) => w.to === f.id || indexScene(m.canvas.shapes).byId.get(w.from)?.parent === f.id)) ?? frames[0])?.id
				return start === undefined ? $.set(m) : $.set({ ...m, presenting: start, trail: [] })
			}
			case "RequestedPlayer": {
				const e = message.event
				if (e._tag !== "RequestedSelect" || m.presenting === null) return $.set(m)
				const index = indexScene(m.canvas.shapes)
				// a tap on a layer, or anything inside it, follows its link
				for (const id of e.ids) {
					let at: string | null = id
					while (at !== null) {
						const wire = m.wires.find((w) => w.from === at)
						if (wire !== undefined && wire.trigger === "tap") return $.set({ ...m, presenting: wire.to, trail: [...m.trail, m.presenting] })
						at = index.byId.get(at)?.parent ?? null
					}
				}
				return $.set(m)
			}
			case "ClickedClosePlayer":
				return $.set({ ...m, presenting: null, trail: [] })
			case "PickedCodeFormat":
				return $.set({ ...m, codeFormat: message.format })
			case "RequestedComments": {
				const e = message.event
				const meActor = { id: p.initialFile.me.id, name: p.initialFile.me.name, kind: p.initialFile.me.kind }
				switch (e._tag) {
					case "RequestedPost": {
						const comment = { id: `c-${e.request}`, actor: meActor, body: e.body, at: p.now, mine: true }
						const accepted = [...m.outcomes.slice(-10), { _tag: "Accepted" as const, request: e.request }]
						if (e.thread === null) {
							const pin = m.draftPin
							if (pin === null) return $.set(m)
							const thread: PinnedThread = { id: `t-${e.request}`, page: m.page, x: pin.x, y: pin.y, shape: pin.shape, comments: [comment] }
							return $.set({ ...m, threads: [...m.threads, thread], draftPin: null, activeThread: thread.id, outcomes: accepted })
						}
						return $.set({ ...m, threads: m.threads.map((t) => (t.id === e.thread ? { ...t, comments: [...t.comments, comment] } : t)), outcomes: accepted })
					}
					case "RequestedResolve":
						return $.set({ ...m, threads: m.threads.map((t) => (t.id === e.thread ? { ...t, resolved: e.resolved } : t)), activeThread: e.resolved ? null : m.activeThread })
					case "RequestedEdit":
						return $.set({ ...m, threads: m.threads.map((t) => ({ ...t, comments: t.comments.map((c) => (c.id === e.comment ? { ...c, body: e.body, edited: true } : c)) })), outcomes: [...m.outcomes.slice(-10), { _tag: "Accepted", request: e.request }] })
					case "RequestedDelete":
						return $.set({ ...m, threads: m.threads.map((t) => ({ ...t, comments: t.comments.filter((c) => c.id !== e.comment) })).filter((t) => t.comments.length > 0), outcomes: [...m.outcomes.slice(-10), { _tag: "Accepted", request: e.request }] })
					default:
						return $.set(m)
				}
			}
			case "ClickedCloseThread":
				return $.set({ ...m, activeThread: null, draftPin: null, right: "design" })
			case "PickedVersion": {
				const latest = m.versions[0]?.id
				if (message.id === latest) return $.set({ ...m, viewing: null, compare: null })
				return p.initialFile.snapshots[message.id] === undefined ? $.set({ ...m, viewing: null, compare: null }) : $.set({ ...m, viewing: message.id })
			}
			case "PickedCompare":
				return m.viewing === null ? $.set(m) : $.set({ ...m, compare: message.side, right: message.side === null ? m.right : "history" })
			case "ClickedChange":
				// a new layer is only after, a gone one only before
				return $.set({ ...m, compare: message.mark === "added" ? "after" : message.mark === "removed" ? "before" : m.compare ?? "before", reveal: `${message.id}:${m.tick}:${m.edit}` })
			case "ToggledVersionRun":
				return $.set({ ...m, openRuns: m.openRuns.includes(message.first) ? m.openRuns.filter((x) => x !== message.first) : [...m.openRuns, message.first] })
			case "ClickedRestore": {
				const snapshot = p.initialFile.snapshots[message.id]
				if (snapshot === undefined) return $.set(m)
				const restoredPage = snapshot.find((x) => x.id === m.page) ?? snapshot[0]!
				// the restore is itself an edit, so undo brings the newer file back
				const canvas = changeCanvas(m.canvas, [{ _tag: "Remove", ids: m.canvas.shapes.filter((s) => (s.parent ?? null) === null).map((s) => s.id) }, { _tag: "Create", shapes: restoredPage.shapes }])
				return save({ ...m, pages: snapshot, page: restoredPage.id, canvas, viewing: null, compare: null, edit: m.edit + 1 })
			}
			case "ClickedBackToCurrent":
				return $.set({ ...m, viewing: null, compare: null })
			case "ClickedNameVersion":
				return $.set({ ...m, naming: "", right: "history" })
			case "UpdatedVersionName":
				return $.set({ ...m, naming: message.name })
			case "SubmittedVersionName": {
				const name = m.naming?.trim() ?? ""
				if (name === "") return $.set({ ...m, naming: null })
				return $.set({ ...m, naming: null, versions: [{ id: `v-${m.nonce.slice(0, 6)}-${m.edit}`, name, author: p.initialFile.me.name, at: p.now }, ...m.versions] })
					.run(SaveVersion.make({ id: p.initialFile.id, name, pages: withPages(m), at: p.now }))
			}
			case "CancelledVersionName":
				return $.set({ ...m, naming: null })
			case "SucceededSaveVersion":
				return $.set(m)
			case "PickedFileMenu":
				if (message.value === "files") return $.set(m).run(Router.push(DesignRoute, DesignRoute.Files({ search: {} })).pipe(Command.asNoop))
				if (message.value === "history") return $.set({ ...m, right: "history" })
				if (message.value === "save-version") return $.set({ ...m, right: "history", naming: "" })
				if (message.value === "comments") return $.set({ ...m, right: "comments" })
				return $.set(m)
			case "PickedPage":
				return message.page === m.page ? $.set(m) : $.set(m).run(Router.push(DesignRoute, DesignRoute.Page({ params: { file: p.initialFile.id, page: message.page } })).pipe(Command.asNoop))
			case "SucceededSave":
				return message.seq === m.saveSeq ? $.set({ ...m, save: "saved" }) : $.set(m)
			case "StoredImage": {
				// the stored address replaces the preview everywhere, undo too, and is saved; it isn't an undo step
				const stored = new Map([[message.preview, message.src]])
				return save({ ...m, canvas: storeImages(m.canvas, stored), pages: m.pages.map((pg) => ({ ...pg, shapes: storedShapes(pg.shapes, stored) })) })
			}
			case "FailedSave":
				return message.seq === m.saveSeq ? $.set({ ...m, save: "failed" }) : $.set(m)
			case "ToggledShare":
				return $.set({ ...m, sharingOpen: message.open })
			case "RequestedShare": {
				const sharing = changeSharing(m.sharing, p.initialFile.team, message.change)
				return sharing === m.sharing ? $.set(m) : $.set({ ...m, sharing }).run(SaveSharing.make({ id: p.initialFile.id, sharing }))
			}
			case "SavedSharing":
				return $.set(m)
			case "RequestedTokens": {
				if (viewOnly) return $.set(m)
				const { tokens, pages } = changeTokens(m.tokens, withPages(m), message.change)
				if (tokens === m.tokens) return $.set(m)
				// a new theme shows at once; a removed one gives way to light
				const tokenMode = message.change._tag === "AddedTheme" ? (tokens.themes?.at(-1)?.id ?? m.tokenMode) : shownTheme(tokens, m.tokenMode)
				const next = { ...m, tokens, tokenMode, tokenNote: null }
				const run = SaveTokens.make({ id: p.initialFile.id, tokens })
				// a rename or removal moves the layers that use the token: the pages save with it
				if (pages === withPages(m)) return $.set(next).run(run)
				const current = pages.find((pg) => pg.id === m.page)
				return save({ ...next, pages, canvas: current === undefined ? m.canvas : { ...m.canvas, shapes: current.shapes }, edit: m.edit + 1 }).run(run)
			}
			case "SavedTokens":
			case "CaughtUpClipboard":
				return $.set({ ...m, clipboardBehind: false })
			case "CopiedTokens":
				return message._tag === "CopiedTokens" ? $.set({ ...m, tokenNote: message.ok ? "Copied the tokens as JSON." : "Couldn't copy." }) : $.set(m)
			case "ToggledImport":
				return $.set({ ...m, importing: message.open ? "" : null, tokenNote: null })
			case "EditedImport":
				return $.set({ ...m, importing: message.text })
			case "PressedImport": {
				const read = m.importing === null ? null : parseTokens(m.importing)
				if (read === null) return $.set({ ...m, tokenNote: "No tokens found. Paste a design tokens JSON document." })
				const tokens = mergeTokens(m.tokens, read)
				const count = read.colors.length + read.numbers.length + read.text.length
				return $.set({ ...m, tokens, importing: null, tokenNote: `Imported ${count} ${count === 1 ? "token" : "tokens"}.` }).run(SaveTokens.make({ id: p.initialFile.id, tokens }))
			}
			case "PressedCopyTokens":
				return $.set(m).run(CopyTokens.make({ json: tokensJson(m.tokens) }))
			case "PickedTokenSource":
				return $.set({ ...m, tokenNote: "Copying…" }).run(LoadTokens.make({ id: message.file }))
			case "LoadedTokens": {
				if (message.tokens === null) return $.set({ ...m, tokenNote: "Couldn’t open that file." })
				const { tokens, added } = copyTokens(m.tokens, message.tokens)
				const note = added === 0 ? `${message.name} has no tokens this file lacks.` : `Copied ${added} ${added === 1 ? "token" : "tokens"} from ${message.name}.`
				return added === 0 && tokens.themes === m.tokens.themes ? $.set({ ...m, tokenNote: note }) : $.set({ ...m, tokens, tokenNote: note }).run(SaveTokens.make({ id: p.initialFile.id, tokens }))
			}
			case "PickedBinding":
				return apply([bindChanges(m.canvas.shapes, m.canvas.selection, message.field, message.token, m.tokens)])
			case "MeasuredWidth": {
				const layout = layoutOf(message.width)
				if (layout === m.layout) return $.set(m)
				return $.set({ ...m, layout, mode: layout === "phone" ? "design" : m.mode, canvas: layout === "phone" && !["select", "hand", "comment"].includes(m.canvas.tool) ? { ...m.canvas, tool: "select" } : m.canvas })
			}
			case "MovedPresence":
				return $.set({ ...m, moved: m.moved + 1 })
			case "Ticked":
				return $.set({ ...m, tick: m.tick + 1 })
		}
	},
	view: (h, m) => {
		const p = h.props
		const file = p.initialFile
		const phone = m.layout === "phone"
		const viewing = m.viewing === null ? null : file.snapshots[m.viewing] ?? null
		const snapshotShapes = viewing === null ? [] : (viewing.find((x) => x.id === m.page)?.shapes ?? [])
		const side = viewing === null ? null : (m.compare ?? null)
		const sceneShapes = viewing === null || side === "after" ? m.canvas.shapes : snapshotShapes
		// comparing: what changed from the version on view to the page now
		const changes = side === null ? [] : outermost(changesBetween(snapshotShapes, m.canvas.shapes), snapshotShapes, m.canvas.shapes)
		const versionName = m.versions.find((v) => v.id === m.viewing)?.name ?? "Earlier version"
		const shapes = resolveTokens(sceneShapes, m.tokens.colors, m.tokenMode, m.tokens)
		const index = indexScene(m.canvas.shapes)
		const sel = viewing === null ? selected(m) : []
		const all = allShapes(m)
		const pageThreads = m.threads.filter((t) => t.page === m.page)
		const peers = file.collaborators.map((c, i) => {
			const thread = m.threads.filter((t) => t.page === m.page)[i]
			const anchor = thread === undefined ? { x: 200 + i * 300, y: 200 } : { x: thread.x + 40, y: thread.y + 60 }
			return { id: c.id, name: c.name.split(" ")[0]!, color: c.color, cursor: m.presenting === null ? peerCursor(anchor, m.moved, i * 2.1) : null, selection: thread?.shape === null || thread?.shape === undefined ? [] : [thread.shape] }
		})
		const tool = m.canvas.tool as CanvasTool
		const canEdit = !phone && viewing === null
		const tokenSwatches = m.tokens.colors.map((t) => ({ name: t.name, color: colorIn(t, m.tokenMode) }))
		const docColors = [...new Set(all.flatMap((s) => (s.fills ?? []).filter((f) => f.token === undefined).map((f) => f.color.toUpperCase())))].slice(0, 16).map((c) => ({ name: c, color: c }))
		const page = m.pages.find((x) => x.id === m.page)
		const savedText = m.save === "saving" ? "Saving…" : m.save === "failed" ? "Couldn't save. Retrying with your next edit." : "Saved"
		const showLeft = m.layout === "desktop" || m.showLayers
		const activeThread = m.threads.find((t) => t.id === m.activeThread)
		const presenting = m.presenting === null ? undefined : index.byId.get(m.presenting)
		const playerShapes = presenting === undefined ? [] : resolveTokens([presenting, ...descendantsOfIndex(index, presenting.id)], m.tokens.colors, m.tokenMode, m.tokens)
		const frames = (index.children.get(null) ?? []).filter((s) => s.kind === "frame" && s.componentSet !== true)
		const run = m.runs[m.runs.length - 1]
		const working = run?.status === "working" && run.page === m.page ? run : undefined
		const generating = working === undefined ? [] : working.frames.map((f) => f.id).slice(Math.max(0, working.frames.findIndex((f) => f.id === working.building)))
		// a finished run's frames wait on the canvas for Keep or Discard, each on its own
		const proposals = run === undefined || run.status === "working" || run.settled || run.page !== m.page ? [] : run.frames.map((f) => f.id).filter((id) => !(run.reviewed ?? []).includes(id))
		const agentPeer = working?.cursor === null || working === undefined ? [] : [{ id: AGENT.id, name: AGENT.name, color: AGENT.color, cursor: working.cursor }]
		const devFrames = m.pages.flatMap((pg) => (pg.id === m.page ? m.canvas.shapes : pg.shapes).filter((s) => (s.parent ?? null) === null && m.dev[s.id] !== undefined).map((s) => ({ page: pg, shape: s, status: m.dev[s.id]! })))

		const leftPanel = h.aside.key("left").attrs({ "aria-label": "Pages and layers", ...sx(styles.left, m.layout !== "desktop" && styles.leftOverlay) }).children(
			h.div.attrs(sx(styles.tabs)).children(SegmentedControl(h, {
				key: "left-tab", label: "Left panel", size: "sm", fullWidth: true, value: m.left,
				options: [{ value: "layers", label: "Layers" }, { value: "assets", label: "Assets" }, { value: "agent", label: "Agent" }],
				onChange: (tab) => FilePageMessage.PickedLeftTab({ tab: tab === "assets" ? "assets" : tab === "agent" ? "agent" : "layers" }),
			})),
			m.left === "layers" && m.mode === "inspect" && h.section.key("ready").attrs({ "aria-label": "Ready for dev", ...sx(styles.pages) }).children(
				h.p.attrs(sx(styles.sectionLabel)).children(`Ready for dev · ${formatNumber(devFrames.filter((d) => d.status === "ready").length, localeOf(h, undefined) ?? "en-US")}`),
				devFrames.length === 0
					? h.p.attrs(sx(styles.panelHint)).children("Select a frame and mark it ready, so developers know what to build.")
					: devFrames.map((d) => h.button.key(d.shape.id).attrs({ type: "button", ...sx(styles.devRow) }).on("click", FilePageMessage.ClickedAsset({ id: d.shape.id })).children(
						h.span.attrs(sx(styles.devName)).children(d.shape.name),
						Badge(h, { tone: d.status === "ready" ? "success" : "neutral", size: "sm" }).children(d.status === "ready" ? "Ready" : "Completed"),
					)),
			),
			m.left === "layers"
				? [
					h.nav.key("pages").attrs({ "aria-label": "Pages", ...sx(styles.pages) }).children(
						h.div.attrs(sx(styles.sectionHead)).children(
							h.p.attrs(sx(styles.sectionLabel)).children("Pages"),
							canEdit && h.button.attrs({ type: "button", "aria-label": "Add page", title: "Add page", ...sx(styles.iconButton) }).on("click", FilePageMessage.ClickedAddPage()).children("+"),
						),
						PageList(h, m, canEdit, p.initialFile.id),
					),
					h.div.key("tree").attrs(sx(styles.tree)).children(LayerTree(h, {
						key: `layers-${m.page}`,
						props: { label: `Layers on ${page?.name ?? "page"}`, shapes: sceneShapes, selection: m.canvas.selection, readOnly: !canEdit, agentId: "design-layers" },
						onEmit: (event) => FilePageMessage.RequestedLayers({ event: event as never }),
					})),
				]
				: m.left === "agent"
				? AgentPanel(h, m, canEdit)
				: h.div.key("assets").attrs(sx(styles.assets)).children(
					h.p.attrs(sx(styles.sectionLabel)).children("Components"),
					m.pages.flatMap((pg) => (pg.id === m.page ? m.canvas.shapes : pg.shapes).filter((s) => s.componentSet === true || (s.kind === "component" && (s.parent ?? null) === null)))
						.map((s) => {
							// a set inserts its first variant
							const main = s.componentSet === true ? all.find((x) => x.parent === s.id && x.kind === "component") : s
							return h.div.key(s.id).attrs(sx(styles.assetRow)).children(
								h.button.attrs({ type: "button", title: `Go to ${s.name}`, ...sx(styles.assetButton) }).on("click", FilePageMessage.ClickedAsset({ id: s.id })).children(s.componentSet === true ? `❖ ${s.name}` : `◇ ${s.name}`),
								canEdit && main !== undefined && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Insert ${s.name}` }).on("click", FilePageMessage.ClickedInsertInstance({ id: main.id })).children("Insert"),
							)
						}),
					tokenEditor(h, m.tokens, m.tokenMode, canEdit, m.importing, m.tokenNote, (AsyncResult.isSuccess(h.queries.library) ? h.queries.library.value.files : []).filter((f) => f.id !== p.initialFile.id && !f.trashed)),
				),
		)

		const exportSection = h.div.key("export").attrs(sx(styles.group)).children(
			h.h3.attrs(sx(styles.groupTitle)).children("Export"),
			h.p.attrs(sx(styles.hint)).children(sel.length === 0 ? "The whole page." : sel.length === 1 ? sel[0]!.name : `${sel.length} layers`),
			SegmentedControl(h, { key: "export-format", label: "Format", size: "sm", fullWidth: true, value: m.exportFormat, options: exportFormats.map((f) => ({ value: f, label: formatNames[f] })), onChange: (format) => FilePageMessage.PickedExportFormat({ format: exportFormats.find((f) => f === format) ?? "png" }) }),
			// a vector has no pixel size
			m.exportFormat !== "svg" && m.exportFormat !== "pdf" && SegmentedControl(h, { key: "export-scale", label: "Size", size: "sm", fullWidth: true, value: String(m.exportScale), options: [{ value: "1", label: "1x" }, { value: "2", label: "2x" }, { value: "3", label: "3x" }], onChange: (scale) => FilePageMessage.PickedExportScale({ scale: scale === "1" ? 1 : scale === "3" ? 3 : 2 }) }),
			h.div.attrs(sx(styles.actionsRow)).children(
				Button(h, { size: "sm" }).on("click", FilePageMessage.ClickedExport()).children(`Export ${formatNames[m.exportFormat]}`),
				Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.ClickedCopyImage()).children("Copy as PNG"),
			),
			// as code a developer starts from: the page with its CSS, or a component
			SegmentedControl(h, { key: "code-target", label: "Code", size: "sm", fullWidth: true, value: m.codeTarget, options: codeTargets.map((c) => ({ value: c, label: c === "webcomponent" ? "Element" : c === "effect" ? "Effect" : codeNames[c] })), onChange: (target) => FilePageMessage.PickedCodeTarget({ target: codeTargets.find((c) => c === target) ?? "html" }) }),
			h.div.attrs(sx(styles.actionsRow)).children(
				Button(h, { size: "sm" }).on("click", FilePageMessage.ClickedExportCode({ copy: false })).children(`Export ${m.codeTarget === "webcomponent" ? "web component" : codeNames[m.codeTarget]}`),
				Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.ClickedExportCode({ copy: true })).children("Copy code"),
			),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.hint) }).children(m.exported),
		)
		const designPanel = () => {
			if (m.mode === "inspect") {
				const s = sel[0] ?? null
				const top = s === null ? undefined : topFrameOf(index, s.id)
				const status = top === undefined ? undefined : m.dev[top.id]
				return [top !== undefined && top.kind === "frame" && h.div.key("dev").attrs(sx(styles.group)).children(
					h.div.attrs(sx(styles.devHead)).children(
						h.h3.attrs(sx(styles.groupTitle, styles.devName)).children(top.name),
						status !== undefined && Badge(h, { tone: status === "ready" ? "success" : "neutral", size: "sm", dot: true }).children(status === "ready" ? "Ready for dev" : "Completed"),
					),
					h.p.attrs(sx(styles.hint)).children(status === undefined ? "In design. Mark it ready when developers can build it." : status === "ready" ? "Developers can build this frame. Mark it completed once it ships." : "Built and shipped."),
					!phone && h.div.attrs(sx(styles.actionsRow)).children(
						status === undefined && Button(h, { size: "sm", tone: "primary" }).on("click", FilePageMessage.PickedDevStatus({ frame: top.id, status: "ready" })).children("Mark ready for dev"),
						status === "ready" && Button(h, { size: "sm" }).on("click", FilePageMessage.PickedDevStatus({ frame: top.id, status: "completed" })).children("Mark as completed"),
						status !== undefined && Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.PickedDevStatus({ frame: top.id, status: null })).children("Back to design"),
					),
				), InspectPanel(h, {
					shape: s === null ? null : resolveTokens([s], m.tokens.colors, m.tokenMode, m.tokens)[0]!,
					parent: s === null ? null : index.byId.get(s.parent ?? "") ?? null,
					...(s?.component !== undefined && { main: all.find((x) => x.id === s.component)! }),
					format: m.codeFormat,
					onFormat: (format) => FilePageMessage.PickedCodeFormat({ format }),
				})]
			}
			if (m.mode === "prototype") {
				const s = sel[0]
				if (s === undefined) return h.p.attrs(sx(styles.empty)).children(m.wires.length === 0 ? "Select a layer, then drag its + onto a frame to link them." : `${m.wires.length === 1 ? "1 link" : `${m.wires.length} links`} on this page. Select a layer to change its link, or press Present.`)
				const wire = m.wires.find((w) => w.from === s.id)
				const field = <C extends View.Input<FilePageMessage>>(id: string, label: string, control: C) =>
					h.div.key(id).attrs(sx(styles.fieldRow)).children(h.label.attrs({ for: id, ...sx(styles.hint) }).children(label), control)
				return h.div.attrs(sx(styles.group)).children(
					h.div.attrs(sx(styles.devHead)).children(
						h.h3.attrs(sx(styles.groupTitle)).children("Interaction"),
						wire !== undefined && h.span.attrs(sx(styles.hint)).children(s.name),
					),
					wire !== undefined && field("link-trigger", "Trigger", h.select.attrs({ id: "link-trigger", ...sx(styles.select) })
						.on("change", ({ value }) => FilePageMessage.PickedTrigger({ from: s.id, trigger: value === "delay" ? "delay" : "tap" }))
						.children((["tap", "delay"] as const).map((t) => h.option.key(t).attrs({ value: t }).selected(wire.trigger === t).children(triggerNames[t])))),
					wire?.trigger === "delay" && h.div.key("delay").attrs(sx(styles.fieldRow)).children(
						h.label.attrs({ for: "link-delay", ...sx(styles.hint) }).children("Delay (ms)"),
						h.input.attrs({ id: "link-delay", type: "number", min: "0", step: "100", inputmode: "numeric", ...sx(styles.select, styles.number) }).value(String(wire.delay))
							.on("change", ({ value }) => FilePageMessage.EditedDelay({ from: s.id, delay: Number(value) || 0 })),
					),
					field("link-target", wire === undefined ? "On tap, navigate to" : "Navigate to", h.select.attrs({ id: "link-target", ...sx(styles.select) })
						.on("change", ({ value }) => FilePageMessage.PickedLinkTarget({ from: s.id, to: value }))
						.children(
							h.option.attrs({ value: "" }).selected(wire === undefined).children("None"),
							frames.filter((f) => f.id !== s.id).map((f) => h.option.key(f.id).attrs({ value: f.id }).selected(wire?.to === f.id).children(f.name)),
						)),
					wire !== undefined && field("link-animation", "Animation", h.select.attrs({ id: "link-animation", ...sx(styles.select) })
						.on("change", ({ value }) => FilePageMessage.PickedAnimation({ from: s.id, animation: value === "instant" ? "instant" : value === "dissolve" ? "dissolve" : value === "slide" ? "slide" : "smart" }))
						.children((["instant", "dissolve", "slide", "smart"] as const).map((a) => h.option.key(a).attrs({ value: a }).selected(wire.animation === a).children(animationNames[a])))),
					wire !== undefined && h.div.attrs(sx(styles.actionsRow)).children(
						Button(h, { size: "sm" }).on("click", FilePageMessage.ClickedPresent()).children("Preview"),
						Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.ClickedRemoveLink({ id: wire.id })).children("Remove link"),
					),
				)
			}
			if (sel.length === 0) {
				return [
					h.div.key("page").attrs(sx(styles.group)).children(
						h.h3.attrs(sx(styles.groupTitle)).children(page?.name ?? "Page"),
						h.p.attrs(sx(styles.hint)).children("Select a layer to edit it. Press F to draw a frame, R for a rectangle, T for text."),
					),
					h.div.key("mode").attrs(sx(styles.group)).children(
						h.h3.attrs(sx(styles.groupTitle)).children("Theme"),
						themeSwitch(h, "token-theme-right", m.tokens, m.tokenMode, canEdit),
					),
					exportSection,
				]
			}
			const one = sel.length === 1 ? sel[0]! : null
			const variants = one?.component === undefined ? null : variantsOf(all, one.component)
			const main = one?.component === undefined ? undefined : all.find((x) => x.id === one.component)
			return [...DesignInspector(h, {
				// as drawn: a bound field reads its token's value
				shapes: resolveTokens(sel, m.tokens.colors, m.tokenMode, m.tokens),
				parents: sel.map((s) => index.byId.get(s.parent ?? "") ?? null),
				mainName: main === undefined ? undefined : variants !== null ? variants.set.name : main.name,
				variants: variants?.props,
				currentVariant: main?.variant,
				openPaint: m.openPaint,
				paintStop: m.paintStop,
				swatches: docColors,
				tokens: tokenSwatches,
				numberTokens: m.tokens.numbers,
				textTokens: m.tokens.text,
				overrides: [...new Set(sel.flatMap((x) => overridesOf(all, x)))],
				canCreateComponent: canEdit && sel.every((x) => x.kind !== "component" && x.kind !== "instance" && x.componentSet !== true),
				on: inspectorEvents,
			}), exportSection]
		}

		const rightPanel = h.aside.key("right").attrs({ "aria-label": "Properties", ...sx(styles.right, phone && styles.rightSheet) }).onMount(FocusComposer({ open: m.draftPin === null ? "" : `${m.draftPin.x},${m.draftPin.y}` })).children(
			!phone && h.div.attrs(sx(styles.rightHead)).children(SegmentedControl(h, {
				key: "right-tab", label: "Right panel", size: "sm", fullWidth: true, value: m.right,
				options: [{ value: "design", label: "Properties" }, { value: "comments", label: "Comments" }, { value: "history", label: "History" }],
				onChange: (tab) => FilePageMessage.PickedRightTab({ tab: tab === "comments" ? "comments" : tab === "history" ? "history" : "design" }),
			})),
			m.right === "design" && designPanel(),
			m.right === "comments" && [
				h.div.key("comments-head").attrs(sx(styles.rightHead)).children(
					h.span.attrs(sx(styles.groupTitle)).children(m.draftPin !== null ? "New comment" : activeThread !== undefined ? "Thread" : `${pageThreads.filter((t) => t.resolved !== true).length} open on this page`),
					(activeThread !== undefined || m.draftPin !== null || phone) && Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.ClickedCloseThread()).children("Close"),
				),
				Comments(h, {
					key: m.draftPin !== null ? "comments-new" : `comments-${m.activeThread ?? "all"}`,
					props: {
						label: `Comments on ${page?.name ?? "page"}`,
						agentId: "design-comments",
						threads: m.draftPin !== null ? [] : activeThread !== undefined ? [activeThread] : pageThreads.filter((t) => t.resolved !== true),
						me: { id: file.me.id, name: file.me.name, kind: file.me.kind },
						mentionables: file.collaborators.map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
						can: ["comment", "resolve"],
						newThread: m.draftPin !== null,
						empty: "No open comments. Press C and click the canvas to add one.",
						outcomes: m.outcomes,
						now: p.now,
					},
					onEmit: (event) => FilePageMessage.RequestedComments({ event }),
				}),
			],
			m.right === "history" && [
				m.naming !== null
					? h.div.key("naming").attrs(sx(styles.group)).children(
						h.label.attrs({ for: "version-name", ...sx(styles.groupTitle) }).children("Name this version"),
						h.input.attrs({ id: "version-name", type: "text", placeholder: "Handoff — sprint 15", ...sx(styles.nameInput) }).value(m.naming)
							.on("input", ({ value }) => FilePageMessage.UpdatedVersionName({ name: value }))
							.on("keydown", ({ key }) => (key === "Enter" ? FilePageMessage.SubmittedVersionName() : key === "Escape" ? FilePageMessage.CancelledVersionName() : undefined), { preventDefault: true }),
						h.div.attrs(sx(styles.tabs)).children(
							Button(h, { size: "sm", tone: "primary" }).on("click", FilePageMessage.SubmittedVersionName()).children("Save version"),
							Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.CancelledVersionName()).children("Cancel"),
						),
					)
					: !phone && h.div.key("save-version").attrs(sx(styles.tabs)).children(Button(h, { size: "sm" }).on("click", FilePageMessage.ClickedNameVersion({ id: null })).children("Save version")),
				side !== null && h.section.key("changes").attrs({ "aria-label": "Changes", ...sx(styles.changes) }).children(
					h.h3.attrs(sx(styles.groupTitle)).children(`${versionName} → now · ${tally(changes)}`),
					h.ul.attrs(sx(styles.changeList)).children(changes.map((c) => h.li.key(`${c.mark}-${c.id}`).children(
						h.button.attrs({ type: "button", "data-mark": c.mark, ...sx(styles.change) }).on("click", FilePageMessage.ClickedChange({ id: c.id, mark: c.mark })).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.changeDot, changeDot[c.mark]) }),
							h.span.attrs(sx(styles.changeName)).children(c.name),
							h.span.attrs(sx(styles.changeText)).children(c.text),
						),
					))),
				),
				VersionHistory(h, {
					versions: m.versions,
					current: m.viewing,
					open: m.openRuns,
					now: p.now,
					onCurrentChange: (id) => FilePageMessage.PickedVersion({ id }),
					onToggleRun: (first) => FilePageMessage.ToggledVersionRun({ first }),
					...(!phone && { onRestore: (id: string) => FilePageMessage.ClickedRestore({ id }) }),
				}),
			],
		)

		const showRight = !phone || m.activeThread !== null || m.draftPin !== null || m.right !== "design"

		// keys pressed on the panels' rows and buttons reach the canvas: undo right after a drag in the layers
		return h.div.attrs({ "data-design-file": "", "data-canvas-keys": "", ...sx(styles.root) }).onMount(MeasureWidth()).children(
			h.header.attrs(sx(styles.top)).children(
				h.a.attrs({ href: filesHref(), "aria-label": "All files", title: "All files", ...sx(styles.home) }).children(
					h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
						h.path.attrs({ d: "M2.5 2.5h4.5v4.5h-4.5zM9 2.5h4.5v4.5h-4.5zM2.5 9h4.5v4.5h-4.5zM9 9h4.5v4.5h-4.5z", stroke: "currentColor", "stroke-width": "1.4", "stroke-linejoin": "round" }),
					),
				),
				m.layout !== "desktop" && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-expanded": m.showLayers ? "true" : "false" }).on("click", FilePageMessage.ToggledLayers()).children("Layers"),
				Menu(h, {
					key: "file-menu",
					props: {
						label: "File",
						emphasis: "ghost",
						size: "sm",
						entries: [
							{ _tag: "Item", value: "files", label: "Back to files" },
							{ _tag: "Separator" },
							{ _tag: "Item", value: "history", label: "Version history" },
							{ _tag: "Item", value: "save-version", label: "Save version…", disabled: phone },
							{ _tag: "Item", value: "comments", label: "Comments" },
							...(m.layout !== "desktop" ? [{ _tag: "Separator" as const }, { _tag: "Radio" as const, group: "page", label: "Pages", value: m.page, options: m.pages.map((pg) => ({ value: pg.id, label: pg.name })) }] : []),
						],
					},
					onEmit: (event) => (event._tag === "RequestedPick" ? FilePageMessage.PickedFileMenu({ value: event.value }) : event._tag === "RequestedPickRadio" ? FilePageMessage.PickedPage({ page: event.value }) : undefined),
				}),
				h.div.attrs(sx(styles.file)).children(
					h.span.attrs(sx(styles.fileName)).children(file.name),
					h.span.attrs({ role: "status", ...sx(styles.fileMeta) }).children(phone ? `${file.project} · View only` : `${file.project} · ${page?.name ?? ""} · ${savedText}`),
				),
				h.div.attrs(sx(styles.spacer)),
				// on a tablet the toolbar keeps its tools, and the mode moves up here
				m.layout === "tablet" && SegmentedControl(h, { key: "mode-top", label: "Mode", size: "sm", value: m.mode, options: [{ value: "design", label: "Design" }, { value: "prototype", label: "Prototype" }, { value: "inspect", label: "Inspect" }], onChange: (mode) => FilePageMessage.PickedMode({ mode: mode === "prototype" ? "prototype" : mode === "inspect" ? "inspect" : "design" }) }),
				h.div.attrs({ role: "group", "aria-label": "People in this file", ...sx(styles.faces) }).children(
					[...file.collaborators, file.me].map((c) => h.span.key(c.id).attrs({ title: c.name, ...sx(styles.face) }).children(Avatar(h, { id: c.id, name: c.name }, 24))),
				),
				!phone && Button(h, { size: "sm" }).on("click", FilePageMessage.ClickedPresent()).children("Present"),
				Button(h, { size: "sm", tone: "primary" }).on("click", FilePageMessage.ToggledShare({ open: true })).children("Share"),
				Share(h, {
					key: "share",
					props: {
						objectName: file.name,
						agentId: `design-tool-share:${file.id}`,
						roles: fileRoles,
						maxRole: "owner",
						defaultRole: "edit",
						entries: m.sharing.entries,
						candidates: shareCandidates(m.sharing, file.team),
						inviteEmails: true,
						keepOne: { role: "owner", message: "A file needs an owner." },
						can: ["manage"],
						layout: "dialog",
						open: m.sharingOpen,
						link: fileLink(file.id),
						general: fileGeneral(m.sharing.general),
					},
					onEmit: {
						RequestedAdd: ({ id, role }) => FilePageMessage.RequestedShare({ change: { _tag: "RequestedAdd", id, role } }),
						RequestedRole: ({ id, role }) => FilePageMessage.RequestedShare({ change: { _tag: "RequestedRole", id, role } }),
						RequestedRemove: ({ id }) => FilePageMessage.RequestedShare({ change: { _tag: "RequestedRemove", id } }),
						RequestedGeneral: ({ value }) => FilePageMessage.RequestedShare({ change: { _tag: "RequestedGeneral", value } }),
						RequestedInvite: ({ emails, role }) => FilePageMessage.RequestedShare({ change: { _tag: "RequestedInvite", emails, role } }),
						RequestedInviteLink: () => undefined,
						RequestedClose: () => FilePageMessage.ToggledShare({ open: false }),
					},
				}),
			),
			h.div.attrs(sx(styles.body, m.layout === "tablet" && styles.bodyTablet, phone && styles.bodyPhone)).children(
				showLeft && leftPanel,
				h.main.key("stage").attrs({ "aria-label": "Canvas", ...sx(styles.stage) }).children(
					ContextMenu(h, {
						key: "canvas-menu",
						state: m.canvasMenu,
						onStateChange: (menu) => FilePageMessage.ChangedCanvasMenu({ menu }),
						entries: canvasMenuEntries({ selection: selected(m), empty: m.canvas.shapes.length === 0, clipboard: { full: m.clipboard.shapes.length > 0 }, components: true }),
						onSelect: (event) => (event._tag === "RequestedPick" ? canvasMenuMessage(m, event.value) : undefined),
						disabled: !canEdit || m.mode !== "design",
						view: (area) => area(h.div, undefined, styles.canvasArea).children(
							CanvasViewport(h, {
								key: `canvas-${m.page}`,
								props: {
									label: `${file.name}, ${page?.name ?? ""}`,
									shapes,
									selection: viewing === null ? m.canvas.selection : [],
									tool: viewing === null ? tool : "select",
									mode: viewing !== null ? "inspect" : m.mode,
									can: canEdit ? ["edit", "comment"] : ["comment"],
									peers: [...peers, ...agentPeer],
									generating,
									proposals,
									...(side !== null && { marks: marksOn(changes, side) }),
									pins: pageThreads.filter((t) => t.resolved !== true).map((t) => ({ id: t.id, x: t.x, y: t.y, author: t.comments[0]?.actor.name ?? "", color: file.collaborators.find((c) => c.id === t.comments[0]?.actor.id)?.color ?? file.me.color, count: t.comments.length, preview: t.comments[0]?.body ?? "" })),
									activePin: m.activeThread,
									wires: m.wires,
									reveal: m.reveal,
									show: m.show ?? null,
									clipboardBehind: m.clipboardBehind === true,
									// a picture dropped or pasted shows from the device while it's stored
									uploads: true,
									rulers: !phone,
									// the toolbar floats at the top (at the bottom on a phone), the prompt at the bottom
									insets: phone ? { bottom: 64 } : { top: 60, bottom: canEdit ? 64 : 0 },
									guides: page?.guides ?? [],
									idPrefix: `${file.id}-${m.nonce.slice(0, 4)}`,
									agentId: "design-canvas",
								},
								onEmit: (event) => FilePageMessage.RequestedCanvas({ event }),
							})
						),
					}),
					h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.banner) }).children(
						viewing === null ? (m.lost == null ? null : [
							`Someone removed what you were typing in. You had: “${m.lost}”`,
							Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.DismissedLost()).children("Dismiss"),
						])
						: side !== null ? [
							SegmentedControl(h, { key: "compare-side", label: "Side", size: "sm", value: side, options: [{ value: "before", label: `Before · ${versionName}` }, { value: "after", label: "After · Now" }], onChange: (v) => FilePageMessage.PickedCompare({ side: v === "after" ? "after" : "before" }) }),
							h.span.attrs(sx(styles.tally)).children(tally(changes)),
							Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.PickedCompare({ side: null })).children("Done"),
						]
						: [`Viewing ${m.versions.find((v) => v.id === m.viewing)?.name ?? "an earlier version"}`,
							Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.PickedCompare({ side: "before" })).children("Compare with now"),
							!phone && Button(h, { size: "sm" }).on("click", FilePageMessage.ClickedRestore({ id: m.viewing! })).children("Restore"),
							Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.ClickedBackToCurrent()).children("Back to current")],
					),
					phone && h.div.attrs({ role: "note", ...sx(styles.banner) }).children("View only on small screens. Edit on a computer."),
					canEdit && PromptBar(h, m, working !== undefined || (run !== undefined && !run.settled && run.page === m.page) ? run : undefined),
					h.div.attrs(sx(styles.dock, !phone && styles.dockTop)).children(Toolbar(h, {
						tool: viewing === null ? tool : "select",
						groups: phone ? designTools.filter((g) => g.id === "pointer" || g.id === "comment") : designTools,
						shown: m.shown as Readonly<Record<string, CanvasTool>>,
						onToolChange: (picked) => FilePageMessage.PickedTool({ tool: picked }),
						...(m.layout === "desktop" && { mode: { value: m.mode, options: ["design", "prototype", "inspect"] as const, onChange: (mode: CanvasMode) => FilePageMessage.PickedMode({ mode }) } }),
						...(canEdit && { end: [
							h.button.key("undo").attrs({ type: "button", "aria-label": "Undo", title: "Undo (⌘Z)", ...sx(undoStyles.button) }).disabled(!canUndo(m.canvas.history)).on("click", FilePageMessage.ClickedUndo()).children(UndoIcon(h, false)),
							h.button.key("redo").attrs({ type: "button", "aria-label": "Redo", title: "Redo (⇧⌘Z)", ...sx(undoStyles.button) }).disabled(!canRedo(m.canvas.history)).on("click", FilePageMessage.ClickedRedo()).children(UndoIcon(h, true)),
						] }),
					})),
				),
				showRight && rightPanel,
			),
			presenting !== undefined && h.div.key("player").attrs({ role: "dialog", "aria-label": `Prototype: ${presenting.name}`, ...sx(styles.player) }).children(
				h.div.attrs(sx(styles.playerBar)).children(
					h.div.attrs(sx(styles.actionsRow)).children(
						Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": "Back" }).disabled(m.trail.length === 0).on("click", FilePageMessage.ClickedPlayerBack()).children("‹ Back"),
						h.span.attrs({ role: "status", ...sx(styles.playerTitle) }).children(presenting.name),
					),
					h.div.attrs(sx(styles.actionsRow)).children(
						m.trail.length > 0 && Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.ClickedRestartPrototype()).children("Restart"),
						Button(h, { size: "sm" }).on("click", FilePageMessage.ClickedClosePlayer()).children("Close"),
					),
				),
				h.div.key(`shown-${presenting.id}`).attrs(sx(styles.playerStage, enterStyle(m.wires.find((w) => w.to === presenting.id && m.trail[m.trail.length - 1] !== undefined && topFrameOf(index, w.from)?.id === m.trail[m.trail.length - 1])?.animation))).children(
					CanvasViewport(h, {
						key: "player",
						props: { label: `Prototype, ${presenting.name}`, shapes: playerShapes, selection: [], tool: "select", mode: "inspect", can: [], background: "plain", reveal: `${presenting.id}`, agentId: "design-player" },
						onEmit: (event) => FilePageMessage.RequestedPlayer({ event }),
					}),
				),
			),
		)
	},
})

// --- the agent ------------------------------------------------------------------------------------

/** What happened to a layer, as the canvas outlines it. */
const changeDot = stylex.create({
	added: { backgroundColor: color.success },
	changed: { backgroundColor: color.caution },
	removed: { backgroundColor: color.danger },
})

const agentStyles = stylex.create({
	bar: {
		position: "absolute",
		insetInline: 0,
		bottom: space.lg,
		marginInline: "auto",
		width: "min(540px, calc(100% - 320px))",
		minWidth: 0,
		display: "grid",
		zIndex: 2,
		borderRadius: corner.card,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		overflow: "hidden",
	},
	status: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minWidth: 0,
		paddingBlock: space.xs,
		paddingInlineStart: space.md,
		paddingInlineEnd: space.xs,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.meta,
	},
	chip: { display: "inline-flex", alignItems: "center", gap: space.xs, flexShrink: 0, fontWeight: weight.semibold, color: canvasColor.agent },
	statusText: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.muted, fontVariantNumeric: "tabular-nums" },
	spinner: {
		width: 10,
		height: 10,
		flexShrink: 0,
		borderRadius: corner.pill,
		borderWidth: 1.5,
		borderStyle: "solid",
		borderColor: canvasColor.agent,
		borderTopColor: "transparent",
	},
	dot: { width: 8, height: 8, flexShrink: 0, borderRadius: corner.pill, backgroundColor: canvasColor.agent },
	input: { display: "flex", alignItems: "center", gap: space.xs, padding: space.xs, paddingInlineStart: space.md },
	field: {
		flexGrow: 1,
		minWidth: 0,
		height: { default: density.control, "@media (pointer: coarse)": density.listRow },
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	send: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: { default: density.control, "@media (pointer: coarse)": density.listRow },
		height: { default: density.control, "@media (pointer: coarse)": density.listRow },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: color.accent, ":disabled": color.raised },
		color: { default: color.accentFg, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "default" },
		scale: { default: 1, ":active:not(:disabled)": motion.press },
		transitionProperty: "scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	panel: { display: "grid", alignContent: "start", gap: space.md, padding: space.md, overflowY: "auto", overscrollBehavior: "contain", minHeight: 0, flexGrow: 1, fontSize: font.meta },
	intro: { margin: 0, color: color.muted, lineHeight: leading.body },
	suggestions: { display: "flex", flexWrap: "wrap", gap: space.xs },
	suggestion: {
		minHeight: { default: 28, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover:not(:disabled)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.meta,
		textAlign: "start",
		cursor: { default: "pointer", ":disabled": "default" },
		scale: { default: 1, ":active:not(:disabled)": motion.press },
		transitionProperty: "scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	run: { display: "grid", gap: space.xs, paddingTop: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	ask: { justifySelf: "end", maxWidth: "90%", margin: 0, paddingBlock: space.xs, paddingInline: space.sm, borderRadius: corner.card, backgroundColor: color.raised, overflowWrap: "anywhere", lineHeight: leading.body },
	steps: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none", color: color.muted, lineHeight: leading.body },
	latest: { color: color.fg, fontWeight: weight.medium },
	plan: { display: "grid", gap: space.xxs, padding: space.sm, borderRadius: corner.control, backgroundColor: color.raised },
	planHead: { display: "flex", justifyContent: "space-between", margin: 0, fontWeight: weight.semibold },
	planList: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	planStep: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		width: "100%",
		minHeight: { default: density.chip, "@media (pointer: coarse)": density.listRow },
		padding: 0,
		paddingInline: space.xxs,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover:not(:disabled)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.meta,
		textAlign: "start",
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	planDoing: { color: color.fg, fontWeight: weight.semibold },
	planDone: { color: color.fg },
	planMark: { width: 14, flexShrink: 0, textAlign: "center", color: canvasColor.agent },
	steer: { display: "flex", alignItems: "center", gap: space.xs },
	steerField: {
		flexGrow: 1,
		minWidth: 0,
		height: { default: density.control, "@media (pointer: coarse)": density.listRow },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":focus": color.focusRing },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.meta, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	batchActions: { display: "flex", justifyContent: "flex-end", gap: space.xs },
	variation: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.xs, minWidth: 0 },
	variationName: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	link: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, "@media (hover: hover) and (pointer: fine)": { default: color.muted, ":hover": color.fg } },
		fontFamily: "inherit",
		fontSize: font.meta,
		fontWeight: weight.regular,
		cursor: "pointer",
		textDecorationLine: "underline",
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	worked: { margin: 0, color: color.faint, fontVariantNumeric: "tabular-nums" },
})

const runStatus = (run: AgentRun, tick: number, locale: string) => {
	if (run.status === "working") {
		const building = run.frames.find((f) => f.id === run.building)
		if (building !== undefined) return `Drawing ${building.name} · ${formatNumber(run.layers, locale)} ${run.layers === 1 ? "layer" : "layers"}`
		return run.frames.length > 0 ? `Placing ${run.frames.length} frames` : run.log[run.log.length - 1] ?? "Thinking"
	}
	const left = run.frames.length - (run.reviewed ?? []).length
	const frames = left < run.frames.length ? `${formatNumber(left, locale)} to review` : run.frames.length === 1 ? "1 frame" : `${formatNumber(run.frames.length, locale)} frames`
	return run.status === "stopped" ? `Stopped after ${workedFor(run, tick, locale)} · ${frames}` : `Worked for ${workedFor(run, tick, locale)} · ${frames}`
}

/** After a paste from outside: what came in, what its values map to in the file's tokens, and a press to bind them. */
const ImportNote = (h: Html.H<FilePageMessage>, m: FilePageModel) => {
	const imp = m.imported
	if (imp === undefined || imp === null || imp.page !== m.page) return null
	const map = tokenMap(m.canvas.shapes, imp.layers, m.tokens, m.tokenMode)
	const locale = localeOf(h, undefined) ?? "en-US"
	const count = (n: number, one: string) => `${formatNumber(n, locale)} ${n === 1 ? one : `${one}s`}`
	const summary = imp.mapped !== undefined
		? `Mapped ${count(imp.mapped, "value")} to tokens.`
		: map.matches.length === 0
			? "No values match tokens."
			: `${count(map.matches.length, "value")} match tokens${map.loose > 0 ? `, ${formatNumber(map.loose, locale)} don't` : ""}.`
	return h.div.key("import").attrs({ role: "group", "aria-label": `Imported from ${imp.source}`, "data-import": imp.source, ...sx(importStyles.note) }).children(
		h.div.attrs(sx(importStyles.head)).children(
			h.span.attrs(sx(importStyles.title)).children(`Imported from ${imp.source}`),
			h.span.attrs({ role: "status", ...sx(importStyles.summary) }).children(summary),
			imp.mapped === undefined && map.matches.length > 0 && Button(h, { size: "sm" }).attrs({ "data-map-tokens": "" }).on("click", FilePageMessage.ClickedMapTokens()).children("Map to tokens"),
			Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": "Dismiss the import note" }).on("click", FilePageMessage.DismissedImport()).children(imp.mapped === undefined ? "Dismiss" : "Done"),
		),
		imp.mapped === undefined && map.matches.length > 0 && h.ul.attrs({ "aria-label": "Values to map", ...sx(importStyles.list) }).children(
			map.matches.slice(0, 6).map((x) => h.li.key(`${x.field}:${x.value}`).attrs(sx(importStyles.item)).children(
				x.field === "color" && h.span.attrs({ "aria-hidden": "true", ...sx(importStyles.swatch, importStyles.tint(x.value)) }),
				h.span.attrs(sx(importStyles.label)).children(matchLabel(x)),
			)),
			map.matches.length > 6 && h.li.key("more").attrs(sx(importStyles.item, importStyles.more)).children(`and ${formatNumber(map.matches.length - 6, locale)} more`),
		),
	)
}

const importStyles = stylex.create({
	note: { display: "grid", gap: space.xs, paddingBlock: space.sm, paddingInline: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, fontSize: font.meta },
	head: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	title: { flexShrink: 0, fontWeight: weight.semibold, color: color.fg },
	summary: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.muted, fontVariantNumeric: "tabular-nums" },
	list: { display: "flex", flexWrap: "wrap", gap: space.xs, margin: 0, padding: 0, listStyleType: "none" },
	item: { display: "inline-flex", alignItems: "center", gap: space.xs, paddingBlock: space.xxs, paddingInline: space.sm, borderRadius: corner.pill, backgroundColor: color.hover, color: color.muted, maxWidth: "100%", minWidth: 0 },
	label: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	swatch: { width: 10, height: 10, flexShrink: 0, borderRadius: corner.pill, boxShadow: `inset 0 0 0 1px ${color.line}` },
	more: { backgroundColor: "transparent" },
	tint: (value: string) => ({ backgroundColor: value }),
})

/** The bar at the bottom of the canvas: ask the agent for a design, watch it work, keep or discard it. */
const PromptBar = (h: Html.H<FilePageMessage>, m: FilePageModel, run: AgentRun | undefined) => {
	const working = run?.status === "working"
	return h.div.key("prompt").attrs({ "data-canvas-ui": "", role: "group", "aria-label": "Design agent", ...sx(agentStyles.bar) }).children(
		ImportNote(h, m),
		run !== undefined && h.div.key("status").attrs(sx(agentStyles.status)).children(
			h.span.attrs(sx(agentStyles.chip)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(working ? [agentStyles.spinner, spinning] : agentStyles.dot) }),
				run.title === "" ? "Design agent" : run.title,
			),
			h.span.attrs({ role: "status", ...sx(agentStyles.statusText) }).children(runStatus(run, m.tick, localeOf(h, undefined) ?? "en-US")),
			working
				? Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.ClickedStopAgent()).children("Stop")
				: [
					run.status === "stopped" && run.page === m.page && Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.ResumedAgent({ run: run.id })).children("Resume"),
					run.frames.length > 0 && Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.ClickedDiscardAgent()).children("Revert"),
					Button(h, { size: "sm" }).on("click", FilePageMessage.ClickedKeepAgent()).children(run.frames.length > 0 ? "Keep" : "Close"),
				],
		),
		h.div.key("input").attrs(sx(agentStyles.input)).children(
			h.input.attrs({
				type: "text", "aria-label": "Ask the agent to design", placeholder: working ? "The agent is drawing…" : "Design a settings screen, a paywall, a profile…",
				autocomplete: "off", enterkeyhint: "send", ...sx(agentStyles.field),
			}).value(m.prompt).disabled(working)
				.on("input", ({ value }) => FilePageMessage.UpdatedPrompt({ prompt: value }))
				.on("keydown", ({ key }) => (key === "Enter" ? FilePageMessage.SubmittedPrompt({ prompt: m.prompt }) : undefined), { preventDefault: true }),
			h.button.attrs({ type: "button", "aria-label": "Send", title: "Send (Enter)", ...sx(agentStyles.send) }).disabled(working || m.prompt.trim() === "")
				.on("click", FilePageMessage.SubmittedPrompt({ prompt: m.prompt }))
				.children(h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w200) }).children(h.path.attrs({ d: "M12 19V5m-6 6 6-6 6 6" }))),
		),
	)
}

/** The selected image layer, for the image studio to work on. */
const imageSourceOf = (m: FilePageModel) => {
	const s = m.canvas.selection.length === 1 ? m.canvas.shapes.find((x) => x.id === m.canvas.selection[0]) : undefined
	return s === undefined || s.kind !== "image" || s.src === undefined ? null : { src: s.src, w: s.w, h: s.h, name: s.name }
}

/** The selected frame or shape, for the studio to fill. */
const fillTargetOf = (m: FilePageModel) => {
	const s = m.canvas.selection.length === 1 ? m.canvas.shapes.find((x) => x.id === m.canvas.selection[0]) : undefined
	return s === undefined || !fillable(s.kind) ? null : { id: s.id, name: s.name, w: s.w, h: s.h }
}

/** The Agent tab: what to ask, and what the agent did, newest last. */
const AgentPanel = (h: Html.H<FilePageMessage>, m: FilePageModel, canEdit: boolean) => {
	const working = m.runs.some((r) => r.status === "working")
	return h.div.key("agent").attrs(sx(agentStyles.panel)).children(
		h.p.attrs(sx(agentStyles.intro)).children("Ask for a screen and the agent draws it on this page in three themes, with the file's colors and components. Stop, steer or resume it as it goes, then keep or revert the run."),
		h.div.attrs({ role: "group", "aria-label": "Suggestions", ...sx(agentStyles.suggestions) }).children(
			suggestions.map((text) => h.button.key(text).attrs({ type: "button", ...sx(agentStyles.suggestion) }).disabled(!canEdit || working).on("click", FilePageMessage.SubmittedPrompt({ prompt: text })).children(text)),
		),
		h.div.attrs(sx(agentStyles.suggestions)).children(Button(h, { size: "sm" }).disabled(working).on("click", FilePageMessage.ClickedCritique()).children(m.review?.page === m.page ? "Critique again" : "Critique this page")),
		m.review !== null && m.review.page === m.page && ReviewList(h, m.review, canEdit),
		m.runs.map((run) => BatchCard(h, m, run, canEdit)),
		ImageStudio(h, {
			key: "studio",
			props: { source: imageSourceOf(m), layer: fillTargetOf(m), canEdit, made: m.studioMade ?? [] },
			onEmit: (event) => (event._tag === "Made" ? FilePageMessage.MadeImages({ images: event.images }) : event._tag === "RequestedAdd" ? FilePageMessage.AddedImage({ image: event.image }) : FilePageMessage.UsedImage({ image: event.image })),
		}),
	)
}

/** Steps listed at most; older ones are summed up. */
const SHOWN_STEPS = 6

/**
 * One run as a batch: the ask, the plan (a frame a step, marked as it goes), the latest steps, and
 * its controls. Going: a note steers it. Stopped: Resume picks up past what's drawn. Done: Keep or
 * Revert the whole batch.
 */
const BatchCard = (h: Html.H<FilePageMessage>, m: FilePageModel, run: AgentRun, canEdit: boolean) => {
	const working = run.status === "working"
	const plan = planOf(run.frames, run.drawn ?? [], run.building, working)
	const shown = run.log.slice(-SHOWN_STEPS)
	const here = run.page === m.page
	const latest = m.runs[m.runs.length - 1]?.id === run.id
	const steering = canEdit && here && latest && !run.settled && (working || run.status === "stopped")
	const variations = working || run.settled ? [] : variationsOf(run.frames, run.reviewed ?? [])
	return h.section.key(run.id).attrs({ "aria-label": run.prompt, "data-batch": run.status, ...sx(agentStyles.run) }).children(
		h.p.attrs(sx(agentStyles.ask)).children(run.prompt),
		plan.length > 0 && h.div.attrs(sx(agentStyles.plan)).children(
			h.p.attrs(sx(agentStyles.planHead)).children(h.span.children("Plan"), h.span.attrs(sx(agentStyles.worked)).children(planProgress(plan))),
			h.ol.attrs({ "aria-label": "Plan", ...sx(agentStyles.planList) }).children(plan.map((step) => h.li.key(step.id).attrs({ "data-status": step.status }).children(
				h.button.attrs({ type: "button", title: "Show this frame", "aria-label": `${step.name}, ${step.status === "doing" ? "drawing" : step.status === "done" ? "done" : "to do"}`, ...sx(agentStyles.planStep, step.status === "doing" && agentStyles.planDoing, step.status === "done" && agentStyles.planDone) })
					.disabled(!here)
					.on("click", FilePageMessage.ClickedPlanStep({ id: step.id }))
					.children(h.span.attrs({ "aria-hidden": "true", ...sx(agentStyles.planMark) }).children(markOf(step.status)), h.span.children(step.name)),
			))),
		),
		variations.length > 1 && canEdit && here && h.div.key("variations").attrs({ role: "group", "aria-label": "Variations", ...sx(agentStyles.plan) }).children(
			h.p.attrs(sx(agentStyles.planHead)).children(
				h.span.children(`${variations.length} variations`),
				h.button.attrs({ type: "button", ...sx(agentStyles.link) }).on("click", FilePageMessage.ComparedVariations({ run: run.id })).children("Side by side"),
			),
			variations.map((f) => h.div.key(f.id).attrs(sx(agentStyles.variation)).children(
				h.span.attrs(sx(agentStyles.variationName)).children(f.name),
				Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Keep only ${f.name}` }).on("click", FilePageMessage.KeptVariation({ run: run.id, id: f.id })).children("Keep this one"),
			)),
		),
		h.ol.attrs({ "aria-label": "Steps", "aria-live": working ? "polite" : "off", ...sx(agentStyles.steps) }).children(
			run.log.length > shown.length && h.li.key("earlier").attrs(sx(agentStyles.worked)).children(`and ${run.log.length - shown.length} earlier`),
			shown.map((line, i) => h.li.key(`${run.log.length - shown.length + i}`).attrs(sx(working && i === shown.length - 1 && agentStyles.latest)).children(line)),
		),
		h.p.attrs(sx(agentStyles.worked)).children(run.outcome === "kept" ? `Kept · ${runStatus(run, m.tick, localeOf(h, undefined) ?? "en-US")}` : run.outcome === "reverted" ? "Reverted" : runStatus(run, m.tick, localeOf(h, undefined) ?? "en-US")),
		steering && h.div.key("steer").attrs(sx(agentStyles.steer)).children(
			h.input.attrs({
				type: "text", "aria-label": working ? "Steer the agent" : "Note for the agent", placeholder: working ? "Steer: “warmer colors”, “skip dark”…" : "Add a note, or resume as it was",
				autocomplete: "off", enterkeyhint: "send", ...sx(agentStyles.steerField),
			}).value(m.steer ?? "")
				.on("input", ({ value }) => FilePageMessage.UpdatedSteer({ note: value }))
				.on("keydown", ({ key }) => (key === "Enter" ? FilePageMessage.ResumedAgent({ run: run.id }) : undefined), { preventDefault: true }),
			Button(h, { size: "sm", emphasis: working ? "ghost" : "solid" }).disabled(working && (m.steer ?? "").trim() === "").on("click", FilePageMessage.ResumedAgent({ run: run.id })).children(working ? "Steer" : "Resume"),
		),
		canEdit && here && !run.settled && h.div.key("actions").attrs(sx(agentStyles.batchActions)).children(
			working
				? Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.ClickedStopAgent()).children("Stop")
				: [
					run.frames.length > 0 && Button(h, { size: "sm", emphasis: "ghost" }).on("click", FilePageMessage.RevertedBatch({ run: run.id })).children("Revert"),
					Button(h, { size: "sm" }).on("click", FilePageMessage.KeptBatch({ run: run.id })).children("Keep"),
				],
		),
	)
}

/** A critique's findings, each a card with its fix, then colors to make tokens of. */
const ReviewList = (h: Html.H<FilePageMessage>, review: Review, canEdit: boolean) => {
	const open = pendingOf(review)
	const shown = shownOf(review)
	const onFinding = only<typeof SuggestEvents.Type, FilePageMessage>({
		RequestedAccept: ({ id }) => FilePageMessage.DecidedFinding({ id, fix: true }),
		RequestedDismiss: ({ id }) => FilePageMessage.DecidedFinding({ id, fix: false }),
		RequestedAction: ({ id }) => FilePageMessage.ClickedShowFinding({ id }),
	})
	const onComponent = only<typeof SuggestEvents.Type, FilePageMessage>({
		RequestedAccept: ({ id }) => FilePageMessage.DecidedComponentSuggestion({ id, accept: true }),
		RequestedDismiss: ({ id }) => FilePageMessage.DecidedComponentSuggestion({ id, accept: false }),
	})
	const onToken = only<typeof SuggestEvents.Type, FilePageMessage>({
		RequestedAccept: ({ id }) => FilePageMessage.DecidedTokenSuggestion({ id, accept: true }),
		RequestedDismiss: ({ id }) => FilePageMessage.DecidedTokenSuggestion({ id, accept: false }),
	})
	return h.section.key(`review-${review.page}`).attrs({ "aria-label": "Critique", ...sx(agentStyles.run) }).children(
		open.findings.length + open.suggestions.length + open.components.length === 0 && h.p.attrs(sx(agentStyles.worked)).children(reviewDone(review)),
		shown.findings.map(({ finding: f, status }) => Suggest(h, {
			key: f.id,
			props: {
				id: f.id, agentId: `finding:${f.id}`, field: "Fix", value: { value: f.id, label: f.fixLabel ?? "Fix" }, status, layout: "card",
				title: f.title, reason: f.detail, source: "Critique", acceptLabel: f.fixLabel ?? "Fix", ...(canEdit && f.fix.length > 0 ? {} : { can: [] }),
				actions: [{ id: "show", label: f.layers.length > 1 ? "Select them" : "Select it" }],
			},
			onEmit: onFinding,
		})),
		shown.suggestions.map(({ suggestion: x, status }) => Suggest(h, {
			key: x.id,
			props: {
				id: x.id, agentId: `token-suggestion:${x.id}`, field: "Token", value: { value: x.name, label: x.name }, status, layout: "card",
				title: status === "accepted" ? `Added ${x.name}` : `Make ${x.value} a token`, reason: x.reason, source: "Critique", acceptLabel: `Add ${x.name}`, ...(canEdit ? {} : { can: [] }),
			},
			onEmit: onToken,
		})),
		shown.components.map(({ suggestion: x, status }) => Suggest(h, {
			key: x.id,
			props: {
				id: x.id, agentId: `component-suggestion:${x.id}`, field: "Component", value: { value: x.name, label: x.name }, status, layout: "card",
				title: status === "accepted" ? `Made ${x.name} a component` : `Make ${x.name} a component`, reason: x.reason, source: "Critique", acceptLabel: "Make component", ...(canEdit ? {} : { can: [] }),
			},
			onEmit: onComponent,
		})),
	)
}

/** How a frame comes in when the prototype moves to it. Reduced motion keeps the fade. */
const enterStyle = (animation: Animation | undefined) =>
	animation === "dissolve" ? enter.dissolve : animation === "slide" ? enter.slide : animation === "smart" ? enter.smart : null

const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })
const slideIn = stylex.keyframes({ from: { transform: "translateX(24%)", opacity: 0.4 }, to: { transform: "none", opacity: 1 } })
const settleIn = stylex.keyframes({ from: { transform: `scale(${motion.pop})`, opacity: 0 }, to: { transform: "none", opacity: 1 } })

const enter = stylex.create({
	dissolve: { animationName: fadeIn, animationDuration: motion.enter, animationTimingFunction: motion.easeOut },
	slide: { animationName: { default: slideIn, "@media (prefers-reduced-motion: reduce)": fadeIn }, animationDuration: motion.slow, animationTimingFunction: motion.easeOut },
	smart: { animationName: { default: settleIn, "@media (prefers-reduced-motion: reduce)": fadeIn }, animationDuration: motion.slow, animationTimingFunction: motion.easeOut },
})

const UndoIcon = (h: Html.H<FilePageMessage>, redo: boolean) =>
	h.svg.attrs({ width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w160) })
		.children(h.path.attrs({ d: redo ? "M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" : "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" }))

const descendantsOfIndex = (index: ReturnType<typeof indexScene>, id: string): ReadonlyArray<Shape> => {
	const out: Array<Shape> = []
	const walk = (parent: string) => { for (const c of index.children.get(parent) ?? []) { out.push(c); walk(c.id) } }
	walk(id)
	return out
}

const undoStyles = stylex.create({
	button: {
		display: "grid",
		placeItems: "center",
		width: { default: density.field, "@media (pointer: coarse)": density.listRow },
		height: { default: density.field, "@media (pointer: coarse)": density.listRow },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover:not(:disabled)": color.hover } },
		color: { default: color.fg, ":disabled": color.faint },
		fontSize: font.lg,
		cursor: { default: "pointer", ":disabled": "default" },
		flexShrink: 0,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
})

const groupOf = (tool: CanvasTool): Record<string, string> => {
	const group = designTools.find((g) => g.tools.some((t) => t.tool === tool))
	return group === undefined ? {} : { [group.id]: tool }
}

const inspectorEvents = {
	number: (field: NumberField, value: number, live: boolean) => FilePageMessage.EditedNumber({ field, value, live }),
	bind: (field: BindField, token: string | null) => FilePageMessage.PickedBinding({ field, token }),
	shift: (field: NumberField, by: number, live: boolean) => FilePageMessage.ShiftedNumber({ field, by, live }),
	align: (edge: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom") => FilePageMessage.PickedAlign({ edge }),
	distribute: (axis: "x" | "y") => FilePageMessage.PickedDistribute({ axis }),
	sizing: (axis: "w" | "h", value: "fixed" | "hug" | "fill") => FilePageMessage.PickedSizing({ axis, value }),
	clip: (clip: boolean) => FilePageMessage.ToggledClip({ clip }),
	preset: (preset: string) => FilePageMessage.PickedPreset({ preset }),
	autoLayout: (on: boolean) => FilePageMessage.ToggledAutoLayout({ on }),
	direction: (direction: "row" | "column") => FilePageMessage.PickedDirection({ direction }),
	layoutAlign: (x: "start" | "center" | "end", y: "start" | "center" | "end") => FilePageMessage.PickedLayoutAlign({ x, y }),
	padding: (side: "top" | "right" | "bottom" | "left", value: number, live: boolean) => FilePageMessage.EditedPadding({ side, value, live }),
	paddingShift: (side: "top" | "right" | "bottom" | "left", by: number, live: boolean) => FilePageMessage.ShiftedPadding({ side, by, live }),
	addPaint: (list: PaintListName) => FilePageMessage.AddedPaint({ list }),
	removePaint: (list: PaintListName, id: string) => FilePageMessage.RemovedPaint({ list, id }),
	togglePaint: (list: PaintListName, id: string, visible: boolean) => FilePageMessage.ToggledPaint({ list, id, visible }),
	openPaint: (key: string | null) => FilePageMessage.OpenedPaint({ key }),
	colorPaint: (list: PaintListName, id: string, c: string, live: boolean) => FilePageMessage.ColoredPaint({ list, id, color: c, live }),
	tokenPaint: (list: PaintListName, id: string, token: string, c: string) => FilePageMessage.TokenedPaint({ list, id, token, color: c }),
	fadePaint: (list: PaintListName, id: string, opacity: number, live: boolean) => FilePageMessage.FadedPaint({ list, id, opacity, live }),
	replacePaint: (list: PaintListName, id: string, paint: Paint, live: boolean) => FilePageMessage.ReplacedPaint({ list, id, paint, live }),
	pickStop: (index: number) => FilePageMessage.PickedStop({ index }),
	addEffect: FilePageMessage.AddedEffect(),
	removeEffect: (id: string) => FilePageMessage.RemovedEffect({ id }),
	toggleEffect: (id: string, visible: boolean) => FilePageMessage.ToggledEffect({ id, visible }),
	effectKind: (id: string, kind: "drop-shadow" | "inner-shadow" | "blur") => FilePageMessage.PickedEffectKind({ id, kind }),
	effectField: (id: string, field: "x" | "y" | "blur" | "spread", value: number, live: boolean) => FilePageMessage.EditedEffect({ id, field, value, live }),
	addGrid: FilePageMessage.AddedGrid(),
	removeGrid: (id: string) => FilePageMessage.RemovedGrid({ id }),
	toggleGrid: (id: string, visible: boolean) => FilePageMessage.ToggledGrid({ id, visible }),
	gridPattern: (id: string, pattern: GridPattern) => FilePageMessage.PickedGridPattern({ id, pattern }),
	gridField: (id: string, field: "count" | "gutter" | "margin" | "size", value: number, live: boolean) => FilePageMessage.EditedGrid({ id, field, value, live }),
	family: (family: string) => FilePageMessage.PickedFamily({ family }),
	type: (field: "size" | "weight" | "lineHeight" | "letterSpacing", value: number, live: boolean) => FilePageMessage.EditedType({ field, value, live }),
	typeShift: (field: "size" | "weight" | "lineHeight" | "letterSpacing", by: number, live: boolean) => FilePageMessage.ShiftedType({ field, by, live }),
	textAlign: (align: "left" | "center" | "right") => FilePageMessage.PickedTextAlign({ align }),
	variant: (prop: string, value: string) => FilePageMessage.PickedVariant({ prop, value }),
	detach: FilePageMessage.ClickedDetach(),
	reset: FilePageMessage.ClickedResetInstance(),
	resetField: (field: OverrideField) => FilePageMessage.ClickedResetField({ field }),
	goToMain: FilePageMessage.ClickedMainComponent(),
	createComponent: FilePageMessage.ClickedCreateComponent(),
	constraint: (axis: "x" | "y", value: Constraint) => FilePageMessage.PickedConstraint({ axis, value }),
}

/** The editor with its Commands' services: saving, and the design agent. */
export const FilePage = FilePageNoDeps.pipe(Component.provide(Layer.mergeAll(
	Layer.mergeAll(SavePages.layer, StoreImage.layer, SaveVersion.layer, SaveSharing.layer, SaveTokens.layer, LoadTokens.layer, GetLibrary.layer).pipe(Layer.provideMerge(DesignLive)),
	GenerateDesign.layer.pipe(Layer.provideMerge(DesignAgentLive)),
)))
