import { Label, LabelChange, labelTones } from "../../domain/Labels.ts"
import { Command } from "effect/ui"
import { Clock, Effect, Redacted, Schema } from "effect"
import { FavoriteChange } from "../../domain/Favorites.ts"
import { FavoritesTag } from "./domain/Favorites.ts"
import { InboxTag } from "./domain/Inbox.ts"
import { Draft, DraftSave } from "../../domain/Drafts.ts"
import { Block, toMarkdown } from "../../Blocks.ts"
import { RecordFile } from "../../RecordFiles.core.ts"
import { SuggestionsTag } from "./domain/Suggestions.ts"
import { Cycle, CycleChange, KeptProjectDraft, Project, ProjectDraft, ProjectStatus, ProjectStatusDef, Health, ResourceChange, UpdateChange, WorkspaceTag } from "./domain/Workspace.ts"
import { Issues } from "./services/Issues.ts"
import { Item, Value, View, ViewMark } from "../../domain/Record.ts"
import { IssueDraftsTag, IssueNotFound, IssueRefused, IssuesTag, NewIssue, TriageDecision, ViewsTag } from "./domain/Issue.ts"
import { Unreachable } from "../shared/sample.ts"
import { SettingsChange, SettingsTag } from "./domain/Settings.ts"
import { WorkflowChange } from "../../domain/Workflow.ts"
import { TemplateChange } from "./domain/Team.ts"

// The writes both hosts make, over the `Issues` service. One that answers does so with the service's
// own result; a page or a screen maps it to its message with `Command.map` or `Command.match`.

/** Writes to the inbox; the service doesn't refuse them, so they report nothing. */
export class ChangeNotifications extends Command.Service<ChangeNotifications>()("issue-tracker/ChangeNotifications", {
	args: {
		change: Schema.Union([
			Schema.TaggedStruct("Read", { ids: Schema.Array(Schema.String), read: Schema.Boolean }),
			Schema.TaggedStruct("Snooze", { id: Schema.String, until: Schema.NullOr(Schema.String) }),
			Schema.TaggedStruct("Archive", { id: Schema.String }),
		]),
	},
	invalidates: () => [InboxTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ change }) =>
		change._tag === "Read" ? issues.markRead(change.ids, change.read) : change._tag === "Snooze" ? issues.snooze(change.id, change.until) : issues.archive(change.id)))
}

/** One field of one issue: the issue page's edits. */
export class EditIssue extends Command.Service<EditIssue>()("issue-tracker/EditIssue", {
	args: { id: Schema.String, key: Schema.String, value: Value },
	success: Item,
	error: Schema.Union([IssueRefused, IssueNotFound]),
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, key, value }) => issues.update({ id, key, value })))
}

/** A new issue; its key comes back with it. */
export class CreateIssue extends Command.Service<CreateIssue>()("issue-tracker/CreateIssue", {
	args: { issue: NewIssue },
	success: Item,
	error: IssueRefused,
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issue }) => issues.create(issue)))
}

/** Keeps a new issue that was closed before it was created, or updates the draft it was reopened from. */
export class SaveIssueDraft extends Command.Service<SaveIssueDraft>()("issue-tracker/SaveIssueDraft", {
	args: { save: DraftSave },
	success: Draft,
	invalidates: () => [IssueDraftsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ save }) => issues.saveIssueDraft(save)))
}

/** Throws drafts away: these, or (null) every one. */
export class DiscardIssueDrafts extends Command.Service<DiscardIssueDrafts>()("issue-tracker/DiscardIssueDrafts", {
	args: { ids: Schema.NullOr(Schema.Array(Schema.String)) },
	invalidates: () => [IssueDraftsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ ids }) => issues.discardIssueDrafts(ids)))
}

/** Accepts or declines an issue waiting in triage. */
export class TriageIssue extends Command.Service<TriageIssue>()("issue-tracker/TriageIssue", {
	/** `note`: a comment that goes with the decision, posted after it */
	args: { id: Schema.String, decision: TriageDecision, note: Schema.optional(Schema.String) },
	success: Item,
	error: Schema.Union([IssueRefused, IssueNotFound]),
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => Effect.fnUntraced(function* ({ id, decision, note }) {
		const issue = yield* issues.triage(id, decision)
		if (note !== undefined && note.trim() !== "") yield* issues.comment({ issue: id, thread: null, body: note.trim() })
		return issue
	})))
}

