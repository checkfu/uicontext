import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { canvasMenuEntries, canvasMenuPick } from "../../../../src/canvas/CanvasMenu.ts"
import { answerCanvas, CanvasState, canvasState } from "../../../../src/canvas/Editor.ts"
import { sceneToSvg } from "../../../../src/canvas/Export.ts"
import { downloadExport } from "../../../../src/canvas/ExportFile.ts"
import { CanvasTool, CanvasViewport, CanvasViewportEvents } from "../../../../src/canvas/Viewport.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../../../src/ContextMenu.ts"
import { liveRegion, sx } from "../../../../src/Sx.ts"
import { color, corner, font, space } from "../../../../src/tokens.stylex.ts"
import { habitScreens } from "../_shared/canvas.ts"

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, inlineSize: "100%" },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	notice: { margin: 0, fontSize: font.sm, color: color.muted },
	stage: { blockSize: 480, inlineSize: "100%", borderRadius: corner.card, overflow: "hidden" },
})

const toolOf = Schema.decodeUnknownSync(CanvasTool)
const Format = Schema.Literals(["png", "svg"])

const Message = UiSchema.TaggedEnum({
	RequestedCanvas: { event: CanvasViewportEvents },
	ChangedMenu: { menu: ContextMenuState },
	ClickedExport: { format: Format },
	Exported: { file: Schema.String, ok: Schema.Boolean },
})

// paints the SVG onto a PNG at twice its size, or saves it as it is
const Download = Command.make("CanvasExample.Download", {
	args: { svg: Schema.String, w: Schema.Number, h: Schema.Number, format: Format, file: Schema.String },
}, (args) => downloadExport({ ...args, scale: 2 }).pipe(Effect.match({
	onSuccess: () => Message.Exported({ file: args.file, ok: true }),
	onFailure: () => Message.Exported({ file: args.file, ok: false }),
})))

// Right-click the canvas or a layer for its menu: each item asks for what its shortcut does. Export
// saves the selection, or the whole page when nothing is selected.
export const MenuAndExportCanvas = Html.component({
	name: "MenuAndExportCanvas",
	model: Schema.Struct({ canvas: CanvasState, menu: ContextMenuState, notice: Schema.String }),
	message: Message,
}).make({
	init: () => ({ canvas: canvasState(habitScreens), menu: contextMenuClosed, notice: "" }),
	update: {
		RequestedCanvas: ($, { event }) => $.evolve({ canvas: (canvas) => answerCanvas(canvas, event, "copy") }),
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		ClickedExport: ($, { format }) => {
			const { shapes, selection } = $.model.canvas
			const out = sceneToSvg(shapes, { sketch: false, background: "#ffffff" }, selection.length === 0 ? undefined : selection)
			if (out === null) return $.evolve({ notice: "Nothing to export." })
			return $.evolve({ notice: "Exporting…" }).run(Download.make({ ...out, format, file: `screens.${format}` }))
		},
		Exported: ($, { file, ok }) => $.evolve({ notice: ok ? `Saved ${file}.` : `Couldn't save ${file}.` }),
	},
	view: (h, { canvas, menu, notice }) => {
		const selected = canvas.shapes.filter((shape) => canvas.selection.includes(shape.id))
		const pick = (value: string) => {
			const picked = canvasMenuPick(value)
			if (picked?._tag === "Command") return Message.RequestedCanvas({ event: CanvasViewportEvents.RequestedCommand({ command: picked.command }) })
			if (picked?._tag === "SelectAll") return Message.RequestedCanvas({ event: CanvasViewportEvents.RequestedSelect({ ids: canvas.shapes.filter((s) => (s.parent ?? null) === null).map((s) => s.id) }) })
			return undefined
		}
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.bar)).children(
				Button(h, { size: "sm" }).on("click", Message.ClickedExport({ format: "png" })).children("Export PNG"),
				Button(h, { size: "sm", emphasis: "ghost" }).on("click", Message.ClickedExport({ format: "svg" })).children("Export SVG"),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.notice) }).children(notice),
			),
			h.div.attrs(sx(styles.stage)).children(ContextMenu(h, {
				state: menu,
				onStateChange: (next) => Message.ChangedMenu({ menu: next }),
				entries: canvasMenuEntries({ selection: selected, empty: canvas.shapes.length === 0 }),
				onSelect: (event) => (event._tag === "RequestedPick" ? pick(event.value) : undefined),
				view: (area) => area(h.div, undefined, styles.stage).children(CanvasViewport(h, {
					props: { label: "Habit app — screens", shapes: canvas.shapes, selection: canvas.selection, tool: toolOf(canvas.tool), agentId: "canvas-menu-export" },
					onEmit: (event) => Message.RequestedCanvas({ event }),
				})),
			})),
		)
	},
})

export const example = {
	title: "Menu and export",
	description: "Right-click or long-press for the canvas menu. Export saves the selection, or the page, as PNG or SVG.",
	order: 5,
	uses: "button context-menu",
}
