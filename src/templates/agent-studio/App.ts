import { Command, Component, Head, Router, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { Button, buttonStyle } from "../../Button.ts"
import { Kbd } from "../../Kbd.ts"
import { Dialog, DialogBody } from "../../Dialog.ts"
import { QueryView } from "../../QueryView.ts"
import { EmptyState } from "../../States.ts"
import { SkeletonList } from "../../Skeleton.ts"
import { formatCost } from "../../TurnFooter.ts"
import { arrangeWorkspaces, defaultWorkspaceDisplay, dueToArchive, statusGroupName, WorkspaceDisplay, WorkspaceDisplayMenu, type WorkspaceGroup, WorkspaceList, type WorkspaceRow } from "../../WorkspaceList.ts"
import { arranged, emptyArrangement } from "../../domain/Arrangement.ts"
import { Arrange, GetArrangement, Organize } from "./queries/GetArrangement.ts"
import { OrganizePanel } from "./components/OrganizePanel.ts"
import { sx, liveRegion } from "../../Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight, typography } from "../../tokens.stylex.ts"
import { clock, sampleNow, timeZone } from "../shared/clock.ts"
import { FrameIcon } from "../../AppFrame.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { NewWorkspace } from "./components/NewWorkspace.ts"
import { chosenWord, currentCall, diffSize, me, statusOf, watchedOf, usageOf, type Workspace, WorkspaceNotFound, WorkspaceRefused } from "./domain/Workspace.ts"
import { HomePage } from "./pages/HomePage.ts"
import { GetCapabilities } from "./queries/GetCapabilities.ts"
import { WorkspacePage } from "./pages/workspaces/WorkspacePage.ts"
import { ListRepos } from "./queries/ListRepos.ts"
import { ListWorkspaces } from "./queries/ListWorkspaces.ts"
import { ReloadStudio } from "./queries/Reload.ts"
import { artifactsHref, homeHref, routinesHref, settingsHref, StudioRoute, usageHref, workspaceHref, workspaceRoute } from "./routes.ts"
import { Workspaces, WorkspacesFixture, WorkspacesLive } from "./services/Workspaces.ts"
import { pageKeys } from "../../PageKeys.ts"
import { CommandMenu } from "../../CommandMenu.ts"
import { only } from "../../Emit.ts"
import { commandOf, studioCommands } from "./components/StudioCommands.ts"
import { localeSource } from "../../Locale.ts"
import { attentionCount, type Notice, noticesBetween, NotificationPermission, notificationPermission, RequestNotifications, showNotices, titleWithCount } from "../../Notifications.ts"

// pages off the first screen load when they're opened
const UsagePage = Component.lazy("UsagePage", () => import("./pages/usage/UsagePage.ts").then((module) => module.UsagePage))
const SettingsPage = Component.lazy("SettingsPage", () => import("./pages/settings/SettingsPage.ts").then((module) => module.SettingsPage))
const ArtifactsPage = Component.lazy("ArtifactsPage", () => import("./pages/artifacts/ArtifactsPage.ts").then((module) => module.ArtifactsPage))
const RoutinesPage = Component.lazy("RoutinesPage", () => import("./pages/routines/RoutinesPage.ts").then((module) => module.RoutinesPage))
const SharedPage = Component.lazy("SharedPage", () => import("./pages/shared/SharedPage.ts").then((module) => module.SharedPage))

// The agent studio's root: every workspace in the sidebar, grouped by repository, with what each
// agent is doing; the open workspace beside it; and the New workspace dialog (N, or a repository's
// New row). Alt+Up and Alt+Down move between workspaces; Mod+K runs a command or searches every
// chat; Mod+. stops the open workspace's agent. On a phone it's one screen at a time: the
// list, then a workspace, then one of its panes. It owns the `Workspaces` service's lifetime, so
// every page sees the same agents. `AgentStudioApp` reads the route from the Router you provide
// (main.ts provides the browser's); `AgentStudio` brings its own in-memory Router.

export const AgentStudioMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: StudioRoute },
	FollowedLink: { href: Schema.String },
	Ticked: { now: Schema.String },
	/** an agent started waiting on the person, finished or failed */
	NoticedAttention: { notices: Schema.Array(Schema.Struct({ id: Schema.String, kind: Schema.Literals(["waiting", "done", "failed"]), title: Schema.String, body: Schema.String })) },
	ClickedNotifications: {},
	ChangedNotifications: { permission: NotificationPermission },
	PressedNewKey: {},
	ClickedNew: {},
	ClickedOrganize: {},
	ClosedOrganize: {},
	RequestedNewList: { group: Schema.String },
	RequestedOpenList: { workspace: Schema.String, href: Schema.String },
	RequestedArchiveList: { workspace: Schema.String },
	RequestedDoneList: { workspace: Schema.String },
	SettledDone: { done: Schema.Array(Schema.String), refused: Schema.Array(Schema.Struct({ id: Schema.String, reason: Schema.String })) },
	ChangedDisplay: { display: WorkspaceDisplay },
	RequestedToggleGroupList: { group: Schema.String, collapsed: Schema.Boolean },
	CreatedNewWorkspace: { id: Schema.String },
	RequestedCancelNewWorkspace: {},
	ClosedDialog: {},
	SucceededArchiveWorkspace: { id: Schema.String },
	FailedArchiveWorkspace: { reason: Schema.String },
	DismissedNotice: {},
	ClickedUndoArchive: { id: Schema.String },
	/** an agent opens a workspace by its id */
	RequestedOpenWorkspace: { id: Schema.String },
	/** an agent starts a workspace: the repository and the task */
	RequestedStartWorkspace: { repo: Schema.String, task: Schema.String },
	/** an agent answers the approval a workspace waits on: a person confirms */
	RequestedAnswerGate: { workspace: Schema.String, approve: Schema.Boolean },
	SucceededAgentRequest: { id: Schema.String },
	FailedAgentRequest: { reason: Schema.String },
	ClickedRetry: {},
	RequestedCommandMenu: { id: Schema.String },
	RequestedSearchMenu: { query: Schema.String },
	ClosedCommandMenu: {},
	/** Mod+. stops the open workspace's agent */
	PressedStopKey: {},
	SucceededPaletteAction: { done: Schema.String },
	FailedPaletteAction: { reason: Schema.String },
})
type AgentStudioMessage = typeof AgentStudioMessage.Type

