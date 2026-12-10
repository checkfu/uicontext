import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, UiSchema } from "effect/ui"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SkeletonList } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { restorable } from "../../../../domain/Trash.ts"
import { TrashList } from "../../../../native/TrashList.ts"
import { archivedEntries, deletedIssueEntries, deletedProjectEntries } from "../../archive.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListPutAway } from "../../queries/ListPutAway.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { SetIssueValues, TrashProject } from "../../writes.ts"

// The Archive on a phone: Archived (each with Unarchive) and Recently deleted (issues and projects,
// each with Restore and its days left). A tap on an issue opens it.

const ArchiveMessage = UiSchema.TaggedEnum({
	PickedTab: { tab: Schema.String },
	PressedIssue: { id: Schema.String },
	PressedUnarchive: { id: Schema.String },
	PressedRestoreIssue: { id: Schema.String },
	PressedRestoreProject: { id: Schema.String, name: Schema.String },
	Restored: { title: Schema.String },
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { gap: t.space.lg, padding: t.space.lg, paddingBottom: t.space.xxl },
	group: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.medium },
	problem: { ...t.type.body, color: t.color.danger },
} as const))

const ArchiveScreenNoDeps = Native.component({
	name: "TrackerArchive",
	props: Schema.Struct({ tab: Schema.Literals(["archived", "deleted"]), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: ArchiveMessage,
	reads: { theme: themeSource },
	queries: {
		putAway: { query: ListPutAway, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PickedTab: ($, { tab }) => $.run(Router.replace(IssueTrackerRoute, tab === "deleted" ? IssueTrackerRoute.Deleted() : IssueTrackerRoute.Archive()).pipe(Command.asNoop)),
		PressedIssue: ($, { id }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
		PressedUnarchive: ($, { id }) => $.run(SetIssueValues.make({ edits: [{ item: id, key: "archivedAt", value: null }] }).pipe(Command.map(() => ArchiveMessage.Restored({ title: `Unarchived ${id}` })))),
		PressedRestoreIssue: ($, { id }) => $.run(SetIssueValues.make({ edits: [{ item: id, key: "deletedAt", value: null }] }).pipe(Command.map(() => ArchiveMessage.Restored({ title: `Restored ${id}` })))),
		PressedRestoreProject: ($, { id, name }) => $.run(TrashProject.make({ id, trashed: false }).pipe(Command.match({
			onSuccess: () => ArchiveMessage.Restored({ title: `Restored ${name}` }),
			onFailure: ({ reason }) => ArchiveMessage.Restored({ title: reason }),
		}))),
		Restored: ($, { title }) => $.send(ToastProvider, showToast({ id: "archive-restored", title, variant: "success" })),
		PressedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const { tab, now, page } = h.props
		const result = h.queries.putAway
		const putAway = AsyncResult.getOrElse(result, () => ({ issues: [], projects: [] }))
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const lists = () => {
			if (tab === "archived") {
				const entries = archivedEntries(putAway.issues, workspace.states, now)
				return entries.length === 0
					? [EmptyState(h, { art: "tray", title: "Nothing archived", hint: "Archive a done or canceled issue to take it out of every list. It waits here." })]
					: [TrashList(h, { label: "Archived issues", entries, now, keepDays: null, restoreLabel: "Unarchive", onRestore: (id) => ArchiveMessage.PressedUnarchive({ id }), onOpen: (id) => ArchiveMessage.PressedIssue({ id }), testID: "archived-issues" })]
			}
			const issues = restorable(deletedIssueEntries(putAway.issues, workspace.states), now)
			const projects = restorable(deletedProjectEntries(putAway.projects), now)
			if (issues.length === 0 && projects.length === 0) return [EmptyState(h, { art: "tray", title: "Nothing deleted lately", hint: "Deleted issues and projects wait here for 30 days, in case you want them back." })]
			return [
				issues.length > 0 && h.view.key("issues").style(s.group).children(
					h.text.style(s.heading).prop("role", "heading").children("Issues"),
					TrashList(h, { label: "Deleted issues", entries: issues, now, onRestore: (id) => ArchiveMessage.PressedRestoreIssue({ id }), onOpen: (id) => ArchiveMessage.PressedIssue({ id }), testID: "deleted-issues" }),
				),
				projects.length > 0 && h.view.key("projects").style(s.group).children(
					h.text.style(s.heading).prop("role", "heading").children("Projects"),
					TrashList(h, {
						label: "Deleted projects", entries: projects, now, testID: "deleted-projects",
						onRestore: (id) => ArchiveMessage.PressedRestoreProject({ id, name: projects.find((p) => p.id === id)?.heading ?? "the project" }),
					}),
				),
			]
		}
		const body = AsyncResult.isFailure(result)
			? [h.text.style(s.problem).prop("role", "alert").children("Couldn't load the archive."), Button(h, { label: "Try again", emphasis: "outline", onPress: ArchiveMessage.PressedRetry() })]
			: !AsyncResult.isSuccess(result) ? [SkeletonList(h, { label: "Loading the archive", count: 4 })] : lists()
		return h.scroll.style(s.screen).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.style(s.content).children(
				SegmentedControl(h, { value: tab, label: "Archive", fullWidth: true, options: [{ value: "archived", label: "Archived" }, { value: "deleted", label: "Recently deleted" }], onChange: (value) => ArchiveMessage.PickedTab({ tab: value }), testID: "archive-tab" }),
				...body,
			),
		)
	},
})

export const ArchiveScreen = ArchiveScreenNoDeps.pipe(Component.provide(Layer.mergeAll(ListPutAway.layer, GetWorkspace.layer, SetIssueValues.layer, TrashProject.layer).pipe(Layer.provide(IssuesLive))))
