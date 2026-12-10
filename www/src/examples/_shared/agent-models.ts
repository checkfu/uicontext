import type { AgentPickerAgent, AgentPickerModel } from "../../../../src/AgentPicker.ts"

// Sample models and agents for the Agent Picker examples: one with three efforts and a fast mode,
// one that thinks up to Max, one that takes neither.
export const agentModels: ReadonlyArray<AgentPickerModel> = [
	{ id: "quill-4", name: "Quill 4", description: "$3 in · $15 out per million tokens", efforts: ["low", "medium", "high"], fast: true },
	{ id: "quill-4-deep", name: "Quill 4 Deep", description: "$15 in · $75 out per million tokens", efforts: ["low", "medium", "high", "xhigh", "max"] },
	{ id: "ember-pro", name: "Ember Pro", description: "$2.50 in · $10 out per million tokens" },
]

export const agentHarnesses: ReadonlyArray<AgentPickerAgent> = [
	{ id: "studio", name: "Studio agent", description: "Plans, edits and runs tests in a sandbox" },
	{ id: "terminal", name: "Terminal agent", description: "A command-line agent in the worktree’s shell" },
]