/** Posts, edits, deletes and reacts to a comment on an issue: the issue's comments, on either host. */
export class ChangeComment extends Command.Service<ChangeComment>()("issue-tracker/ChangeComment", {
	args: {
		issue: Schema.String,
		change: Schema.Union([
			Schema.TaggedStruct("Post", { thread: Schema.NullOr(Schema.String), body: Schema.String, mentions: Schema.optional(Schema.Array(Schema.String)) }),
			Schema.TaggedStruct("React", { comment: Schema.String, emoji: Schema.String, on: Schema.Boolean }),
			Schema.TaggedStruct("Edit", { comment: Schema.String, body: Schema.String }),
			Schema.TaggedStruct("Delete", { comment: Schema.String }),
		]),
	},
	error: Schema.Union([IssueRefused, IssueNotFound]),
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issue, change }) =>
		(change._tag === "Post"
			? issues.comment({ issue, thread: change.thread, body: change.body, ...(change.mentions === undefined ? {} : { mentions: change.mentions }) })
			: change._tag === "Edit" ? issues.editComment(issue, change.comment, change.body)
			: change._tag === "React" ? issues.reactToComment(issue, change.comment, change.emoji, change.on)
			: issues.deleteComment(issue, change.comment)
		).pipe(Effect.asVoid)))
}

/** Accepts a triage suggestion (with its value or another the model considered) or dismisses it. */
export class DecideSuggestion extends Command.Service<DecideSuggestion>()("issue-tracker/DecideSuggestion", {
	args: { id: Schema.String, accept: Schema.Boolean, value: Schema.String },
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [SuggestionsTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, accept, value }) => issues.decideSuggestion(id, { accept, value })))
}

/** Attaches a link to an issue, or removes one: the issue's links, on either host. */
/** Writes the discussion's summary again. */
export class SummarizeDiscussion extends Command.Service<SummarizeDiscussion>()("issue-tracker/SummarizeDiscussion", {
	args: { issue: Schema.String },
	error: Schema.Union([IssueRefused, IssueNotFound]),
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issue }) => issues.summarize(issue)))
}

/** Merges a pull request, runs a failed check again, or asks for a review. */
export class ChangePullRequest extends Command.Service<ChangePullRequest>()("issue-tracker/ChangePullRequest", {
	args: {
		issue: Schema.String,
		pr: Schema.String,
		change: Schema.Union([Schema.TaggedStruct("Merge", {}), Schema.TaggedStruct("Rerun", { check: Schema.String }), Schema.TaggedStruct("Review", {})]),
	},
	error: Schema.Union([IssueRefused, IssueNotFound]),
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issue, pr, change }) =>
		change._tag === "Merge" ? issues.mergePullRequest(issue, pr) : change._tag === "Rerun" ? issues.rerunCheck(issue, pr, change.check) : issues.requestReview(issue, pr)))
}

export class ChangeLinks extends Command.Service<ChangeLinks>()("issue-tracker/ChangeLinks", {
	args: {
		issue: Schema.String,
		change: Schema.Union([
			Schema.TaggedStruct("Attach", { url: Schema.String, title: Schema.String }),
			Schema.TaggedStruct("Detach", { link: Schema.String }),
		]),
	},
	error: Schema.Union([IssueRefused, IssueNotFound]),
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issue, change }) =>
		change._tag === "Attach" ? issues.attachLink(issue, change) : issues.detachLink(issue, change.link)))
}

export class ChangeFiles extends Command.Service<ChangeFiles>()("issue-tracker/ChangeFiles", {
	args: {
		issue: Schema.String,
		change: Schema.Union([
			Schema.TaggedStruct("Add", { files: Schema.Array(RecordFile) }),
			Schema.TaggedStruct("Remove", { file: Schema.String }),
		]),
	},
	error: Schema.Union([IssueRefused, IssueNotFound]),
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issue, change }) =>
		change._tag === "Add" ? issues.addFiles(issue, change.files) : issues.removeFile(issue, change.file)))
}

