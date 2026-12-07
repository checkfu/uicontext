import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { SkeletonList } from "../../../../native/Skeleton.ts"
import { StatusBadge } from "../../../../native/StatusBadge.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { statusOf, type Workspace } from "../../domain/Workspace.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { ListWorkspaces } from "../../queries/ListWorkspaces.ts"
import { ReloadStudio } from "../../queries/Reload.ts"
import { StudioRoute, workspaceRoute } from "../../routes.ts"
import { activityOf, ago, sizeText, statusTone, statusWords } from "../words.ts"

// Every workspace on a phone, grouped by repository, each with where it stands and what its agent
// is doing now. A row opens the workspace over the list; archived ones fold at the end.

const WorkspaceListMessage = UiSchema.TaggedEnum({
	PressedRow: { id: Schema.String },
	ToggledArchived: {},
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	group: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	row: { flexDirection: "row", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, minHeight: t.density.row, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { backgroundColor: t.color.hover },
	dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
	dotOn: { backgroundColor: t.color.accent },
	text: { flex: 1, minWidth: 0, gap: 4 },
	top: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	strong: { fontWeight: t.weight.semibold },
	age: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	bottom: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	activity: { ...t.type.meta, color: t.color.muted, flex: 1, minWidth: 0 },
	size: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	fold: { paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	loading: { padding: t.space.xl },
	empty: { flex: 1, justifyContent: "center", padding: t.space.xl },
} as const))

export const WorkspaceList = Native.component({
	name: "WorkspaceList",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ archived: Schema.Boolean }),
	message: WorkspaceListMessage,
	reads: { theme: themeSource },
	queries: {
		workspaces: { query: ListWorkspaces, args: () => ({}) },
		repos: { query: ListRepos, args: () => ({}) },
	},
}).make({
	init: () => ({ archived: false }),
	update: {
		PressedRow: ($, { id }) => $.run(Router.push(StudioRoute, workspaceRoute(id)).pipe(Command.asNoop)),
		ToggledArchived: ($) => $.evolve({ archived: (on) => !on }),
		PressedRetry: ($) => $.run(ReloadStudio.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.workspaces
		const now = h.props.now
		if (AsyncResult.isInitial(result)) return h.view.style(s.screen).children(h.view.style(s.loading).children(SkeletonList(h, { label: "Loading workspaces", count: 6 })))
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(h.view.style(s.empty).children(EmptyState(h, {
				title: "Couldn't load workspaces",
				hint: "Check your connection and try again.",
				actions: Button(h, { label: "Try again", onPress: WorkspaceListMessage.PressedRetry() }),
			})))
		}
		const workspaces = result.value
		const repos = AsyncResult.getOrElse(h.queries.repos, () => [])
		const active = workspaces.filter((w) => !w.archived)
		const archived = workspaces.filter((w) => w.archived)
		if (active.length === 0 && archived.length === 0) {
			return h.view.style(s.screen).children(h.view.style(s.empty).children(EmptyState(h, {
				title: repos.length === 0 ? "No repositories yet" : "No workspaces yet",
				hint: repos.length === 0 ? "Connect a repository to start an agent on it." : "Tap New workspace to start an agent on a task.",
			})))
		}

		const row = (w: Workspace) => {
			const status = statusOf(w)
			const size = sizeText(w)
			const activity = activityOf(w)
			return Pressable(h, { onPress: WorkspaceListMessage.PressedRow({ id: w.id }), props: { pressedStyle: s.rowPressed } })
				.key(w.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", [w.title, statusWords[status], activity, w.unread ? "unread" : "", size].filter((x) => x !== "").join(", "))
				.prop("testID", `workspace-row-${w.id}`)
				.children(
					h.view.style({ ...s.dot, ...(w.unread ? s.dotOn : {}) }),
					h.view.style(s.text).children(
						h.view.style(s.top).children(
							h.text.style({ ...s.title, ...(w.unread ? s.strong : {}) }).prop("numberOfLines", 1).children(w.title),
							h.text.style(s.age).children(ago(w.updatedAt, now)),
						),
						h.view.style(s.bottom).children(
							status !== "idle" && StatusBadge(h, { tone: statusTone(status), label: statusWords[status] }),
							h.text.style(s.activity).prop("numberOfLines", 1).children(activity),
							size !== "" && h.text.style(s.size).children(size),
						),
					),
				)
		}

		const names = new Map(repos.map((r) => [r.id, r.name]))
		const repoIds = [...new Set([...repos.map((r) => r.id), ...active.map((w) => w.repo)])]
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			repoIds.flatMap((repo) => {
				const rows = active.filter((w) => w.repo === repo)
				return rows.length === 0 ? [] : [h.text.key(`g-${repo}`).style(s.group).prop("role", "heading").children(names.get(repo) ?? repo), ...rows.map(row)]
			}),
			archived.length > 0 && h.view.key("fold").style(s.fold).children(
				Button(h, { label: model.archived ? "Hide archived" : `Archived (${archived.length})`, emphasis: "ghost", size: "sm", onPress: WorkspaceListMessage.ToggledArchived() }),
			),
			...(model.archived ? archived.map(row) : []),
		)
	},
})
