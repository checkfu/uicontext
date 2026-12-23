import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Share, share } from "@effect/ui-native/kit/Share"
import { pdfFile } from "../../../../native/canvas/Pdf.ts"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, UiSchema } from "effect/ui"
import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { TokenModeKey, TokenModeMessage, tokenModeSource } from "../tokenMode.ts"
import { CommentsEvents } from "../../../../Comments.core.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { answerCanvas, CanvasClipboard, CanvasState, canvasState, changeCanvas, clipboardWith, copyShapes, pasteCanvas, redoCanvas, undoCanvas } from "../../../../canvas/Editor.ts"
import { layersJson, type PasteSource, readPaste } from "../../../../canvas/Clipboard.ts"
import { besidePage } from "../../../../canvas/Svg.ts"
import { codeTargets, exportCode } from "../../../../canvas/CodeExport.ts"
import { CopyText, ReadText } from "../../../../Clipboard.ts"
import { deviceClipboard } from "../../../../native/Clipboard.ts"
import { canvasMenuEntries, canvasMenuPick, canvasMenuTitle } from "../../../../canvas/CanvasMenu.ts"
import { canRedo, canUndo } from "../../../../canvas/History.ts"
import { sceneToSvg, svgFileUrl } from "../../../../canvas/Export.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../../../native/ContextMenu.ts"
import { applyChanges, boundsOf, type CanvasChange, CanvasChange as CanvasChangeSchema, create, indexScene, patch, remove, selectionBounds, Shape, type Shape as Layer } from "../../../../canvas/Scene.ts"
import { designTools } from "../../../../canvas/tools.ts"
import { CanvasTool, CanvasViewportEvents } from "../../../../canvas/Viewport.core.ts"
import { Button } from "../../../../native/Button.ts"
import { CanvasViewport, zoomBarInsets } from "../../../../native/canvas/Viewport.ts"
import { lostWords } from "../../../../native/canvas/LostWords.ts"
import { LayerTree } from "../../../../native/canvas/LayerTree.ts"
import { Properties } from "../../../../native/canvas/Properties.ts"
import { Toolbar } from "../../../../native/canvas/Toolbar.ts"
import { VersionHistory } from "../../../../native/canvas/VersionHistory.ts"
import { Comments } from "../../../../native/Comments.ts"
import { DescriptionList } from "../../../../native/DescriptionList.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon, PathIcon } from "../../../../native/Icon.ts"
import { GroupedRow, GroupedSection } from "../../../../native/GroupedList.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { pressFeedback, themed, themeOf, themeSource, lineOf } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { bindChanges, colorIn, type DesignFile, fillTokenChanges, type FileTokens, layerFacts, layerKind, linkWires, PinnedThread, resolveTokens, settleBindings, TokenMode, topFrameOf } from "../../domain/Design.ts"
import { detach, followMains, reinstance, resetOverride } from "../../components/instances.ts"
import { InstanceSection, TokenBindings, TokenList } from "./Tokens.ts"
import { GetFile } from "../../queries/GetFile.ts"
import { ReloadFile } from "../../queries/ReloadFile.ts"
import { AgentRequest, AgentStep, DesignAgent } from "../../services/DesignAgent.ts"
import { changesBetween, marksOn, outermost, tally } from "../../domain/Compare.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Chip } from "../../../../native/Chip.ts"
import { formatSize, measureBetween } from "../../../../canvas/Snap.ts"
import { mapToTokens, tokenMap } from "../../domain/TokenMap.ts"
import { fillable, MadeImage, useImageOn } from "../../domain/Imagery.ts"
import { ImageStudio } from "../ImageStudio.ts"
import { batchShapes, finishedBy, keepOnly, markOf, planOf, planProgress, variationsOf } from "../../domain/Batch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { SaveFollowers, SavePage, SaveThread, SaveTokens, SaveVersion, SaveWires } from "../commands.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { adoptComponent } from "../../domain/ComponentSuggestion.ts"
import { adoptSuggestion, pendingOf, Review, reviewDone, reviewPage, settle, shownOf } from "../../domain/Critique.ts"
import type { SuggestEvents } from "../../../../Suggest.core.ts"
import { Suggest } from "../../../../native/Suggest.ts"
import { only } from "../../../../Emit.ts"

// A page of the file on a phone or a tablet: the browser's canvas with a finger. Tap a layer to
// select it, drag to move it, pull a corner to resize it or just past one to turn it; draw frames,
// shapes, text and ink with the tools; drag empty canvas to pan. Edits save as they settle. Inspect
// edits a layer's properties, binds them to tokens and resets an instance's overrides, Tokens lists
// the file's tokens in light or dark, Export shares a layer or the page as SVG, Layers lists the page
// to rename, hide, lock and reorder, and Comments holds the threads: reply, start
// one, edit, delete or resolve, and @ a collaborator. The spark asks the design agent for a screen: it
// draws on the page as you watch, then each frame waits for Keep or Discard.

const Sheets = Schema.Literals(["none", "layers", "inspect", "comments", "agent", "tokens", "history"])

/** The design agent's latest run on this page, from the ask to every frame kept or discarded. */
const AgentRun = Schema.Struct({
	id: Schema.String,
	status: Schema.Literals(["working", "done", "stopped"]),
	title: Schema.String,
	frames: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
	/** frames already kept or discarded */
	reviewed: Schema.Array(Schema.String),
	/** what it's doing, in a line */
	note: Schema.String,
	/** what was asked, and where its first frame goes: a resume asks again in the same place */
	prompt: Schema.optional(Schema.String),
	at: Schema.optional(Schema.Struct({ x: Schema.Number, y: Schema.Number })),
	/** the frame it's drawing, and the frames it finished */
	building: Schema.optional(Schema.NullOr(Schema.String)),
	drawn: Schema.optional(Schema.Array(Schema.String)),
})
type AgentRun = typeof AgentRun.Type

const CanvasMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	/** what the canvas asked for, with the page as loaded for a first edit */
	Answered: { event: CanvasViewportEvents, base: Schema.Array(Shape) },
	PressedUndo: {},
	PressedRedo: {},
	Selected: { id: Schema.NullOr(Schema.String) },
	/** a layer picked from the list: select it and bring it into view */
	Picked: { id: Schema.String },
	Opened: { sheet: Sheets },
	ClosedSheet: {},
	/** the name typed for a version of the file as it is now */
	TypedVersionName: { name: Schema.String },
	PressedSaveVersion: { base: Schema.Array(Shape) },
	/** links on the canvas shown, or hidden */
	ToggledLinks: {},
	/** a tap on `from` opens the frame `to`; null takes the link away */
	PickedLink: { from: Schema.String, to: Schema.NullOr(Schema.String) },
	SavedPage: {},
	/** a thread the comments changed: a post, an edit, a delete or a resolve */
	ChangedThread: { request: Schema.String, thread: PinnedThread },
	Saved: { request: Schema.String },
	Failed: { request: Schema.String, reason: Schema.String },
	TypedPrompt: { prompt: Schema.String },
	Asked: {},
	Stepped: { run: Schema.String, step: AgentStep },
	Finished: { run: Schema.String },
	PressedStop: {},
	TypedSteer: { note: Schema.String },
	/** Resume a stopped run, or steer the one going: it stops and picks up again with the note */
	PressedResume: {},
	/** Keep or Discard on one frame, on the canvas */
	Reviewed: { id: Schema.String, keep: Schema.Boolean, base: Schema.Array(Shape) },
	PressedKeepAll: {},
	/** the import note's Map to tokens */
	PressedMapTokens: {},
	DismissedImport: {},
	DismissedEmptyPaste: {},
	/** the image studio's Add to page and Use on layer */
	AddedImage: { image: MadeImage },
	MadeImages: { images: Schema.Array(MadeImage) },
	UsedImage: { image: MadeImage },
	/** compare the shown version with now, show a side, or stop comparing (null) */
	PickedCompare: { side: Schema.NullOr(Schema.Literals(["before", "after"])) },
	PickedMeasure: { id: Schema.String },
	/** Keep this one, on a variation: the run's other frames are reverted */
	KeptOnly: { id: Schema.String, base: Schema.Array(Shape) },
	/** fit the run's variations in view, side by side */
	PressedSideBySide: {},
	PressedDiscardAll: { base: Schema.Array(Shape) },
	/** Paste in the menu: what's on the phone's clipboard, layers or an SVG, else what was copied here */
	PressedPaste: { base: Schema.Array(Shape) },
	/** the long-press menu opened or closed */
	ChangedMenu: { menu: ContextMenuState },
	/** the token mode the canvas draws in */
	PickedMode: { mode: TokenMode },
	/** share the selection, or the page, as an SVG file */
	PressedExport: { ids: Schema.Array(Schema.String) },
	/** a layer, or with no ids the page, as a PDF to share */
	PressedSharePdf: { ids: Schema.Array(Schema.String) },
	SharedPdf: {},
	FailedPdf: {},
	/** share the selected layer as code: an HTML page, or a React component */
	PressedShareCode: { id: Schema.String, target: Schema.Literals(codeTargets) },
	PressedCritique: {},
	/** Fix (or Dismiss) on a finding */
	DecidedFinding: { id: Schema.String, fix: Schema.Boolean },
	/** Add token (or Dismiss) on a token suggestion */
	DecidedTokenSuggestion: { id: Schema.String, accept: Schema.Boolean },
	/** Make component (or Dismiss) on a component suggestion */
	DecidedComponentSuggestion: { id: Schema.String, accept: Schema.Boolean },
	/** a saved version to show, read-only; the newest goes back to the live page */
	PickedVersion: { id: Schema.String, latest: Schema.Boolean },
	ToggledVersionRun: { first: Schema.String },
	/** the page as the shown version had it comes back, as one edit */
	PressedRestore: { changes: Schema.Array(CanvasChangeSchema), base: Schema.Array(Shape) },
})
type CanvasMessage = typeof CanvasMessage.Type