/** Saves an issue's description. */
export class DescribeIssue extends Command.Service<DescribeIssue>()("issue-tracker/DescribeIssue", {
	args: { id: Schema.String, blocks: Schema.Array(Block) },
	error: IssueNotFound,
	mode: "switch",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, blocks }) => issues.describe(id, blocks)))
}

/** Renames a cycle, moves its dates or capacity, or starts or ends it today. */
export class ChangeCycle extends Command.Service<ChangeCycle>()("issue-tracker/ChangeCycle", {
	args: { id: Schema.String, change: CycleChange },
	success: Cycle,
	error: IssueRefused,
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, change }) => issues.changeCycle(id, change)))
}

export class SaveProject extends Command.Service<SaveProject>()("issue-tracker/SaveProject", {
	/** `kept`: the draft a new project was finished from, which ends with it */
	args: { id: Schema.NullOr(Schema.String), draft: ProjectDraft, kept: Schema.optional(Schema.String) },
	success: Project,
	error: IssueRefused,
	invalidates: () => [WorkspaceTag, IssueDraftsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (save) => issues.saveProject(save)))
}

/** Puts a new project aside as a draft, or updates the draft it was reopened from. */
export class KeepProjectDraft extends Command.Service<KeepProjectDraft>()("issue-tracker/KeepProjectDraft", {
	args: { id: Schema.NullOr(Schema.String), draft: ProjectDraft },
	success: KeptProjectDraft,
	invalidates: () => [IssueDraftsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (keep) => issues.keepProjectDraft(keep)))
}

/** Throws project drafts away: these, or (null) every one. */
export class DiscardProjectDrafts extends Command.Service<DiscardProjectDrafts>()("issue-tracker/DiscardProjectDrafts", {
	args: { ids: Schema.NullOr(Schema.Array(Schema.String)) },
	invalidates: () => [IssueDraftsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ ids }) => issues.discardProjectDrafts(ids)))
}

/** Makes a project of an issue; the issue goes to the trash. */
export class ConvertToProject extends Command.Service<ConvertToProject>()("issue-tracker/ConvertToProject", {
	args: { id: Schema.String },
	success: Project,
	error: Schema.Union([IssueRefused, IssueNotFound]),
	invalidates: () => [WorkspaceTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id }) => issues.convertToProject(id)))
}

/** Names a new project status. */
export class DefineProjectStatus extends Command.Service<DefineProjectStatus>()("issue-tracker/DefineProjectStatus", {
	args: { name: Schema.String, category: ProjectStatus },
	success: ProjectStatusDef,
	error: IssueRefused,
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (status) => issues.defineProjectStatus(status)))
}

/** Makes a project label. */
export class AddProjectLabel extends Command.Service<AddProjectLabel>()("issue-tracker/AddProjectLabel", {
	args: { name: Schema.String },
	success: Label,
	error: IssueRefused,
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ name }) => issues.addProjectLabel(name)))
}

export class TrashProject extends Command.Service<TrashProject>()("issue-tracker/TrashProject", {
	args: { id: Schema.String, trashed: Schema.Boolean },
	error: IssueRefused,
	invalidates: () => [WorkspaceTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (trash) => issues.trashProject(trash)))
}

/** Sets issues' values again, in order: Undo and Redo. One the service refuses is skipped. */
export class SetIssueValues extends Command.Service<SetIssueValues>()("issue-tracker/SetIssueValues", {
	args: { edits: Schema.Array(Schema.Struct({ item: Schema.String, key: Schema.String, value: Value })) },
	success: Schema.Void,
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ edits }) =>
		Effect.forEach(edits, (e) => Effect.ignore(issues.update({ id: e.item, key: e.key, value: e.value })), { discard: true })))
}

/** Stars, unstars or moves one of the signed-in person's favorites. */
export class ChangeFavorites extends Command.Service<ChangeFavorites>()("issue-tracker/ChangeFavorites", {
	args: { change: FavoriteChange },
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [FavoritesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ change }) => issues.changeFavorites(change)))
}

/** Saves a view (over a saved one, or as a new one when `id` is null), renames one, or deletes one. */
export const ViewChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Save", { id: Schema.NullOr(Schema.String), label: Schema.String, view: View, of: Schema.optional(Schema.Literal("projects")) }),
	Schema.TaggedStruct("Rename", { id: Schema.String, label: Schema.String }),
	Schema.TaggedStruct("Delete", { id: Schema.String }),
	Schema.TaggedStruct("Mark", { id: Schema.String, mark: ViewMark }),
	Schema.TaggedStruct("Share", { id: Schema.String, shared: Schema.Boolean }),
])
export type ViewChange = typeof ViewChange.Type

