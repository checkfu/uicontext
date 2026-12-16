import { Command, Component, Router, Subscription, UiSchema } from "effect/ui"
import { RecordFile, RecordFiles } from "../../../../RecordFiles.ts"
import { FavoriteStar } from "../../components/FavoriteStar.ts"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../Avatar.ts"
import { Viewer } from "../../../../domain/Viewers.ts"
import { ViewingNow } from "../../../../ViewingNow.ts"
import { buttonStyle } from "../../../../Button.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { type Item, Value } from "../../../../domain/Record.ts"
import { GlyphView } from "../../../../Glyph.ts"
import { Activity } from "../../../../Activity.ts"
import { Block, toMarkdown } from "../../../../Blocks.ts"
import { Comments } from "../../../../Comments.ts"
import { Detail } from "../../../../Detail.ts"
import { RichEditor } from "../../components/RichEditor.ts"
import { issueKeysOf } from "../../rich-text.ts"
import { unsentBlocks } from "../../../../EditorMount.ts"
import { Edit } from "../../../../Property.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { ProgressCircle } from "../../../../Progress.ts"
import { sx } from "../../../../Sx.ts"
import { showToast, Toaster, ToastProvider } from "../../../../Toast.ts"
import { changeOf, describeChange } from "../../../../domain/EditHistory.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { SaveOnLeave } from "../../../shared/leave.ts"
import { ISSUE_GROUP, issueMore, commandId, commandOf, issueCommands, joinCommands, navigationCommands, relatedValue } from "../../commands.ts"
import { changeToast, PageEvents } from "../../components/scope.ts"
import { commentLink, commentMenu, findComment, issueFromComment } from "../../components/commentMenu.ts"
import { copiedToast } from "../../components/rowMenu.ts"
import { CopyText } from "../../../../Clipboard.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { subIssueStart, commentCount, copiedTitle, editSaid, unrelatedValue, type IssueDetail, issueCopyActions, issueFieldsFor, type IssueNotFound, issuePanel, type IssueRefused, IssuesTag, issueShortcuts, me, meActor, members, statusGlyph, TriageDecision } from "../../domain/Issue.ts"
import { canArchive, emptyWorkspace, inTriage, isArchived, isClosed, isDeleted, personName, teamIn } from "../../domain/Workspace.ts"
import { deletedBanner } from "../../archive.ts"
import type { WorkflowState } from "../../../../domain/Workflow.ts"
import { GetIssue } from "../../queries/GetIssue.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { Issues, IssuesLive } from "../../services/Issues.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { ConvertToProject, CopyIssue, RemindAbout, AddLabelTo, ChangeComment, ChangeFiles, ChangeLinks, ChangePullRequest, SummarizeDiscussion, DecideSuggestion, EditIssue } from "../../writes.ts"
import { RecordLinks } from "../../../../RecordLinks.ts"
import { PullRequestCard } from "../../../../PullRequest.ts"
import { Summary } from "../../../../Summary.ts"
import { TriageSuggestions } from "../../components/TriageSuggestions.ts"
import { similarIssues } from "../../domain/Similar.ts"
import { SimilarList } from "../../../../SimilarList.ts"
import { Reacting, withReacting } from "../../domain/Reacting.ts"
import { ListSuggestions } from "../../queries/ListSuggestions.ts"
import { issueValues } from "../../domain/IssueValues.ts"
import { CopyActions } from "../../../../CopyActions.ts"
import { InlineCreate } from "../../../../InlineCreate.ts"

// the history opens rarely: its list and preview load when it does
const DescriptionHistory = Component.lazy("DescriptionHistory", () => import("../../components/DescriptionHistory.ts").then((module) => module.DescriptionHistory))

/** Who a comment can mention: everyone but the reader. One array, so the comments at rest aren't built again. */
const mentionable = members.filter((m) => m.id !== meActor.id)

// `/issues/:id`: one issue on its own page. Every property is editable in place in the Properties
// rail, by click or by its key (s, a, l, p, e), and so are its relations: parent, blocks, blocked by,
// duplicate of, related. The description is a block editor that saves a second after typing stops.
// Below it: the sub-issues with their progress and a field to add one, then the activity and the
// discussion. Mod+K changes this issue or jumps anywhere. Opened from a list, the header steps to
// the list's previous and next issue ("3 / 40", or j and k).

