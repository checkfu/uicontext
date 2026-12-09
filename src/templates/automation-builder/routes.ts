import { Route } from "effect/ui"
import { Schema } from "effect"

// Every screen of the workflow builder has a URL. Build links with `WorkflowRoute.print`, never by hand.

/** Which runs the history lists, by outcome. */
export const HistoryStatus = Schema.Literals(["failed", "succeeded", "filtered", "test"])
export type HistoryStatus = typeof HistoryStatus.Type
/** How far back the history goes. */
export const HistoryRange = Schema.Literals(["day", "week", "month"])
export type HistoryRange = typeof HistoryRange.Type

export const WorkflowRoute = Route.union({
	/** every workflow, or one folder's */
	Workflows: Route.make("/", { search: { folder: Schema.optional(Schema.String) } }),
	/** a workflow's editor: its steps and the selected step's setup; `step` opens one step, `assistant` the assistant */
	Workflow: Route.make("/workflows/:id", { params: { id: Schema.String }, search: { step: Schema.optional(Schema.String), assistant: Schema.optional(Schema.Literals(["open"])) } }),
	/** a workflow's run history, on its newest run */
	Runs: Route.make("/workflows/:id/runs", { params: { id: Schema.String } }),
	Run: Route.make("/workflows/:id/runs/:run", { params: { id: Schema.String, run: Schema.String } }),
	/** every workflow's runs, filtered by outcome, workflow and date; `run` opens one beside the list */
	History: Route.make("/history", {
		search: {
			status: Schema.optional(HistoryStatus),
			workflow: Schema.optional(Schema.String),
			range: Schema.optional(HistoryRange),
			run: Schema.optional(Schema.String),
			tab: Schema.optional(Schema.Literals(["runs", "usage"])),
			/** words a run's title, failure, trigger or data contains */
			q: Schema.optional(Schema.String),
		},
	}),
	/** runs waiting on someone to approve a step, and what was answered */
	Approvals: Route.make("/approvals"),
	/** workflows to start from */
	Templates: Route.make("/templates"),
	/** the accounts workflows sign in with */
	Connections: Route.make("/connections"),
	/** every workflow's trigger, and the switch that pauses them all */
	Triggers: Route.make("/triggers"),
	/** run a workflow once for each record you already have; `workflow` picks it */
	Send: Route.make("/send", { search: { workflow: Schema.optional(Schema.String) } }),
	/** who's in the workspace, their roles, invitations and the email domain anyone may join from */
	Members: Route.make("/members"),
	/** what agent steps remember, per workflow */
	Memory: Route.make("/memory"),
	/** email parser mailboxes and their templates; `mailbox` opens one */
	Parser: Route.make("/parser", { search: { mailbox: Schema.optional(Schema.String) } }),
	/** the files AI steps answer from */
	Knowledge: Route.make("/knowledge"),
	/** outside AI clients: their grants, and the calls that wait for a yes */
	Clients: Route.make("/ai-clients"),
	/** which apps workflows may use */
	Apps: Route.make("/apps"),
	/** what AI clients did, call by call */
	ClientActivity: Route.make("/ai-activity"),
	/** how forms, workflows, sheets and apps connect */
	Map: Route.make("/map"),
	/** who changed what in the workspace */
	Audit: Route.make("/audit"),
	NotFound: Route.make("/*"),
})
export type WorkflowRoute = typeof WorkflowRoute.Type

export const workflowHref = (id: string) => WorkflowRoute.print(WorkflowRoute.Workflow({ params: { id } }))
export const stepRoute = (id: string, step: string) => WorkflowRoute.Workflow({ params: { id }, search: { step } })
export const assistantRoute = (id: string) => WorkflowRoute.Workflow({ params: { id }, search: { assistant: "open" } })
export const runsHref = (id: string) => WorkflowRoute.print(WorkflowRoute.Runs({ params: { id } }))
export const runRoute = (id: string, run: string) => WorkflowRoute.Run({ params: { id, run } })
export const folderHref = (folder?: string) => WorkflowRoute.print(WorkflowRoute.Workflows({ search: folder === undefined ? {} : { folder } }))
export type HistoryRoute = Extract<WorkflowRoute, { readonly _tag: "History" }>
export const historyHref = (search: HistoryRoute["search"] = {}) => WorkflowRoute.print(WorkflowRoute.History({ search }))
export const homeHref = () => folderHref()
export const clientsHref = () => WorkflowRoute.print(WorkflowRoute.Clients())
export const clientActivityHref = () => WorkflowRoute.print(WorkflowRoute.ClientActivity())
export const sendHref = (workflow?: string) => WorkflowRoute.print(WorkflowRoute.Send({ search: workflow === undefined ? {} : { workflow } }))

/** The sidebar's id: on a phone it is a drawer, opened from the button that leads each page's header */
export const SIDEBAR = "automation-builder-sidebar"
