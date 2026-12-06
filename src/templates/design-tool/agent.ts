import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in the design tool. The page's fixed tools (snapshot, query, act)
// reach every component listed in `allow`; the task tools are shortcuts for what people ask most.
// Every action runs through the same `update` a click does: an agent selects, adds and moves layers
// on the canvas the way a person does, and deleting asks a person first.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "design_tool_open_page",
		title: "Open a page",
		description: "Open a page of the file by its id: cover, flows or components.",
		target: { id: "design-tool", action: "RequestedOpenPage" },
		input: Schema.Struct({ page: Schema.String }),
	},
	{
		name: "design_tool_select",
		title: "Select layers",
		description: "Select layers on the open page by id (the canvas snapshot lists them).",
		target: { id: "design-canvas", action: "PickedShapes" },
		input: Schema.Struct({ ids: Schema.Array(Schema.String) }),
	},
	{
		name: "design_tool_add_shape",
		title: "Add a shape",
		description: "Add a frame, rect, ellipse, text or sticky at x, y with a size; text for text layers; parent to place it in a frame.",
		target: { id: "design-canvas", action: "AddedShape" },
		input: Schema.Struct({ kind: Schema.String, x: Schema.Number, y: Schema.Number, w: Schema.Number, h: Schema.Number, text: Schema.optional(Schema.String), parent: Schema.optional(Schema.String) }),
	},
	{
		name: "design_tool_generate",
		title: "Design a screen",
		description: "Ask the design agent for a screen, such as \"a settings screen\": it draws three themed variants beside the open page's frames. Its work is one undo step.",
		target: { id: "design-file", action: "SubmittedPrompt" },
		input: Schema.Struct({ prompt: Schema.String }),
	},
	{
		name: "design_tool_mode",
		title: "Switch mode",
		description: "Switch between design, prototype and inspect.",
		target: { id: "design-file", action: "PickedMode" },
		input: Schema.Struct({ mode: Schema.Literals(["design", "prototype", "inspect"]) }),
	},
]

export const allow = allowList({
	actions: ["DesignTool.*", "FilePage.*", "CanvasViewport.*", "LayerTree.*", "Comments.*"],
	tasks: tasks.map((task) => task.name),
})