export const IssuePageMessage = UiSchema.TaggedEnum({
	ChangedPresence: { viewers: Schema.Array(Viewer) },
	/** a name typed into the labels picker that no label has */
	RequestedNewLabel: { label: Schema.String },
	FailedNewLabel: { reason: Schema.String },
	AddedLabel: {},
	RequestedEdit: Edit.fields,
	SucceededEditIssue: { request: Schema.String },
	FailedEditIssue: { request: Schema.String, reason: Schema.String },
	EditedDescription: { blocks: Schema.Array(Block) },
	/** focus left the editor, or typing paused: save */
	BlurredDescription: {},
	SavedDescription: {},
	FailedDescription: { reason: Schema.String },
	RequestedComment: { request: Schema.String, thread: Schema.NullOr(Schema.String), body: Schema.String, mentions: Schema.Array(Schema.String) },
	RequestedCommentReaction: { comment: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	RequestedEditComment: { request: Schema.String, comment: Schema.String, body: Schema.String },
	RequestedDeleteComment: { request: Schema.String, comment: Schema.String },
	/** an item of a comment's "…" menu */
	PickedCommentAction: { action: Schema.String, comment: Schema.String },
	CopiedCommentLink: { copied: Schema.Boolean },
	SucceededComment: { request: Schema.String },
	FailedComment: { request: Schema.String, reason: Schema.String },
	RequestedCommand: { id: Schema.String },
	RequestedOpen: { item: Schema.String },
	ClickedDetailAction: { action: Schema.String },
	/** the copy Make a copy made, to open */
	SucceededCopy: { id: Schema.String },
	FailedWrite: { reason: Schema.String },
	/** a reminder is set: back in the inbox at `label` */
	SucceededRemind: { label: Schema.String },
	/** the issue is a project now: open it */
	SucceededConvert: { id: Schema.String, name: Schema.String },
	ClosedHistory: {},
	/** an earlier description, put back from its history */
	RestoredDescription: { blocks: Schema.Array(Block) },
	RequestedSubIssue: { request: Schema.String, title: Schema.String, description: Schema.String, values: Schema.Record(Schema.String, Schema.NullOr(Schema.String)) },
	SucceededCreateSubIssue: { request: Schema.String },
	FailedCreateSubIssue: { request: Schema.String, reason: Schema.String },
	ClickedSubscribe: { subscribed: Schema.Boolean },
	SucceededTriageIssue: {},
	FailedTriageIssue: { reason: Schema.String },
	ClickedRetry: {},
	RequestedLinks: { request: Schema.String, change: Schema.Union([
		Schema.TaggedStruct("Attach", { url: Schema.String, title: Schema.String }),
		Schema.TaggedStruct("Detach", { link: Schema.String }),
	]) },
	AnsweredLinks: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	/** an issue's key in the description was opened */
	OpenedIssueFromText: { id: Schema.String },
	RequestedFiles: { request: Schema.String, change: Schema.Union([
		Schema.TaggedStruct("Add", { files: Schema.Array(RecordFile) }),
		Schema.TaggedStruct("Remove", { file: Schema.String }),
	]) },
	AnsweredFiles: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	RequestedPullRequest: { pr: Schema.String, request: Schema.String, change: Schema.Union([Schema.TaggedStruct("Merge", {}), Schema.TaggedStruct("Rerun", { check: Schema.String }), Schema.TaggedStruct("Review", {})]) },
	RequestedSummary: {},
	AnsweredSummary: { reason: Schema.NullOr(Schema.String) },
	AnsweredPullRequest: { pr: Schema.String, request: Schema.String, reason: Schema.NullOr(Schema.String) },
	RequestedSuggestion: { id: Schema.String, accept: Schema.Boolean, value: Schema.String },
	SucceededSuggestion: {},
	FailedSuggestion: { id: Schema.String, reason: Schema.String },
	/** the header's copy action `id` put its value on the clipboard */
	Copied: { id: Schema.String },
	CopyFailed: { id: Schema.String },
})
type IssuePageMessage = typeof IssuePageMessage.Type

const reasonOf = (error: { readonly _tag: string; readonly reason?: string }) =>
	error._tag === "IssueRefused" && error.reason !== undefined ? error.reason : "This issue no longer exists."

/** A sub-issue: a new issue whose parent is this one, in its team, cycle and project. */
export class CreateSubIssue extends Command.Service<CreateSubIssue>()("issue-tracker/CreateSubIssue", {
	args: { request: Schema.String, title: Schema.String, description: Schema.String, values: Schema.Record(Schema.String, Value) },
	success: IssuePageMessage,
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ request, ...issue }) =>
		issues.create(issue).pipe(Effect.match({
			onSuccess: () => IssuePageMessage.SucceededCreateSubIssue({ request }),
			onFailure: ({ reason }) => IssuePageMessage.FailedCreateSubIssue({ request, reason }),
		}))))
}

/** Accepts an issue waiting in triage, from its page's banner. */
export class TriageFromPage extends Command.Service<TriageFromPage>()("issue-tracker/TriageFromPage", {
	args: { id: Schema.String, decision: TriageDecision },
	success: IssuePageMessage,
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, decision }) =>
		issues.triage(id, decision).pipe(Effect.match({
			onSuccess: () => IssuePageMessage.SucceededTriageIssue(),
			onFailure: (error) => IssuePageMessage.FailedTriageIssue({ reason: reasonOf(error) }),
		}))))
}

export class SaveDescription extends Command.Service<SaveDescription>()("issue-tracker/SaveDescription", {
	args: { id: Schema.String, blocks: Schema.Array(Block) },
	success: IssuePageMessage,
	mode: "switch",
	invalidates: () => [IssuesTag],
}) {
	// a save outlives the page: leaving right after typing (the blur saves) mustn't cancel it
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, blocks }) =>
		issues.describe(id, blocks).pipe(Effect.match({
			onSuccess: () => IssuePageMessage.SavedDescription(),
			onFailure: () => IssuePageMessage.FailedDescription({ reason: "This issue no longer exists, so the description wasn’t saved." }),
		}), Effect.uninterruptible)))
}

/** Saves the description still waiting on the autosave when the person leaves the issue. */
const SaveDescriptionOnLeave = SaveOnLeave(
	"IssuePage.SaveDescriptionOnLeave",
	Schema.Struct({ id: Schema.String, blocks: Schema.NullOr(Schema.Array(Block)) }),
	// the autosave's change, or what the editor holds that the page hasn't heard yet
	(node, { id, blocks }) => {
		const editor = node.querySelector("[data-editor]")
		const latest = (editor === null ? null : unsentBlocks(editor)) ?? blocks
		return latest === null ? null : { id, blocks: latest }
	},
	({ id, blocks }) =>
		Effect.gen(function* () {
			yield* (yield* Issues).keepDescription(id, blocks)
			yield* GetIssue.invalidate({ id })
		}),
)