const CanvasProps = Schema.Struct({ file: Schema.String, page: Schema.String, node: Schema.NullOr(Schema.String), now: Schema.String })

const CanvasModel = Schema.Struct({
	/** the page as edited here; null until the first edit, when the loaded page is the truth */
	canvas: Schema.NullOr(CanvasState),
	/** the layer to bring into view, with a count so the same one can be asked for again */
	reveal: Schema.NullOr(Schema.String),
	asks: Schema.Number,
	selected: Schema.NullOr(Schema.String),
	tool: CanvasTool,
	sheet: Sheets,
	/** the name typed for a new version */
	versionName: Schema.optional(Schema.String),
	/** prototype links drawn on the canvas */
	links: Schema.optional(Schema.Boolean),
	outcomes: Schema.Array(Outcome),
	prompt: Schema.String,
	run: Schema.NullOr(AgentRun),
	menu: ContextMenuState,
	/** layers copied or cut here, to paste */
	clipboard: CanvasClipboard,
	/** the page's last critique, and what's been done with its findings */
	review: Schema.NullOr(Review),
	/** the saved version shown in place of the live page */
	viewing: Schema.optional(Schema.NullOr(Schema.String)),
	/** comparing the shown version with the page now: which side the canvas shows */
	compare: Schema.optional(Schema.NullOr(Schema.Literals(["before", "after"]))),
	/** the layer the selection's distances are measured to, in the inspect sheet; its frame when none */
	measureTo: Schema.optional(Schema.NullOr(Schema.String)),
	/** runs of autosaves opened in the history */
	runs: Schema.optional(Schema.Array(Schema.String)),
	/** a note to steer the agent, or to resume it with */
	steer: Schema.optional(Schema.String),
	/** the last paste from outside: its top layers, and how many values were mapped to tokens */
	/** images the studio made, newest first: they outlive the agent sheet */
	studioMade: Schema.optional(Schema.Array(MadeImage)),
	imported: Schema.optional(Schema.NullOr(Schema.Struct({ source: Schema.String, layers: Schema.Array(Schema.String), mapped: Schema.optional(Schema.Number) }))),
	/** Paste found nothing: no copy here, and nothing the phone let it read */
	emptyPaste: Schema.optional(Schema.Boolean),
})
type CanvasModel = typeof CanvasModel.Type

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.sidebar },
	canvas: { flex: 1 },
	versionForm: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm, paddingBottom: t.space.md },
	grow: { flex: 1 },
	selection: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, backgroundColor: t.color.panel, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	selectionText: { flex: 1, minWidth: 0 },
	kind: { ...t.type.meta, color: t.color.muted },
	name: { ...t.type.control, color: t.color.fg },
	section: { gap: t.space.sm, paddingBottom: t.space.lg },
	// the Layers sheet: export rows, then the layers, each an inset group on the sheet's gray
	layerSheet: { gap: t.space.xl, paddingBottom: t.space.xl },
	layerGroup: { borderRadius: t.corner.card, borderCurve: "continuous", overflow: "hidden", backgroundColor: t.scheme === "dark" ? t.color.raised : t.color.panel },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	quick: {
		position: "absolute", bottom: t.space.md, start: t.space.md, flexDirection: "row", alignItems: "center",
		borderRadius: t.corner.control, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line, ...t.shadow.raised,
	},
	side: {
		position: "absolute", bottom: t.density.control + t.space.md * 2, end: t.space.md, alignItems: "center",
		borderRadius: t.corner.control, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line, ...t.shadow.raised,
	},
	sideSlot: { position: "relative" },
	count: { position: "absolute", top: 4, end: 2, minWidth: 16, height: 16, paddingHorizontal: t.space.xs, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center", backgroundColor: t.color.accent },
	countText: { color: t.color.accentFg, fontSize: t.font.xxs, lineHeight: lineOf(t, "solid", t.font.xxs), fontWeight: t.weight.semibold, fontVariant: ["tabular-nums"] },
	agentBar: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, backgroundColor: t.color.panel, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	agentTitle: { ...t.type.meta, color: t.color.agent, fontWeight: t.weight.semibold },
	agentNote: { ...t.type.meta, color: t.color.muted },
	importTitle: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.semibold },
	agentSummary: { flex: 1, minWidth: 0, minHeight: t.density.listRow, justifyContent: "center", borderRadius: t.corner.control },
	pressedSummary: { opacity: t.state.pressed },
	ask: { gap: t.space.md, paddingBottom: t.space.lg },
	plan: { gap: t.space.xs, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	planRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	codeRow: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	planMark: { ...t.type.meta, width: 16, textAlign: "center", color: t.color.agent },
	planName: { ...t.type.meta, flex: 1, color: t.color.muted },
	planOn: { color: t.color.fg, fontWeight: t.weight.semibold },
	changeDot: { width: 8, height: 8, borderRadius: t.corner.pill },
	review: { gap: t.space.sm },
} as const))

/** Streams the agent's steps onto the page as it works. Stop interrupts it; what it drew stays. */
export class AskAgent extends Command.Service<AskAgent>()("design-tool/native/AskAgent", {
	args: { run: Schema.String, request: AgentRequest },
	success: CanvasMessage,
	stream: true,
	// a steer cuts the run going and starts the new one once it has stopped
	mode: "switch",
}) {
	static readonly layer = this.toLayer(DesignAgent.useSync((agent) => ({ run, request }) =>
		agent.generate(request).pipe(
			Stream.map((step) => CanvasMessage.Stepped({ run, step })),
			Stream.concat(Stream.succeed(CanvasMessage.Finished({ run }))),
		)))
}

/** The frames of a finished run that still wait for Keep or Discard. */
const waiting = (run: AgentRun | null) => run === null || run.status === "working" ? [] : run.frames.map((f) => f.id).filter((id) => !run.reviewed.includes(id))

const unresolved = (threads: ReadonlyArray<PinnedThread>, page: string) => threads.filter((t) => t.page === page && t.resolved !== true)

// the phone's tools: the browser's, less the comment tool (Comments is a sheet here)
const tools = designTools.filter((group) => group.id !== "comment")

/** Saves the page as it now is; a failed save leaves the edit here, to go with the next. */
const save = (props: typeof CanvasProps.Type, shapes: ReadonlyArray<Layer>) =>
	SavePage.make({ file: props.file, page: props.page, shapes, at: props.now }).pipe(Command.match({ onSuccess: () => CanvasMessage.SavedPage(), onFailure: () => CanvasMessage.SavedPage() }))

const UNDO = "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"
const REDO = "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3"

/** The page as edited here, or as loaded. */
/** The selected image layer, for the image studio to work on. */
const imageSourceOf = (state: CanvasState) => {
	const s = state.selection.length === 1 ? state.shapes.find((x) => x.id === state.selection[0]) : undefined
	return s === undefined || s.kind !== "image" || s.src === undefined ? null : { src: s.src, w: s.w, h: s.h, name: s.name }
}

/** The selected frame or shape, for the studio to fill. */
const fillTargetOf = (state: CanvasState) => {
	const s = state.selection.length === 1 ? state.shapes.find((x) => x.id === state.selection[0]) : undefined
	return s === undefined || !fillable(s.kind) ? null : { id: s.id, name: s.name, w: s.w, h: s.h }
}

/** Makes a PDF of an export and opens the share sheet with it. */
const SharePdf = Command.make("design-tool/native/SharePdf", {
	args: { svg: Schema.String, w: Schema.Number, h: Schema.Number, file: Schema.String },
	mode: "switch",
}, (args) => pdfFile(args.svg, args.w, args.h).pipe(
	Effect.flatMap((url) => share({ url, subject: args.file })),
	Effect.match({ onSuccess: () => CanvasMessage.SharedPdf(), onFailure: () => CanvasMessage.FailedPdf() }),
))

const stateOf = (model: CanvasModel, base: ReadonlyArray<Layer>): CanvasState => model.canvas ?? { ...canvasState(base), selection: model.selected === null ? [] : [model.selected] }

/**
 * An edit with what follows from it, in the same undo step: a field typed over stops following its
 * token, and instances take what changed in their mains, layers added and removed included.
 */
const followEdit = (before: CanvasState, after: CanvasState, file: DesignFile | undefined): CanvasState => {
	if (after.shapes === before.shapes) return after
	const settled = file === undefined ? null : settleBindings(after.shapes, file)
	const shapes = settled === null ? after.shapes : applyChanges(after.shapes, [settled])
	const follow = followMains(before.shapes, shapes, shapes)
	return shapes === after.shapes && follow.length === 0 ? after : { ...after, shapes: follow.length === 0 ? shapes : applyChanges(shapes, follow) }
}