export class ArchiveWorkspace extends Command.Service<ArchiveWorkspace>()("agent-studio/ArchiveWorkspace", {
	args: { id: Schema.String, archived: Schema.Boolean },
	success: AgentStudioMessage,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id, archived }) =>
		ws.archive({ id, archived }).pipe(Effect.match({
			onSuccess: () => AgentStudioMessage.SucceededArchiveWorkspace({ id }),
			onFailure: (error) => AgentStudioMessage.FailedArchiveWorkspace({ reason: error._tag === "WorkspaceRefused" ? error.reason : "This workspace no longer exists." }),
		}))))
}

/** What an agent asks the root for: start a workspace, or answer an approval. */
export class AgentRequest extends Command.Service<AgentRequest>()("agent-studio/AgentRequest", {
	args: { request: Schema.Union([
		Schema.TaggedStruct("Start", { repo: Schema.String, task: Schema.String }),
		Schema.TaggedStruct("Answer", { workspace: Schema.String, approve: Schema.Boolean }),
	]) },
	success: AgentStudioMessage,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ request }) => {
		const run: Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound> = request._tag === "Start"
			? ws.create({ repo: request.repo, base: "main", task: request.task, model: "quill-4", effort: "medium", mode: "code" })
			: ws.answerGate({ id: request.workspace, approve: request.approve })
		return run.pipe(Effect.match({
			onSuccess: ({ id }) => AgentStudioMessage.SucceededAgentRequest({ id }),
			onFailure: (error) => AgentStudioMessage.FailedAgentRequest({ reason: error._tag === "WorkspaceRefused" ? error.reason : "That workspace no longer exists." }),
		}))
	}))
}

/** A workspace step run from the command menu or a shortcut. */
export class PaletteAction extends Command.Service<PaletteAction>()("agent-studio/PaletteAction", {
	args: { id: Schema.String, action: Schema.Literals(["stop", "pull-request", "merge"]) },
	success: AgentStudioMessage,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id, action }) =>
		(action === "stop" ? ws.stop(id) : action === "pull-request" ? ws.createPullRequest(id) : ws.merge(id)).pipe(Effect.match({
			onSuccess: () => AgentStudioMessage.SucceededPaletteAction({ done: action === "stop" ? "Stopped the agent" : action === "pull-request" ? "Opened a pull request" : "Merged" }),
			onFailure: (error) => AgentStudioMessage.FailedPaletteAction({ reason: error._tag === "WorkspaceRefused" ? error.reason : "That workspace no longer exists." }),
		}))))
}

const AgentStudioProps = Schema.Struct({
	route: Schema.optional(StudioRoute),
	account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
	/** the name beside the mark at the top of the sidebar; "Agent studio" by default */
	brand: Schema.optional(Schema.String),
	/** a Settings link in the sidebar's footer, to the app's own settings */
	settingsHref: Schema.optional(Schema.String),
	/**
	 * The studio is part of a bigger app: a link the studio's routes don't name (/settings/…) is left
	 * to the app's Router instead of showing the studio's Page not found.
	 */
	inApp: Schema.optional(Schema.Boolean),
	/** the sample to start from, for a preview: the stress case or an empty studio; read where the service is built */
	fixture: Schema.optional(Schema.Literals(["sample", "worst", "empty", "no-repos"])),
})
const AgentStudioModel = Schema.Struct({
	route: StudioRoute,
	now: Schema.String,
	newOpen: Schema.Boolean,
	/** Organize: many workspaces at once, and the sections */
	organizing: Schema.optional(Schema.Boolean),
	/** the repository the dialog starts in */
	newRepo: Schema.NullOr(Schema.String),
	/** how many times the dialog opened: a fresh form each time */
	newCount: Schema.Number,
	collapsed: Schema.Record(Schema.String, Schema.Boolean),
	/** how the sidebar shows the workspaces: grouping, order, folded working agents, facts, archiving finished ones */
	display: WorkspaceDisplay,
	/** the workspace just archived, for Undo */
	archived: Schema.NullOr(Schema.String),
	notice: Schema.NullOr(Schema.String),
	/** what's typed in the command menu, for the chat search under it */
	query: Schema.String,
	/** whether the browser may show notifications */
	notifications: NotificationPermission,
})
type AgentStudioModel = typeof AgentStudioModel.Type

