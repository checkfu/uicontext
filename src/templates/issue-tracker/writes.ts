import { Label, LabelChange } from "../../domain/Labels.ts"
import { Command } from "effect/ui"
import { Effect, Redacted, Schema } from "effect"
import { AgentWorkTag } from "./domain/Agent.ts"
import { CustomersTag } from "./domain/Customers.ts"
import { FavoriteChange } from "../../domain/Favorites.ts"
import { FavoritesTag } from "./domain/Favorites.ts"
import { ReleaseChange } from "../../domain/Release.ts"
import { ReleasesTag } from "./domain/Releases.ts"
import { DocumentCommentChange, DocumentHome, DocumentsTag } from "./domain/Documents.ts"
import { InboxTag } from "./domain/Inbox.ts"
import { Draft, DraftSave } from "../../domain/Drafts.ts"
import { Block } from "../../Blocks.ts"
import { RecordFile } from "../../RecordFiles.core.ts"
import { SuggestionsTag } from "./domain/Suggestions.ts"
import { Cycle, CycleChange, InitiativeChange, Project, ProjectDraft, ProjectStatus, ProjectStatusDef, WorkspaceTag } from "./domain/Workspace.ts"
import { Issues } from "./services/Issues.ts"
import { Item, Value } from "../../domain/Record.ts"
import { IssueDraftsTag, IssueNotFound, IssueRefused, IssuesTag, NewIssue, TriageDecision, ViewsTag } from "./domain/Issue.ts"
import { Unreachable } from "../shared/sample.ts"
import { SettingsChange, SettingsTag } from "./domain/Settings.ts"
import { WorkflowChange } from "../../domain/Workflow.ts"
import { SlaLength } from "../../domain/Sla.ts"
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
	args: { id: Schema.String, decision: TriageDecision },
	success: Item,
	error: Schema.Union([IssueRefused, IssueNotFound]),
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, decision }) => issues.triage(id, decision)))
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

/** Hands an issue to the agent, writes to it while it works, or stops it: either host's agent panel. */
export class ChangeAgentWork extends Command.Service<ChangeAgentWork>()("issue-tracker/ChangeAgentWork", {
	args: {
		issue: Schema.String,
		change: Schema.Union([
			Schema.TaggedStruct("Delegate", {}),
			Schema.TaggedStruct("Prompt", { body: Schema.String }),
			Schema.TaggedStruct("Stop", {}),
		]),
	},
	error: Schema.Union([IssueRefused, IssueNotFound]),
	invalidates: () => [AgentWorkTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issue, change }) =>
		change._tag === "Delegate" ? issues.delegate(issue) : change._tag === "Prompt" ? issues.promptAgent(issue, change.body) : issues.stopAgent(issue)))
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

/** Posts an update on an initiative, reacts to one, or moves the initiative under another. */
export class ChangeInitiative extends Command.Service<ChangeInitiative>()("issue-tracker/ChangeInitiative", {
	args: { id: Schema.String, change: InitiativeChange },
	success: Schema.Void,
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, change }) => issues.changeInitiative(id, change)))
}

export class SaveProject extends Command.Service<SaveProject>()("issue-tracker/SaveProject", {
	args: { id: Schema.NullOr(Schema.String), draft: ProjectDraft },
	success: Project,
	error: IssueRefused,
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (save) => issues.saveProject(save)))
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

/** A new document in a project, an issue or a team; its id comes back. */
export class CreateDocument extends Command.Service<CreateDocument>()("issue-tracker/CreateDocument", {
	args: { home: DocumentHome, title: Schema.String },
	success: Schema.String,
	error: IssueRefused,
	invalidates: () => [DocumentsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (create) => issues.createDocument(create)))
}

/**
 * A document's title, icon and content, against `base`, the saves it started from: refused when
 * someone saved since. A save outlives the page: leaving mustn't cancel it.
 */