/**
 * What Paste puts down from the phone's clipboard: layers copied from a canvas, or an SVG or a
 * whiteboard's elements from another app, beside what the page holds; anything else leaves the paste
 * to what was copied here.
 */
const pasteFrom = (text: string | null, base: ReadonlyArray<Shape>): { readonly shapes?: ReadonlyArray<Shape>; readonly source?: PasteSource } => {
	const pasted = text === null ? null : readPaste({ html: "", text })
	if (pasted?._tag !== "Layers") return {}
	return { shapes: pasted.outside === true ? besidePage(pasted.shapes, base) : pasted.shapes, ...(pasted.source !== undefined && { source: pasted.source }) }
}

export const CanvasScreen = Native.component({
	name: "DesignCanvas",
	props: CanvasProps,
	model: CanvasModel,
	message: CanvasMessage,
	reads: { theme: themeSource, tokenMode: tokenModeSource },
	queries: { file: { query: GetFile, args: ({ props }) => ({ id: props.file }) } },
}).make({
	init: ($) => ({ canvas: null, reveal: $.props.node, asks: 0, selected: $.props.node, tool: "select", sheet: "none", outcomes: [], prompt: "", run: null, menu: contextMenuClosed, clipboard: { shapes: [], pastes: 0 }, review: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadFile.make()),
		Answered: ($, { event, base }) => {
			if (event._tag === "LostDraft") return $.run(lostWords(event.text))
			const before = stateOf($.model, base)
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			// copy, cut and paste keep the layers here; the edit they make is an edit like any other
			const clipboard = event._tag === "RequestedCopy" || event._tag === "RequestedCut" ? copyShapes(before.shapes, event.ids) : $.model.clipboard
			const pasted = event._tag === "RequestedPaste" ? pasteCanvas(before, clipboardWith(clipboard, event.shapes), `m-${$.model.asks}`) : null
			const answered = pasted !== null ? pasted.canvas
				: event._tag === "RequestedCut" ? changeCanvas(before, [remove(event.ids)], { selection: [] })
				: answerCanvas(before, event, `m-${$.model.asks}`)
			const after = followEdit(before, answered, file)
			const copied = event._tag === "RequestedCopy" || event._tag === "RequestedCut" ? clipboard.shapes : []
			const step0 = $.evolve({
				canvas: after,
				selected: after.selection.length === 1 ? after.selection[0]! : null,
				tool: event._tag === "RequestedTool" ? event.tool : $.model.tool,
				asks: (n) => n + 1,
				// a pick in the menu arrives as what its shortcut asks for, and closes it
				menu: contextMenuClosed,
				clipboard: pasted?.clipboard ?? clipboard,
				emptyPaste: event._tag === "RequestedPaste" && clipboardWith(clipboard, event.shapes).shapes.length === 0,
				// from outside: a note offers to map what came in to the file's tokens
				...(pasted !== null && event._tag === "RequestedPaste" && event.source !== undefined && { imported: { source: event.source, layers: after.selection } }),
				// a paste lands in view
				...(pasted !== null && after.selection.length > 0 && { reveal: `${after.selection[0]}:${$.model.asks}` }),
			})
			// a copy goes on the phone's clipboard too, to paste in another canvas
			const step = copied.length === 0 ? step0 : step0.run(CopyText.make({ text: layersJson(copied) }).pipe(Command.map(() => CanvasMessage.SavedPage())))
			if (after.shapes === before.shapes) return step
			// instances on other pages follow an edit to their main too
			const followers = (file?.pages ?? []).flatMap((p) => {
				if (p.id === $.props.page) return []
				const follow = followMains(before.shapes, after.shapes, p.shapes)
				return follow.length === 0 ? [] : [{ id: p.id, shapes: applyChanges(p.shapes, follow) }]
			})
			const saved = step.run(save($.props, after.shapes))
			return followers.length === 0 ? saved : saved.run(SaveFollowers.make({ file: $.props.file, pages: followers, at: $.props.now }).pipe(Command.match({ onSuccess: () => CanvasMessage.SavedPage(), onFailure: () => CanvasMessage.SavedPage() })))
		},
		PressedUndo: ($) => {
			if ($.model.canvas === null) return $.model
			const canvas = undoCanvas($.model.canvas)
			return $.evolve({ canvas, selected: canvas.selection.length === 1 ? canvas.selection[0]! : null }).run(save($.props, canvas.shapes))
		},
		PressedRedo: ($) => {
			if ($.model.canvas === null) return $.model
			const canvas = redoCanvas($.model.canvas)
			return $.evolve({ canvas, selected: canvas.selection.length === 1 ? canvas.selection[0]! : null }).run(save($.props, canvas.shapes))
		},
		Selected: ($, { id }) => $.evolve({ selected: id, canvas: (c) => (c === null ? c : { ...c, selection: id === null ? [] : [id] }) }),
		Picked: ($, { id }) => $.evolve({ selected: id, canvas: (c) => (c === null ? c : { ...c, selection: [id] }), reveal: `${id}:${$.model.asks}`, asks: (n) => n + 1, sheet: "none" }),
		Opened: ($, { sheet }) => $.evolve({ sheet }),
		PickedVersion: ($, { id, latest }) => $.evolve({ viewing: latest ? null : id, selected: null, compare: null }),
		PickedMeasure: ($, { id }) => $.evolve({ measureTo: id }),
		PickedCompare: ($, { side }) => ($.model.viewing === null || $.model.viewing === undefined ? $.model : $.evolve({ compare: side })),
		ToggledVersionRun: ($, { first }) => $.evolve({ runs: (runs) => [...(runs ?? []), first] }),
		PressedRestore: ($, { changes, base }) => {
			const before = stateOf($.model, base)
			const canvas = changeCanvas(before, changes, { selection: [] })
			return $.evolve({ canvas, viewing: null, selected: null, sheet: "none" }).run(save($.props, canvas.shapes))
		},
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		PickedMode: ($, { mode }) => $.send(TokenModeKey, TokenModeMessage.PickedMode({ mode })),
		PressedExport: ($, { ids }) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			if (file === undefined || page === undefined) return $.model
			const shapes = resolveTokens(stateOf($.model, page.shapes).shapes, file.colors, $.reads.tokenMode.mode, file)
			const out = sceneToSvg(shapes, { sketch: false, look: "design", background: null, padding: 0 }, ids)
			const name = ids.length === 1 ? (shapes.find((x) => x.id === ids[0])?.name ?? page.name) : page.name
			return out === null ? $.model : $.run(Share.make({ url: svgFileUrl(out.svg), subject: `${name}.svg` }).pipe(Command.asNoop))
		},
		PressedSharePdf: ($, { ids }) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			if (file === undefined || page === undefined) return $.model
			const shapes = resolveTokens(stateOf($.model, page.shapes).shapes, file.colors, $.reads.tokenMode.mode, file)
			const out = sceneToSvg(shapes, { sketch: false, look: "design", background: "#FFFFFF", padding: 0 }, ids)
			const name = ids.length === 1 ? (shapes.find((x) => x.id === ids[0])?.name ?? page.name) : page.name
			return out === null ? $.model : $.run(SharePdf.make({ svg: out.svg, w: out.w, h: out.h, file: `${name}.pdf` }))
		},
		SharedPdf: ($) => $.model,
		FailedPdf: ($) => $.evolve({ outcomes: (o) => [...o, refused("pdf", "Couldn’t make the PDF. Try again.")] }),
		PressedShareCode: ($, { id, target }) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			if (file === undefined || page === undefined) return $.model
			const tokens = file.colors.map((t) => ({ name: t.name, value: colorIn(t, $.reads.tokenMode.mode) }))
			const code = exportCode(stateOf($.model, page.shapes).shapes, id, target, tokens)
			return code === null ? $.model : $.run(Share.make({ message: code.text, subject: code.file }).pipe(Command.asNoop))
		},
		PressedMapTokens: ($) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			const imp = $.model.imported
			if (file === undefined || page === undefined || imp === undefined || imp === null) return $.model
			const tokens = { colors: file.colors, numbers: file.numbers, text: file.text, ...(file.themes === undefined ? {} : { themes: file.themes }) }
			const before = stateOf($.model, page.shapes)
			const map = tokenMap(before.shapes, imp.layers, tokens, $.reads.tokenMode.mode)
			const changes = mapToTokens(before.shapes, map.matches, tokens, $.reads.tokenMode.mode)
			const mapped = $.evolve({ imported: { ...imp, mapped: map.matches.length } })
			if (changes.length === 0) return mapped
			const canvas = changeCanvas(before, changes, {})
			return mapped.evolve({ canvas }).run(save($.props, canvas.shapes))
		},
		DismissedImport: ($) => $.evolve({ imported: null }),
		DismissedEmptyPaste: ($) => $.evolve({ emptyPaste: false }),
		MadeImages: ($, { images }) => $.evolve({ studioMade: [...images, ...($.model.studioMade ?? [])].slice(0, 12) }),
		AddedImage: ($, { image }) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			if (page === undefined) return $.model
			const before = stateOf($.model, page.shapes)
			const taken = new Set(before.shapes.map((s) => s.id))
			let id = `img-${image.id}`
			for (let n = 2; taken.has(id); n++) id = `img-${image.id}-${n}`
			const [placed] = besidePage([{ id, kind: "image", name: image.name, x: 0, y: 0, w: image.w, h: image.h, src: image.src }], before.shapes)
			const canvas = { ...changeCanvas(before, [create([placed!])], { selection: [id] }), made: before.made + 1 }
			return $.evolve({ canvas, selected: id, sheet: "none" }).run(save($.props, canvas.shapes))
		},
		UsedImage: ($, { image }) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			if (page === undefined) return $.model
			const before = stateOf($.model, page.shapes)
			const target = before.selection.length === 1 ? before.shapes.find((s) => s.id === before.selection[0]) : undefined
			const change = target === undefined ? null : useImageOn(target, image)
			if (change === null) return $.model
			const canvas = changeCanvas(before, [patch([change])], {})
			return $.evolve({ canvas, sheet: "none" }).run(save($.props, canvas.shapes))
		},
		PressedCritique: ($) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			if (file === undefined || page === undefined) return $.model
			const tokens = { colors: file.colors, numbers: file.numbers, text: file.text, ...(file.themes === undefined ? {} : { themes: file.themes }) }
			return $.evolve({ review: reviewPage(page.id, stateOf($.model, page.shapes).shapes, tokens, `${page.id}-${$.model.asks}`), asks: (n) => n + 1 })
		},
		DecidedFinding: ($, { id, fix }) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			const finding = $.model.review?.findings.find((f) => f.id === id)
			if ($.model.review === null || finding === undefined || page === undefined) return $.model
			const review = settle($.model.review, id, fix ? "applied" : "dismissed")
			if (!fix || finding.fix.length === 0) return $.evolve({ review })
			const canvas = changeCanvas(stateOf($.model, page.shapes), finding.fix)
			return $.evolve({ review, canvas }).run(save($.props, canvas.shapes))
		},
		DecidedTokenSuggestion: ($, { id, accept }) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			const suggestion = $.model.review?.suggestions.find((x) => x.id === id)
			if ($.model.review === null || suggestion === undefined || file === undefined || page === undefined) return $.model
			const review = settle($.model.review, id, accept ? "applied" : "dismissed")
			if (!accept) return $.evolve({ review })
			const before = stateOf($.model, page.shapes)
			const adopted = adoptSuggestion({ colors: file.colors, numbers: file.numbers, text: file.text, ...(file.themes === undefined ? {} : { themes: file.themes }) }, before.shapes, suggestion)
			const canvas = changeCanvas(before, adopted.changes)
			return $.evolve({ review, canvas }).run(save($.props, canvas.shapes)).run(
				SaveTokens.make({ file: $.props.file, tokens: adopted.tokens }).pipe(Command.match({ onSuccess: () => CanvasMessage.SavedPage(), onFailure: () => CanvasMessage.SavedPage() })),
			)
		},
		DecidedComponentSuggestion: ($, { id, accept }) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			const suggestion = $.model.review?.components.find((x) => x.id === id)
			if ($.model.review === null || suggestion === undefined || page === undefined) return $.model
			const review = settle($.model.review, id, accept ? "applied" : "dismissed")
			if (!accept) return $.evolve({ review })
			const before = stateOf($.model, page.shapes)
			const changes = adoptComponent(before.shapes, suggestion, `${id}-${$.model.asks}-`)
			if (changes.length === 0) return $.evolve({ review })
			const canvas = changeCanvas(before, changes)
			return $.evolve({ review, canvas, asks: (n) => n + 1 }).run(save($.props, canvas.shapes))
		},
		PressedPaste: ($, { base }) =>
			$.evolve({ menu: contextMenuClosed }).run(ReadText.make({}).pipe(Command.map((text) => CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedPaste(pasteFrom(text, base)), base })))),
				// leaving the history goes back to the live page
		ClosedSheet: ($) => $.evolve({ sheet: "none", viewing: null, compare: null }),
		TypedVersionName: ($, { name }) => $.evolve({ versionName: name }),
		PressedSaveVersion: ($, { base }) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const name = $.model.versionName?.trim() ?? ""
			if (file === undefined || name === "") return $.model
			const shapes = stateOf($.model, base).shapes
			const pages = file.pages.map((p) => (p.id === $.props.page ? { ...p, shapes } : p))
			return $.evolve({ versionName: "" })
				.run(SaveVersion.make({ file: $.props.file, name, pages, at: $.props.now }).pipe(Command.match({ onSuccess: () => CanvasMessage.SavedPage(), onFailure: () => CanvasMessage.SavedPage() })))
		},
		ToggledLinks: ($) => $.evolve({ links: (on) => on !== true }),
		PickedLink: ($, { from, to }) => {
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			if (file === undefined) return $.model
			const wires = linkWires(file.wires, `w-${$.props.page}-${$.model.asks}`, from, to)
			return $.evolve({ asks: (n) => n + 1, links: true })
				.run(SaveWires.make({ file: $.props.file, wires, at: $.props.now }).pipe(Command.match({ onSuccess: () => CanvasMessage.SavedPage(), onFailure: () => CanvasMessage.SavedPage() })))
		},
		SavedPage: ($) => $.model,
		ChangedThread: ($, { request, thread }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-20), pending(request)] }).run(
				SaveThread.make({ file: $.props.file, thread }).pipe(Command.match({
					onSuccess: () => CanvasMessage.Saved({ request }),
					onFailure: (e) => CanvasMessage.Failed({ request, reason: e._tag === "FileNotFound" ? "This file no longer exists." : "Couldn't save. Check your connection and try again." }),
				})),
			),
		Saved: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		Failed: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		TypedPrompt: ($, { prompt }) => $.evolve({ prompt }),
		Asked: ($) => {
			const prompt = $.model.prompt.trim()
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			if (prompt === "" || file === undefined || page === undefined || $.model.run?.status === "working") return $.model
			const shapes = stateOf($.model, page.shapes).shapes
			const index = indexScene(shapes)
			// right of everything on the page
			const bounds = selectionBounds(index, (index.children.get(null) ?? []).map((x) => x.id))
			const id = `${page.id}-ask-${$.model.asks}`
			const all = file.pages.flatMap((p) => (p.id === page.id ? shapes : p.shapes))
			const at = { x: bounds === null ? 0 : Math.round(bounds.x + bounds.w + 160), y: bounds === null ? 0 : Math.round(bounds.y) }
			const run: AgentRun = { id, status: "working", title: "", frames: [], reviewed: [], note: "Thinking", prompt, at, building: null, drawn: [] }
			return $.evolve({ prompt: "", run, sheet: "none", asks: (n) => n + 1 }).run(AskAgent.make({
				run: id,
				request: { prompt, prefix: id, colors: file.colors, ...at, components: all.filter((x) => x.kind === "component" || all.some((c) => c.kind === "component" && x.parent === c.id)) },
			}))
		},
		TypedSteer: ($, { note }) => $.evolve({ steer: note }),
		PressedResume: ($) => {
			const r = $.model.run
			const note = ($.model.steer ?? "").trim()
			const file = AsyncResult.getOrElse($.queries.file, () => undefined)
			const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
			if (r === null || r.prompt === undefined || file === undefined || page === undefined || r.status === "done" || (r.status === "working" && note === "")) return $.model
			const shapes = stateOf($.model, page.shapes).shapes
			const all = file.pages.flatMap((p) => (p.id === page.id ? shapes : p.shapes))
			return $.evolve({ steer: "", sheet: "none", run: { ...r, status: "working", note: note === "" ? "Picking up where it stopped" : `Taking your note` } }).run(AskAgent.make({
				run: r.id,
				request: {
					prompt: r.prompt, prefix: r.id, colors: file.colors, x: r.at?.x ?? 0, y: r.at?.y ?? 0,
					components: all.filter((x) => x.kind === "component" || all.some((c) => c.kind === "component" && x.parent === c.id)),
					done: batchShapes(shapes, r.id), ...(note === "" ? {} : { note }),
				},
			}))
		},
		Stepped: ($, { run, step }) => {
			const r = $.model.run
			if (r === null || r.id !== run || r.status !== "working") return $.model
			switch (step._tag) {
				case "Thought":
					return $.evolve({ run: { ...r, note: step.text } })
				case "Planned":
					return $.evolve({ run: { ...r, title: step.title, frames: step.frames, note: `Placing ${step.frames.length} frames` } })
				case "Finished":
					return $.evolve({ run: { ...r, note: step.summary } })
				case "Drew": {
					const file = AsyncResult.getOrElse($.queries.file, () => undefined)
					const page = file?.pages.find((p) => p.id === $.props.page) ?? file?.pages[0]
					if (page === undefined) return $.model
					// the whole run is one undo step
					const canvas = answerCanvas(stateOf($.model, page.shapes), CanvasViewportEvents.RequestedChange({ changes: [create(step.shapes)], group: `agent:${r.id}` }), `m-${$.model.asks}`)
					const top = step.shapes.some((x) => x.id === step.frame)
					const name = r.frames.find((f) => f.id === step.frame)?.name ?? ""
					const finished = finishedBy(r.building ?? null, step.frame, top)
					const progress = { building: top ? (r.building ?? null) : step.frame, drawn: finished === null ? (r.drawn ?? []) : [...(r.drawn ?? []), finished] }
					// a phone is narrow: bring the first frame into view as it's placed
					const reveal = top && step.frame === r.frames[0]?.id ? `${step.frame}:${r.id}` : $.model.reveal
					return $.evolve({ canvas, reveal, run: { ...r, ...progress, note: top ? r.note : `Drawing ${name}` } }).run(save($.props, canvas.shapes))
				}
			}
		},
		Finished: ($, { run }) => {
			const r = $.model.run
			return r === null || r.id !== run || r.status !== "working" ? $.model : $.evolve({ run: { ...r, status: "done", drawn: r.frames.map((f) => f.id) } })
		},
		PressedStop: ($) => {
			const r = $.model.run
			return r === null || r.status !== "working" ? $.model : $.evolve({ run: { ...r, status: "stopped", note: "Stopped" } }).run(Command.interrupt(AskAgent))
		},
		Reviewed: ($, { id, keep, base }) => {
			const r = $.model.run
			if (r === null || !waiting(r).includes(id)) return $.model
			const reviewed = [...r.reviewed, id]
			// once every frame has an answer, the run is done with
			const run = r.frames.every((f) => reviewed.includes(f.id)) ? null : { ...r, reviewed }
			if (keep) return $.evolve({ run })
			const canvas = answerCanvas(stateOf($.model, base), CanvasViewportEvents.RequestedChange({ changes: [remove([id])] }), `m-${$.model.asks}`)
			return $.evolve({ run, canvas, selected: canvas.selection.length === 1 ? canvas.selection[0]! : null }).run(save($.props, canvas.shapes))
		},
		PressedKeepAll: ($) => $.evolve({ run: null }),
		PressedSideBySide: ($) => {
			const r = $.model.run
			const ids = r === null ? [] : waiting(r)
			return ids.length === 0 ? $.model : $.evolve({ sheet: "none", reveal: `${ids.join(",")}:side-${$.model.asks}` })
		},
		KeptOnly: ($, { id, base }) => {
			const r = $.model.run
			if (r === null || !waiting(r).includes(id)) return $.model
			const before = stateOf($.model, base)
			const index = indexScene(before.shapes)
			const drop = keepOnly(r.frames, r.reviewed, id).filter((x) => index.byId.has(x))
			const canvas = answerCanvas(before, CanvasViewportEvents.RequestedChange({ changes: drop.length === 0 ? [] : [remove(drop)] }), `m-${$.model.asks}`)
			return $.evolve({ run: null, canvas, sheet: "none", selected: id, reveal: `${id}:keep` }).run(save($.props, canvas.shapes))
		},
		PressedDiscardAll: ($, { base }) => {
			const before = stateOf($.model, base)
			const index = indexScene(before.shapes)
			const ids = waiting($.model.run).filter((id) => index.byId.has(id))
			if (ids.length === 0) return $.evolve({ run: null })
			const canvas = answerCanvas(before, CanvasViewportEvents.RequestedChange({ changes: [remove(ids)] }), `m-${$.model.asks}`)
			return $.evolve({ run: null, canvas, selected: canvas.selection.length === 1 ? canvas.selection[0]! : null }).run(save($.props, canvas.shapes))
		},
	},
	view: (h, model) => {
		const t = themeOf(h)
		const s = styles(t)
		const result = h.queries.file
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the file", fill: true, retry: CanvasMessage.PressedRetry(), copy: { FileNotFound: { sentence: "This file is gone.", nextStep: "It may have been deleted." } }, ready: () => null }),
			)
		}
		const file: DesignFile = result.value
		const page = file.pages.find((p) => p.id === h.props.page) ?? file.pages[0]
		if (page === undefined) return h.view.style(s.screen).children(EmptyState(h, { title: "This file has no pages" }))
		const state = stateOf(model, page.shapes)
		// a saved version shown in place of the page: read-only until it's restored or left
		const version = model.viewing === null || model.viewing === undefined ? undefined : file.snapshots[model.viewing]?.find((p) => p.id === page.id)
		const layers = state.shapes
		const index = indexScene(layers)
		// comparing: what changed from the shown version to the page now, and which side is on the canvas
		const side = version === undefined ? null : (model.compare ?? null)
		const changes = version === undefined || side === null ? [] : outermost(changesBetween(version.shapes, layers), version.shapes, layers)
		const shown = side === "after" ? layers : (version?.shapes ?? layers)
		const selected = model.selected === null ? undefined : index.byId.get(model.selected)
		const parent = selected?.parent === undefined || selected.parent === null ? null : (index.byId.get(selected.parent) ?? null)
		// inspect's distances: to the layer's frame, or to a layer beside it
		const neighbours = selected === undefined ? [] : layers.filter((x) => x.id !== selected.id && (x.parent ?? null) === (selected.parent ?? null)).slice(0, 12)
		const measureTo = selected === undefined ? null : [parent, ...neighbours].find((x) => x !== null && x.id === model.measureTo)?.id ?? parent?.id ?? null
		const target = measureTo === null ? undefined : index.byId.get(measureTo)
		const distances = selected === undefined || target === undefined ? [] : measureBetween(boundsOf(index, selected), boundsOf(index, target))
		const threads = unresolved(file.threads, page.id)
		const tokens: FileTokens = { colors: file.colors, numbers: file.numbers, text: file.text, ...(file.themes === undefined ? {} : { themes: file.themes }) }
		const all = file.pages.flatMap((p) => (p.id === page.id ? layers : p.shapes))
		const edit = (changes: ReadonlyArray<CanvasChange>) => CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedChange({ changes }), base: page.shapes })
		const answer = (event: CanvasViewportEvents): CanvasMessage | undefined => {
			switch (event._tag) {
				case "RequestedOpenPin": {
					const thread = threads.find((th) => th.id === event.id)
					return thread?.shape === null || thread === undefined ? CanvasMessage.Opened({ sheet: "comments" }) : CanvasMessage.Selected({ id: thread.shape })
				}
				case "RequestedReview":
					return CanvasMessage.Reviewed({ id: event.id, keep: event.keep, base: page.shapes })
				case "RequestedMenu":
					return CanvasMessage.ChangedMenu({ menu: { open: true, target: event.target, submenu: null } })
				case "RequestedMoveCamera":
				case "MovedPointer":
				case "LeftPointer":
				case "RequestedComment":
				case "RequestedLink":
					return undefined
				default:
					return CanvasMessage.Answered({ event, base: page.shapes })
			}
		}

		const canvas = h.view.style(s.canvas).children(CanvasViewport(h, {
			key: `canvas:${page.id}`,
			props: {
				label: page.name,
				insets: zoomBarInsets(t),
				shapes: resolveTokens(shown, file.colors, h.reads.tokenMode.mode, file),
				...(side !== null && { marks: marksOn(changes, side) }),
				...(model.sheet === "inspect" && version === undefined && { measureTo }),
				selection: version === undefined ? state.selection : [],
				...(version !== undefined && { can: [] }),
				tool: model.tool,
				pins: threads.map((th) => ({ id: th.id, x: th.x, y: th.y, author: th.comments[0]?.actor.name ?? "", count: th.comments.length, preview: th.comments[0]?.body ?? "" })),
				peers: file.collaborators.filter((c) => c.id !== file.me.id).map((c) => ({ id: c.id, name: c.name, color: c.color })),
				reveal: model.reveal,
				...(model.links === true && { mode: "prototype" as const, wires: file.wires }),
				idPrefix: `${page.id}-n`,
				generating: model.run?.status === "working" ? model.run.frames.map((f) => f.id) : [],
				proposals: waiting(model.run),
			},
			onEmit: answer,
		}),
		// what's used most sits where a thumb rests, across from the zoom bar, instead of at the end of the tools
		h.view.style(s.quick).children(
			Button(h, { label: "Ask the agent", iconOnly: true, emphasis: "ghost", icon: Icon(h, "spark", 18), onPress: CanvasMessage.Opened({ sheet: "agent" }) }),
			Button(h, { label: "Layers", emphasis: "ghost", size: "sm", onPress: CanvasMessage.Opened({ sheet: "layers" }) }),
			Button(h, { label: "Tokens", emphasis: "ghost", size: "sm", onPress: CanvasMessage.Opened({ sheet: "tokens" }) }),
		),
		// the file's conversation, its history and the prototype's links stand on the trailing edge, above the zoom bar:
		// in a thumb's reach and never scrolled away with the tools
		h.view.style(s.side).prop("testID", "canvas-side").children(
			h.view.style(s.sideSlot).children(
				Button(h, { label: threads.length === 0 ? "Comments" : `Comments, ${threads.length} open`, iconOnly: true, emphasis: "ghost", icon: Icon(h, "chat", 18), onPress: CanvasMessage.Opened({ sheet: "comments" }) }),
				// the button reads the count out; the badge only shows it
				threads.length > 0 && h.view.style(s.count).prop("pointerEvents", "none").prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
					h.text.style(s.countText).children(threads.length > 99 ? "99+" : String(threads.length)),
				),
			),
			Button(h, { label: "History", iconOnly: true, emphasis: "ghost", icon: Icon(h, "clock", 18), onPress: CanvasMessage.Opened({ sheet: "history" }) }),
			Button(h, { label: "Links", iconOnly: true, emphasis: model.links === true ? "soft" : "ghost", tone: model.links === true ? "accent" : "neutral", icon: Icon(h, "link", 18), onPress: CanvasMessage.ToggledLinks() }, { selected: model.links === true }),
		))

		const toolbar = Toolbar(h, {
			tool: model.tool,
			groups: tools,
			onToolChange: (tool) => CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedTool({ tool }), base: page.shapes }),
			// undo and redo stay in reach, and their edge shows where the tools scroll under
			pinned: h.view.style({ flexDirection: "row" }).children(
				Button(h, { label: "Undo", iconOnly: true, emphasis: "ghost", icon: PathIcon(h, UNDO, 18), disabled: !canUndo(state.history), onPress: CanvasMessage.PressedUndo() }),
				Button(h, { label: "Redo", iconOnly: true, emphasis: "ghost", icon: PathIcon(h, REDO, 18), disabled: !canRedo(state.history), onPress: CanvasMessage.PressedRedo() }),
			),
		})
		const selection = selected === undefined
			? null
			: h.view.style(s.selection).children(
				h.view.style(s.selectionText).children(
					h.text.style(s.kind).children(layerKind(selected)),
					h.text.style(s.name).prop("numberOfLines", 1).children(selected.name),
				),
				Button(h, { label: "Inspect", size: "sm", onPress: CanvasMessage.Opened({ sheet: "inspect" }) }),
				Button(h, { label: "Export as SVG", iconOnly: true, emphasis: "ghost", icon: Icon(h, "download", 16), onPress: CanvasMessage.PressedExport({ ids: [selected.id] }) }),
				Button(h, { label: "Share as PDF", iconOnly: true, emphasis: "ghost", icon: Icon(h, "doc", 16), onPress: CanvasMessage.PressedSharePdf({ ids: [selected.id] }) }),
				Button(h, { label: "Delete", iconOnly: true, emphasis: "ghost", icon: Icon(h, "trash", 16), onPress: CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedCommand({ command: "delete" }), base: page.shapes }) }),
				Button(h, { label: "Deselect", iconOnly: true, emphasis: "ghost", icon: Icon(h, "close", 16), onPress: CanvasMessage.Selected({ id: null }) }),
			)

		const inspect = selected === undefined
			? []
			: [
				h.view.key("properties").style(s.section).children(Properties(h, {
					shapes: layers,
					selection: [selected.id],

					onChange: (changes, group) => CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedChange({ changes, group }), base: page.shapes }),
				})),
				...(target === undefined && neighbours.length === 0 ? [] : [h.view.key("distances").style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children("Distances"),
					h.scroll.horizontal(true).prop("accessibilityLabel", "Measure to").contentContainerStyle(s.planRow).children(
						...[...(parent === null ? [] : [parent]), ...neighbours].map((x) => h.view.key(x.id).children(Chip(h, {
							label: x.id === parent?.id ? `Frame · ${x.name}` : x.name, selected: x.id === measureTo, onPress: CanvasMessage.PickedMeasure({ id: x.id }), testID: `measure-${x.id}`,
						}))),
					),
					h.text.style(s.agentNote).prop("testID", "distances").children(target === undefined ? "Pick a layer to measure to" : distances.length === 0 ? "They overlap" : distances.map((d) => `${d.axis === "x" ? "↔" : "↕"} ${formatSize(d.size)}`).join("   ")),
				)]),
				h.view.key("code").style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children("Code"),
					h.view.style(s.codeRow).children(
						Button(h, { label: "Share Effect UI", size: "sm", emphasis: "ghost", icon: Icon(h, "upload", 16), onPress: CanvasMessage.PressedShareCode({ id: selected.id, target: "effect" }) }),
						Button(h, { label: "Share HTML", size: "sm", emphasis: "ghost", icon: Icon(h, "upload", 16), onPress: CanvasMessage.PressedShareCode({ id: selected.id, target: "html" }) }),
						Button(h, { label: "Share React", size: "sm", emphasis: "ghost", icon: Icon(h, "upload", 16), onPress: CanvasMessage.PressedShareCode({ id: selected.id, target: "react" }) }),
						Button(h, { label: "Share web component", size: "sm", emphasis: "ghost", icon: Icon(h, "upload", 16), onPress: CanvasMessage.PressedShareCode({ id: selected.id, target: "webcomponent" }) }),
					),
				),
				h.view.key("instance").children(InstanceSection(h, {
					all,
					shapes: [selected],
					onReset: edit(selected.component === undefined ? [] : reinstance(layers, all, selected.id, selected.component)),
					onDetach: edit(detach(layers, selected.id)),
					onResetField: (field) => edit(resetOverride(all, [selected], field)),
				})),
				h.view.key("tokens").children(TokenBindings(h, {
					shapes: [selected],
					tokens,
					mode: h.reads.tokenMode.mode,
					onBind: (field, token) => edit([bindChanges(layers, [selected.id], field, token, tokens)]),
					onFill: (name) => {
						const token = tokens.colors.find((c) => c.name === name)
						return edit(token === undefined ? [] : [fillTokenChanges(layers, [selected.id], token)])
					},
				})),
				// a tap on a layer inside a frame can open another frame
				...(() => {
					const home = topFrameOf(index, selected.id)
					if (home === undefined || home.id === selected.id) return []
					const frames = layers.filter((f) => (f.parent ?? null) === null && f.kind === "frame" && f.id !== home.id)
					const link = file.wires.find((w) => w.from === selected.id)
					return [h.view.key("prototype").style(s.section).children(
						h.text.style(s.heading).prop("role", "heading").children("On tap, open"),
						RadioGroup(h, {
							ariaLabel: "On tap, open",
							value: link?.to ?? "none",
							options: [{ value: "none", label: "Nothing" }, ...frames.map((f) => ({ value: f.id, label: f.name }))],
							onChange: (to) => CanvasMessage.PickedLink({ from: selected.id, to: to === "none" ? null : to }),
						}),
					)]
				})(),
				// what the fields above don't edit, to read: paints, effects, text. One fill is the swatch row's
				...layerFacts(selected, parent).filter((section) => !["Position", "Layout", "Appearance"].includes(section.title) && !(section.title === "Fill" && section.facts.length === 1))
					// size, gap and padding are fields above; direction is left to read
					.map((section) => (section.title === "Auto layout" ? { ...section, facts: section.facts.filter((f) => f.term === "Direction") } : section)).map((section) =>
					h.view.key(section.title).style(s.section).children(
						h.text.style(s.heading).prop("role", "heading").children(section.title),
						DescriptionList(h, { items: section.facts.map((f) => ({ term: f.term, value: f.value })), label: section.title }),
					)),
			]

		const tree = LayerTree(h, {
			key: `layers:${page.id}`,
			props: { label: `Layers on ${page.name}`, shapes: layers, selection: state.selection },
			onEmit: {
				// a tap goes to the layer; a change (rename, hide, lock, reorder) is an edit like the canvas's
				RequestedSelect: (e) => (e.ids.length === 1 ? CanvasMessage.Picked({ id: e.ids[0]! }) : CanvasMessage.Selected({ id: null })),
				RequestedChange: (e) => CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedChange({ changes: e.changes }), base: page.shapes }),
			},
		})

		// the selected layer's threads, or the page's when nothing is selected
		const about = (selected === undefined ? threads : threads.filter((th) => th.shape === selected.id)).filter((th) => th.comments.length > 0)
		const me = { id: file.me.id, name: file.me.name, kind: file.me.kind }
		const box = selected === undefined ? null : boundsOf(index, selected)
		const top = index.children.get(null) ?? []
		const pageTop = top.length === 0 ? { x: 0, y: 0 } : { x: Math.min(...top.map((l) => l.x)), y: Math.min(...top.map((l) => l.y)) }
		const holding = (comment: string) => file.threads.find((t) => t.comments.some((c) => c.id === comment))
		const saving = (request: string, thread: PinnedThread | undefined) => (thread === undefined ? undefined : CanvasMessage.ChangedThread({ request, thread }))
		// each change the comments ask for becomes the thread to save
		const commented = (event: CommentsEvents) => {
			switch (event._tag) {
				case "RequestedPost": {
					const comment = { id: `c-${event.request}`, actor: me, body: event.body, at: h.props.now, mine: true }
					if (event.thread === null) {
						// a new thread pins to the selected layer's corner, or the top of the page
						return saving(event.request, { id: `t-${event.request}`, page: page.id, x: box === null ? pageTop.x : box.x + box.w, y: box === null ? pageTop.y : box.y, shape: selected?.id ?? null, comments: [comment] })
					}
					const thread = file.threads.find((t) => t.id === event.thread)
					return saving(event.request, thread === undefined ? undefined : { ...thread, comments: [...thread.comments, comment] })
				}
				case "RequestedEdit": {
					const thread = holding(event.comment)
					return saving(event.request, thread === undefined ? undefined : { ...thread, comments: thread.comments.map((c) => (c.id === event.comment ? { ...c, body: event.body, edited: true } : c)) })
				}
				case "RequestedDelete": {
					const thread = holding(event.comment)
					return saving(event.request, thread === undefined ? undefined : { ...thread, comments: thread.comments.filter((c) => c.id !== event.comment) })
				}
				case "RequestedResolve": {
					const thread = file.threads.find((t) => t.id === event.thread)
					return saving(`resolve:${event.thread}`, thread === undefined ? undefined : { ...thread, resolved: event.resolved })
				}
				default:
					return undefined
			}
		}

		const run = model.run
		const left = waiting(run).length
		const agentBar = run === null
			? null
			: h.view.style(s.agentBar).children(
				// the run's name and status open its sheet: the plan, steps and a note for the agent
				Pressable(h, { onPress: CanvasMessage.Opened({ sheet: "agent" }), props: { ...pressFeedback(s.pressedSummary) } }).style(s.agentSummary).prop("role", "button").prop("accessibilityHint", "Shows the plan").prop("testID", "agent-summary").children(
					h.text.style(s.agentTitle).prop("numberOfLines", 1).children(run.title === "" ? "Design agent" : run.title),
					h.text.style(s.agentNote).prop("numberOfLines", 1).prop("role", "status").children(
						run.status === "working" ? run.note : `${run.status === "stopped" ? "Stopped · " : ""}${left === 1 ? "1 frame" : `${left} frames`} to review`,
					),
				),
				...(run.status === "working"
					? [
						Button(h, { label: "Steer", size: "sm", emphasis: "ghost", onPress: CanvasMessage.Opened({ sheet: "agent" }) }),
						Button(h, { label: "Stop", size: "sm", emphasis: "ghost", onPress: CanvasMessage.PressedStop() }),
					]
					: [
						run.status === "stopped" && run.prompt !== undefined && Button(h, { label: "Resume", size: "sm", emphasis: "ghost", onPress: CanvasMessage.PressedResume() }),
						left > 0 && Button(h, { label: "Revert", size: "sm", emphasis: "ghost", onPress: CanvasMessage.PressedDiscardAll({ base: page.shapes }) }),
						Button(h, { label: left > 0 ? "Keep" : "Close", size: "sm", onPress: CanvasMessage.PressedKeepAll() }),
					]),
			)

		const chosen = state.selection.flatMap((id) => { const x = index.byId.get(id); return x === undefined ? [] : [x] })
		const menu = ContextMenu(h, {
			key: "canvas-menu",
			state: model.menu,
			title: canvasMenuTitle(chosen, page.name),
			onStateChange: (menu) => CanvasMessage.ChangedMenu({ menu }),
			entries: canvasMenuEntries({ selection: chosen, empty: layers.length === 0, clipboard: { full: true } }),
			onSelect: (event) => {
				const pick = event._tag === "RequestedPick" ? canvasMenuPick(event.value) : undefined
				if (pick?._tag === "Command") return CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedCommand({ command: pick.command }), base: page.shapes })
				if (pick?._tag === "Copy") return CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedCopy({ ids: state.selection }), base: page.shapes })
				if (pick?._tag === "Cut") return CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedCut({ ids: state.selection }), base: page.shapes })
				if (pick?._tag === "Paste") return CanvasMessage.PressedPaste({ base: page.shapes })
				if (pick?._tag === "SelectAll") return CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedSelect({ ids: layers.filter((x) => (x.parent ?? null) === null).map((x) => x.id) }), base: page.shapes })
				return CanvasMessage.ChangedMenu({ menu: contextMenuClosed })
			},
			view: () => h.view,
		})

		const imp = model.imported
		const importMap = imp === undefined || imp === null ? null : tokenMap(layers, imp.layers, tokens, h.reads.tokenMode.mode)
		const importBar = imp === undefined || imp === null || importMap === null ? null
			: h.view.style(s.agentBar).prop("testID", "import-note").children(
				h.view.style(s.selectionText).children(
					h.text.style(s.importTitle).prop("numberOfLines", 1).children(`Imported from ${imp.source}`),
					h.text.style(s.agentNote).prop("numberOfLines", 2).prop("role", "status").children(
						imp.mapped !== undefined ? `Mapped ${formatCount(imp.mapped, "value")} to tokens.`
						: importMap.matches.length === 0 ? "No values match tokens."
						: `${formatCount(importMap.matches.length, "value")} ${importMap.matches.length === 1 ? "matches" : "match"} tokens${importMap.loose > 0 ? `, ${importMap.loose} don’t` : ""}.`,
					),
				),
				imp.mapped === undefined && importMap.matches.length > 0 && Button(h, { label: "Map to tokens", size: "sm", onPress: CanvasMessage.PressedMapTokens() }),
				Button(h, { label: imp.mapped === undefined ? "Dismiss" : "Done", size: "sm", emphasis: "ghost", onPress: CanvasMessage.DismissedImport() }),
			)

		// iOS hands an app another app's copy only when the person allows it; refused, the read comes back empty
		const emptyBar = model.emptyPaste !== true ? null
			: h.view.style(s.agentBar).prop("testID", "empty-paste").children(
				h.view.style(s.selectionText).children(
					h.text.style(s.importTitle).prop("numberOfLines", 1).children("Nothing to paste"),
					h.text.style(s.agentNote).prop("numberOfLines", 2).prop("role", "status").children("To paste from another app, allow it in Settings."),
				),
				Button(h, { label: "OK", size: "sm", emphasis: "ghost", onPress: CanvasMessage.DismissedEmptyPaste() }),
			)

		return h.view.style(s.screen).prop("testID", `canvas-${page.id}`).children(
			canvas,
			importBar ?? emptyBar,
			agentBar,
			selection,
			toolbar,
			menu,
			Sheet(h, {
				key: "agent",
				open: model.sheet === "agent",
				title: "Ask the agent",
				description: `For ${page.name}`,
				onOpenChange: (open) => (open ? undefined : CanvasMessage.ClosedSheet()),
				children: h.scroll.keyboardShouldPersistTaps("handled").children(h.view.style(s.ask).children(
					run !== null && run.frames.length > 0 && PlanList(h, s, run),
					run !== null && run.status !== "working" && waiting(run).length > 1 && h.view.style(s.plan).children(
						h.view.style(s.planRow).children(
							h.text.style({ ...s.heading, flex: 1 }).children(`${waiting(run).length} variations`),
							Button(h, { label: "Side by side", size: "sm", emphasis: "ghost", onPress: CanvasMessage.PressedSideBySide() }),
						),
						...variationsOf(run.frames, run.reviewed).map((f) => h.view.key(f.id).style(s.planRow).children(
							h.text.style({ ...s.planName, ...s.planOn }).prop("numberOfLines", 1).children(f.name),
							Button(h, { label: "Keep this one", size: "sm", emphasis: "ghost", testID: `keep-only-${f.id}`, onPress: CanvasMessage.KeptOnly({ id: f.id, base: page.shapes }) }),
						)),
					),
					...(run !== null && run.prompt !== undefined && (run.status === "working" || run.status === "stopped") ? [
						TextField(h, {
							key: "steer", label: run.status === "working" ? "Steer the agent" : "Note for the agent", value: model.steer ?? "",
							placeholder: run.status === "working" ? "Warmer colors, skip dark…" : "Add a note, or resume as it was",
							returnKey: "send", onChange: (note) => CanvasMessage.TypedSteer({ note }), onSubmit: CanvasMessage.PressedResume(), testID: "agent-steer",
						}),
						Button(h, { label: run.status === "working" ? "Steer" : "Resume", disabled: run.status === "working" && (model.steer ?? "").trim() === "", onPress: CanvasMessage.PressedResume() }),
					] : []),
					run?.status !== "working" && TextField(h, {
						key: "prompt", label: "What to design", value: model.prompt, placeholder: "A settings screen, a paywall, a profile…",
						returnKey: "send", onChange: (prompt) => CanvasMessage.TypedPrompt({ prompt }), onSubmit: CanvasMessage.Asked(), testID: "agent-prompt",
					}),
					run?.status !== "working" && Button(h, { label: "Design it", tone: "primary", icon: Icon(h, "send", 16), disabled: model.prompt.trim() === "", onPress: CanvasMessage.Asked() }),
					Button(h, { label: model.review?.page === page.id ? "Critique again" : "Critique this page", emphasis: "ghost", onPress: CanvasMessage.PressedCritique() }),
					model.review !== null && model.review.page === page.id && ReviewList(h, model.review),
					ImageStudio(h, {
						key: "studio",
						props: { source: imageSourceOf(stateOf(model, page.shapes)), layer: fillTargetOf(stateOf(model, page.shapes)), canEdit: true, made: model.studioMade ?? [] },
						onEmit: (event) => (event._tag === "Made" ? CanvasMessage.MadeImages({ images: event.images }) : event._tag === "RequestedAdd" ? CanvasMessage.AddedImage({ image: event.image }) : CanvasMessage.UsedImage({ image: event.image })),
					}),
				)),
			}),
			Sheet(h, {
				key: "layers",
				open: model.sheet === "layers",
				title: "Layers",
				description: page.name,
				onOpenChange: (open) => (open ? undefined : CanvasMessage.ClosedSheet()),
				ground: "grouped",
				children: h.scroll.keyboardShouldPersistTaps("handled").children(
					h.view.style(s.layerSheet).children(
						// an empty page has nothing to export
						layers.length > 0 && GroupedSection(h, { key: "export", icons: true, rows: [
							GroupedRow(h, { key: "svg", label: "Export page as SVG", icon: "download", role: "button", tone: "accent", onPress: CanvasMessage.PressedExport({ ids: [] }), testID: "export-svg" }),
							GroupedRow(h, { key: "pdf", label: "Share page as PDF", icon: "doc", role: "button", tone: "accent", onPress: CanvasMessage.PressedSharePdf({ ids: [] }), testID: "share-pdf" }),
						] }),
						h.view.style(s.layerGroup).children(tree),
					),
				),
			}),
			Sheet(h, {
				key: "history",
				open: model.sheet === "history",
				title: "History",
				description: version === undefined ? "Tap a version to see it" : "Showing a saved version",
				onOpenChange: (open) => (open ? undefined : CanvasMessage.ClosedSheet()),
				children: h.scroll.children(
					version === undefined && h.view.style(s.versionForm).children(
						h.view.style(s.grow).children(TextField(h, {
							key: "version-name", label: "Name this version", value: model.versionName ?? "", placeholder: "Handoff, before review…",
							returnKey: "done", onChange: (name) => CanvasMessage.TypedVersionName({ name }), onSubmit: CanvasMessage.PressedSaveVersion({ base: page.shapes }), testID: "version-name",
						})),
						Button(h, { label: "Save", size: "sm", disabled: (model.versionName ?? "").trim() === "", onPress: CanvasMessage.PressedSaveVersion({ base: page.shapes }) }),
					),
					version !== undefined && h.view.style(s.plan).children(
						...(side === null
							? [Button(h, { label: "Compare with now", size: "sm", emphasis: "ghost", onPress: CanvasMessage.PickedCompare({ side: "before" }) })]
							: [
								SegmentedControl(h, { key: "compare-side", label: "Side", fullWidth: true, value: side, options: [{ value: "before", label: "Before" }, { value: "after", label: "Now" }], onChange: (v) => CanvasMessage.PickedCompare({ side: v === "after" ? "after" : "before" }) }),
								h.text.style(s.heading).prop("accessibilityLiveRegion", "polite").prop("testID", "compare-tally").children(tally(changes)),
								...changes.map((c) => h.view.key(`${c.mark}-${c.id}`).style(s.planRow).prop("accessible", true).prop("accessibilityLabel", `${c.name}: ${c.text}`).children(
									h.view.style({ ...s.changeDot, backgroundColor: c.mark === "added" ? t.color.success : c.mark === "changed" ? t.color.caution : t.color.danger }),
									h.text.style({ ...s.planName, ...s.planOn }).prop("numberOfLines", 1).children(c.name),
									h.text.style(s.agentNote).children(c.text),
								)),
								Button(h, { label: "Done comparing", size: "sm", emphasis: "ghost", onPress: CanvasMessage.PickedCompare({ side: null }) }),
							]),
					),
					VersionHistory(h, {
						versions: file.versions,
						current: model.viewing ?? null,
						open: model.runs ?? [],
						now: h.props.now,
						onCurrentChange: (id) => CanvasMessage.PickedVersion({ id, latest: id === file.versions[0]?.id }),
						onToggleRun: (first) => CanvasMessage.ToggledVersionRun({ first }),
						onRestore: (id) => {
							const shapes = file.snapshots[id]?.find((p) => p.id === page.id)?.shapes ?? []
							return CanvasMessage.PressedRestore({ changes: [remove(layers.map((l) => l.id)), create(shapes)], base: page.shapes })
						},
					}),
				),
			}),
			Sheet(h, {
				key: "tokens",
				open: model.sheet === "tokens",
				title: "Tokens",
				description: "Colors, numbers and text styles",
				onOpenChange: (open) => (open ? undefined : CanvasMessage.ClosedSheet()),
				children: h.scroll.children(TokenList(h, { tokens, mode: h.reads.tokenMode.mode, onMode: (mode) => CanvasMessage.PickedMode({ mode }) })),
			}),
			Sheet(h, {
				key: "inspect",
				open: model.sheet === "inspect" && selected !== undefined,
				title: selected?.name ?? "Inspect",
				description: selected === undefined ? "" : layerKind(selected),
				onOpenChange: (open) => (open ? undefined : CanvasMessage.ClosedSheet()),
				children: h.scroll.children(...inspect),
			}),
			Sheet(h, {
				key: "comments",
				open: model.sheet === "comments",
				title: "Comments",
				description: selected === undefined ? page.name : selected.name,
				onOpenChange: (open) => (open ? undefined : CanvasMessage.ClosedSheet()),
				children: h.scroll.keyboardShouldPersistTaps("handled").children(
					Comments(h, {
						key: `comments:${selected?.id ?? page.id}`,
						props: {
							label: `Comments on ${selected?.name ?? page.name}`,
							threads: about,
							me,
							mentionables: file.collaborators.filter((c) => c.id !== me.id).map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
							// reactions aren't kept on a design's threads
							can: ["comment", "resolve"],
							outcomes: model.outcomes,
							now: h.props.now,
							empty: selected === undefined ? "No comments on this page." : "No comments on this layer.",
						},
						onEmit: commented,
					}),
				),
			}),
		)
	},
}).pipe(Component.provide(deviceClipboard))

