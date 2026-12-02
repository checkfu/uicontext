import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { type CanvasPath, CanvasStep, ROOT, WorkflowCanvas } from "../../../src/kit/Canvas.ts"
import { Section } from "../Section.ts"

// K-CANVAS: a workflow with a trigger, steps and two paths. The section plays the app: it applies
// adds, moves and removes to its own copy of the steps and numbers them.

const Message = UiSchema.TaggedEnum({
	Selected: { step: Schema.String },
	Added: { path: Schema.String, index: Schema.Number },
	Moved: { path: Schema.String, from: Schema.Number, to: Schema.Number },
	Removed: { step: Schema.String },
	Edited: {},
})

const seed: ReadonlyArray<CanvasStep> = [
	{ id: "t", kind: "trigger", title: "New form response", app: "Forms", status: "ready" },
	{ id: "f", kind: "filter", title: "Only continue if the email is set", app: "Filter", status: "ready" },
	{
		id: "ai",
		kind: "ai",
		title: "Look up the company",
		app: "AI",
		status: "attention",
		statusText: "Choose a model",
		badge: { tone: "info", label: "Edited by the assistant" },
	},
	{
		id: "p",
		kind: "paths",
		title: "Split by company size",
		app: "Paths",
		status: "ready",
		paths: [
			{
				id: "pa",
				label: "A: 200+ people",
				steps: [
					{ id: "crm", kind: "action", title: "Create deal", app: "CRM", status: "ready" },
					{ id: "chat", kind: "action", title: "Post to #sales", app: "Chat", status: "ready" },
				],
			},
			{
				id: "pb",
				label: "B: everyone else",
				steps: [
					{
						id: "sheet",
						kind: "action",
						title: "Add a row",
						app: "Sheets",
						status: "error",
						statusText: "Account expired",
					},
				],
			},
		],
	},
]

// Apply a change to one sequence, wherever it is.
const edit = (
	steps: ReadonlyArray<CanvasStep>,
	path: string,
	change: (steps: ReadonlyArray<CanvasStep>) => ReadonlyArray<CanvasStep>,
): ReadonlyArray<CanvasStep> =>
	path === ROOT
		? change(steps)
		: steps.map((s) =>
				s.paths === undefined
					? s
					: {
							...s,
							paths: s.paths.map((p): CanvasPath =>
								p.id === path ? { ...p, steps: change(p.steps) } : { ...p, steps: edit(p.steps, path, change) },
							),
						},
			)
const without = (steps: ReadonlyArray<CanvasStep>, id: string): ReadonlyArray<CanvasStep> =>
	steps.flatMap((s) =>
		s.id === id
			? []
			: [s.paths === undefined ? s : { ...s, paths: s.paths.map((p) => ({ ...p, steps: without(p.steps, id) })) }],
	)
const numbered = (steps: ReadonlyArray<CanvasStep>, prefix: string): ReadonlyArray<CanvasStep> =>
	steps.map((s, i) => ({
		...s,
		number: `${prefix}${i + 1}`,
		paths: s.paths?.map((p, j) => ({
			...p,
			steps: numbered(p.steps, `${prefix}${i + 1}${String.fromCharCode(65 + j)}.`),
		})),
	}))

export const CanvasSection = Html.component({
	name: "CanvasSection",
	model: Schema.Struct({
		steps: Schema.Array(CanvasStep),
		selected: Schema.String,
		count: Schema.Number,
		readOnly: Schema.Boolean,
	}),
	message: Message,
}).make({
	init: () => ({ steps: seed, selected: "ai", count: 0, readOnly: false }),
	update: {
		Selected: ($, { step }) => $.evolve({ selected: step }),
		Added: ($, { path, index }) => {
			const id = `new-${$.model.count}`
			const step: CanvasStep = { id, kind: "action", title: "Choose an app and event", status: "attention" }
			return $.evolve({
				steps: edit($.model.steps, path, (s) => [...s.slice(0, index), step, ...s.slice(index)]),
				count: $.model.count + 1,
				selected: id,
			})
		},
		Moved: ($, { path, from, to }) =>
			$.evolve({
				steps: edit($.model.steps, path, (s) => {
					const next = [...s]
					next.splice(to, 0, ...next.splice(from, 1))
					return next
				}),
			}),
		Removed: ($, { step }) => $.evolve({ steps: without($.model.steps, step) }),
		Edited: ($) => $.evolve({ readOnly: false }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Workflow canvas",
			children: [
				WorkflowCanvas(h, {
					props: {
						id: "lead",
						agentId: "gallery-canvas",
						label: "New lead to CRM",
						steps: numbered(model.steps, ""),
						selected: model.selected,
						can: ["add", "move", "remove"],
						maxSteps: 100,
					},
					onEmit: {
						RequestedSelect: ({ step }) => Message.Selected({ step }),
						RequestedAdd: ({ path, index }) => Message.Added({ path, index }),
						RequestedMove: ({ path, from, to }) => Message.Moved({ path, from, to }),
						RequestedRemove: ({ step }) => Message.Removed({ step }),
						RequestedEdit: () => Message.Edited(),
						RequestedSelectPath: () => undefined,
						RequestedAddPath: () => undefined,
						RequestedDuplicate: () => undefined,
						RequestedDisable: () => undefined,
					},
				}),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