/** Every workspace's change that needs the person: one snapshot against the last, as the list moves. */
const attention = Subscription.make("agent-studio/attention", Stream.unwrap(Effect.gen(function* () {
	return (yield* Workspaces).list
})).pipe(
	Stream.map((all) => all.filter((w) => !w.archived).map(watchedOf)),
	// the list shows its own error; attention waits for the next snapshot
	Stream.ignore,
	Stream.mapAccum(() => null as ReadonlyArray<ReturnType<typeof watchedOf>> | null, (before, after) => {
		const notices = before === null ? [] : noticesBetween(before, after)
		return [after, notices.length === 0 ? [] : [AgentStudioMessage.NoticedAttention({ notices: [...notices] })]] as const
	}),
))

const FollowLinks = followLinks("AgentStudio/FollowLinks", StudioRoute, (href) => AgentStudioMessage.FollowedLink({ href }))
/** In a bigger app: only the links the studio's routes name; the rest are the app Router's. */
const studioLinks = { parse: (url: string) => Option.filter(StudioRoute.parse(url), (route) => route._tag !== "NotFound") }
const FollowStudioLinks = followLinks("AgentStudio/FollowStudioLinks", studioLinks, (href) => AgentStudioMessage.FollowedLink({ href }))

const AgentStudioAgent = Agent.contract({
	component: "AgentStudio",
	message: AgentStudioMessage,
	id: () => "agent-studio",
	label: (_model: AgentStudioModel, props: typeof AgentStudioProps.Type) => props.brand ?? "Agent studio",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String }),
		from: (model: AgentStudioModel) => ({ page: model.route._tag, path: StudioRoute.print(model.route) }),
	},
	actions: {
		RequestedOpenWorkspace: { description: "Open a workspace by its id, such as dark-mode or invoices-paging" },
		RequestedStartWorkspace: { description: "Start a workspace: the repository (fieldwork/web or fieldwork/api) and the task for its agent" },
		RequestedAnswerGate: {
			description: "Approve or deny the command a workspace's agent is waiting to run",
			consequential: true,
			targetOf: (_model, _props, m: { readonly workspace: string }) => ({ workspace: m.workspace }),
		},
		ClickedNew: { description: "Open the New workspace dialog" },
	},
})

const push = (route: StudioRoute) => Router.push(StudioRoute, route).pipe(Command.asNoop)