/** A critique's findings, each a card with its fix, then colors to make tokens of. */
/** The run's plan, a frame a step: ✓ drawn, ● drawing, ○ to come. */
const PlanList = (h: Native.H<CanvasMessage>, s: ReturnType<typeof styles>, run: AgentRun) => {
	const plan = planOf(run.frames, run.drawn ?? [], run.building ?? null, run.status === "working")
	return h.view.style(s.plan).prop("accessibilityLabel", `Plan, ${planProgress(plan)}`).children(
		h.text.style(s.heading).children(`Plan · ${planProgress(plan)}`),
		...plan.map((step) => h.view.key(step.id).style(s.planRow).prop("testID", `plan-${step.id}`).prop("accessible", true).prop("accessibilityLabel", `${step.name}, ${step.status === "doing" ? "drawing" : step.status === "done" ? "done" : "to do"}`).children(
			h.text.style(s.planMark).children(markOf(step.status)),
			h.text.style({ ...s.planName, ...(step.status === "todo" ? {} : s.planOn) }).prop("numberOfLines", 1).children(step.name),
		)),
	)
}

const ReviewList = (h: Native.H<CanvasMessage>, review: Review) => {
	const open = pendingOf(review)
	const shown = shownOf(review)
	const onFinding = only<typeof SuggestEvents.Type, CanvasMessage>({
		RequestedAccept: ({ id }) => CanvasMessage.DecidedFinding({ id, fix: true }),
		RequestedDismiss: ({ id }) => CanvasMessage.DecidedFinding({ id, fix: false }),
	})
	const onComponent = only<typeof SuggestEvents.Type, CanvasMessage>({
		RequestedAccept: ({ id }) => CanvasMessage.DecidedComponentSuggestion({ id, accept: true }),
		RequestedDismiss: ({ id }) => CanvasMessage.DecidedComponentSuggestion({ id, accept: false }),
	})
	const onToken = only<typeof SuggestEvents.Type, CanvasMessage>({
		RequestedAccept: ({ id }) => CanvasMessage.DecidedTokenSuggestion({ id, accept: true }),
		RequestedDismiss: ({ id }) => CanvasMessage.DecidedTokenSuggestion({ id, accept: false }),
	})
	const s = styles(themeOf(h))
	return h.view.key(`review-${review.page}`).style(s.review).children(
		open.findings.length + open.suggestions.length + open.components.length === 0 && h.text.style(s.agentNote).children(reviewDone(review)),
		...shown.findings.map(({ finding: f, status }) => Suggest(h, {
			key: f.id,
			props: {
				id: f.id, field: "Fix", value: { value: f.id, label: f.fixLabel ?? "Fix" }, status, layout: "card",
				title: f.title, reason: f.detail, source: "Critique", acceptLabel: f.fixLabel ?? "Fix", ...(f.fix.length > 0 ? {} : { can: [] }),
			},
			onEmit: onFinding,
		})),
		...shown.suggestions.map(({ suggestion: x, status }) => Suggest(h, {
			key: x.id,
			props: { id: x.id, field: "Token", value: { value: x.name, label: x.name }, status, layout: "card", title: status === "accepted" ? `Added ${x.name}` : `Make ${x.value} a token`, reason: x.reason, source: "Critique", acceptLabel: `Add ${x.name}` },
			onEmit: onToken,
		})),
		...shown.components.map(({ suggestion: x, status }) => Suggest(h, {
			key: x.id,
			props: { id: x.id, field: "Component", value: { value: x.name, label: x.name }, status, layout: "card", title: status === "accepted" ? `Made ${x.name} a component` : `Make ${x.name} a component`, reason: x.reason, source: "Critique", acceptLabel: "Make component" },
			onEmit: onComponent,
		})),
	)
}