/** A comment's write, answering its request once the issue reloads. */
const commented = (request: string, write: ReturnType<typeof ChangeComment.make>) =>
	write.pipe(
		Command.match({
			onSuccess: () => IssuePageMessage.SucceededComment({ request }),
			onFailure: (error) => IssuePageMessage.FailedComment({ request, reason: reasonOf(error) }),
		}),
		Command.afterRefetch("3 seconds"),
	)

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 1080, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box" },
	section: { display: "grid", gap: space.md, paddingTop: space.lg },
	sectionHead: { display: "flex", alignItems: "center", gap: space.md, minHeight: density.control },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	headCount: { color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	subscribe: { marginInlineStart: "auto" },
	saveError: { margin: 0, color: color.danger, fontSize: font.sm },
	subs: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	sub: {
		// no lines between sub-issues: an inset band, as in every list
		display: "flex", alignItems: "center", gap: space.md, minHeight: density.row, minWidth: 0, paddingInline: space.sm, borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":active": color.pressed, ["@media (hover: hover) and (pointer: fine)"]: { default: "transparent", ":hover": color.hover, ":active": color.pressed } },
		transitionProperty: "background-color", transitionDuration: { default: motion.hover, ["@media (hover: hover) and (pointer: fine)"]: { default: motion.hover, ":hover": "0s" } }, transitionTimingFunction: motion.ease,
	},
	subKey: { flexShrink: 0, color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	subTitle: {
		flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg, fontSize: font.sm, textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: corner.tag,
	},
	subAvatar: { flexShrink: 0 },
	glyph: { display: "inline-flex", flexShrink: 0 },
})

const IssuePageModel = Schema.Struct({
	outcomes: Schema.Array(Outcome),
	/** who else has this issue open */
	viewers: Schema.Array(Viewer),
	reacting: Schema.Array(Reacting),
	/** the description as the person is writing it; null until they change it */
	description: Schema.NullOr(Schema.Array(Block)),
	/** the description changed since it was last sent */
	unsaved: Schema.Boolean,
	/** changes to the description so far: each one restarts the autosave's wait */
	edits: Schema.Number,
	/** the description's history is open */
	history: Schema.Boolean,
	/** versions put back from the history: each draws the editor again from the restored blocks */
	restored: Schema.Number,
	saveError: Schema.NullOr(Schema.String),
	commentOutcomes: Schema.Array(Outcome),
	/** sub-issues created here and not yet listed, and the answers to each */
	subPending: Schema.Array(Schema.Struct({ request: Schema.String, title: Schema.String })),
	subOutcomes: Schema.Array(Outcome),
	linksOutcome: Schema.NullOr(Outcome),
	filesOutcome: Schema.NullOr(Outcome),
	/** each pull request's last request and the app's answer, by its id */
	pullOutcomes: Schema.Record(Schema.String, Outcome),
	/** the summary being written, and why the last try failed */
	summarizing: Schema.Boolean,
	summaryError: Schema.NullOr(Schema.String),
	/** why a triage suggestion's answer was refused, by suggestion */
	notices: Schema.Record(Schema.String, Schema.String),
})

const IssuePageProps = Schema.Struct({
	id: Schema.String,
	now: Schema.String,
	/** where the issue sits in the list it was opened from */
	position: Schema.NullOr(Schema.Struct({ label: Schema.String, index: Schema.Number, count: Schema.Number, previous: Schema.NullOr(Schema.String), next: Schema.NullOr(Schema.String) })),
})

const push = (route: IssueTrackerRoute) => Router.push(IssueTrackerRoute, route).pipe(Command.asNoop)

/** The rail's properties, in order: a relation shows once it holds an issue (Mod+K adds one). */

const editRequest = (model: { readonly outcomes: ReadonlyArray<unknown> }, key: string, value: Value) => `page:${model.outcomes.length}:${key}:${String(value)}`

/** An edit's answer, as the page's message for the request that made it. */
const edited = (request: string) => Command.match({
	onSuccess: () => IssuePageMessage.SucceededEditIssue({ request }),
	onFailure: (error: IssueRefused | IssueNotFound) => IssuePageMessage.FailedEditIssue({ request, reason: reasonOf(error) }),
})