export class ChangeView extends Command.Service<ChangeView>()("issue-tracker/ChangeView", {
	args: { change: ViewChange },
	/** the saved view's id: a new one's comes from the service */
	success: Schema.String,
	error: Unreachable,
	invalidates: () => [ViewsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ change }) =>
		change._tag === "Save"
			? Effect.map(issues.saveView({ id: change.id, label: change.label, view: change.view, ...(change.of === undefined ? {} : { of: change.of }) }), (saved) => saved.id)
			: change._tag === "Delete"
			? Effect.as(issues.deleteView(change.id), change.id)
			: change._tag === "Mark"
			? Effect.as(issues.markView(change.id, change.mark), change.id)
			: change._tag === "Share"
			? Effect.as(issues.shareView(change.id, change.shared), change.id)
			: Effect.gen(function* () {
					const saved = [...(yield* issues.views), ...(yield* issues.projectViews)].find((v) => v.id === change.id)
					if (saved !== undefined) yield* issues.saveView({ id: saved.id, label: change.label, view: saved.view })
					return change.id
				})))
}

/** A change to the workspace's settings; a new API key's value comes back, once. */
export class ChangeSettings extends Command.Service<ChangeSettings>()("issue-tracker/ChangeSettings", {
	args: { change: SettingsChange },
	success: Schema.NullOr(Schema.Redacted(Schema.String)),
	error: IssueRefused,
	mode: "queue",
	// a team's name lives in both
	invalidates: () => [SettingsTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ change }) =>
		Effect.map(issues.changeSettings(change), (value) => (value === null ? null : Redacted.make(value)))))
}

/** Files every row as an issue, a few at a time; answers how many were filed. A row refused is skipped. */
export class ImportIssues extends Command.Service<ImportIssues>()("issue-tracker/ImportIssues", {
	args: { issues: Schema.Array(NewIssue) },
	success: Schema.Number,
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issues: rows }) =>
		Effect.map(Effect.forEach(rows, (row) => Effect.option(issues.create(row)), { concurrency: 8 }), (made) => made.filter((m) => m._tag === "Some").length)))
}

/** Adds, renames, recolors, reorders or removes a workflow state; a removed state's issues move to the one picked. */
export class ChangeWorkflow extends Command.Service<ChangeWorkflow>()("issue-tracker/ChangeWorkflow", {
	args: { change: WorkflowChange },
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [WorkspaceTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ change }) => issues.changeWorkflow(change)))
}

/** Adds, renames, recolors, moves or removes a label or a label group. */
export class ChangeLabels extends Command.Service<ChangeLabels>()("issue-tracker/ChangeLabels", {
	args: { change: LabelChange },
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [WorkspaceTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ change }) => issues.changeLabels(change)))
}

/** Stars issues for the reader, each at the end of their favorites. */
export class FavoriteIssues extends Command.Service<FavoriteIssues>()("issue-tracker/FavoriteIssues", {
	args: { issues: Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String })) },
	invalidates: () => [FavoritesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issues: starred }) =>
		Effect.forEach(starred, ({ id, label }) => Effect.ignore(issues.changeFavorites({ _tag: "Set", kind: "issue", target: id, label, on: true })), { discard: true })))
}

/** Puts closed issues away, out of every list until they're unarchived. */
export class ArchiveIssues extends Command.Service<ArchiveIssues>()("issue-tracker/ArchiveIssues", {
	args: { ids: Schema.Array(Schema.String) },
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => Effect.fnUntraced(function* ({ ids }) {
		const at = new Date(yield* Clock.currentTimeMillis).toISOString()
		yield* Effect.forEach(ids, (id) => Effect.ignore(issues.update({ id, key: "archivedAt", value: at })), { discard: true })
	})))
}

/** A link added to a project's resources, or one taken off. */
export class ChangeResources extends Command.Service<ChangeResources>()("issue-tracker/ChangeResources", {
	args: { project: Schema.String, change: ResourceChange },
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ project, change }) => issues.changeResources(project, change)))
}

