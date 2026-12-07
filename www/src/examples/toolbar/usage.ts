import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { boardTools, Toolbar } from "../../../../src/canvas/Toolbar.ts"
import { CanvasTool } from "../../../../src/canvas/Viewport.core.ts"

const Message = UiSchema.TaggedEnum({ PickedTool: { tool: CanvasTool } })

export const Tools = (h: Html.H<typeof Message.Type>, tool: CanvasTool) =>
	Toolbar(h, { tool, groups: boardTools, onToolChange: (picked) => Message.PickedTool({ tool: picked }) })
