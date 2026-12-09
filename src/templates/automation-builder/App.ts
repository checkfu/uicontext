import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { HelpButton, StatusBar, StatusItem } from "../../AppShell.ts"
import { EmptyState } from "../../States.ts"
import { sx } from "../../Sx.ts"
import { space } from "../../tokens.stylex.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { frame, AppFrame } from "../../AppFrame.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { builder } from "./domain/Workflow.ts"
import { ConnectionsPage } from "./pages/connections/ConnectionsPage.ts"
import { AuditPage } from "./pages/workspace/AuditPage.ts"
import { MapPage } from "./pages/workspace/MapPage.ts"
import { MembersPage } from "./pages/workspace/MembersPage.ts"
import { MemoryPage } from "./pages/workspace/MemoryPage.ts"
import { KnowledgePage } from "./pages/workspace/KnowledgePage.ts"
import { ParserPage } from "./pages/workspace/ParserPage.ts"
import { ListMailboxes } from "./queries/Mailboxes.ts"
import { ClientsPage } from "./pages/workspace/ClientsPage.ts"
import { AppsPage } from "./pages/workspace/AppsPage.ts"
import { ClientActivityPage } from "./pages/workspace/ClientActivityPage.ts"
import { TriggersPage } from "./pages/workspace/TriggersPage.ts"
import { SendPage } from "./pages/workspace/SendPage.ts"
import { GetWorkspace } from "./queries/Workspace.ts"
import { HistoryPage, resetsAfter } from "./pages/history/HistoryPage.ts"
import { TemplatesPage } from "./pages/templates/TemplatesPage.ts"
import { ApprovalsPage } from "./pages/approvals/ApprovalsPage.ts"
import { ListApprovals } from "./queries/ListApprovals.ts"
import { ListYesRequests } from "./queries/Standings.ts"
import { RunsPage } from "./pages/workflows/runs/RunsPage.ts"
import { WorkflowPage } from "./pages/workflows/WorkflowPage.ts"
import { WorkflowsPage } from "./pages/WorkflowsPage.ts"
import { GetUsage } from "./queries/GetUsage.ts"
import { ListFolders } from "./queries/ListFolders.ts"
import { ListWorkflows } from "./queries/ListWorkflows.ts"
import { folderHref, historyHref, homeHref, runsHref, sendHref, SIDEBAR, workflowHref, WorkflowRoute } from "./routes.ts"
import { WorkflowsLive } from "./services/Workflows.ts"
import { formatNumber } from "../../domain/Format.ts"
import { localeOf, localeSource } from "../../Locale.ts"

// The workflow builder's root: it holds the route and the clock, draws the app frame (the places,
// the folders, the open workflow's editor and run history, and a status bar with the month's task
// usage), and picks the page. It owns the `Workflows` service's lifetime, so every page shares one
// workspace. `AutomationBuilderApp` reads the route from the Router you provide (main.ts provides
// the browser's); `AutomationBuilder` brings its own in-memory Router, for mounting inside another
// app or a docs page.

export const AutomationBuilderMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: WorkflowRoute },
	FollowedLink: { href: Schema.String },
	Ticked: { now: Schema.String },
	/** an agent opens a workflow's editor by its id */
	RequestedOpenWorkflow: { id: Schema.String },
	/** an agent opens a workflow's run history by its id */
	RequestedOpenRuns: { id: Schema.String },
	/** an agent opens every workflow's run history, optionally only the failed runs */
	RequestedOpenHistory: { failed: Schema.Boolean },
})

const AutomationBuilderModel = Schema.Struct({ route: WorkflowRoute, now: Schema.String })
type AutomationBuilderModel = typeof AutomationBuilderModel.Type

const FollowLinks = followLinks("AutomationBuilder/FollowLinks", WorkflowRoute, (href) => AutomationBuilderMessage.FollowedLink({ href }))
const push = (route: WorkflowRoute) => Router.push(WorkflowRoute, route).pipe(Command.asNoop)

const AutomationBuilderAgent = Agent.contract({
	component: "AutomationBuilder",
	message: AutomationBuilderMessage,
	id: () => "automation-builder",
	label: () => "Workflow builder",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String }),
		from: (model: AutomationBuilderModel) => ({ page: model.route._tag, path: WorkflowRoute.print(model.route) }),
	},
	actions: {
		RequestedOpenWorkflow: { description: "Open a workflow's editor by its id, such as lead-intake" },
		RequestedOpenRuns: { description: "Open a workflow's run history by its id" },
		RequestedOpenHistory: { description: "Open every workflow's run history; failed: true shows only failed runs" },
	},
})

const styles = stylex.create({
	bits: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
})

