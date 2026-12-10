import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { CommandMenu } from "../../../../native/CommandMenu.ts"
import { WorkspaceDisplayMenu, WorkspaceList as WorkspaceRows } from "../../../../native/WorkspaceList.ts"
import { defaultWorkspaceDisplay, dueToArchive, WorkspaceDisplay } from "../../../../WorkspaceList.core.ts"
import { only } from "../../../../Emit.ts"
import { commandOf, studioCommands } from "../../components/StudioCommands.ts"
import { statusOf, type Workspace } from "../../domain/Workspace.ts"
import { workspaceGroups } from "../../domain/Rows.ts"
import { emptyArrangement } from "../../../../domain/Arrangement.ts"
import { GetArrangement, Organize } from "../../queries/GetArrangement.ts"
import { GetCapabilities } from "../../queries/GetCapabilities.ts"
import { BulkAction, BulkResult, bulkNotice, bulkVerb } from "../../components/Organize.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { OrganizeSheet } from "./Organize.ts"
import { Menu } from "../../../../native/Menu.ts"
import { homeChoices, startersIn, starterOf } from "../../domain/Home.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { ListWorkspaces } from "../../queries/ListWorkspaces.ts"
import { ReloadStudio } from "../../queries/Reload.ts"
import { StudioRoute, workspaceRoute } from "../../routes.ts"

// Every workspace on a phone, in the kit's Workspace List: grouped as the person's Display says (their
// own list by repository, by status, or one list), each row with where its agent stands. A tap opens
// the workspace over the list; the check marks it done; a long press offers Select, Mark done and
// Archive. Select picks several for the bar at the bottom. The search on top jumps to a workspace or
// a page, and finds what any chat said, archived ones too.

const WorkspaceListMessage = UiSchema.TaggedEnum({
	PressedRow: { id: Schema.String },
	PickedRow: { id: Schema.String, picked: Schema.Boolean },
	ToggledGroup: { group: Schema.String, collapsed: Schema.Boolean },
	/** one row's own action, from its check or its long press */
	ActedOnRow: { id: Schema.String, action: BulkAction },
	ChangedDisplay: { display: WorkspaceDisplay },
	PressedRetry: {},
	Searched: { query: Schema.String },
	PickedCommand: { id: Schema.String },
	PressedSelect: {},
	PressedDone: {},
	PressedAll: {},
	PressedBulk: { action: BulkAction },
	SettledBulk: { verb: Schema.String, result: BulkResult },
	PressedMore: {},
	ClosedMore: {},
	Organized: { done: Schema.Array(Schema.String) },
	PickedView: { group: Schema.String, value: Schema.String },
})

const ALL = "all"

/** Whether a workspace passes the list's repository and person filters. */
const passes = (w: Workspace, m: { readonly repo?: string | undefined; readonly person?: string | undefined }) =>
	(m.repo === undefined || m.repo === "" || w.repo === m.repo) && (m.person === undefined || m.person === "" || starterOf(w) === m.person)

const picks = ($: { readonly model: { readonly selected?: ReadonlyArray<string> | undefined } }) => $.model.selected ?? []

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	list: { paddingHorizontal: t.space.lg, paddingTop: t.space.md },
	searchRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingStart: t.space.xl, paddingEnd: t.space.md, paddingTop: t.space.md },
	grow: { flex: 1, minWidth: 0 },
	picking: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.md, paddingTop: t.space.md, minHeight: t.density.listRow },
	count: { ...t.type.meta, color: t.color.muted, flex: 1, textAlign: "center", fontVariant: ["tabular-nums"] },
	bar: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, backgroundColor: t.color.panel, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	empty: { flex: 1, justifyContent: "center", padding: t.space.xl },
} as const))

