import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in the workflow builder. The page's three fixed tools (snapshot,
// query, act) reach every component listed in `allow`; the task tools below are named shortcuts for
// the things people ask an agent most. Every action runs through the same `update` a click does, and
// publishing still opens the dialog a person sees.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "automation_builder_open_workflow",
		title: "Open a workflow",
		description: "Open a workflow's editor by its id, such as lead-intake, event-signups or urgent-tickets.",
		target: { id: "automation-builder", action: "RequestedOpenWorkflow" },
		input: Schema.Struct({ id: Schema.String }),
	},
	{
		name: "automation_builder_open_runs",
		title: "Open a workflow's run history",
		description: "Open the run history of a workflow by its id.",
		target: { id: "automation-builder", action: "RequestedOpenRuns" },
		input: Schema.Struct({ id: Schema.String }),
	},
	{
		name: "automation_builder_open_history",
		title: "Open the run history",
		description: "Open every workflow's runs; failed: true lists only the failed ones.",
		target: { id: "automation-builder", action: "RequestedOpenHistory" },
		input: Schema.Struct({ failed: Schema.Boolean }),
	},
	{
		name: "automation_builder_new_workflow",
		title: "Create a workflow",
		description: "Create a draft workflow and open its editor.",
		target: { id: "workflows", action: "ClickedNewWorkflow" },
		input: Schema.Struct({}),
	},
	{
		name: "automation_builder_add_step",
		title: "Add a step",
		description: 'In the open editor, add an empty step to a sequence ("root", or a path id from the flow diagram) at an index. Then choose what it does with automation_builder_choose_step.',
		target: { id: "workflow-editor", action: "Added" },
		input: Schema.Struct({ path: Schema.String, index: Schema.Number }),
	},
	{
		name: "automation_builder_choose_step",
		title: "Choose what a step does",
		description: "In the open editor, set a step's app and event by id (the step setup's choices list them as app/event).",
		target: { id: "workflow-editor", action: "PickedStep" },
		input: Schema.Struct({ id: Schema.String, app: Schema.String, event: Schema.String }),
	},
	{
		name: "automation_builder_set_field",
		title: "Fill in a step's field",
		description: "In the open editor, set a step's field. Map data from earlier steps with {{step.path}} tokens.",
		target: { id: "workflow-editor", action: "SetField" },
		input: Schema.Struct({ id: Schema.String, field: Schema.String, value: Schema.String }),
	},
	{
		name: "automation_builder_test_step",
		title: "Test a step",
		description: "In the open editor, test one step with the sample data before it.",
		target: { id: "workflow-editor", action: "TestedStep" },
		input: Schema.Struct({ id: Schema.String }),
	},
	{
		name: "automation_builder_publish",
		title: "Publish a workflow",
		description: "In the open editor, open the publish dialog. It lists any steps that need setup; a person confirms the publish.",
		target: { id: "workflow-editor", action: "ClickedPublish" },
		input: Schema.Struct({}),
	},
	{
		name: "automation_builder_turn_on",
		title: "Turn a workflow on or off",
		description: "In the open editor, turn the published workflow on or off.",
		target: { id: "workflow-editor", action: "ToggledOn" },
		input: Schema.Struct({ on: Schema.Boolean }),
	},
]

export const allow = allowList({
	actions: [
		"AutomationBuilder.*",
		"WorkflowsPage.*",
		"WorkflowPage.*",
		"RunsPage.*",
		"HistoryPage.*",
		"TemplatesPage.*",
		"ConnectionsPage.*",
		"ConnectorCatalog.*",
		"ConnectorCard.*",
		"AppShell.*",
		"FlowDiagram.*",
		"StepPanel.*",
		"StepPicker.*",
		"RunHistory.*",
		"RunDetail.*",
		"AssistantPanel.*",
	],
	tasks: tasks.map((task) => task.name),
})
