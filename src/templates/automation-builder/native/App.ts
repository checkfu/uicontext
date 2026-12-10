import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { headedPage, type Page, pageOf, pastPageTitle, withPage } from "../../../native/LargeTitle.ts"
import { LayoutProvider, layoutSource, type ServicesOf, splitPush, stackPanes } from "../../../native/Layout.ts"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { pushTo, topOf, switchTab, SwitchTab } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { builder } from "../domain/Workflow.ts"
import { GetAssistant } from "../queries/GetAssistant.ts"
import { GetRun } from "../queries/GetRun.ts"
import { GetWorkflow } from "../queries/GetWorkflow.ts"
import { ListConnections } from "../queries/ListConnections.ts"
import { ListFolders } from "../queries/ListFolders.ts"
import { ListHistory } from "../queries/ListHistory.ts"
import { ListRuns } from "../queries/ListRuns.ts"
import { ListWorkflows } from "../queries/ListWorkflows.ts"
import { ListVersions } from "../queries/ListVersions.ts"
import { folderHref, historyHref, homeHref, sendHref, WorkflowRoute } from "../routes.ts"
import { WorkflowsLive } from "../services/Workflows.ts"
import { ReplayRun, RunCases, TestWorkflow } from "./commands.ts"
import { RunList } from "./screens/RunList.ts"
import { RunScreen } from "./screens/RunScreen.ts"
import { WorkflowList } from "./screens/WorkflowList.ts"
import { AssistantScreen } from "./screens/AssistantScreen.ts"
import { WorkflowScreen } from "./screens/WorkflowScreen.ts"
import { AnswerAssistant, AnswerFix, AskAssistant, ConnectApp, DecideApproval, MakeWorkflow, PublishWorkflow, RestoreVersion, SaveSteps, TestStep, UseTemplate, RemoveTemplate, SaveAsTemplate, DisconnectAccount, DiscardHeld, NewTriggerAddress, ReplayWithChanges, RunHeld, SetRunPolicy, SetWorkflowOn } from "../writes.ts"
import { ListHeld } from "../queries/ListHeld.ts"
import { ListApprovals } from "../queries/ListApprovals.ts"
import { ListTemplates } from "../queries/ListTemplates.ts"
import { ApprovalList } from "./screens/ApprovalList.ts"
import { ConnectionList } from "./screens/ConnectionList.ts"
import { TemplateList } from "./screens/TemplateList.ts"
import { StepScreen } from "./screens/StepScreen.ts"
import { mailboxLayers } from "../queries/Mailboxes.ts"
import { ParserScreen } from "./screens/ParserScreen.ts"
import { AuditList, KnowledgeList, MapList, MembersList, MemoryList, TriggerList } from "./screens/WorkspaceScreens.ts"
import { ClientActivityList, ClientsScreen } from "./screens/ClientsScreen.ts"
import { AppsScreen } from "./screens/AppsScreen.ts"
import { AnswerCall, ListClientActivity, ListClients, MakeGrant, RevokeGrant } from "../queries/Clients.ts"
import { GetMap, GetWorkspace, ListAudit, ListTriggers } from "../queries/Workspace.ts"
import { ChangeMembers, GetMembers } from "../queries/Members.ts"
import { ForgetNotes, GetMemory } from "../queries/Memory.ts"
import { AddKnowledge, ListKnowledge, RemoveKnowledge } from "../queries/Knowledge.ts"
import { sampleFilePicker, sampleTextFile } from "../../../FilePicker.core.ts"
import { PauseAll, ResumeAll, SendRecords, SetAppBlocked, AnswerYes, LimitStanding, SetSharing, SetStanding, ShareConnection, ShareFolder } from "../writes.ts"
import { GetWaitingYes, ListStandings, ListYesRequests } from "../queries/Standings.ts"
import { NewWorkflow } from "./screens/NewWorkflow.ts"
import { SendScreen } from "./screens/SendScreen.ts"
import { ListSends } from "../queries/ListSends.ts"
import { Button } from "../../../native/Button.ts"
import { Icon } from "../../../native/Icon.ts"

// The workflow builder on a phone: a stack of screens over the same routes, queries and service as
// the browser's. The workflows are the bottom screen; a workflow pushes over them, then its runs and
// a run's steps. The tab bar holds Workflows and Run history, and the drawer the folders. On a phone
// you watch workflows: turn one on or off, run a test, replay a failed run, answer approvals and
// manage connections, make a workflow or start from a template, add and set up its steps, and
// publish. Drawing the flow on a canvas stays in the browser's editor. On a tablet the places sit in a sidebar, and held sideways a
// workflow or a run opens beside its list.

const BuilderMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(WorkflowRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	PressedNew: {},
	ClosedNew: {},
	Created: { id: Schema.String },
})

