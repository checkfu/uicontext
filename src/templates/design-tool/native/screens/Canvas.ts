import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { CommentsEvents } from "../../../../Comments.core.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { answerCanvas, CanvasState, canvasState, redoCanvas, undoCanvas } from "../../../../canvas/Editor.ts"
import { canRedo, canUndo } from "../../../../canvas/History.ts"
import { boundsOf, indexScene, Shape, type Shape as Layer } from "../../../../canvas/Scene.ts"
import { designTools } from "../../../../canvas/tools.ts"
import { CanvasTool, CanvasViewportEvents } from "../../../../canvas/Viewport.core.ts"
import { Button } from "../../../../native/Button.ts"
import { CanvasViewport } from "../../../../native/canvas/Viewport.ts"
import { LayerTree } from "../../../../native/canvas/LayerTree.ts"
import { Properties } from "../../../../native/canvas/Properties.ts"
import { Toolbar } from "../../../../native/canvas/Toolbar.ts"
import { Comments } from "../../../../native/Comments.ts"
import { DescriptionList } from "../../../../native/DescriptionList.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon, PathIcon } from "../../../../native/Icon.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { type DesignFile, layerFacts, layerKind, PinnedThread, resolveTokens } from "../../domain/Design.ts"
import { GetFile } from "../../queries/GetFile.ts"
import { ReloadFile } from "../../queries/ReloadFile.ts"
import { SavePage, SaveThread } from "../commands.ts"

// A page of the file on a phone or a tablet: the browser's canvas with a finger. Tap a layer to
// select it, drag to move it, pull a corner to resize it or just past one to turn it; draw frames,
// shapes, text and ink with the tools; drag empty canvas to pan. Edits save as they settle. Inspect
// reads a layer's properties, Layers lists the page to rename, hide, lock and reorder, and Comments holds the threads: reply, start
// one, edit, delete or resolve, and @ a collaborator.

const Sheets = Schema.Literals(["none", "layers", "inspect", "comments"])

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
	SavedPage: {},
	/** a thread the comments changed: a post, an edit, a delete or a resolve */
	ChangedThread: { request: Schema.String, thread: PinnedThread },
	Saved: { request: Schema.String },
	Failed: { request: Schema.String, reason: Schema.String },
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
	outcomes: Schema.Array(Outcome),
})
type CanvasModel = typeof CanvasModel.Type

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.sidebar },
	canvas: { flex: 1 },
	selection: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, backgroundColor: t.color.panel, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	selectionText: { flex: 1, minWidth: 0 },
	kind: { ...t.type.meta, color: t.color.muted },
	name: { ...t.type.control, color: t.color.fg },
	section: { gap: t.space.sm, paddingBottom: t.space.lg },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
} as const))

const unresolved = (threads: ReadonlyArray<PinnedThread>, page: string) => threads.filter((t) => t.page === page && t.resolved !== true)

// the phone's tools: the browser's, less the comment tool (Comments is a sheet here)
const tools = designTools.filter((group) => group.id !== "comment")

/** Saves the page as it now is; a failed save leaves the edit here, to go with the next. */
const save = (props: typeof CanvasProps.Type, shapes: ReadonlyArray<Layer>) =>
	SavePage.make({ file: props.file, page: props.page, shapes, at: props.now }).pipe(Command.match({ onSuccess: () => CanvasMessage.SavedPage(), onFailure: () => CanvasMessage.SavedPage() }))

const UNDO = "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"
const REDO = "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3"

/** The page as edited here, or as loaded. */
const stateOf = (model: CanvasModel, base: ReadonlyArray<Layer>): CanvasState => model.canvas ?? { ...canvasState(base), selection: model.selected === null ? [] : [model.selected] }