export class SaveDocument extends Command.Service<SaveDocument>()("issue-tracker/SaveDocument", {
	args: { id: Schema.String, title: Schema.String, icon: Schema.String, blocks: Schema.Array(Block), base: Schema.optional(Schema.Number) },
	error: IssueRefused,
	mode: "switch",
	invalidates: () => [DocumentsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (save) => Effect.uninterruptible(issues.saveDocument(save))))
}

/** Moves a document to the trash, or brings it back. */
export class TrashDocument extends Command.Service<TrashDocument>()("issue-tracker/TrashDocument", {
	args: { id: Schema.String, trashed: Schema.Boolean },
	error: IssueRefused,
	invalidates: () => [DocumentsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (trash) => issues.trashDocument(trash)))
}

/** A comment on a document: post, react, edit or delete. */
export class ChangeDocumentComment extends Command.Service<ChangeDocumentComment>()("issue-tracker/ChangeDocumentComment", {
	args: { id: Schema.String, change: DocumentCommentChange },
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [DocumentsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, change }) => issues.changeDocumentComment(id, change)))
}

/** Creates, moves, schedules or fills a release; a new release's id comes back. */
export class ChangeRelease extends Command.Service<ChangeRelease>()("issue-tracker/ChangeRelease", {
	args: { change: ReleaseChange },
	success: Schema.String,
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [ReleasesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ change }) => issues.changeRelease(change)))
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

/** Renames a saved view, keeping how it shows the issues, or deletes it. */
export const ViewChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Rename", { id: Schema.String, label: Schema.String }),
	Schema.TaggedStruct("Delete", { id: Schema.String }),
])
export type ViewChange = typeof ViewChange.Type

export class ChangeView extends Command.Service<ChangeView>()("issue-tracker/ChangeView", {
	args: { change: ViewChange },
	error: Unreachable,
	invalidates: () => [ViewsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ change }) =>
		change._tag === "Delete"
			? issues.deleteView(change.id)
			: Effect.flatMap(issues.views, (all) => {
					const saved = all.find((v) => v.id === change.id)
					return saved === undefined ? Effect.void : Effect.asVoid(issues.saveView({ id: saved.id, label: change.label, view: saved.view }))
				})))
}

/** Logs what a customer asked for against an issue. */
export class AddRequest extends Command.Service<AddRequest>()("issue-tracker/AddRequest", {
	args: { issue: Schema.String, customer: Schema.String, body: Schema.String },
	error: IssueRefused,
	invalidates: () => [CustomersTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (add) => issues.addRequest(add)))
}

/** Takes a logged request back. */
export class RemoveRequest extends Command.Service<RemoveRequest>()("issue-tracker/RemoveRequest", {
	args: { id: Schema.String },
	invalidates: () => [CustomersTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id }) => issues.removeRequest(id)))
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

/** Sets how long a priority gives a team's issues before they're late, or clears its SLA. */
export class ChangeSla extends Command.Service<ChangeSla>()("issue-tracker/ChangeSla", {
	args: { team: Schema.String, priority: Schema.String, length: Schema.NullOr(SlaLength) },
	error: IssueRefused,
	mode: "queue",
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ team, priority, length }) => issues.changeSla(team, priority, length)))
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

/** A project's bar moved on the roadmap: its new dates, answering the drag's request. Queued, so two moves of one bar land in order. */
export class ScheduleProject extends Command.Service<ScheduleProject>()("issue-tracker/ScheduleProject", {
	args: { request: Schema.String, id: Schema.String, start: Schema.String, target: Schema.String },
	success: Schema.Struct({ request: Schema.String }),
	error: Schema.Struct({ request: Schema.String, reason: Schema.String }),
	mode: "queue",
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ request, id, start, target }) =>
		issues.scheduleProject(id, start, target).pipe(Effect.as({ request }), Effect.mapError((e) => ({ request, reason: e.reason })))))
}

/** The projects that have to finish before a project starts. */
export class SetBlockers extends Command.Service<SetBlockers>()("issue-tracker/SetBlockers", {
	args: { id: Schema.String, blockedBy: Schema.Array(Schema.String) },
	error: IssueRefused,
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, blockedBy }) => issues.setBlockers(id, blockedBy)))
}
