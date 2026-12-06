import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do on the whiteboard: the same moves a person makes, through the same
// `update`. Erasing and deleting ask a person first; the Assistant's drafts wait for Accept.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "whiteboard_open_section",
		title: "Open a frame",
		description: "Bring a frame into view by its id. Retro board: well, improve, actions or flow. Checkout board: cart, ship, pay or done.",
		target: { id: "whiteboard", action: "RequestedOpenSection" },
		input: Schema.Struct({ section: Schema.String }),
	},
	{
		name: "whiteboard_add_note",
		title: "Add a sticky note",
		description: "Add a sticky note with text at x, y (200 × 200), optionally inside a frame by its id.",
		target: { id: "board-canvas", action: "AddedShape" },
		input: Schema.Struct({ kind: Schema.Literal("sticky"), x: Schema.Number, y: Schema.Number, w: Schema.Number, h: Schema.Number, text: Schema.String, parent: Schema.optional(Schema.String) }),
	},
	{
		name: "whiteboard_make_diagram",
		title: "Make a diagram",
		description: "Draft a flowchart from text: steps joined by ->, one chain per line. A step ending in ? is a decision; yes: or no: before a step labels the arrow into it. A person accepts or rejects the draft.",
		target: { id: "board", action: "RequestedDiagram" },
		input: Schema.Struct({ text: Schema.String }),
	},
	{
		name: "whiteboard_present",
		title: "Present frames",
		description: "Present the board's frames as slides, from the first.",
		target: { id: "board", action: "ClickedPresent" },
		input: Schema.Struct({}),
	},
	{
		name: "whiteboard_follow",
		title: "Follow someone",
		description: "Follow a collaborator's view by their id: ravi, ines or jae. Following them again stops.",
		target: { id: "board", action: "ClickedPerson" },
		input: Schema.Struct({ id: Schema.String }),
	},
]

export const allow = allowList({
	actions: ["Whiteboard.*", "BoardPage.*", "CanvasViewport.*", "Comments.*"],
	tasks: tasks.map((task) => task.name),
})