/** A project update, posted from a phone: how it's going and the health. */
export class PostProjectUpdate extends Command.Service<PostProjectUpdate>()("issue-tracker/PostProjectUpdate", {
	args: { project: Schema.String, health: Health, body: Schema.String },
	error: IssueRefused,
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (update) => issues.postUpdate(update).pipe(Effect.asVoid)))
}

/** A reply to a project update, or a reaction to it or to a reply. */
export class ChangeUpdate extends Command.Service<ChangeUpdate>()("issue-tracker/ChangeUpdate", {
	args: { project: Schema.String, update: Schema.String, change: UpdateChange },
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ project, update, change }) => issues.changeUpdate(project, update, change)))
}

/** A new issue like this one: its title marked as a copy, its words and its fields, but a fresh status and no relations. */
export class CopyIssue extends Command.Service<CopyIssue>()("issue-tracker/CopyIssue", {
	args: { id: Schema.String },
	success: Item,
	error: Schema.Union([IssueRefused, IssueNotFound, Unreachable]),
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => Effect.fnUntraced(function* ({ id }) {
		const { issue, description } = yield* issues.get(id)
		const kept = ["team", "priority", "assignee", "estimate", "labels", "cycle", "project", "milestone", "parent", "due", "start"]
		return yield* issues.create({ title: `${issue.title} (copy)`, values: Object.fromEntries(kept.map((key) => [key, issue.values[key] ?? null])), description: toMarkdown(description) })
	})))
}

/** Brings an issue back to the signed-in person's inbox at a time they picked. */
export class RemindAbout extends Command.Service<RemindAbout>()("issue-tracker/RemindAbout", {
	args: { issue: Schema.String, until: Schema.String },
	error: IssueNotFound,
	invalidates: () => [InboxTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issue, until }) => issues.remind(issue, until)))
}

/** Deletes issues: out of every list and the search, restorable from Recently deleted for 30 days. */
export class DeleteIssues extends Command.Service<DeleteIssues>()("issue-tracker/DeleteIssues", {
	args: { ids: Schema.Array(Schema.String) },
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => Effect.fnUntraced(function* ({ ids }) {
		const at = new Date(yield* Clock.currentTimeMillis).toISOString()
		yield* Effect.forEach(ids, (id) => Effect.ignore(issues.update({ id, key: "deletedAt", value: at })), { discard: true })
	})))
}

/**
 * A label typed into a picker that has none by that name: adds it, in the next color, and puts it on
 * `items` with the labels they hold. Succeeds with its id.
 */
export class AddLabelTo extends Command.Service<AddLabelTo>()("issue-tracker/AddLabelTo", {
	args: { name: Schema.String, items: Schema.Array(Schema.String) },
	success: Schema.String,
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [WorkspaceTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => Effect.fnUntraced(function* ({ name, items }) {
		const before = yield* Effect.orDie(issues.workspace)
		const tone = labelTones[before.labels.labels.length % labelTones.length]!
		yield* issues.changeLabels({ _tag: "Add", name, tone, group: null })
		const after = yield* Effect.orDie(issues.workspace)
		const added = after.labels.labels.find((l) => !before.labels.labels.some((b) => b.id === l.id))
		if (added === undefined) return yield* new IssueRefused({ reason: "That label wasn't added." })
		const all = yield* Effect.orDie(issues.list)
		for (const id of items) {
			const held = all.find((i) => i.id === id)?.values["labels"]
			const labels = Array.isArray(held) ? held : []
			if (!labels.includes(added.id)) yield* Effect.catchTag(issues.update({ id, key: "labels", value: [...labels, added.id] }), "IssueNotFound", () => Effect.void)
		}
		return added.id
	})))
}

/** Saves or removes an issue template. */
export class ChangeTemplates extends Command.Service<ChangeTemplates>()("issue-tracker/ChangeTemplates", {
	args: { change: TemplateChange },
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ change }) => issues.changeTemplates(change)))
}

/** The projects that have to finish before a project starts. */
export class SetBlockers extends Command.Service<SetBlockers>()("issue-tracker/SetBlockers", {
	args: { id: Schema.String, blockedBy: Schema.Array(Schema.String) },
	error: IssueRefused,
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, blockedBy }) => issues.setBlockers(id, blockedBy)))
}