/** The routes that open in the detail pane on a split screen. */
const isRecord = (route: WorkflowRoute) => route._tag === "Workflow" || route._tag === "Runs" || route._tag === "Run"

const BuilderModel = Schema.Struct({
	stack: RouterStack.Stack(WorkflowRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** the New workflow sheet's key while it's open, so each opening starts empty */
	creating: Schema.NullOr(Schema.Number),
	opened: Schema.Number,
})

const push = pushTo(WorkflowRoute)


/** The places whose screens draw their large title at the top of what they scroll: all but a workflow and its runs. */
const scrollsTitle = (route: WorkflowRoute) => !isRecord(route)

/** Each route's screen. */
const screen = (s: Native.H<never>, route: WorkflowRoute, now: string, page?: Page) => {
	const list = (folder: string | null) => WorkflowList(s, { key: "list", props: { folder, now, ...withPage(page) } })
	return WorkflowRoute.match(route, {
		Workflows: ({ search }) => list(search.folder ?? null),
		Workflow: ({ params, search }) => search.assistant !== undefined
			? AssistantScreen(s, { key: `assistant:${params.id}`, props: { id: params.id, now } })
			: search.step === undefined
			? WorkflowScreen(s, { key: `workflow:${params.id}`, props: { id: params.id, now } })
			: StepScreen(s, { key: `step:${params.id}:${search.step}`, props: { id: params.id, step: search.step, now } }),
		Runs: ({ params }) => RunList(s, { key: `runs:${params.id}`, props: { workflow: params.id, failed: false, usage: false, q: "", now } }),
		Run: ({ params }) => RunScreen(s, { key: `run:${params.run}`, props: { id: params.id, run: params.run, now, ...withPage(page) } }),
		History: ({ search }) => RunList(s, { key: "history", props: { workflow: null, failed: search.status === "failed", usage: search.tab === "usage", q: search.q ?? "", now, ...withPage(page) } }),
		Approvals: () => ApprovalList(s, { key: "approvals", props: { now, ...withPage(page) } }),
		Templates: () => TemplateList(s, { key: "templates", props: withPage(page) }),
		Connections: () => ConnectionList(s, { key: "connections", props: { now, ...withPage(page) } }),
		Triggers: () => TriggerList(s, { key: "triggers", props: { now, ...withPage(page) } }),
		Send: ({ search }) => SendScreen(s, { key: `send:${search.workflow ?? ""}`, props: { now, ...(search.workflow === undefined ? {} : { workflow: search.workflow }), ...withPage(page) } }),
		Audit: () => AuditList(s, { key: "audit", props: withPage(page) }),
		Map: () => MapList(s, { key: "map", props: withPage(page) }),
		Members: () => MembersList(s, { key: "members", props: withPage(page) }),
		Memory: () => MemoryList(s, { key: "memory", props: withPage(page) }),
		Knowledge: () => KnowledgeList(s, { key: "knowledge", props: withPage(page) }),
		Parser: ({ search }) => ParserScreen(s, { key: "parser", props: { now, ...(search.mailbox === undefined ? {} : { mailbox: search.mailbox }), ...withPage(page) } }),
		Apps: () => AppsScreen(s, { key: "apps", props: withPage(page) }),
		Clients: () => ClientsScreen(s, { key: "clients", props: { now, ...withPage(page) } }),
		ClientActivity: () => ClientActivityList(s, { key: "client-activity", props: withPage(page) }),
		NotFound: () => list(null),
	})
}

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

/** The link a route lights up, in the drawer and the tab bar. */
const currentLink = (route: WorkflowRoute): string | undefined => {
	switch (route._tag) {
		case "Workflows": return route.search.folder === undefined ? "all" : `folder:${route.search.folder}`
		case "History": return route.search.status === "failed" ? "failed" : "history"
		case "Approvals": return "approvals"
		case "Connections": return "connections"
		case "Templates": return "templates"
		case "Triggers": return "triggers"
		case "Audit": return "audit"
		case "Map": return "map"
		case "Members": return "members"
		case "Memory": return "memory"
		case "Knowledge": return "knowledge"
		case "Parser": return "parser"
		case "Clients":
		case "ClientActivity": return "clients"
		case "Apps": return "apps"
		case "Send": return "send"
		default: return undefined
	}
}

const BuilderShell = Native.component({
	name: "AutomationBuilderShell",
	props: Schema.Struct({ stack: RouterStack.Stack(WorkflowRoute) }),
	model: BuilderModel,
	message: BuilderMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: {
		workflows: { query: ListWorkflows, args: () => ({}) },
		folders: { query: ListFolders, args: () => ({}) },
		approvals: { query: ListApprovals, args: () => ({}) },
		yes: { query: ListYesRequests, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, creating: null, opened: 0 }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(WorkflowRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		// a place from the tab bar or the drawer takes the screen's place, so it has no way back
		Opened: ($, { href }) => Option.match(WorkflowRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(switchTab(WorkflowRoute, route).pipe(Command.asNoop)) }),
		PressedNew: ($) => $.evolve({ creating: $.model.opened, opened: (n) => n + 1, drawer: false }),
		ClosedNew: ($) => $.evolve({ creating: null }),
		Created: ($, { id }) => $.evolve({ creating: null }).run(push(WorkflowRoute.Workflow({ params: { id } }))),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(WorkflowRoute, model.stack, (navigation) => BuilderMessage.Navigated({ navigation })),
		clock((now) => BuilderMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const workflows = AsyncResult.getOrElse(h.queries.workflows, () => [])
		const folders = AsyncResult.getOrElse(h.queries.folders, () => [])
		const failing = workflows.reduce((n, w) => n + w.failing, 0)
		const asking = [...AsyncResult.getOrElse(h.queries.approvals, () => []), ...AsyncResult.getOrElse(h.queries.yes, () => [])].filter((a) => a.state._tag === "Pending").length
		const places: FrameSection = { items: [
			{ id: "all", label: "Workflows", href: homeHref(), icon: "flow" },
			{ id: "approvals", label: "Approvals", href: WorkflowRoute.print(WorkflowRoute.Approvals()), icon: "inbox", ...(asking === 0 ? {} : { count: asking }) },
			{ id: "history", label: "Run history", href: historyHref(), icon: "clock" },
		] }
		const sections: ReadonlyArray<FrameSection> = [
			{ items: [
				...places.items,
				...(failing === 0 ? [] : [{ id: "failed", label: "Failed runs", href: historyHref({ status: "failed" }), icon: "bell" as const, count: failing }]),
				{ id: "templates", label: "Templates", href: WorkflowRoute.print(WorkflowRoute.Templates()), icon: "grid4" as const },
				{ id: "connections", label: "Connections", href: WorkflowRoute.print(WorkflowRoute.Connections()), icon: "plug" as const },
			] },
			{ label: "Folders", items: folders.map((f) => ({ id: `folder:${f.id}`, label: f.name, href: folderHref(f.id), icon: "folder" as const, count: workflows.filter((w) => w.folder === f.id).length })) },
			{ label: "Workspace", items: [
				{ id: "triggers", label: "Triggers", href: WorkflowRoute.print(WorkflowRoute.Triggers()), icon: "spark" as const },
				{ id: "map", label: "Map", href: WorkflowRoute.print(WorkflowRoute.Map()), icon: "branch" as const },
				{ id: "send", label: "Send records", href: sendHref(), icon: "send" as const },
				{ id: "audit", label: "Audit log", href: WorkflowRoute.print(WorkflowRoute.Audit()), icon: "activity" as const },
				{ id: "parser", label: "Email parser", href: WorkflowRoute.print(WorkflowRoute.Parser({ search: {} })), icon: "mail" as const },
				{ id: "knowledge", label: "Knowledge files", href: WorkflowRoute.print(WorkflowRoute.Knowledge()), icon: "archive" as const },
				{ id: "memory", label: "Memory", href: WorkflowRoute.print(WorkflowRoute.Memory()), icon: "brain" as const },
				{ id: "members", label: "Members", href: WorkflowRoute.print(WorkflowRoute.Members()), icon: "people" as const },
				{ id: "apps", label: "Allowed apps", href: WorkflowRoute.print(WorkflowRoute.Apps()), icon: "plug" as const },
				{ id: "clients", label: "AI clients", href: WorkflowRoute.print(WorkflowRoute.Clients()), icon: "key" as const },
			] },
		]
		const title = (route: WorkflowRoute): string => {
			switch (route._tag) {
				case "Workflows": return folders.find((f) => f.id === route.search.folder)?.name ?? "Workflows"
				case "History": return route.search.status === "failed" ? "Failed runs" : "Run history"
				case "Workflow": return route.search.assistant !== undefined ? "Assistant" : route.search.step !== undefined ? "Step setup" : (workflows.find((w) => w.id === route.params.id)?.title ?? "Workflow")
				case "Runs": return "Runs"
				case "Run": return workflows.find((w) => w.id === route.params.id)?.title ?? "Run"
				case "Approvals": return "Approvals"
				case "Connections": return "Connections"
				case "Templates": return "Templates"
				case "Triggers": return "Triggers"
				case "Audit": return "Audit log"
				case "Map": return "Map"
				case "Members": return "Members"
				case "Memory": return "Memory"
				case "Knowledge": return "Knowledge files"
				case "Parser": return "Email parser"
				case "Clients": return "AI clients"
				case "Apps": return "Allowed apps"
				case "ClientActivity": return "AI activity"
				case "Send": return "Send records"
				default: return "Workflows"
			}
		}
		// a run heads itself with its workflow's name: the bar's title waits until that is under the bar
		const t = themeOf(h)
		const headed = (entry: RouterStack.Entry<WorkflowRoute>): Page | undefined =>
			entry.route._tag === "Run" ? headedPage(entry, title(entry.route), pastPageTitle(t, t.space.xl)) : undefined
		// a first screen draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<WorkflowRoute>): Page | undefined =>
			headed(entry) ?? (entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, title(entry.route)) : undefined)
		const panes = stackPanes(h, {
			entries: model.stack,
			isRecord,
			screen: (s, entry): Native.NoTextInput<never, ScreenServices> => screen(s, entry.route, model.now, pageFor(entry)),
			empty: EmptyState(h, { title: "Nothing open", hint: "Pick a workflow or a run from the list." }),
		})
		const top = topOf(panes.list)
		const first = panes.list.length === 1 ? panes.list[0] : undefined
		// a list of workflows offers a new one, filed in its folder
		const listing = top._tag === "Workflows" ? top : undefined
		return Toaster(h, {
			children: (toasts) => h.view.style({ flex: 1 }).children(
				AppFrame(h, {
					overlay: toasts,
					app: { name: "Relay", mark: "R", href: homeHref() },
					sections,
					tabBar: places.items,
					current: currentLink(topOf(model.stack)),
					title: title(top),
					// a list's large title on a first screen; a run's own title on any
					page: first !== undefined ? pageFor(first) : panes.list.length === 0 ? undefined : headed(panes.list.at(-1)!),
					account: { name: builder.name, meta: "Workspace" },
					navigate: (href) => BuilderMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => BuilderMessage.ChangedDrawer({ open }) },
					...(panes.list.length > 1 ? { back: { onPress: BuilderMessage.PressedBack() } } : {}),
					...(listing === undefined ? {} : { actions: Button(h, { label: "New workflow", iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 20), onPress: BuilderMessage.PressedNew(), testID: "new-workflow" }) }),
					main: panes.main,
					...(panes.detail === undefined ? {} : { detail: panes.detail, detailTitle: panes.record === undefined ? undefined : title(panes.record) }),
				}),
				model.creating !== null && NewWorkflow(h, {
					key: `new:${model.creating}`,
					props: listing?.search.folder === undefined ? {} : { folder: listing.search.folder },
					onEmit: { Created: ({ id }) => BuilderMessage.Created({ id }), Closed: () => BuilderMessage.ClosedNew() },
				}),
			),
		})
	},
})

