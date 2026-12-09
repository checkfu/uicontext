import * as Native from "@effect/ui-native/Native"
import { canRedo, canUndo } from "../../../canvas/History.ts"
import { boardTools } from "../../../canvas/tools.ts"
import { Button } from "../../../native/Button.ts"
import { CanvasViewport, zoomBarInsets } from "../../../native/canvas/Viewport.ts"
import { Toolbar } from "../../../native/canvas/Toolbar.ts"
import { PathIcon } from "../../../native/Icon.ts"
import { themed, themeOf } from "../../../native/Theme.ts"
import { boardDrawStyle, boardLabel, boardState, boardTool, WhiteboardLogic, WhiteboardMessage } from "../components/Whiteboard.core.ts"

// A whiteboard page on a phone: the canvas under the page's head, the board's tools at its foot.
// Drag empty board to look around, pinch to zoom; the pen, notes, shapes and arrows draw with a finger.

const styles = themed((t) => ({
	board: { flex: 1, backgroundColor: t.color.app },
	canvas: { flex: 1 },
	end: { flexDirection: "row", alignItems: "center", gap: t.space.xxs },
} as const))

// the phone's tools: the browser's, less the laser, which points for people watching a screen
const tools = boardTools.filter((group) => group.id !== "laser")

const UNDO = "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"
const REDO = "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3"

export const Whiteboard = Native.component(WhiteboardLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { page, title, shapes } = h.props
		const state = boardState(model, shapes)
		return h.view.style(s.board).children(
			h.view.style(s.canvas).children(CanvasViewport(h, {
				key: `board:${page}`,
				props: { label: boardLabel(title, state.shapes), insets: zoomBarInsets(theme), shapes: state.shapes, selection: state.selection, tool: boardTool(state.tool), sketch: false, drawStyle: boardDrawStyle, idPrefix: `${page}-n` },
				onEmit: (event) => WhiteboardMessage.RequestedCanvas({ event }),
			})),
			Toolbar(h, {
				tool: boardTool(state.tool),
				groups: tools,
				onToolChange: (tool) => WhiteboardMessage.PickedTool({ tool }),
				end: h.view.style(s.end).children(
					Button(h, { label: "Undo", iconOnly: true, emphasis: "ghost", icon: PathIcon(h, UNDO, 18), disabled: !canUndo(state.history), onPress: WhiteboardMessage.ClickedUndo() }),
					Button(h, { label: "Redo", iconOnly: true, emphasis: "ghost", icon: PathIcon(h, REDO, 18), disabled: !canRedo(state.history), onPress: WhiteboardMessage.ClickedRedo() }),
				),
			}),
		)
	},
})