const count = (n: number, one: string, many: string, locale = "en-US") => `${formatNumber(n, locale)} ${n === 1 ? one : many}`

export const AutomationBuilderNoDeps = Html.component({
	name: "AutomationBuilder",
	props: Schema.Struct({ route: Schema.optional(WorkflowRoute) }),
	model: AutomationBuilderModel,
	message: AutomationBuilderMessage,
	reads: { locale: localeSource },
	queries: {
		workflows: { query: ListWorkflows, args: () => ({}) },
		folders: { query: ListFolders, args: () => ({}) },
		usage: { query: GetUsage, args: () => ({}) },
		approvals: { query: ListApprovals, args: () => ({}) },
		yes: { query: ListYesRequests, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: ($) => ({ route: $.props.route ?? WorkflowRoute.Workflows(), now: sampleNow }),
	subscriptions: ($) => [
		Router.subscription(WorkflowRoute, $.model.route, (route) => AutomationBuilderMessage.ChangedRoute({ route })),
		clock((now) => AutomationBuilderMessage.Ticked({ now })),
		AutomationBuilderAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		FollowedLink: ($, { href }) => Option.match(WorkflowRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		Ticked: ($, { now }) => $.evolve({ now }),
		RequestedOpenWorkflow: ($, { id }) => $.run(push(WorkflowRoute.Workflow({ params: { id } }))),
		RequestedOpenRuns: ($, { id }) => $.run(push(WorkflowRoute.Runs({ params: { id } }))),
		RequestedOpenHistory: ($, { failed }) => $.run(push(WorkflowRoute.History({ search: failed ? { status: "failed" } : {} }))),
	},
	view: (h, { route, now }) => {
		const workflows = AsyncResult.getOrElse(h.queries.workflows, () => [])
		const folders = AsyncResult.getOrElse(h.queries.folders, () => [])
		const usage = AsyncResult.isSuccess(h.queries.usage) ? h.queries.usage.value : undefined
		const open = route._tag === "Workflow" || route._tag === "Runs" || route._tag === "Run" ? route.params.id : undefined
		const openWorkflow = workflows.find((w) => w.id === open)
		const failing = workflows.reduce((n, w) => n + w.failing, 0)
		const asking = [...AsyncResult.getOrElse(h.queries.approvals, () => []), ...AsyncResult.getOrElse(h.queries.yes, () => [])].filter((a) => a.state._tag === "Pending").length
		const current = route._tag === "Workflows"
			? route.search.folder === undefined ? "all" : `folder:${route.search.folder}`
			: route._tag === "Workflow" ? "editor"
				: route._tag === "Runs" || route._tag === "Run" ? "runs"
					: route._tag === "History" ? (route.search.status === "failed" ? "failed" : "history")
						: route._tag === "Approvals" ? "approvals" : route._tag === "Templates" ? "templates" : route._tag === "Connections" ? "connections"
							: route._tag === "Triggers" ? "triggers" : route._tag === "Send" ? "send" : route._tag === "Audit" ? "audit" : route._tag === "Map" ? "map" : route._tag === "Members" ? "members" : route._tag === "Memory" ? "memory" : route._tag === "Knowledge" ? "knowledge" : route._tag === "Parser" ? "parser" : route._tag === "Clients" || route._tag === "ClientActivity" ? "clients" : route._tag === "Apps" ? "apps" : undefined
		const paused = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.paused : null
		return h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(AppFrame(h, {
			app: { name: "Relay", mark: "R", href: homeHref() },
			agentId: "automation-builder-shell",
			sidebarId: SIDEBAR,
			account: { name: builder.name, meta: usage?.plan ?? "Workspace" },
			current,
			storageKey: "relay-workflows",
			sections: [
				{ items: [
					{ id: "all", label: "All workflows", href: homeHref(), icon: "flow", count: AsyncResult.isSuccess(h.queries.workflows) ? workflows.length : undefined },
					{ id: "approvals", label: "Approvals", href: WorkflowRoute.print(WorkflowRoute.Approvals()), icon: "check", ...(asking === 0 ? {} : { count: asking }) },
					{ id: "history", label: "Run history", href: historyHref(), icon: "clock" },
					// always listed, so the links under it stay put when the count arrives
					{ id: "failed", label: "Failed runs", href: historyHref({ status: "failed" }), icon: "bell", ...(failing === 0 ? {} : { count: failing }) },
					{ id: "templates", label: "Templates", href: WorkflowRoute.print(WorkflowRoute.Templates()), icon: "grid4" },
					{ id: "connections", label: "Connections", href: WorkflowRoute.print(WorkflowRoute.Connections()), icon: "plug" },
				] },
				...(open === undefined ? [] : [{ label: openWorkflow?.title ?? "Workflow", items: [
					{ id: "editor", label: "Editor", href: workflowHref(open), icon: "flow" as const },
					{ id: "runs", label: "Its runs", href: runsHref(open), icon: "clock" as const, count: openWorkflow?.runs },
				] }]),
				{ label: "Folders", loading: AsyncResult.isInitial(h.queries.folders) ? 4 : undefined, items: folders.map((f) => ({
					id: `folder:${f.id}`, label: f.name, href: folderHref(f.id), icon: "folder" as const, count: workflows.filter((w) => w.folder === f.id).length,
				})) },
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
			],
			status: StatusBar(h, {
				start: h.span.attrs(sx(styles.bits)).children(
					usage === undefined
						? StatusItem(h, { label: "Tasks…" })
						: StatusItem(h, {
							label: `${count(usage.used, "task", "tasks", localeOf(h, undefined) ?? "en-US")} of ${formatNumber(usage.limit, localeOf(h, undefined) ?? "en-US")} this month`,
							tone: usage.used >= usage.limit ? "bad" : usage.used >= usage.limit * 0.8 ? "busy" : "good",
							title: `${usage.plan}. Resets ${resetsAfter(now, localeOf(h, undefined) ?? "en-US")}.`,
						}),
					paused !== null && StatusItem(h, { label: "Every workflow is paused", tone: "bad", title: paused.reason }),
					failing > 0 && StatusItem(h, { label: count(failing, "failed run to look at", "failed runs to look at", localeOf(h, undefined) ?? "en-US"), tone: "bad" }),
				),
				end: h.span.attrs(sx(styles.bits)).children(HelpButton(h, { label: "⌘/ Shortcuts" })),
			}),
			main: WorkflowRoute.match(route, {
				Workflows: (route) => WorkflowsPage(h, { key: "workflows", props: { now, ...(route.search.folder === undefined ? {} : { folder: route.search.folder }) } }),
				Workflow: (route) => WorkflowPage(h, { key: `editor:${route.params.id}`, props: { id: route.params.id, now, ...(route.search.step === undefined ? {} : { step: route.search.step }), ...(route.search.assistant === undefined ? {} : { assistant: true }) } }),
				// one instance per workflow's history: opening another run keeps the list in place
				Runs: (route) => RunsPage(h, { key: `runs:${route.params.id}`, props: { id: route.params.id, run: null, now } }),
				Run: (route) => RunsPage(h, { key: `runs:${route.params.id}`, props: { id: route.params.id, run: route.params.run, now } }),
				History: (route) => HistoryPage(h, { key: "history", props: { search: route.search, now } }),
				Approvals: () => ApprovalsPage(h, { key: "approvals", props: { now } }),
				Templates: () => TemplatesPage(h, { key: "templates", props: {} }),
				Connections: () => ConnectionsPage(h, { key: "connections", props: { now } }),
				Triggers: () => TriggersPage(h, { key: "triggers", props: { now } }),
				Send: (route) => SendPage(h, { key: "send", props: { now, ...(route.search.workflow === undefined ? {} : { workflow: route.search.workflow }) } }),
				Audit: () => AuditPage(h, { key: "audit", props: {} }),
				Map: () => MapPage(h, { key: "map", props: {} }),
				Members: () => MembersPage(h, { key: "members", props: {} }),
				Memory: () => MemoryPage(h, { key: "memory", props: {} }),
				Knowledge: () => KnowledgePage(h, { key: "knowledge", props: { now } }),
				Parser: (route) => ParserPage(h, { key: "parser", props: { now, ...(route.search.mailbox === undefined ? {} : { mailbox: route.search.mailbox }) } }),
				Clients: () => ClientsPage(h, { key: "clients", props: { now } }),
				Apps: () => AppsPage(h, { key: "apps", props: {} }),
				ClientActivity: () => ClientActivityPage(h, { key: "client-activity", props: {} }),
				NotFound: () => h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, {
					headingLevel: 2, title: "Page not found", hint: "This link doesn’t match a workflow or a run.",
					actions: [h.a.attrs({ href: homeHref() }).children("All workflows")],
				})),
			}),
		}))
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const AutomationBuilderApp = AutomationBuilderNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListWorkflows.layer, ListFolders.layer, GetUsage.layer, ListApprovals.layer, ListYesRequests.layer, GetWorkspace.layer, ListMailboxes.layer).pipe(Layer.provideMerge(WorkflowsLive)),
))

/** The whole app on its own in-memory Router, starting at `route` (the workflow list by default). */
export const AutomationBuilder = AutomationBuilderApp.pipe(Component.provide((props: { readonly route?: WorkflowRoute | undefined }) =>
	inMemory({ routes: WorkflowRoute, url: WorkflowRoute.print(props.route ?? WorkflowRoute.Workflows()) })))
