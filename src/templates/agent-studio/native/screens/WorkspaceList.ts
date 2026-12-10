import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { StatusBadge } from "../../../../native/StatusBadge.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { LARGE_TEXT, themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { CommandMenu } from "../../../../native/CommandMenu.ts"
import { only } from "../../../../Emit.ts"
import { commandOf, studioCommands } from "../../components/StudioCommands.ts"
import { chosenWord, statusOf, type Workspace } from "../../domain/Workspace.ts"
import { arranged, emptyArrangement } from "../../../../domain/Arrangement.ts"
import { GetArrangement, Organize } from "../../queries/GetArrangement.ts"
import { GetCapabilities } from "../../queries/GetCapabilities.ts"
import { BulkAction, BulkResult, bulkNotice, bulkVerb } from "../../components/Organize.ts"
import { Icon } from "../../../../native/Icon.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { OrganizeSheet } from "./Organize.ts"
import { Menu } from "../../../../native/Menu.ts"
import { homeChoices, homeSections, startersIn, starterOf } from "../../domain/Home.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { ListWorkspaces } from "../../queries/ListWorkspaces.ts"
import { ReloadStudio } from "../../queries/Reload.ts"
import { StudioRoute, workspaceRoute } from "../../routes.ts"
import { activityOf, ago, sizeText, statusTone, statusWords } from "../words.ts"

// Every workspace on a phone, grouped by repository, each with where it stands and what its agent
// is doing now. A row opens the workspace over the list; archived ones fold at the end. The search
// on top jumps to a workspace or a page, and finds what any chat said, archived ones too.

const WorkspaceListMessage = UiSchema.TaggedEnum({
	PressedRow: { id: Schema.String },
	ToggledArchived: {},
	PressedRetry: {},
	Searched: { query: Schema.String },
	PickedCommand: { id: Schema.String },
	PressedSelect: {},
	LongPressedRow: { id: Schema.String },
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
	group: { ...t.type.meta, color: t.color.faint, fontWeight: t.weight.medium, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	row: { flexDirection: "row", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, minHeight: t.density.listRow, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.pressed },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill, marginTop: 7 },
	// unread is blue, as in the platform's own lists
	dotOn: { backgroundColor: t.color.info },
	text: { flex: 1, minWidth: 0, gap: t.space.xs },
	top: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	strong: { fontWeight: t.weight.semibold },
	age: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	bottom: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	owner: { ...t.type.meta, color: t.color.fg, flexShrink: 0, maxWidth: "45%" },
	activity: { ...t.type.meta, color: t.color.muted, flex: 1, minWidth: 0 },
	size: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	// at the largest text sizes the facts wrap, and what the agent is doing takes a line of its own
	wrap: { flexWrap: "wrap" },
	activityAlone: { ...t.type.meta, color: t.color.muted },
	searchRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingStart: t.space.xl, paddingEnd: t.space.md, paddingTop: t.space.md },
	grow: { flex: 1, minWidth: 0 },
	picking: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.md, paddingTop: t.space.md, minHeight: t.density.listRow },
	count: { ...t.type.meta, color: t.color.muted, flex: 1, textAlign: "center", fontVariant: ["tabular-nums"] },
	rowOn: { backgroundColor: t.color.selected },
	check: { width: 22, height: 22, borderRadius: t.corner.pill, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center", marginTop: 1 },
	checkOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	bar: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, backgroundColor: t.color.panel, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	fold: { paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	empty: { flex: 1, justifyContent: "center", padding: t.space.xl },
} as const))

