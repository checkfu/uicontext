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
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { CommandMenu } from "../../../../native/CommandMenu.ts"
import { only } from "../../../../Emit.ts"
import { commandOf, studioCommands } from "../../components/StudioCommands.ts"
import { chosenWord, statusOf, type Workspace } from "../../domain/Workspace.ts"
import { arranged, emptyArrangement } from "../../../../domain/Arrangement.ts"
import { GetArrangement } from "../../queries/GetArrangement.ts"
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
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	group: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	row: { flexDirection: "row", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, minHeight: t.density.row, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
	// unread is blue, as in the platform's own lists
	dotOn: { backgroundColor: t.color.info },
	text: { flex: 1, minWidth: 0, gap: 4 },
	top: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	strong: { fontWeight: t.weight.semibold },
	age: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	bottom: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	owner: { ...t.type.meta, color: t.color.fg, flexShrink: 0, maxWidth: "45%" },
	activity: { ...t.type.meta, color: t.color.muted, flex: 1, minWidth: 0 },
	size: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	search: { paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	fold: { paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	empty: { flex: 1, justifyContent: "center", padding: t.space.xl },
} as const))

export const WorkspaceList = Native.component({
	name: "WorkspaceList",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ archived: Schema.Boolean, query: Schema.optional(Schema.String) }),
	message: WorkspaceListMessage,
	reads: { theme: themeSource },
	queries: {
		workspaces: { query: ListWorkspaces, args: () => ({}) },
		repos: { query: ListRepos, args: () => ({}) },
		arrangement: { query: GetArrangement, args: () => ({}) },
	},
}).make({
	init: () => ({ archived: false }),
	update: {
		PressedRow: ($, { id }) => $.run(Router.push(StudioRoute, workspaceRoute(id)).pipe(Command.asNoop)),
		ToggledArchived: ($) => $.evolve({ archived: (on) => !on }),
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
		const workspaces = result.value
		const repos = AsyncResult.getOrElse(h.queries.repos, () => [])
		const active = workspaces.filter((w) => !w.archived)
		const archived = workspaces.filter((w) => w.archived)
		if (active.length === 0 && archived.length === 0) {
			return h.view.style(s.screen).children(LargeTitle(h, h.props.page), h.view.style(s.empty).children(EmptyState(h, {
				title: repos.length === 0 ? "No repositories yet" : "No workspaces yet",
				hint: repos.length === 0 ? "Connect a repository to start an agent on it." : "Tap New workspace to start an agent on a task.",
			})))
		}

		const arrangement = AsyncResult.getOrElse(h.queries.arrangement, () => emptyArrangement)
		const row = (w: Workspace) => {
			const status = statusOf(w)
			const size = sizeText(w)
			// the status this person chose leads the line, unless the agent waits on them
			const word = status === "waiting" ? null : chosenWord(arrangement.chosen[w.id])
			const live = activityOf(w)
			const activity = word === null ? live : live === "" ? word : `${word} · ${live}`
			return Pressable(h, { onPress: WorkspaceListMessage.PressedRow({ id: w.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(w.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", [w.title, w.owner ?? "", statusWords[status], activity, w.unread ? "unread" : "", size].filter((x) => x !== "").join(", "))
				.prop("testID", `workspace-row-${w.id}`)
				.children(
					h.view.style({ ...s.dot, ...(w.unread ? s.dotOn : {}) }),
					h.view.style(s.text).children(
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
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			h.view.key("search").style(s.search).children(CommandMenu(h, {
				key: "commands",
				props: { label: "Commands", trigger: "Search chats or go to…", placeholder: "Search chats, or go to a workspace…", commands, agentId: "agent-studio-phone-commands" },
				onEmit: only({
					RequestedCommand: ({ id }) => WorkspaceListMessage.PickedCommand({ id }),
					RequestedSearch: ({ query }) => WorkspaceListMessage.Searched({ query }),
				}),
			})),
			// what they pinned, then their sections, then each repository's unfiled workspaces
			group("pinned", "Pinned", layout.pinned),
			layout.sections.flatMap(({ section, items }) => group(`s-${section.id}`, section.name, items)),
			repoIds.flatMap((repo) => {
				const rows = layout.rest.filter((w) => w.repo === repo)
				return rows.length === 0 ? [] : [h.text.key(`g-${repo}`).style(s.group).prop("role", "heading").children(names.get(repo) ?? repo), ...rows.map(row)]
			}),
			archived.length > 0 && h.view.key("fold").style(s.fold).children(
				Button(h, { label: model.archived ? "Hide archived" : `Archived (${archived.length})`, emphasis: "ghost", size: "sm", onPress: WorkspaceListMessage.ToggledArchived() }),
			),
			...(model.archived ? archived.map(row) : []),
		)
	},
})