export const WorkspaceList = Native.component({
	name: "WorkspaceList",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		query: Schema.optional(Schema.String),
		/** picking workspaces to act on many at once; a tap then picks a row */
		selecting: Schema.optional(Schema.Boolean),
		selected: Schema.optional(Schema.Array(Schema.String)),
		/** the Organize sheet: sections and statuses for the picks */
		more: Schema.optional(Schema.Boolean),
		busy: Schema.optional(Schema.Boolean),
		/** how the person sees the list: grouping, order, folded working agents, facts, archiving finished ones */
		display: Schema.optional(WorkspaceDisplay),
		/** the groups they folded; the archive starts folded */
		collapsed: Schema.optional(Schema.Record(Schema.String, Schema.Boolean)),
		/** a repository, or "" for all */
		repo: Schema.optional(Schema.String),
		/** who started them: "me", a name, or "" for anyone */
		person: Schema.optional(Schema.String),
	}),
	message: WorkspaceListMessage,
	reads: { theme: themeSource },
	queries: {
		workspaces: { query: ListWorkspaces, args: () => ({}) },
		repos: { query: ListRepos, args: () => ({}) },
		arrangement: { query: GetArrangement, args: () => ({}) },
		capabilities: { query: GetCapabilities, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PressedRow: ($, { id }) => $.run(Router.push(StudioRoute, workspaceRoute(id)).pipe(Command.asNoop)),
		// a pick from Select on a long press starts picking, with that row
		PickedRow: ($, { id, picked }) => $.evolve({ selecting: true, selected: picked ? [...picks($).filter((x) => x !== id), id] : picks($).filter((x) => x !== id) }),
		ToggledGroup: ($, { group, collapsed }) => $.evolve({ collapsed: (c = {}) => ({ ...c, [group]: collapsed }) }),
		ActedOnRow: ($, { id, action }) => {
			const verb = bulkVerb(action, AsyncResult.getOrElse($.queries.arrangement, () => emptyArrangement).sections)
			return $.run(Organize.make({ ids: [id], action }).pipe(Command.map((result) => WorkspaceListMessage.SettledBulk({ verb, result }))))
		},
		// finished ones past the new delay archive now, as the browser's do
		ChangedDisplay: ($, { display }) => {
			const workspaces = AsyncResult.getOrElse($.queries.workspaces, () => [])
			const chosen = AsyncResult.getOrElse($.queries.arrangement, () => emptyArrangement).chosen
			const due = dueToArchive(workspaces.filter((w) => !w.archived).map((w) => ({ id: w.id, status: statusOf(w), done: chosen[w.id] === "done", activeAt: w.updatedAt })), display.archiveAfter, $.props.now)
			const step = $.evolve({ display })
			return due.length === 0 ? step : step.run(Organize.make({ ids: due, action: { _tag: "Archive" } }).pipe(Command.map((result) => WorkspaceListMessage.SettledBulk({ verb: "Archived", result }))))
		},
		PressedSelect: ($) => $.evolve({ selecting: true, selected: [] }),
		PressedDone: ($) => $.evolve({ selecting: false, selected: [], more: false }),
		PressedAll: ($) => {
			const open = AsyncResult.getOrElse($.queries.workspaces, () => []).filter((w) => !w.archived && passes(w, $.model)).map((w) => w.id)
			return $.evolve({ selected: picks($).length === open.length ? [] : open })
		},
		PressedBulk: ($, { action }) => {
			const all = AsyncResult.getOrElse($.queries.workspaces, () => [])
			// only the picks the action fits: an open one isn't restored, an archived one isn't archived again
			const ids = picks($).filter((id) => {
				const w = all.find((x) => x.id === id)
				return w !== undefined && (action._tag === "Restore" ? w.archived : !w.archived)
			})
			if (ids.length === 0 || $.model.busy === true) return $.model
			const verb = bulkVerb(action, AsyncResult.getOrElse($.queries.arrangement, () => emptyArrangement).sections)
			return $.evolve({ busy: true }).run(Organize.make({ ids, action }).pipe(Command.map((result) => WorkspaceListMessage.SettledBulk({ verb, result }))))
		},
		// what went through leaves the picks; the refused stay picked, named in the toast
		SettledBulk: ($, { verb, result }) => {
			const titles = new Map(AsyncResult.getOrElse($.queries.workspaces, () => []).map((w) => [w.id, w.title] as const))
			const left = picks($).filter((id) => !result.done.includes(id))
			const toast = showToast({ id: "organized", title: bulkNotice(verb, result, (id) => titles.get(id) ?? id), variant: result.refused.length === 0 ? "success" : "danger" })
			// a row's own action leaves picking as it was
			return ($.model.selecting === true ? $.evolve({ busy: false, selected: left, selecting: left.length > 0 }) : $.evolve({ busy: false })).send(ToastProvider, toast)
		},
		PressedMore: ($) => $.evolve({ more: true }),
		ClosedMore: ($) => $.evolve({ more: false }),
		Organized: ($, { done }) => $.evolve({ more: false, selected: (ids = []) => ids.filter((id) => !done.includes(id)) }),
		// a new filter starts a new pick, so nothing hidden stays picked
		PickedView: ($, { group, value }) => group === "repo" ? $.evolve({ repo: value === ALL ? "" : value, selected: [] })
			: group === "person" ? $.evolve({ person: value === ALL ? "" : value, selected: [] }) : $.model,
		PressedRetry: ($) => $.run(ReloadStudio.make()),
		Searched: ($, { query }) => $.evolve({ query }),
		PickedCommand: ($, { id }) => {
			const command = commandOf(id)
			const go = (route: StudioRoute) => $.evolve({ query: "" }).run(Router.push(StudioRoute, route).pipe(Command.asNoop))
			switch (command?._tag) {
				case "Open": return go(workspaceRoute(command.workspace))
				case "Reviews": return go(StudioRoute.Reviews())
				case "Artifacts": return go(StudioRoute.Artifacts({ search: {} }))
				case "Routines": return go(StudioRoute.Routines({ search: {} }))
				case "Usage": return go(StudioRoute.Usage())
				case "Settings": return go(StudioRoute.Settings())
				default: return $.evolve({ query: "" })
			}
		},
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.workspaces
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading workspaces", fill: true, retry: WorkspaceListMessage.PressedRetry(), ready: () => null }))
		const everything = result.value
		const workspaces = everything.filter((w) => passes(w, model))
		const filtered = workspaces.length !== everything.length
		const repos = AsyncResult.getOrElse(h.queries.repos, () => [])
		const active = workspaces.filter((w) => !w.archived)
		if (everything.length === 0) {
			return h.view.style(s.screen).children(LargeTitle(h, h.props.page), h.view.style(s.empty).children(EmptyState(h, {
				title: repos.length === 0 ? "No repositories yet" : "No workspaces yet",
				hint: repos.length === 0 ? "Connect a repository to start an agent on it." : "Tap New workspace to start an agent on a task.",
			})))
		}

		const arrangement = AsyncResult.getOrElse(h.queries.arrangement, () => emptyArrangement)
		const display = model.display ?? defaultWorkspaceDisplay
		const selecting = model.selecting === true
		const shown = new Set(workspaces.map((w) => w.id))
		const picked = (model.selected ?? []).filter((id) => shown.has(id))
		const choices = homeChoices(workspaces.filter((w) => picked.includes(w.id)))
		const can = AsyncResult.getOrElse(h.queries.capabilities, () => undefined)
		// New is on the bar, so no group offers its own
		const groups = workspaceGroups({ workspaces, repos, arrangement, display, collapsed: model.collapsed ?? {}, now: h.props.now }).map((g) => ({ ...g, readOnly: true }))
		const names = new Map(repos.map((r) => [r.id, r.name]))
		// on the list: no workspace is open, New is on the bar and this is home
		const commands = studioCommands(workspaces, undefined, model.query ?? "", true).filter((c) => c.id !== "new" && c.id !== "home")
		const off = picked.length === 0 || model.busy === true
		const allPinned = picked.length > 0 && picked.every((id) => arrangement.pinned.includes(id))
		const repoIdsAll = [...new Set([...repos.map((r) => r.id), ...everything.map((w) => w.repo)])]
		const starters = startersIn(everything)
		// which workspaces the list shows, in one sheet; how it shows them is the Display menu's
		const filterMenu = Menu(h, {
			key: "view",
			props: {
				label: filtered ? "Filter, on" : "Filter", title: "Filter", iconOnly: true, icon: "filter", emphasis: "ghost", size: "sm",
				entries: [
					{ _tag: "Radio", group: "repo", label: "Repository", value: model.repo === undefined || model.repo === "" ? ALL : model.repo, options: [{ value: ALL, label: "All repositories" }, ...repoIdsAll.map((r) => ({ value: r, label: names.get(r) ?? r }))] },
					...(starters.length > 1 ? [{ _tag: "Radio" as const, group: "person", label: "Started by", value: model.person === undefined || model.person === "" ? ALL : model.person, options: [{ value: ALL, label: "Anyone" }, ...starters.map((p) => ({ value: p, label: p === "me" ? "You" : p }))] }] : []),
				],
			},
			onEmit: only({ RequestedPickRadio: ({ group, value }) => WorkspaceListMessage.PickedView({ group, value }) }),
		})
		const list = h.scroll.key("list").style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			selecting
				? h.view.key("picking").style(s.picking).children(
					Button(h, { label: picked.length > 0 && picked.length === active.length ? "Select none" : "Select all", size: "sm", emphasis: "ghost", onPress: WorkspaceListMessage.PressedAll() }),
					h.text.style(s.count).prop("accessibilityLiveRegion", "polite").children(picked.length === 0 ? "Tap workspaces to pick them" : `${picked.length} selected`),
					Button(h, { label: "Done", size: "sm", emphasis: "ghost", onPress: WorkspaceListMessage.PressedDone(), testID: "select-done" }),
				)
				: h.view.key("search").style(s.searchRow).children(h.view.style(s.grow).children(CommandMenu(h, {
					key: "commands",
					props: { label: "Commands", trigger: "Search chats or go to…", placeholder: "Search chats, or go to a workspace…", commands, agentId: "agent-studio-phone-commands" },
					onEmit: only({
						RequestedCommand: ({ id }) => WorkspaceListMessage.PickedCommand({ id }),
						RequestedSearch: ({ query }) => WorkspaceListMessage.Searched({ query }),
					}),
				})), filterMenu, WorkspaceDisplayMenu(h, { key: "display", display, onChange: (next) => WorkspaceListMessage.ChangedDisplay({ display: next }) }),
				can?.arrange === true && active.length > 0 && Button(h, { label: "Select", size: "sm", emphasis: "ghost", onPress: WorkspaceListMessage.PressedSelect(), testID: "select" })),
			workspaces.length === 0
				? h.view.key("none").style(s.empty).children(EmptyState(h, { title: "No workspaces match", hint: "Change the filter to see more." }))
				: h.view.key("rows").style(s.list).children(WorkspaceRows(h, {
					key: "rows",
					props: {
						label: "Workspaces", groups, display,
						can: can?.arrange === true ? ["select", "done", "archive"] : [],
						...(selecting ? { selected: picked } : {}),
					},
					onEmit: {
						RequestedOpen: ({ workspace }) => WorkspaceListMessage.PressedRow({ id: workspace }),
						RequestedPick: ({ workspace, picked: on }) => WorkspaceListMessage.PickedRow({ id: workspace, picked: on }),
						RequestedDone: ({ workspace }) => WorkspaceListMessage.ActedOnRow({ id: workspace, action: { _tag: "Choose", status: "done" } }),
						RequestedArchive: ({ workspace }) => WorkspaceListMessage.ActedOnRow({ id: workspace, action: { _tag: "Archive" } }),
						RequestedToggleGroup: ({ group, collapsed }) => WorkspaceListMessage.ToggledGroup({ group, collapsed }),
						RequestedNew: () => undefined,
					},
				})),
		)
		if (!selecting) return list
		return h.view.style(s.screen).children(
			list,
			// the actions for the picks, in reach of the thumb; More files them and sets their status
			h.view.key("bar").style(s.bar).prop("role", "toolbar").prop("accessibilityLabel", "Act on the picked workspaces").children(
				choices.restore && !choices.archive
					? Button(h, { label: "Restore", size: "sm", emphasis: "outline", disabled: off, onPress: WorkspaceListMessage.PressedBulk({ action: { _tag: "Restore" } }), testID: "bulk-restore" })
					: Button(h, { label: "Archive", size: "sm", emphasis: "outline", disabled: off, onPress: WorkspaceListMessage.PressedBulk({ action: { _tag: "Archive" } }), testID: "bulk-archive" }),
				Button(h, { label: "Mark read", size: "sm", emphasis: "outline", disabled: off, onPress: WorkspaceListMessage.PressedBulk({ action: { _tag: "MarkRead" } }) }),
				Button(h, { label: allPinned ? "Unpin" : "Pin", size: "sm", emphasis: "outline", disabled: off, onPress: WorkspaceListMessage.PressedBulk({ action: { _tag: "Pin", pinned: !allPinned } }) }),
				h.view.style(s.grow),
				Button(h, { label: picked.length === 0 ? "Sections" : "More", size: "sm", emphasis: "ghost", disabled: model.busy === true, onPress: WorkspaceListMessage.PressedMore(), testID: "bulk-more" }),
			),
			model.more === true && OrganizeSheet(h, {
				key: "organize",
				props: { selected: picked },
				onEmit: { Changed: ({ done }) => WorkspaceListMessage.Organized({ done }), Closed: () => WorkspaceListMessage.ClosedMore() },
			}),
		)
	},
})