export const WorkspaceList = Native.component({
	name: "WorkspaceList",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		archived: Schema.Boolean,
		query: Schema.optional(Schema.String),
		/** picking workspaces to act on many at once; a tap then picks a row */
		selecting: Schema.optional(Schema.Boolean),
		selected: Schema.optional(Schema.Array(Schema.String)),
		/** the Organize sheet: sections and statuses for the picks */
		more: Schema.optional(Schema.Boolean),
		busy: Schema.optional(Schema.Boolean),
		/** grouped as the person arranged them, or by the status they see */
		grouping: Schema.optional(Schema.Literals(["list", "status"])),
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
	init: () => ({ archived: false }),
	update: {
		PressedRow: ($, { id }) => $.model.selecting === true
			? $.evolve({ selected: (ids = []) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]) })
			: $.run(Router.push(StudioRoute, workspaceRoute(id)).pipe(Command.asNoop)),
		// a long press starts picking, with the row it pressed
		LongPressedRow: ($, { id }) => (picks($).includes(id) ? $.model : $.evolve({ selecting: true, selected: [...picks($), id] })),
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
			return $.evolve({ busy: false, selected: left, selecting: left.length > 0 })
				.send(ToastProvider, showToast({ id: "organized", title: bulkNotice(verb, result, (id) => titles.get(id) ?? id), variant: result.refused.length === 0 ? "success" : "danger" }))
		},
		PressedMore: ($) => $.evolve({ more: true }),
		ClosedMore: ($) => $.evolve({ more: false }),
		Organized: ($, { done }) => $.evolve({ more: false, selected: (ids = []) => ids.filter((id) => !done.includes(id)) }),
		ToggledArchived: ($) => $.evolve({ archived: (on) => !on }),
		// a new view starts a new pick, so nothing hidden stays picked
		PickedView: ($, { group, value }) => group === "grouping"
			? $.evolve({ grouping: value === "status" ? "status" : "list", selected: [] })
			: group === "repo" ? $.evolve({ repo: value === ALL ? "" : value, selected: [] })
				: group === "person" ? $.evolve({ person: value === ALL ? "" : value, selected: [] }) : $.model,
		PressedRetry: ($) => $.run(ReloadStudio.make()),
		Searched: ($, { query }) => $.evolve({ query }),
		PickedCommand: ($, { id }) => {
			const command = commandOf(id)
			const go = (route: StudioRoute) => $.evolve({ query: "" }).run(Router.push(StudioRoute, route).pipe(Command.asNoop))
			switch (command?._tag) {
				case "Open": return go(workspaceRoute(command.workspace))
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
		const now = h.props.now
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading workspaces", fill: true, retry: WorkspaceListMessage.PressedRetry(), ready: () => null }))
		const everything = result.value
		const workspaces = everything.filter((w) => passes(w, model))
		const filtered = workspaces.length !== everything.length
		const repos = AsyncResult.getOrElse(h.queries.repos, () => [])
		const active = workspaces.filter((w) => !w.archived)
		const archived = workspaces.filter((w) => w.archived)
		if (everything.length === 0) {
			return h.view.style(s.screen).children(LargeTitle(h, h.props.page), h.view.style(s.empty).children(EmptyState(h, {
				title: repos.length === 0 ? "No repositories yet" : "No workspaces yet",
				hint: repos.length === 0 ? "Connect a repository to start an agent on it." : "Tap New workspace to start an agent on a task.",
			})))
		}

		const arrangement = AsyncResult.getOrElse(h.queries.arrangement, () => emptyArrangement)
		const selecting = model.selecting === true
		const byStatus = model.grouping === "status"
		const shown = new Set((byStatus ? workspaces : active).map((w) => w.id))
		const picked = (model.selected ?? []).filter((id) => shown.has(id))
		const choices = homeChoices(workspaces.filter((w) => picked.includes(w.id)))
		const can = AsyncResult.getOrElse(h.queries.capabilities, () => undefined)
		const row = (w: Workspace) => {
			const status = statusOf(w)
			const size = sizeText(w)
			// the status this person chose leads the line, unless the agent waits on them
			const word = status === "waiting" ? null : chosenWord(arrangement.chosen[w.id])
			const live = activityOf(w)
			const activity = word === null ? live : live === "" ? word : `${word} · ${live}`
			const on = picked.includes(w.id)
			// at the largest text sizes the time leaves the title's line, so the title keeps the width
			const stacked = theme.textScale >= LARGE_TEXT
			return Pressable(h, { onPress: WorkspaceListMessage.PressedRow({ id: w.id }), ...(w.archived && !byStatus ? {} : { onLongPress: WorkspaceListMessage.LongPressedRow({ id: w.id }) }), props: { ...pressFeedback(s.rowPressed) } })
				.key(w.id)
				.style({ ...s.row, ...(on ? s.rowOn : {}) })
				.prop("role", selecting ? "checkbox" : "button")
				.prop("accessibilityState", selecting ? { checked: on } : undefined)
				.prop("accessibilityLabel", [w.title, w.owner ?? "", statusWords[status], activity, w.unread ? "unread" : "", size].filter((x) => x !== "").join(", "))
				.prop("testID", `workspace-row-${w.id}`)
				.children(
					selecting
						? h.view.style({ ...s.check, ...(on ? s.checkOn : {}) }).children(on && Icon(h, "check", { size: 14, color: theme.color.accentFg }))
						: h.view.style({ ...s.dot, ...(w.unread ? s.dotOn : {}) }),
					stacked
						? h.view.style(s.text).children(
							h.text.style({ ...s.title, ...(w.unread ? s.strong : {}) }).prop("numberOfLines", 2).children(w.title),
							h.view.style({ ...s.bottom, ...s.wrap }).prop("testID", `workspace-facts-${w.id}`).children(
								w.owner !== undefined && h.text.style(s.owner).prop("numberOfLines", 1).children(w.owner),
								status !== "idle" && StatusBadge(h, { tone: statusTone(status), label: statusWords[status] }),
								size !== "" && h.text.style(s.size).children(size),
								h.text.style(s.age).children(ago(w.updatedAt, now)),
							),
							activity !== "" && h.text.style(s.activityAlone).prop("numberOfLines", 2).children(activity),
						)
						: h.view.style(s.text).children(
							h.view.style(s.top).children(
								h.text.style({ ...s.title, ...(w.unread ? s.strong : {}) }).prop("numberOfLines", 1).children(w.title),
								h.text.style(s.age).children(ago(w.updatedAt, now)),
							),
							h.view.style(s.bottom).children(
								w.owner !== undefined && h.text.style(s.owner).prop("numberOfLines", 1).children(w.owner),
								status !== "idle" && StatusBadge(h, { tone: statusTone(status), label: statusWords[status] }),
								h.text.style(s.activity).prop("numberOfLines", 1).children(activity),
								size !== "" && h.text.style(s.size).children(size),
							),
						),
					// from the title's edge: the unread dot hangs in the margin
					RowSeparator(h, { inset: theme.space.xl + 8 + theme.space.md }),
				)
		}

		const layout = arranged(active, arrangement)
		const group = (key: string, name: string, rows: ReadonlyArray<Workspace>) => rows.length === 0 ? [] : [h.text.key(`g-${key}`).style(s.group).prop("role", "heading").children(name), ...rows.map(row)]
		const names = new Map(repos.map((r) => [r.id, r.name]))
		const repoIds = [...new Set([...repos.map((r) => r.id), ...active.map((w) => w.repo)])]
		// on the list: no workspace is open, New is on the bar and this is home
		const commands = studioCommands(workspaces, undefined, model.query ?? "", true).filter((c) => c.id !== "new" && c.id !== "home")
		const off = picked.length === 0 || model.busy === true
		const allPinned = picked.length > 0 && picked.every((id) => arrangement.pinned.includes(id))
		const repoIdsAll = [...new Set([...repos.map((r) => r.id), ...everything.map((w) => w.repo)])]
		const starters = startersIn(everything)
		// how the list is grouped and filtered, in one sheet
		const viewMenu = Menu(h, {
			key: "view",
			props: {
				label: filtered ? "View, filtered" : "View", title: "View", iconOnly: true, icon: "filter", emphasis: "ghost", size: "sm",
				entries: [
					{ _tag: "Radio", group: "grouping", label: "Group by", value: byStatus ? "status" : "list", options: [{ value: "list", label: "Your list", description: "Pinned, your sections, then repositories" }, { value: "status", label: "Status", description: "Archived ones too" }] },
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
			})), viewMenu, can?.arrange === true && active.length > 0 && Button(h, { label: "Select", size: "sm", emphasis: "ghost", onPress: WorkspaceListMessage.PressedSelect(), testID: "select" })),
			workspaces.length === 0 && h.view.key("none").style(s.empty).children(EmptyState(h, { title: "No workspaces match", hint: "Change the view to see more." })),
			...(byStatus
				// by the status the person sees, archived last
				? homeSections(workspaces, arrangement, { repo: "", view: "all", person: "" }).flatMap((section) => group(section.group, `${section.name} · ${section.rows.length}`, section.rows))
				: [
					// what they pinned, then their sections, then each repository's unfiled workspaces
					...group("pinned", "Pinned", layout.pinned),
					...layout.sections.flatMap(({ section, items }) => group(`s-${section.id}`, section.name, items)),
					...repoIds.flatMap((repo) => {
						const rows = layout.rest.filter((w) => w.repo === repo)
						return rows.length === 0 ? [] : [h.text.key(`g-${repo}`).style(s.group).prop("role", "heading").children(names.get(repo) ?? repo), ...rows.map(row)]
					}),
					archived.length > 0 && h.view.key("fold").style(s.fold).children(
						Button(h, { label: model.archived ? "Hide archived" : `Archived (${archived.length})`, emphasis: "ghost", size: "sm", onPress: WorkspaceListMessage.ToggledArchived() }),
					),
					...(model.archived ? archived.map(row) : []),
				]),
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