const BuilderNoDeps = Native.component({
	name: "AutomationBuilderNative",
	props: Schema.Struct({ stack: RouterStack.Stack(WorkflowRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => BuilderShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(
	SwitchTab.layer,
	splitPush(isRecord),
	GetAssistant.layer, AskAssistant.layer, AnswerAssistant.layer, AnswerFix.layer, GetWorkspace.layer, ListTriggers.layer, ListAudit.layer, GetMap.layer, GetMembers.layer, ChangeMembers.layer, GetMemory.layer, ForgetNotes.layer, ListKnowledge.layer, AddKnowledge.layer, RemoveKnowledge.layer, ListClients.layer, ListClientActivity.layer, MakeGrant.layer, RevokeGrant.layer, AnswerCall.layer, PauseAll.layer, ResumeAll.layer, SetAppBlocked.layer, SetSharing.layer, ShareConnection.layer, ListStandings.layer, SetStanding.layer, LimitStanding.layer, ListYesRequests.layer, AnswerYes.layer, GetWaitingYes.layer, ShareFolder.layer, ListSends.layer, SendRecords.layer,
	...mailboxLayers,
	ListWorkflows.layer, ListFolders.layer, GetWorkflow.layer, ListVersions.layer, RestoreVersion.layer, ListRuns.layer, ListHeld.layer, GetRun.layer, ListHistory.layer, ListConnections.layer,
	// the sample's files to pick; an app gives its own picker with `filePickerLayer`
	sampleFilePicker([sampleTextFile("Escalation contacts.md", "text/markdown", "# Escalation contacts\n\n- Billing: Priya Sethi\n- Outages: Dev Patel\n")]),
	SetWorkflowOn.layer, SetRunPolicy.layer, NewTriggerAddress.layer, ReplayWithChanges.layer, RunHeld.layer, DiscardHeld.layer, ListApprovals.layer, DecideApproval.layer, ConnectApp.layer, DisconnectAccount.layer, ListTemplates.layer, UseTemplate.layer, RemoveTemplate.layer, SaveAsTemplate.layer, MakeWorkflow.layer, SaveSteps.layer, TestStep.layer, PublishWorkflow.layer, TestWorkflow.layer, RunCases.layer, ReplayRun.layer,
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const AutomationBuilderNative = BuilderNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(WorkflowsLive))))