export const IssuePageNoDeps = Html.component({
	name: "IssuePage",
	props: IssuePageProps,
	model: IssuePageModel,
	message: IssuePageMessage,
	events: PageEvents,
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true } },
	queries: {
		detail: { query: GetIssue, args: ({ props }) => ({ id: props.id }) },
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		suggestions: { query: ListSuggestions, args: () => ({}) },
	},
	restore: (model) => ({ ...model, outcomes: [], reacting: [], commentOutcomes: [], subPending: [], subOutcomes: [], linksOutcome: null, filesOutcome: null, pullOutcomes: {}, summarizing: false, summaryError: null, notices: {}, viewers: [] }),
}).make({
	init: () => ({ outcomes: [], reacting: [], description: null, unsaved: false, edits: 0, history: false, restored: 0, saveError: null, commentOutcomes: [], subPending: [], subOutcomes: [], linksOutcome: null, filesOutcome: null, pullOutcomes: {}, summarizing: false, summaryError: null, notices: {}, viewers: [] }),
	// autosave while the description has unsaved changes; `edits` in the key makes it a debounce
	subscriptions: ({ model, props }) => [
		model.unsaved && Subscription.make("IssuePage/autosave", model.edits, () =>
			Stream.fromEffect(Effect.as(Effect.sleep("1 second"), IssuePageMessage.BlurredDescription()))),
		// who else has this issue open, for as long as it's open
		Subscription.make("IssuePage/presence", props.id, (id) =>
			Stream.unwrap(Effect.map(Effect.service(Issues), (issues) => issues.presence(id))).pipe(Stream.map((viewers) => IssuePageMessage.ChangedPresence({ viewers })))),
	],
	update: {
		ChangedPresence: ($, { viewers }) => $.evolve({ viewers }),
		RequestedEdit: ($, { request, item, key, value }) => {
			const step = $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(EditIssue.make({ id: item, key, value }).pipe(edited(request), Command.afterRefetch("3 seconds")))
			// read before it lands, so the root's Undo can put it back
			const all = AsyncResult.getOrElse($.queries.issues, () => [])
			const change = changeOf([{ item, key, value }], all)
			if (change.length === 0) return step
			const id = changeToast(request)
			const fields = issueFieldsFor(AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace), all)
			return step.emit(PageEvents.Changed({ change, toast: id }))
				.send(ToastProvider, showToast({ id, title: (change.length === 1 ? editSaid(change[0]!) : undefined) ?? describeChange(change, fields, all, { one: "issue", other: "issues" }) }))
		},
		SucceededEditIssue: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEditIssue: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		EditedDescription: ($, { blocks }) => $.evolve({ description: blocks, unsaved: true, saveError: null, edits: (n) => n + 1 }),
		BlurredDescription: ($) => ($.model.unsaved && $.model.description !== null
			? $.evolve({ unsaved: false }).run(SaveDescription.make({ id: $.props.id, blocks: $.model.description }))
			: $.model),
		SavedDescription: ($) => $.model,
		FailedDescription: ($, { reason }) => $.evolve({ saveError: reason }),
		RequestedComment: ($, { request, thread, body, mentions }) =>
			$.run(commented(request, ChangeComment.make({ issue: $.props.id, change: { _tag: "Post", thread, body, mentions } }))),
		RequestedCommentReaction: ($, { comment, emoji, on }) => {
			const request = `react:${comment}:${emoji}:${$.model.reacting.length}:${on}`
			return $.evolve({ reacting: (all) => [...all, { request, comment, emoji, on }] })
				.run(commented(request, ChangeComment.make({ issue: $.props.id, change: { _tag: "React", comment, emoji, on } })))
		},
		RequestedEditComment: ($, { request, comment, body }) =>
			$.run(commented(request, ChangeComment.make({ issue: $.props.id, change: { _tag: "Edit", comment, body } }))),
		RequestedDeleteComment: ($, { request, comment }) =>
			$.run(commented(request, ChangeComment.make({ issue: $.props.id, change: { _tag: "Delete", comment } }))),
		PickedCommentAction: ($, { action, comment }) => {
			if (action === "copy-link") {
				const origin = typeof location === "undefined" ? "" : location.origin
				return $.run(CopyText.make({ text: commentLink(origin, $.props.id, comment) }).pipe(Command.map((copied) => IssuePageMessage.CopiedCommentLink({ copied }))))
			}
			const detail = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value : undefined
			const said = detail === undefined ? undefined : findComment(detail.threads, comment)
			if (action !== "new-issue" || detail === undefined || said === undefined) return $.model
			const { title, description, values } = issueFromComment(detail.issue, said)
			return $.emit(PageEvents.RequestedCreate({ values, text: { title, description } }))
		},
		CopiedCommentLink: ($, { copied }) => $.send(ToastProvider, showToast({ id: "comment-link", title: copiedToast(copied, "link to the comment") })),
		SucceededComment: ($, { request }) => $.evolve({ reacting: (all) => all.filter((r) => r.request !== request), commentOutcomes: (o) => [...o.slice(-40).filter((x) => x.request !== request), accepted(request)] }),
		FailedComment: ($, { request, reason }) => $.evolve({ reacting: (all) => all.filter((r) => r.request !== request), commentOutcomes: (o) => [...o.slice(-40).filter((x) => x.request !== request), refused(request, reason)] }),
		RequestedOpen: ($, { item }) => $.run(push(IssueTrackerRoute.Issue({ params: { id: item } }))),
		RequestedNewLabel: ($, { label }) => $.run(AddLabelTo.make({ name: label, items: [$.props.id] }).pipe(Command.match({
			onSuccess: () => IssuePageMessage.AddedLabel(),
			onFailure: ({ reason }) => IssuePageMessage.FailedNewLabel({ reason }),
		}))),
		AddedLabel: ($) => $.model,
		FailedNewLabel: ($, { reason }) => $.send(ToastProvider, showToast({ id: "new-label", title: reason })),
		Copied: ($, { id }) => $.send(ToastProvider, showToast({ id: `copied:${$.props.id}`, title: copiedTitle(id) })),
		CopyFailed: ($, { id }) => $.send(ToastProvider, showToast({ id: `copied:${$.props.id}`, title: copiedToast(false, id === "link" ? "link" : id === "id" ? "ID" : id === "branch" ? "branch name" : "text") })),
		ClickedDetailAction: ($, { action }) => (action === "accept"
			? $.run(TriageFromPage.make({ id: $.props.id, decision: { _tag: "Accept" } }).pipe(Command.afterRefetch("3 seconds")))
			: $.model),
		SucceededTriageIssue: ($) => $.model,
		SucceededCopy: ($, { id }) => $.send(ToastProvider, showToast({ id: `copied-issue:${id}`, title: `Made a copy: ${id}` }))
			.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		FailedWrite: ($, { reason }) => $.send(ToastProvider, showToast({ id: "issue-write", title: reason })),
		SucceededRemind: ($, { label }) => $.send(ToastProvider, showToast({ id: `remind:${$.props.id}`, title: `Back in your inbox ${label.toLowerCase()}` })),
		SucceededConvert: ($, { id, name }) => $.send(ToastProvider, showToast({ id: `converted:${$.props.id}`, title: `${$.props.id} is now the project ${name}` }))
			.run(push(IssueTrackerRoute.Project({ params: { id } }))),
		ClosedHistory: ($) => $.evolve({ history: false }),
		RestoredDescription: ($, { blocks }) => $.evolve({ history: false, description: blocks, unsaved: false, saveError: null, restored: (n) => n + 1 })
			.run(SaveDescription.make({ id: $.props.id, blocks }))
			.send(ToastProvider, showToast({ id: `restored:${$.props.id}`, title: "Restored an earlier description" })),
		FailedTriageIssue: ($, { reason }) => $.evolve({ saveError: reason }),
		// the row shows at once, and settles when the list comes back
		RequestedSubIssue: ($, { request, title, description, values }) =>
			$.evolve({ subPending: (p) => [...p, { request, title }], subOutcomes: (o) => [...o.slice(-20), pending(request)] })
				.run(CreateSubIssue.make({ request, title, description, values }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededCreateSubIssue: ($, { request }) => $.evolve({ subPending: (p) => p.filter((s) => s.request !== request), subOutcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedCreateSubIssue: ($, { request, reason }) => $.evolve({ subPending: (p) => p.filter((s) => s.request !== request), subOutcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		ClickedSubscribe: ($, { subscribed }) => {
			const issue = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.issue : undefined
			if (issue === undefined) return $.model
			const current = issueValues(issue).subscribers ?? []
			const value = subscribed ? [...current.filter((p) => p !== me.id), me.id] : current.filter((p) => p !== me.id)
			const request = editRequest($.model, "subscribers", value.join(","))
			return $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(EditIssue.make({ id: issue.id, key: "subscribers", value }).pipe(edited(request), Command.afterRefetch("3 seconds")))
		},
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
		RequestedLinks: ($, { request, change }) =>
			$.evolve({ linksOutcome: pending(request) }).run(
				ChangeLinks.make({ issue: $.props.id, change }).pipe(
					Command.match({
						onSuccess: () => IssuePageMessage.AnsweredLinks({ request, reason: null }),
						onFailure: (error) => IssuePageMessage.AnsweredLinks({ request, reason: reasonOf(error) }),
					}),
					Command.afterRefetch("3 seconds"),
				),
			),
		RequestedPullRequest: ($, { pr, request, change }) =>
			$.evolve({ pullOutcomes: (all) => ({ ...all, [pr]: pending(request) }) }).run(
				ChangePullRequest.make({ issue: $.props.id, pr, change }).pipe(
					Command.match({
						onSuccess: () => IssuePageMessage.AnsweredPullRequest({ pr, request, reason: null }),
						onFailure: (error) => IssuePageMessage.AnsweredPullRequest({ pr, request, reason: reasonOf(error) }),
					}),
				),
			),
		RequestedSummary: ($) => ($.model.summarizing ? $.model : $.evolve({ summarizing: true, summaryError: null }).run(
			SummarizeDiscussion.make({ issue: $.props.id }).pipe(Command.match({
				onSuccess: () => IssuePageMessage.AnsweredSummary({ reason: null }),
				onFailure: (error) => IssuePageMessage.AnsweredSummary({ reason: reasonOf(error) }),
			})),
		)),
		AnsweredSummary: ($, { reason }) => $.evolve({ summarizing: false, summaryError: reason }),
		AnsweredPullRequest: ($, { pr, request, reason }) => $.evolve({ pullOutcomes: (all) => ({ ...all, [pr]: reason === null ? accepted(request) : refused(request, reason) }) }),
		RequestedFiles: ($, { request, change }) =>
			$.evolve({ filesOutcome: pending(request) }).run(
				ChangeFiles.make({ issue: $.props.id, change }).pipe(
					Command.match({
						onSuccess: () => IssuePageMessage.AnsweredFiles({ request, reason: null }),
						onFailure: (error) => IssuePageMessage.AnsweredFiles({ request, reason: reasonOf(error) }),
					}),
					Command.afterRefetch("3 seconds"),
				),
			),
		AnsweredFiles: ($, { request, reason }) => $.evolve({ filesOutcome: reason === null ? accepted(request) : refused(request, reason) }),
		OpenedIssueFromText: ($, { id }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
		AnsweredLinks: ($, { request, reason }) => $.evolve({ linksOutcome: reason === null ? accepted(request) : refused(request, reason) }),
		RequestedSuggestion: ($, { id, accept, value }) =>
			$.evolve({ notices: Object.fromEntries(Object.entries($.model.notices).filter(([key]) => key !== id)) }).run(
				DecideSuggestion.make({ id, accept, value }).pipe(
					Command.match({ onSuccess: () => IssuePageMessage.SucceededSuggestion(), onFailure: ({ reason }) => IssuePageMessage.FailedSuggestion({ id, reason }) }),
					Command.afterRefetch("3 seconds"),
				),
			),
		SucceededSuggestion: ($) => $.model,
		FailedSuggestion: ($, { id, reason }) => $.evolve({ notices: (n) => ({ ...n, [id]: reason }) }),
		RequestedCommand: ($, { id }) => {
			const command = commandOf(id)
			const issue = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.issue : undefined
			// a command's edit takes the same path as one from the rail: a toast saying what changed, and Undo
			const write = (key: string, value: Value) => {
				if (issue === undefined) return $.model
				// a command's request id only has to be unique among this page's edits
				const request = editRequest($.model, key, Array.isArray(value) ? value.join(",") : value)
				const step = $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
					.run(EditIssue.make({ id: issue.id, key, value }).pipe(edited(request), Command.afterRefetch("3 seconds")))
				const all = AsyncResult.getOrElse($.queries.issues, () => [])
				const change = changeOf([{ item: issue.id, key, value }], all.some((i) => i.id === issue.id) ? all : [...all, issue])
				if (change.length === 0) return step
				const toast = changeToast(request)
				const fields = issueFieldsFor(AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace), all)
				return step.emit(PageEvents.Changed({ change, toast }))
					.send(ToastProvider, showToast({ id: toast, title: editSaid(change[0]!) ?? describeChange(change, fields, all, { one: "issue", other: "issues" }) }))
			}
			switch (command?._tag) {
				case "go": return $.run(push(command.route))
				case "create": return $.emit(PageEvents.RequestedCreate({ values: issue === undefined ? {} : { team: issueValues(issue).team ?? "web" } }))
				case "shortcuts": return $.emit(PageEvents.RequestedShortcuts())
				case "set": return write(command.key, command.value)
				case "toggle": {
					const current = issue?.values[command.key]
					const list = Array.isArray(current) ? current : []
					return write(command.key, list.includes(command.value) ? list.filter((v) => v !== command.value) : [...list, command.value])
				}
				case "relate": return issue === undefined ? $.model : write(command.key, relatedValue(issue, command.key, command.target))
				case "unrelate": return issue === undefined ? $.model
					: write(command.key, unrelatedValue(issue, command.key, command.target))
				case "archive": return issue === undefined ? $.model : write("archivedAt", command.on ? $.props.now : null)
				case "delete": return issue === undefined ? $.model : write("deletedAt", command.on ? $.props.now : null)
				case "copy": return issue === undefined ? $.model : $.run(CopyIssue.make({ id: issue.id }).pipe(Command.match({
					onSuccess: (copy) => IssuePageMessage.SucceededCopy({ id: copy.id }),
					onFailure: (e) => IssuePageMessage.FailedWrite({ reason: reasonOf(e) }),
				})))
				case "convert": return issue === undefined ? $.model : $.run(ConvertToProject.make({ id: issue.id }).pipe(Command.match({
					onSuccess: (project) => IssuePageMessage.SucceededConvert({ id: project.id, name: project.name }),
					onFailure: (e) => IssuePageMessage.FailedWrite({ reason: reasonOf(e) }),
				})))
				case "history": return $.evolve({ history: true })
				case "remind": return issue === undefined ? $.model : $.run(RemindAbout.make({ issue: issue.id, until: command.until }).pipe(Command.match({
					onSuccess: () => IssuePageMessage.SucceededRemind({ label: command.label }),
					onFailure: (e) => IssuePageMessage.FailedWrite({ reason: reasonOf(e) }),
				})))
				default: return $.model
			}
		},
	},
	view: (h, model) => {
		const { outcomes } = model
		const result = h.queries.detail
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const { states } = workspace
		const fields = issueFieldsFor(workspace, issues)
		const issue = AsyncResult.isSuccess(result) ? result.value.issue : undefined
		const team = teamIn(workspace, issue === undefined ? "" : (issueValues(issue).team ?? ""))
		const teamHref = team === undefined ? IssueTrackerRoute.print(IssueTrackerRoute.Issues()) : IssueTrackerRoute.print(IssueTrackerRoute.Team({ params: { team: team.id } }))
		const position = h.props.position
		const detail = ({ issue, description, threads, activity, links, pullRequests, summary, files }: IssueDetail) => {
			const comments = commentCount(threads)
			const newSince = summary === null ? 0 : comments - summary.comments
			const children = issues.filter((i) => i.values["parent"] === issue.id)
			const closed = children.filter((i) => isClosed(states, i)).length
			const subscribers = issueValues(issue).subscribers ?? []
			const subscribed = subscribers.includes(me.id)
			const duplicate = typeof issue.values["duplicateOf"] === "string" ? issue.values["duplicateOf"] : null
			const banner = isDeleted(issue)
				? { tone: "danger" as const, text: deletedBanner(issue, h.props.now), action: { id: commandId({ _tag: "delete", on: false }), label: "Restore" } }
				: isArchived(issue)
				? { tone: "neutral" as const, text: "Archived. It's out of every list until it's unarchived.", action: { id: commandId({ _tag: "archive", on: false }), label: "Unarchive" } }
				: inTriage(states, issue)
				? { tone: "warning" as const, text: `Waiting in triage${issueValues(issue).source == null ? "" : `, from ${issueValues(issue).source}`}.`, action: { id: "accept", label: "Accept" } }
				: duplicate !== null ? { tone: "neutral" as const, text: `Closed as a duplicate of ${duplicate}.`, action: { id: commandId({ _tag: "unrelate", key: "duplicateOf", target: duplicate }), label: "Remove duplicate" } } : null
			return Detail(h, {
				key: issue.id,
				props: {
					record: issue, fields, panel: issuePanel(issue), outcomes, titleEditable: true, undoKeys: false, shortcuts: issueShortcuts, banner,
					...(canArchive(states, issue) ? { actions: [{ id: commandId({ _tag: "archive", on: true }), label: "Archive" }] } : {}),
					more: issueMore(issue, h.props.now),
					agentId: `issue-tracker-issue:${issue.id}`, locale: localeOf(h, undefined) ?? "en-US", today: h.props.now.slice(0, 10),
					...(position === null ? {} : { position: { index: position.index, count: position.count, previous: position.previous, next: position.next } }),
				},
				slots: {
					body: h.div.onMount(SaveDescriptionOnLeave({ id: issue.id, blocks: model.unsaved ? model.description : null })).children(
						ViewingNow(h, { viewers: model.viewers }),
						RichEditor(h, {
							key: `description:${issue.id}:${model.restored}`,
							id: `issue-${issue.id}-description`,
							label: "Description",
							blocks: model.description ?? description,
							density: "compact",
							people: members,
							issues: issues.filter((i) => i.id !== issue.id),
							teamKeys: issueKeysOf(issues),
							emptyPlaceholder: "Add a description…",
							placeholder: "Add description…",
							onChange: (blocks) => IssuePageMessage.EditedDescription({ blocks }),
							onBlur: () => IssuePageMessage.BlurredDescription(),
							onOpenIssue: (id) => IssuePageMessage.OpenedIssueFromText({ id }),
						}),
						model.saveError !== null && h.p.attrs({ role: "alert", ...sx(styles.saveError) }).children(model.saveError),
					),
					activity: [
						TriageSuggestions(h, {
							issue: issue.id,
							suggestions: AsyncResult.getOrElse(h.queries.suggestions, () => []),
							notices: model.notices,
							onDecide: (id, accept, value) => IssuePageMessage.RequestedSuggestion({ id, accept, value }),
						}),
						duplicate === null && SimilarList(h, {
							items: similarIssues(issues, states, issue.title, toMarkdown(description), issue),
							headingLevel: 2,
							onMark: (target) => IssuePageMessage.RequestedCommand({ id: commandId({ _tag: "relate", key: "duplicateOf", target }) }),
						}),
						h.section.attrs({ "aria-labelledby": `issue-${issue.id}-subs`, ...sx(styles.section) }).children(
							h.div.attrs(sx(styles.sectionHead)).children(
								h.h2.attrs({ id: `issue-${issue.id}-subs`, ...sx(styles.heading) }).children("Sub-issues"),
								children.length > 0 && ProgressCircle(h, { value: closed, max: children.length, size: "sm", label: "Sub-issues done", showLabel: false }),
								children.length > 0 && h.span.attrs(sx(styles.headCount)).children(`${closed}/${children.length}`),
							),
							(children.length > 0 || model.subPending.length > 0) && h.ul.attrs({ "aria-label": `Sub-issues of ${issue.id}`, ...sx(styles.subs) }).children(
								...children.map((child) => SubIssueRow(h, child, states)),
								...model.subPending.map((sub) => h.li.key(`pending:${sub.request}`).attrs({ "aria-busy": "true", ...sx(styles.sub) }).children(
									h.span.attrs(sx(styles.subKey)).children("…"),
									h.span.attrs(sx(styles.subTitle)).children(sub.title),
								)),
							),
							InlineCreate(h, {
								key: `sub:${issue.id}`,
								props: { id: issue.id, label: "Add sub-issue", placeholder: "Sub-issue title", describe: true, ...subIssueStart(issue, fields, states), outcomes: model.subOutcomes },
								onEmit: { RequestedCreate: (e) => IssuePageMessage.RequestedSubIssue(e) },
							}),
						),
						h.section.attrs({ "aria-labelledby": `issue-${issue.id}-files`, ...sx(styles.section) }).children(
							h.h2.attrs({ id: `issue-${issue.id}-files`, ...sx(styles.heading) }).children("Files"),
							RecordFiles(h, {
								key: `files:${issue.id}`,
								props: { id: issue.id, files, can: ["add", "remove"], outcome: model.filesOutcome },
								onEmit: only({
									RequestedAdd: ({ request, files: added }) => IssuePageMessage.RequestedFiles({ request, change: { _tag: "Add", files: added } }),
									RequestedRemove: ({ request, file }) => IssuePageMessage.RequestedFiles({ request, change: { _tag: "Remove", file } }),
								}),
							}),
						),
						pullRequests.length > 0 && h.section.attrs({ "aria-labelledby": `issue-${issue.id}-pulls`, ...sx(styles.section) }).children(
							h.h2.attrs({ id: `issue-${issue.id}-pulls`, ...sx(styles.heading) }).children("Pull requests"),
							...pullRequests.map((pr) => PullRequestCard(h, {
								key: `pr:${pr.id}`,
								props: {
									...pr,
									mergeable: "clean",
									mergeLabel: "Squash and merge",
									attribution: pr.author,
									can: ["review", "merge", "rerun"],
									reviewLabel: "Request review",
									outcome: model.pullOutcomes[pr.id] ?? null,
									agentId: `issue-pr:${pr.id}`,
								},
								onEmit: only({
									RequestedMerge: () => IssuePageMessage.RequestedPullRequest({ pr: pr.id, request: "merge", change: { _tag: "Merge" } }),
									RequestedRerun: ({ check }) => IssuePageMessage.RequestedPullRequest({ pr: pr.id, request: `rerun:${check}`, change: { _tag: "Rerun", check } }),
									RequestedReview: () => IssuePageMessage.RequestedPullRequest({ pr: pr.id, request: "review", change: { _tag: "Review" } }),
								}),
							})),
						),
						h.section.attrs({ "aria-labelledby": `issue-${issue.id}-links`, ...sx(styles.section) }).children(
							h.h2.attrs({ id: `issue-${issue.id}-links`, ...sx(styles.heading) }).children("Links"),
							RecordLinks(h, {
								key: `links:${issue.id}`,
								props: { id: issue.id, links, can: ["attach", "detach"], outcome: model.linksOutcome },
								onEmit: only({
									RequestedAttach: ({ request, url, title }) => IssuePageMessage.RequestedLinks({ request, change: { _tag: "Attach", url, title } }),
									RequestedDetach: ({ request, link }) => IssuePageMessage.RequestedLinks({ request, change: { _tag: "Detach", link } }),
								}),
							}),
						),
						h.section.attrs({ "aria-labelledby": `issue-${issue.id}-activity`, ...sx(styles.section) }).children(
							h.div.attrs(sx(styles.sectionHead)).children(
								h.h2.attrs({ id: `issue-${issue.id}-activity`, ...sx(styles.heading) }).children("Activity"),
								h.button
									.attrs({
										type: "button", "aria-pressed": `${subscribed}`,
										title: subscribed ? "You hear about every change" : `${subscribers.length === 0 ? "Nobody" : subscribers.map(personName).join(", ")} hears about changes`,
										...sx(...buttonStyle({ size: "sm", emphasis: "ghost", style: styles.subscribe })),
									})
									.on("click", IssuePageMessage.ClickedSubscribe({ subscribed: !subscribed }))
									.children(subscribed ? "Unsubscribe" : "Subscribe"),
							),
							Activity(h, { key: `activity:${issue.id}`, props: {
								label: `History of ${issue.id}`, entries: activity, now: h.props.now, presentation: "compact", locale: localeOf(h, undefined) ?? "en-US",
							} }),
						),
						h.section.attrs({ "aria-labelledby": `issue-${issue.id}-comments`, ...sx(styles.section) }).children(
							h.h2.attrs({ id: `issue-${issue.id}-comments`, ...sx(styles.heading) }).children("Comments"),
							comments >= 2 && Summary(h, {
								key: `summary:${issue.id}`,
								props: {
									id: issue.id,
									agentId: `issue-summary:${issue.id}`,
									title: "Discussion summary",
									status: model.summarizing ? "waiting" : model.summaryError !== null ? "failed" : summary === null ? "idle" : "succeeded",
									text: summary?.text ?? "",
									sources: summary?.sources ?? [],
									...(summary === null ? {} : { generatedAt: summary.generatedAt, now: h.props.now }),
									...(newSince > 0 ? { stale: true, staleReason: newSince === 1 ? "1 new comment since" : `${newSince} new comments since` } : {}),
									...(model.summaryError === null ? {} : { notice: model.summaryError }),
									can: ["regenerate"],
									collapseAfter: 600,
								},
								onEmit: only({
									RequestedGenerate: () => IssuePageMessage.RequestedSummary(),
									RequestedRegenerate: () => IssuePageMessage.RequestedSummary(),
								}),
							}),
							Comments(h, {
								key: `comments:${issue.id}`,
								props: {
									label: `Comments on ${issue.id}`,
									agentId: `issue-tracker-comments:${issue.id}`,
									threads: withReacting(threads, model.reacting, meActor.name),
									me: meActor,
									mentionables: mentionable,
									can: ["comment", "react"],
									outcomes: model.commentOutcomes,
									now: h.props.now,
									locale: localeOf(h, undefined) ?? "en-US",
									empty: "",
									more: commentMenu,
								},
								onEmit: only({
									RequestedPost: ({ request, thread, body, mentions }) => IssuePageMessage.RequestedComment({ request, thread, body, mentions }),
									RequestedReaction: ({ comment, emoji, on }) => IssuePageMessage.RequestedCommentReaction({ comment, emoji, on }),
									RequestedEdit: ({ request, comment, body }) => IssuePageMessage.RequestedEditComment({ request, comment, body }),
									RequestedDelete: ({ request, comment }) => IssuePageMessage.RequestedDeleteComment({ request, comment }),
									RequestedAction: ({ action, comment }) => IssuePageMessage.PickedCommentAction({ action, comment }),
								}),
							}),
						),
					],
				},
				onEmit: {
					RequestedOpen: ({ item }) => IssuePageMessage.RequestedOpen({ item }),
					RequestedEdit: (e) => IssuePageMessage.RequestedEdit(e),
					RequestedNewChoice: ({ key, label }) => (key === "labels" ? IssuePageMessage.RequestedNewLabel({ label }) : undefined),
					// Archive, Unarchive and Remove duplicate are the command menu's own commands
					RequestedAction: ({ action }) => (commandOf(action) === undefined ? IssuePageMessage.ClickedDetailAction({ action }) : IssuePageMessage.RequestedCommand({ id: action })),
				},
			})
		}
		return h.div.attrs(sx(frame.page)).children(Toaster(h, { style: frame.page, children: [h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: team?.name ?? "Issues", href: teamHref }, { label: issue?.id ?? h.props.id.toUpperCase() }],
				actions: issue === undefined ? [] : [
					CopyActions(h, {
						key: `copy:${issue.id}`,
						props: { label: "Copy", items: issueCopyActions(issue, `${typeof location === "undefined" ? "" : location.origin}${IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: issue.id } }))}`) },
						onEmit: { Copied: ({ id }) => IssuePageMessage.Copied({ id }), CopyFailed: ({ id }) => IssuePageMessage.CopyFailed({ id }) },
					}),
					FavoriteStar(h, { key: `favorite:${issue.id}`, props: { kind: "issue", target: issue.id, label: `${issue.id} ${issue.title}` } }),
				] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(Option.exists(AsyncResult.error(result), (e) => e._tag === "IssueNotFound")
				? EmptyState(h, { headingLevel: 2, title: "This issue doesn’t exist", hint: "It may have been deleted, or the link is mistyped.",
					actions: [h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issues()) }).children("Back to issues")] })
				: AsyncResult.isSuccess(result) ? detail(result.value) : QueryView(h, result, {
				label: "Loading issue",
				fill: true,
				loading: () => SkeletonList(h, { label: "Loading issue", shape: "text", count: 6 }),
				copy: { Unreachable: "Couldn’t load this issue." },
				retry: IssuePageMessage.ClickedRetry(),
				// the page draws the issue itself: its Detail needs services the generic ready slot can’t carry
				ready: () => null,
			}))),
			TrackerCommands(h, {
				placeholder: issue === undefined ? "Search or jump to…" : "Change, search or jump to…",
				context: issue === undefined ? null : `${issue.id} ${issue.title}`,
				...(issue === undefined ? {} : { focusGroup: ISSUE_GROUP }),
				commands: issue === undefined
					? navigationCommands(issues, views, workspace, h.props.now)
					: joinCommands(issueCommands(issue, fields, issues, canArchive(states, issue) ? "archive" : isArchived(issue) ? "unarchive" : null), navigationCommands(issues, views, workspace, h.props.now)),
				onCommand: (id) => IssuePageMessage.RequestedCommand({ id }),
			}),
			model.history && DescriptionHistory(h, {
				key: `history:${h.props.id}`,
				props: { issue: h.props.id, now: h.props.now },
				onEmit: { RequestedClose: () => IssuePageMessage.ClosedHistory(), RequestedRestore: ({ blocks }) => IssuePageMessage.RestoredDescription({ blocks }) },
			}),
		)] }))
	},
})