export const CanvasScreen = Native.component({
	name: "DesignCanvas",
	props: CanvasProps,
	model: CanvasModel,
	message: CanvasMessage,
	reads: { theme: themeSource },
	queries: { file: { query: GetFile, args: ({ props }) => ({ id: props.file }) } },
}).make({
	init: ($) => ({ canvas: null, reveal: $.props.node, asks: 0, selected: $.props.node, tool: "select", sheet: "none", outcomes: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadFile.make()),
		Answered: ($, { event, base }) => {
			const before = stateOf($.model, base)
			const after = answerCanvas(before, event, `m-${$.model.asks}`)
			const step = $.evolve({
				canvas: after,
				selected: after.selection.length === 1 ? after.selection[0]! : null,
				tool: event._tag === "RequestedTool" ? event.tool : $.model.tool,
				asks: (n) => n + 1,
			})
			return after.shapes === before.shapes ? step : step.run(save($.props, after.shapes))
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
		ClosedSheet: ($) => $.evolve({ sheet: "none" }),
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
		const layers = state.shapes
		const index = indexScene(layers)
		const selected = model.selected === null ? undefined : index.byId.get(model.selected)
		const threads = unresolved(file.threads, page.id)
		const answer = (event: CanvasViewportEvents): CanvasMessage | undefined => {
			switch (event._tag) {
				case "RequestedOpenPin": {
					const thread = threads.find((th) => th.id === event.id)
					return thread?.shape === null || thread === undefined ? CanvasMessage.Opened({ sheet: "comments" }) : CanvasMessage.Selected({ id: thread.shape })
				}
				case "RequestedMoveCamera":
				case "MovedPointer":
				case "LeftPointer":
				case "RequestedComment":
				case "RequestedLink":
				case "RequestedCopy":
				case "RequestedCut":
				case "RequestedPaste":
					return undefined
				default:
					return CanvasMessage.Answered({ event, base: page.shapes })
			}
		}

		const canvas = h.view.style(s.canvas).children(CanvasViewport(h, {
			key: `canvas:${page.id}`,
			props: {
				label: page.name,
				shapes: resolveTokens(layers, file.colors, "light"),
				selection: state.selection,
				tool: model.tool,
				pins: threads.map((th) => ({ id: th.id, x: th.x, y: th.y, author: th.comments[0]?.actor.name ?? "", count: th.comments.length, preview: th.comments[0]?.body ?? "" })),
				peers: file.collaborators.filter((c) => c.id !== file.me.id).map((c) => ({ id: c.id, name: c.name, color: c.color })),
				reveal: model.reveal,
				idPrefix: `${page.id}-n`,
			},
			onEmit: answer,
		}))

		const toolbar = Toolbar(h, {
			tool: model.tool,
			groups: tools,
			onToolChange: (tool) => CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedTool({ tool }), base: page.shapes }),
			end: h.view.style({ flexDirection: "row", gap: t.space.xxs }).children(
				Button(h, { label: "Undo", iconOnly: true, emphasis: "ghost", icon: PathIcon(h, UNDO, 18), disabled: !canUndo(state.history), onPress: CanvasMessage.PressedUndo() }),
				Button(h, { label: "Redo", iconOnly: true, emphasis: "ghost", icon: PathIcon(h, REDO, 18), disabled: !canRedo(state.history), onPress: CanvasMessage.PressedRedo() }),
				Button(h, { label: "Layers", emphasis: "ghost", size: "sm", onPress: CanvasMessage.Opened({ sheet: "layers" }) }),
				Button(h, { label: `Comments${threads.length > 0 ? ` ${threads.length}` : ""}`, emphasis: "ghost", size: "sm", onPress: CanvasMessage.Opened({ sheet: "comments" }) }),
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
				Button(h, { label: "Delete", iconOnly: true, emphasis: "ghost", icon: Icon(h, "trash", 16), onPress: CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedCommand({ command: "delete" }), base: page.shapes }) }),
				Button(h, { label: "Deselect", iconOnly: true, emphasis: "ghost", icon: Icon(h, "close", 16), onPress: CanvasMessage.Selected({ id: null }) }),
			)

		const parent = selected?.parent === undefined || selected.parent === null ? null : (index.byId.get(selected.parent) ?? null)
		const inspect = selected === undefined
			? []
			: [
				h.view.key("properties").style(s.section).children(Properties(h, {
					shapes: layers,
					selection: [selected.id],
					palette: file.colors.map((c) => c.light),
					onChange: (changes, group) => CanvasMessage.Answered({ event: CanvasViewportEvents.RequestedChange({ changes, group }), base: page.shapes }),
				})),
				// what the fields above don't edit, to read: paints, effects, text
				...layerFacts(selected, parent).filter((section) => !["Position", "Layout", "Appearance"].includes(section.title))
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

		return h.view.style(s.screen).children(
			canvas,
			selection,
			toolbar,
			Sheet(h, {
				key: "layers",
				open: model.sheet === "layers",
				title: "Layers",
				description: page.name,
				onOpenChange: (open) => (open ? undefined : CanvasMessage.ClosedSheet()),
				children: h.scroll.keyboardShouldPersistTaps("handled").children(tree),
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
})