const phone = "@container (max-width: 700px)"
const hover = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	frame: { containerType: "inline-size", blockSize: "100%", minBlockSize: 0 },
	root: {
		display: "grid",
		gridTemplateColumns: { default: `${density.sidebar} minmax(0, 1fr)`, [phone]: "minmax(0, 1fr)" },
		gridTemplateRows: "minmax(0, 1fr)",
		blockSize: "100%",
		minBlockSize: 0,
		color: color.fg,
		fontFamily: typography.bodyFamily,
		backgroundColor: color.app,
		isolation: "isolate",
		overflow: "hidden",
		position: "relative",
	},
	// the sidebar sits on the app's canvas, and the page is an inset card beside it, as in every
	// other template's frame; a phone shows one or the other, edge to edge
	side: {
		display: "flex",
		flexDirection: "column",
		minWidth: 0,
		minBlockSize: 0,
	},
	sideHidden: { display: { default: "flex", [phone]: "none" } },
	brand: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0, minBlockSize: density.header, paddingInlineStart: space.md, paddingInlineEnd: space.sm },
	// the app's one create action, as every template's sidebar starts: outlined, full width, with its key
	create: { flexShrink: 0, paddingInline: space.sm },
	createButton: { display: "flex", alignItems: "center", justifyContent: "flex-start", gap: space.md, inlineSize: "100%", paddingInline: space.md, textAlign: "start" },
	createKey: { marginInlineStart: "auto" },
	brandLink: { display: "flex", alignItems: "center", alignSelf: { default: null, "@media (pointer: coarse)": "stretch" }, gap: space.md, flexGrow: 1, minWidth: 0, color: color.fg, textDecoration: "none", fontSize: font.base, fontWeight: weight.semibold, borderRadius: corner.control, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, inlineSize: 24, blockSize: 24, borderRadius: corner.tag, backgroundColor: color.accent, color: color.accentFg },
	list: { flexGrow: 1, minBlockSize: 0, overflowY: "auto", overscrollBehavior: "contain", paddingInline: space.sm, paddingBlock: space.md },
	footer: { display: "flex", flexDirection: "column", gap: space.xxs, flexShrink: 0, padding: space.sm },
	footLink: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minBlockSize: density.navRow,
		paddingInline: space.md,
		borderRadius: corner.control,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		// a nav row's highlight arrives at once and lingers as it leaves; held, it fills
		backgroundColor: { default: "transparent", ":active": color.pressed, [hover]: { default: "transparent", ":hover": color.hover, ":active": color.pressed } },
		transitionProperty: "background-color, color",
		transitionDuration: { default: motion.hover, [hover]: { default: motion.hover, ":hover": "0s" } },
		transitionTimingFunction: motion.ease,
		fontSize: font.sm,
		fontWeight: weight.medium,
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	footCurrent: { color: color.fg, backgroundColor: color.selected },
	footButton: { inlineSize: "100%", borderWidth: 0, fontFamily: "inherit", textAlign: "start", cursor: "pointer" },
	footValue: { marginInlineStart: "auto", fontSize: font.meta, color: color.faint, fontVariantNumeric: "tabular-nums" },
	who: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, paddingInline: space.md, paddingBlock: space.xs, fontSize: font.sm },
	avatar: { display: "grid", placeItems: "center", flexShrink: 0, inlineSize: 24, blockSize: 24, borderRadius: corner.pill, backgroundColor: color.selected, fontSize: font.xs, fontWeight: weight.semibold },
	whoName: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg, fontWeight: weight.medium },
	main: {
		display: "flex", flexDirection: "column", minWidth: 0, minBlockSize: 0, overflow: "hidden", backgroundColor: color.panel,
		marginBlock: { default: space.md, [phone]: 0 }, marginInlineEnd: { default: space.md, [phone]: 0 },
		borderRadius: { default: corner.card, [phone]: 0 },
		borderWidth: { default: stroke.hairline, [phone]: 0 }, borderStyle: "solid", borderColor: color.line,
		boxShadow: { default: elevation.card, [phone]: "none" },
	},
	mainHidden: { display: { default: "flex", [phone]: "none" } },
	notice: {
		position: "absolute",
		insetBlockEnd: space.lg,
		insetInlineStart: "50%",
		transform: "translateX(-50%)",
		display: "flex",
		alignItems: "center",
		gap: space.md,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.xs,
		paddingBlock: space.xs,
		borderRadius: corner.card,
		backgroundColor: color.fg,
		color: color.panel,
		fontSize: font.sm,
		boxShadow: elevation.menu,
		zIndex: 10,
		maxInlineSize: "calc(100% - 32px)",
	},
	noticeButton: { color: color.panel },
	dialog: { padding: 0, overflow: "visible", backgroundColor: "transparent", boxShadow: "none" },
})

/** "3m", "2h", "4d": how long ago, for a row. */
const ago = (iso: string, now: string) => {
	const ms = Math.max(0, Date.parse(now) - Date.parse(iso))
	if (ms < 60_000) return "now"
	if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m`
	if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h`
	return `${Math.floor(ms / 86_400_000)}d`
}

/** A workspace as its sidebar row. */
export const rowOf = (w: Workspace, now: string, chosen?: string): WorkspaceRow => {
	const status = statusOf(w)
	const call = currentCall(w)
	const failed = w.pullRequest?.checks.find((c) => c.status === "failed")
	const size = diffSize(w)
	const activity = status === "running" && call !== undefined ? `${call.label ?? ({ read: "Reading", search: "Searching", list: "Listing", edit: "Editing", create: "Creating", delete: "Deleting", run: "Running", fetch: "Fetching", browse: "Opening", think: "Thinking", other: "Calling" } as const)[call.kind]} ${call.target.split("/").at(-1) ?? call.target}`
		: status === "waiting" && w.gate !== null ? `Needs you · ${w.gate.title}`
			: status === "failed" && failed !== undefined ? `${failed.name} failed`
				: status === "conflicts" ? `Conflicts with ${w.base}`
					: status === "ready" ? `Ready to merge #${w.pullRequest?.number ?? ""}`
						: status === "merged" ? `Merged #${w.pullRequest?.number ?? ""}`
							: undefined
	// the status this person chose leads the line; an agent waiting on them still says so first
	const word = status === "waiting" ? null : chosenWord(chosen)
	const line = word === null ? activity : activity === undefined ? word : `${word} · ${activity}`
	return {
		id: w.id, title: w.title, branch: w.branch, href: workspaceHref(w.id), status,
		...(line === undefined ? {} : { activity: line }),
		unread: w.unread,
		...(w.owner === undefined ? {} : { owner: w.owner }),
		...(size.additions + size.deletions > 0 ? size : {}),
		age: ago(w.updatedAt, now),
	}
}

const currentOf = (route: StudioRoute) => (route._tag === "Workspace" ? route.params.id : undefined)

