import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "../../../Button.ts"
import { canRedo, canUndo } from "../../../canvas/History.ts"
import { boardTools, Toolbar } from "../../../canvas/Toolbar.ts"
import { CanvasViewport } from "../../../canvas/Viewport.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, space, stroke } from "../../../tokens.stylex.ts"
import { boardDrawStyle, boardLabel, boardState, boardTool, WhiteboardLogic, WhiteboardMessage } from "./Whiteboard.core.ts"

// A whiteboard page in the browser: the canvas fills the page's width, with the board's tools, undo
// and redo floating at its foot.

const styles = stylex.create({
	stage: {
		position: "relative",
		blockSize: "max(360px, calc(100dvh - 380px))",
		inlineSize: "100%",
		marginTop: space.md,
		borderRadius: corner.card,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		overflow: "hidden",
	},
	dock: { position: "absolute", insetInline: 0, bottom: space.md, display: "flex", justifyContent: "center", paddingInline: space.lg, pointerEvents: "none" },
	end: { display: "flex", gap: space.xxs },
})

const UNDO = "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"
const REDO = "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3"

const icon = <M>(h: Html.H<M>, d: string) =>
	h.svg.attrs({ width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })
		.children(h.path.attrs({ d }))

export const Whiteboard = /* @__PURE__ */ Html.component(WhiteboardLogic).make({
	view: (h, model) => {
		const { page, title, shapes } = h.props
		const state = boardState(model, shapes)
		return h.div.attrs(sx(styles.stage)).children(
			CanvasViewport(h, {
				key: `board:${page}`,
				props: { label: boardLabel(title, state.shapes), shapes: state.shapes, selection: state.selection, tool: boardTool(state.tool), sketch: false, drawStyle: boardDrawStyle, insets: { bottom: 72 }, reveal: "all", agentId: `doc-workspace-board:${page}` },
				onEmit: (event) => WhiteboardMessage.RequestedCanvas({ event }),
			}),
			h.div.attrs(sx(styles.dock)).children(Toolbar(h, {
				tool: boardTool(state.tool),
				groups: boardTools,
				onToolChange: (tool) => WhiteboardMessage.PickedTool({ tool }),
				end: h.span.attrs(sx(styles.end)).children(
					h.button.attrs({ type: "button", "aria-label": "Undo", title: "Undo", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
						.disabled(!canUndo(state.history)).on("click", WhiteboardMessage.ClickedUndo()).children(icon(h, UNDO)),
					h.button.attrs({ type: "button", "aria-label": "Redo", title: "Redo", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
						.disabled(!canRedo(state.history)).on("click", WhiteboardMessage.ClickedRedo()).children(icon(h, REDO)),
				),
			})),
		)
	},
})