/** One sub-issue: its status, key, title (a link) and assignee. */
const SubIssueRow = (h: Html.H<IssuePageMessage>, issue: Item, states: ReadonlyArray<WorkflowState>) => {
	const glyph = statusGlyph(states, issueValues(issue).status)
	const assignee = typeof issue.values["assignee"] === "string" ? issue.values["assignee"] : null
	return h.li.key(issue.id).attrs(sx(styles.sub)).children(
		glyph !== undefined && h.span.attrs(sx(styles.glyph)).children(GlyphView(h, glyph)),
		h.span.attrs(sx(styles.subKey)).children(issue.id),
		h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: issue.id } })), ...sx(styles.subTitle) }).children(issue.title),
		assignee !== null && h.span.attrs(sx(styles.subAvatar)).children(Avatar(h, { id: assignee, name: personName(assignee), size: "xs" })),
	)
}

export const IssuePage = IssuePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetIssue.layer, ListIssues.layer, ListViews.layer, GetWorkspace.layer, EditIssue.layer, CreateSubIssue.layer, TriageFromPage.layer, SaveDescription.layer, ChangeComment.layer, ChangeLinks.layer, ChangeFiles.layer, ChangePullRequest.layer, SummarizeDiscussion.layer, ListSuggestions.layer, DecideSuggestion.layer, AddLabelTo.layer, CopyIssue.layer, RemindAbout.layer, ConvertToProject.layer).pipe(Layer.provideMerge(IssuesLive)),
))