export const AgentStudioNoDeps = Html.component({
	name: "AgentStudio",
	props: AgentStudioProps,
	model: AgentStudioModel,
	message: AgentStudioMessage,
	reads: { locale: localeSource },
	queries: { workspaces: { query: ListWorkspaces, args: () => ({}) }, repos: { query: ListRepos, args: () => ({}) }, capabilities: { query: GetCapabilities, args: () => ({}) }, arrangement: { query: GetArrangement, args: () => ({}) } },
	restore: (model) => ({ ...model, newOpen: false, organizing: false, notice: null, archived: null, query: "", notifications: notificationPermission() }),
}).make({
	init: ($) => ({ route: $.props.route ?? StudioRoute.Home(), now: sampleNow, newOpen: false, newRepo: null, newCount: 0, collapsed: {}, display: defaultWorkspaceDisplay, archived: null, notice: null, query: "", notifications: notificationPermission() }),
	// the tab says how many agents want the person: "(2) Fix the invoices table"
	head: ($) => {
		const workspaces = AsyncResult.getOrElse($.queries.workspaces, () => [])
		const current = currentOf($.model.route)
		const open = current === undefined ? undefined : workspaces.find((w) => w.id === current)
		const count = attentionCount(workspaces.filter((w) => !w.archived && w.id !== current).map(watchedOf))
		return [Head.title(titleWithCount(open?.title ?? $.props.brand ?? "Agent studio", count))]
	},
	subscriptions: ($) => [
		attention,
		Router.subscription(StudioRoute, $.model.route, (route) => AgentStudioMessage.ChangedRoute({ route })),
		clock((now) => AgentStudioMessage.Ticked({ now })),
		AgentStudioAgent($),
		// one subscription for the page's keys: two would share the document's keydown
		!$.model.newOpen && pageKeys([
			{ key: "n", message: AgentStudioMessage.PressedNewKey() },
			{ key: ".", mod: true, whileTyping: true, message: AgentStudioMessage.PressedStopKey() },
		]),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		FollowedLink: ($, { href }) => Option.match(StudioRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		Ticked: ($, { now }) => $.evolve({ now }),
		// the open workspace says it on screen; the others ring while the tab is in the background
		NoticedAttention: ($, { notices }) => {
			const current = currentOf($.model.route)
			const out: ReadonlyArray<Notice> = notices.filter((n) => n.id !== current)
			return out.length === 0 ? $.model : $.run(...showNotices(out))
		},
		ClickedNotifications: ($) => $.run(RequestNotifications.make({}).pipe(Command.map((permission) => AgentStudioMessage.ChangedNotifications({ permission })))),
		ChangedNotifications: ($, { permission }) => $.evolve({ notifications: permission }),
		PressedNewKey: ($) => $.evolve({ newOpen: true, newRepo: null, newCount: (n) => n + 1 }),
		ClickedNew: ($) => $.evolve({ newOpen: true, newRepo: null, newCount: (n) => n + 1 }),
		ClickedOrganize: ($) => $.evolve({ organizing: true }),
		ClosedOrganize: ($) => $.evolve({ organizing: false }),
		RequestedNewList: ($, { group }) => $.evolve({ newOpen: true, newRepo: group, newCount: (n) => n + 1 }),
		RequestedOpenList: ($, { workspace }) => $.run(push(workspaceRoute(workspace))),
		RequestedOpenWorkspace: ($, { id }) => $.run(push(workspaceRoute(id))),
		RequestedArchiveList: ($, { workspace }) => {
			const leaving = currentOf($.model.route) === workspace
			const step = $.evolve({ archived: workspace, notice: null }).run(ArchiveWorkspace.make({ id: workspace, archived: true }))
			return leaving ? step.run(push(StudioRoute.Home())) : step
		},
		// done is a status the person chooses, so the row stays until it's archived, by hand or after a while
		RequestedDoneList: ($, { workspace }) => $.run(Organize.make({ ids: [workspace], action: { _tag: "Choose", status: "done" } }).pipe(Command.map((result) => AgentStudioMessage.SettledDone(result)))),
		SettledDone: ($, { refused }) => (refused.length === 0 ? $.model : $.evolve({ notice: refused[0]!.reason })),
		ChangedDisplay: ($, { display }) => {
			const workspaces = AsyncResult.getOrElse($.queries.workspaces, () => [])
			const chosen = AsyncResult.getOrElse($.queries.arrangement, () => emptyArrangement).chosen
			const due = dueToArchive(workspaces.filter((w) => !w.archived).map((w) => ({ id: w.id, status: statusOf(w), done: chosen[w.id] === "done", activeAt: w.updatedAt })), display.archiveAfter, $.model.now)
			const step = $.evolve({ display })
			return due.length === 0 ? step : step.run(Organize.make({ ids: due, action: { _tag: "Archive" } }).pipe(Command.map(() => AgentStudioMessage.SettledDone({ done: [], refused: [] }))))
		},
		ClickedUndoArchive: ($, { id }) => $.evolve({ archived: null }).run(ArchiveWorkspace.make({ id, archived: false })),
		SucceededArchiveWorkspace: ($) => $.model,
		FailedArchiveWorkspace: ($, { reason }) => $.evolve({ notice: reason, archived: null }),
		DismissedNotice: ($) => $.evolve({ notice: null, archived: null }),
		RequestedToggleGroupList: ($, { group, collapsed }) => $.evolve({ collapsed: (c) => ({ ...c, [group]: collapsed }) }),
		CreatedNewWorkspace: ($, { id }) => $.evolve({ newOpen: false }).run(push(workspaceRoute(id))),
		RequestedCancelNewWorkspace: ($) => $.evolve({ newOpen: false }),
		ClosedDialog: ($) => $.evolve({ newOpen: false }),
		RequestedStartWorkspace: ($, { repo, task }) => $.run(AgentRequest.make({ request: { _tag: "Start", repo, task } })),
		RequestedAnswerGate: ($, { workspace, approve }) => $.run(AgentRequest.make({ request: { _tag: "Answer", workspace, approve } })),
		SucceededAgentRequest: ($, { id }) => $.run(push(workspaceRoute(id))),
		FailedAgentRequest: ($, { reason }) => $.evolve({ notice: reason }),
		ClickedRetry: ($) => $.run(ReloadStudio.make()),
		RequestedSearchMenu: ($, { query }) => $.evolve({ query }),
		ClosedCommandMenu: ($) => $.evolve({ query: "" }),
		RequestedCommandMenu: ($, { id }) => {
			const command = commandOf(id)
			const current = currentOf($.model.route)
			if (command === null) return $.model
			const step = $.evolve({ query: "" })
			switch (command._tag) {
				case "Open": return step.run(push(workspaceRoute(command.workspace)))
				case "Pane": return current === undefined ? step : step.run(push(workspaceRoute(current, command.pane === "chat" ? undefined : command.pane)))
				case "Act": return current === undefined ? step : step.run(PaletteAction.make({ id: current, action: command.action }))
				case "New": return $.evolve({ query: "", newOpen: true, newRepo: null, newCount: (n) => n + 1 })
				case "Home": return step.run(push(StudioRoute.Home()))
				case "Usage": return step.run(push(StudioRoute.Usage()))
				case "Artifacts": return step.run(push(StudioRoute.Artifacts({ search: {} })))
				case "Routines": return step.run(push(StudioRoute.Routines({ search: {} })))
				case "Settings": return step.run(push(StudioRoute.Settings()))
			}
		},
		PressedStopKey: ($) => {
			const current = currentOf($.model.route)
			return current === undefined ? $.model : $.run(PaletteAction.make({ id: current, action: "stop" }))
		},
		SucceededPaletteAction: ($, { done }) => $.evolve({ notice: done }),
		FailedPaletteAction: ($, { reason }) => $.evolve({ notice: reason }),
	},
	view: (h, model) => {
		const workspaces = AsyncResult.getOrElse(h.queries.workspaces, () => [])
		const repos = AsyncResult.getOrElse(h.queries.repos, () => [])
		const retry = AgentStudioMessage.ClickedRetry()
		const route = model.route
		const current = currentOf(route)
		const active = workspaces.filter((w) => !w.archived)
		const archived = workspaces.filter((w) => w.archived)
		// this person's own sidebar: what they pinned, their sections, then each repository's unfiled workspaces
		const arrangement = AsyncResult.getOrElse(h.queries.arrangement, () => emptyArrangement)
		const layout = arranged(active, arrangement)
		const row = (w: Workspace) => rowOf(w, model.now, arrangement.chosen[w.id])
		const repoName = (id: string) => repos.find((r) => r.id === id)?.name ?? id
		const arrangeable = (w: Workspace) => ({ ...row(w), repo: w.repo, repoName: repoName(w.repo), activeAt: w.updatedAt, createdAt: w.createdAt })
		const folded = new Set(Object.entries(model.collapsed).flatMap(([id, c]) => (c ? [id] : [])))
		const ordered = (list: ReadonlyArray<Workspace>) => arrangeWorkspaces(list.map(arrangeable), { grouping: "none", ordering: model.display.ordering }, { statusName: statusGroupName, allName: "" })[0]?.workspaces ?? []
		const archivedGroup = archived.length > 0 ? [{ id: "archived", name: "Archived", readOnly: true, collapsed: model.collapsed.archived ?? true, workspaces: archived.map(row) }] : []
		const groups: ReadonlyArray<WorkspaceGroup> = model.display.grouping !== "repository"
			? [...arrangeWorkspaces(active.map(arrangeable), model.display, { statusName: statusGroupName, allName: "All workspaces", collapsed: folded }), ...archivedGroup]
			: [
				...(layout.pinned.length > 0 ? [{ id: "pinned", name: "Pinned", readOnly: true, collapsed: model.collapsed.pinned === true, workspaces: layout.pinned.map(row) }] : []),
				...layout.sections.map(({ section, items }) => ({ id: `section:${section.id}`, name: section.name, readOnly: true, collapsed: model.collapsed[`section:${section.id}`] === true, workspaces: ordered(items) })),
				...repos.map((repo) => ({
					id: repo.id, name: repo.name, collapsed: model.collapsed[repo.id] === true,
					workspaces: ordered(layout.rest.filter((w) => w.repo === repo.id)),
				})),
				...archivedGroup,
			]
		const spend = workspaces.reduce((sum, w) => sum + usageOf(w).cost, 0)
		const pages = workspaces.reduce((sum, w) => sum + (w.artifacts?.length ?? 0), 0)
		const account = h.props.account ?? { name: me.name, meta: me.meta }
		const archivedTitle = model.archived === null ? null : workspaces.find((w) => w.id === model.archived)?.title ?? null
		const main = StudioRoute.match(route, {
			Home: () => HomePage(h, { key: "home", props: { now: model.now } }),
			Workspace: (r) => WorkspacePage(h, { key: `workspace:${r.params.id}`, props: { id: r.params.id, now: model.now, timeZone, ...(r.search.pane === undefined ? {} : { pane: r.search.pane }) } }),
			Usage: () => QueryView(h, h.queries.workspaces, {
				label: "Loading usage",
				loading: () => UsagePage(h, { key: "usage", props: { workspaces, repos } }),
				copy: { Unreachable: "Couldn’t load usage." },
				retry,
				ready: () => UsagePage(h, { key: "usage", props: { workspaces, repos } }),
			}),
			Artifacts: (r) => ArtifactsPage(h, { key: "artifacts", props: { workspaces, now: model.now, ...(r.search.workspace === undefined ? {} : { workspace: r.search.workspace }), ...(r.search.artifact === undefined ? {} : { artifact: r.search.artifact }) } }),
			Routines: () => RoutinesPage(h, { key: "routines", props: { now: model.now } }),
			Settings: () => SettingsPage(h, { key: "settings" }),
			// a reader of a shared link sees the page alone, below
			Shared: () => null,
			NotFound: () => EmptyState(h, { headingLevel: 2, title: "Page not found", hint: "This link doesn’t match any workspace.", actions: [h.a.attrs({ href: homeHref() }).children("Back to your workspaces")] }),
		})
		if (route._tag === "Shared") return h.div.attrs(sx(styles.frame)).onMount(h.props.inApp === true ? FollowStudioLinks() : FollowLinks()).children(SharedPage(h, { key: `shared:${route.params.token}`, props: { token: route.params.token } }))
		return h.div.attrs(sx(styles.frame)).onMount(h.props.inApp === true ? FollowStudioLinks() : FollowLinks()).children(h.div.attrs(sx(styles.root)).children(
			h.aside.attrs({ "aria-label": "Workspaces", ...sx(styles.side, route._tag !== "Home" && styles.sideHidden) }).children(
				h.div.attrs(sx(styles.brand)).children(
					h.a.attrs({ href: homeHref(), ...sx(styles.brandLink) }).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(FrameIcon(h, "terminal", 14)), h.props.brand ?? "Agent studio"),
					AsyncResult.isSuccess(h.queries.capabilities) && h.queries.capabilities.value.arrange && h.button.attrs({ type: "button", "aria-label": "Organize", title: "Organize your workspaces", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
						.on("click", AgentStudioMessage.ClickedOrganize()).children(FrameIcon(h, "filter", 16)),
					WorkspaceDisplayMenu(h, { key: "display", display: model.display, onChange: (display) => AgentStudioMessage.ChangedDisplay({ display }) }),
				),
				h.div.attrs(sx(styles.create)).children(
					Button(h, { emphasis: "outline", size: "sm", style: styles.createButton }).attrs({ "aria-keyshortcuts": "N" }).on("click", AgentStudioMessage.ClickedNew()).children(
						FrameIcon(h, "plus"),
						"New workspace",
						h.span.attrs(sx(styles.createKey)).children(Kbd(h, "n", { size: "sm" })),
					),
				),
				h.div.attrs(sx(styles.list)).children(
					QueryView(h, AsyncResult.all({ workspaces: h.queries.workspaces, repos: h.queries.repos }), {
						label: "Loading workspaces",
						loading: () => SkeletonList(h, { label: "Loading workspaces", shape: "rows", count: 6 }),
						copy: { Unreachable: "Couldn’t load your workspaces." },
						retry,
						ready: () => WorkspaceList(h, {
							props: { label: "Workspaces", groups, can: ["done", "archive"], display: model.display, agentId: "agent-studio-workspaces", ...(current === undefined ? {} : { current }) },
							onEmit: {
								RequestedOpen: ({ workspace, href }) => AgentStudioMessage.RequestedOpenList({ workspace, href }),
								RequestedArchive: ({ workspace }) => AgentStudioMessage.RequestedArchiveList({ workspace }),
								RequestedDone: ({ workspace }) => AgentStudioMessage.RequestedDoneList({ workspace }),
								RequestedNew: ({ group }) => AgentStudioMessage.RequestedNewList({ group }),
								RequestedToggleGroup: ({ group, collapsed }) => AgentStudioMessage.RequestedToggleGroupList({ group, collapsed }),
							},
						}),
					}),
				),
				h.div.attrs(sx(styles.footer)).children(
					h.a.attrs({ href: usageHref(), "aria-current": route._tag === "Usage" ? "page" : undefined, ...sx(styles.footLink, route._tag === "Usage" && styles.footCurrent) })
						.children(FrameIcon(h, "chart", 15), "Usage", h.span.attrs(sx(styles.footValue)).children(formatCost(spend))),
					h.a.attrs({ href: artifactsHref(), "aria-current": route._tag === "Artifacts" ? "page" : undefined, ...sx(styles.footLink, route._tag === "Artifacts" && styles.footCurrent) })
						.children(FrameIcon(h, "doc", 15), "Artifacts", pages > 0 && h.span.attrs(sx(styles.footValue)).children(String(pages))),
					AsyncResult.isSuccess(h.queries.capabilities) && h.queries.capabilities.value.routines && h.a.attrs({ href: routinesHref(), "aria-current": route._tag === "Routines" ? "page" : undefined, ...sx(styles.footLink, route._tag === "Routines" && styles.footCurrent) })
						.children(FrameIcon(h, "clock", 15), "Routines"),
					model.notifications === "default" && h.button.attrs({ type: "button", title: "Get a notification when an agent needs you or finishes", ...sx(styles.footLink, styles.footButton) })
						.on("click", AgentStudioMessage.ClickedNotifications()).children(FrameIcon(h, "bell", 15), "Turn on notifications"),
					h.props.settingsHref !== undefined
						? h.a.attrs({ href: h.props.settingsHref, ...sx(styles.footLink) }).children(FrameIcon(h, "settings", 15), "Settings")
						: AsyncResult.isSuccess(h.queries.capabilities) && h.queries.capabilities.value.settings && h.a.attrs({ href: settingsHref(), "aria-current": route._tag === "Settings" ? "page" : undefined, ...sx(styles.footLink, route._tag === "Settings" && styles.footCurrent) })
							.children(FrameIcon(h, "settings", 15), "Settings"),
					h.div.attrs(sx(styles.who)).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.avatar) }).children(account.name.split(/\s+/u).map((p) => p[0] ?? "").join("").slice(0, 2)),
						h.span.attrs(sx(styles.whoName)).children(account.name),
					),
				),
			),
			h.main.attrs({ "aria-label": "Workspace", ...sx(styles.main, route._tag === "Home" && styles.mainHidden) }).children(main),
			Dialog(h, {
				key: "new-workspace",
				open: model.newOpen,
				onOpenChange: () => AgentStudioMessage.ClosedDialog(),
				title: "New workspace",
				hideTitle: true,
				size: "lg",
				style: styles.dialog,
				children: [model.newOpen && NewWorkspace(h, {
					key: `new:${model.newCount}`,
					props: { autoFocus: true, cancellable: true, agentId: "agent-studio-new-workspace-dialog", ...(model.newRepo === null ? {} : { initialRepo: model.newRepo }) },
					onEmit: { RequestedCreate: ({ id }) => AgentStudioMessage.CreatedNewWorkspace({ id }), RequestedCancel: () => AgentStudioMessage.RequestedCancelNewWorkspace() },
				})],
			}),
			Dialog(h, {
				key: "organize",
				open: model.organizing === true,
				onOpenChange: () => AgentStudioMessage.ClosedOrganize(),
				title: "Organize",
				description: "Your own list: pins, sections and statuses. Nobody else sees it.",
				size: "lg",
				children: [model.organizing === true && DialogBody(h, OrganizePanel(h, { key: "organize-panel", props: {} }))],
			}),
			CommandMenu(h, {
				key: "commands",
				props: { label: "Commands", agentId: "agent-studio-commands", placeholder: "Search chats, or run a command…", commands: studioCommands(workspaces, current, model.query, AsyncResult.isSuccess(h.queries.capabilities) && h.queries.capabilities.value.settings), context: current === undefined ? null : workspaces.find((w) => w.id === current)?.title ?? null },
				onEmit: only({
					RequestedCommand: ({ id }) => AgentStudioMessage.RequestedCommandMenu({ id }),
					RequestedSearch: ({ query }) => AgentStudioMessage.RequestedSearchMenu({ query }),
					RequestedClose: () => AgentStudioMessage.ClosedCommandMenu(),
				}),
			}),
			h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.notice) }).children(
				(model.notice !== null || archivedTitle !== null) ? [h.span.children(model.notice ?? `Archived “${archivedTitle}”`),
				model.archived !== null && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", style: styles.noticeButton })) })
					.on("click", AgentStudioMessage.ClickedUndoArchive({ id: model.archived })).children("Undo"),
				h.button.attrs({ type: "button", "aria-label": "Dismiss", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true, style: styles.noticeButton })) })
					.on("click", AgentStudioMessage.DismissedNotice()).children(FrameIcon(h, "close", 14))] : null,
			),
		))
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const AgentStudioApp = AgentStudioNoDeps.pipe(
	Component.provide(Layer.mergeAll(ListWorkspaces.layer, ListRepos.layer, GetCapabilities.layer, GetArrangement.layer, Arrange.layer, Organize.layer, ArchiveWorkspace.layer, AgentRequest.layer, PaletteAction.layer).pipe(Layer.provideMerge(WorkspacesLive))),
)

/** The whole app on its own in-memory Router, starting at `route` (Home by default), from the `fixture` sample. */
export const AgentStudio = AgentStudioApp.pipe(Component.provide((props: { readonly route?: StudioRoute | undefined; readonly fixture?: "sample" | "worst" | "empty" | "no-repos" | undefined }) =>
	props.fixture === undefined
		? inMemory({ routes: StudioRoute, url: StudioRoute.print(props.route ?? StudioRoute.Home()) })
		: Layer.mergeAll(inMemory({ routes: StudioRoute, url: StudioRoute.print(props.route ?? StudioRoute.Home()) }), Layer.succeed(WorkspacesFixture, props.fixture))))

