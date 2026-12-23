import * as Native from "@effect/ui-native/Native"
import { RecordFile } from "../../../../RecordFiles.core.ts"
import { RecordFiles } from "../../../../native/RecordFiles.ts"
import { Command, Component, Router, Subscription, UiSchema } from "effect/ui"
import { Effect, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Block, toMarkdown } from "../../../../Blocks.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Edit } from "../../../../domain/RecordQuery.ts"
import { Value } from "../../../../domain/Record.ts"
import { changeOf, describeChange } from "../../../../domain/EditHistory.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { Comments } from "../../../../native/Comments.ts"
import { CopyActions } from "../../../../native/CopyActions.ts"
import { CopyText } from "../../../../Clipboard.ts"
import { deviceClipboard } from "../../../../native/Clipboard.ts"
import { commentLink, commentMenu, findComment, issueFromComment } from "../../components/commentMenu.ts"
import { copiedToast } from "../../components/rowMenu.ts"
import { NewIssueText } from "../../components/scope.ts"
import { NewIssue } from "./NewIssue.ts"
import { Detail } from "../../../../native/Detail.ts"
import { Prose } from "../../../../native/Prose.ts"
import { RichEditor } from "../RichEditor.ts"
import { issueKeysOf } from "../../rich-text.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { since } from "../../../shared/clock.ts"
import { subIssueStart, statusGlyph, commentCount, copiedTitle, editSaid, unrelatedValue, type IssueDetail, issueCopyActions, issueFieldsFor, issuePanel, meActor, members, mergeProblem, pullRequestLine } from "../../domain/Issue.ts"
import { canArchive, emptyWorkspace, isArchived, isClosed, isDeleted, teamIn } from "../../domain/Workspace.ts"
import { issueValues } from "../../domain/IssueValues.ts"
import { InlineCreate } from "../../../../native/InlineCreate.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { ProgressCircle } from "../../../../native/Progress.ts"
import { a11yState } from "../../../../native/AccessibilityState.ts"
import { deletedBanner } from "../../archive.ts"
import { GetIssue } from "../../queries/GetIssue.ts"
import { SaveOnLeave } from "../../../shared/native/leave.ts"
import { Issues } from "../../services/Issues.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { ConvertToProject, CopyIssue, RemindAbout, AddLabelTo, CreateIssue, ChangeComment, ChangeFiles, DescribeIssue, ChangeLinks, ChangePullRequest, SummarizeDiscussion, DecideSuggestion, EditIssue } from "../../writes.ts"
import { RecordLinks } from "../../../../native/RecordLinks.ts"
import { Open } from "@effect/ui-native/kit/Linking"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Button } from "../../../../native/Button.ts"
import { Reacting, withReacting } from "../../domain/Reacting.ts"
import { ListSuggestions } from "../../queries/ListSuggestions.ts"
import { TriageSuggestions } from "../suggestions.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { commandOf, issueMore } from "../../commands.ts"
import { DescriptionHistory } from "./DescriptionHistory.ts"
import { similarIssues } from "../../domain/Similar.ts"
import { SimilarList } from "../../../../native/SimilarList.ts"

// One issue on a phone, pushed over its list: the title and the fields as rows, then the description
// and what happened, then the comments, where @ mentions a teammate. A tap on a field edits it in a
// sheet; the new value shows at once, and a refusal (Done needs an estimate) puts the old one back
// and says why.

const IssueMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	/** a name typed into the labels sheet that no label has */
	RequestedNewLabel: { label: Schema.String },
	FailedNewLabel: { reason: Schema.String },
	AddedLabel: {},
	RequestedEdit: Edit.fields,
	SucceededEdit: { request: Schema.String },
	FailedEdit: { request: Schema.String, reason: Schema.String },
	RequestedComment: { request: Schema.String, thread: Schema.NullOr(Schema.String), body: Schema.String, mentions: Schema.Array(Schema.String) },
	RequestedReaction: { comment: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	RequestedEditComment: { request: Schema.String, comment: Schema.String, body: Schema.String },
	RequestedDeleteComment: { request: Schema.String, comment: Schema.String },
	RequestedLinks: { request: Schema.String, change: Schema.Union([
		Schema.TaggedStruct("Attach", { url: Schema.String, title: Schema.String }),
		Schema.TaggedStruct("Detach", { link: Schema.String }),
	]) },
	AnsweredLinks: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	RequestedFiles: { request: Schema.String, change: Schema.Union([
		Schema.TaggedStruct("Add", { files: Schema.Array(RecordFile) }),
		Schema.TaggedStruct("Remove", { file: Schema.String }),
	]) },
	AnsweredFiles: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	PressedLink: { url: Schema.String },
	/** a copy action `id` put its value on the clipboard */
	Copied: { id: Schema.String },
	CopyFailed: { id: Schema.String },
	/** an item of a comment's "…" menu */
	PickedCommentAction: { action: Schema.String, comment: Schema.String },
	CopiedCommentLink: { copied: Schema.Boolean },
	ClosedNewIssue: {},
	PressedIssue: { id: Schema.String },
	EditedDescription: { blocks: Schema.Array(Block) },
	/** a second after the last keystroke: time to save */
	PausedDescription: {},
	SavedDescription: {},
	FailedDescription: { reason: Schema.String },
	PressedMerge: { pr: Schema.String },
	PressedSummarize: {},
	AnsweredSummary: { reason: Schema.NullOr(Schema.String) },
	AnsweredMerge: { pr: Schema.String, reason: Schema.NullOr(Schema.String) },
	DecidedSuggestion: { id: Schema.String, accept: Schema.Boolean, value: Schema.String },
	RequestedSubIssue: { request: Schema.String, title: Schema.String, description: Schema.String, values: Schema.Record(Schema.String, Schema.NullOr(Schema.String)) },
	AnsweredSubIssue: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	PressedCopy: {},
	SucceededCopy: { id: Schema.String },
	PressedRemind: { until: Schema.String, label: Schema.String },
	SucceededRemind: { label: Schema.String },
	PressedConvert: {},
	SucceededConvert: { id: Schema.String, name: Schema.String },
	PressedHistory: {},
	ClosedHistory: {},
	RestoredDescription: { blocks: Schema.Array(Block) },
	FailedWrite: { reason: Schema.String },
	SucceededSuggestion: {},
	FailedSuggestion: { id: Schema.String, reason: Schema.String },
})

// a phone has no address bar: a copied link points at the workspace's web app
const WEB = "https://northstar.example"

/** The edit that puts a value back, carried in its toast's id so the app's Undo can send it. */
const UndoEdit = /* @__PURE__ */ Schema.fromJsonString(Schema.Struct({ item: Schema.String, key: Schema.String, value: Value }))
const UNDO = "undo-edit:"
export const undoToastId = (edit: typeof UndoEdit.Type) => `${UNDO}${Schema.encodeSync(UndoEdit)(edit)}`
/** The edit an Undo toast puts back, or undefined for another toast. */
export const undoOf = (toast: string) => (toast.startsWith(UNDO) ? Option.getOrUndefined(Schema.decodeUnknownOption(UndoEdit)(toast.slice(UNDO.length))) : undefined)

const reasonOf = (e: { readonly _tag: string; readonly reason?: string }) =>
	e._tag === "IssueRefused" && e.reason !== undefined ? e.reason : "This issue no longer exists."

const IssueProps = Schema.Struct({ id: Schema.String, now: Schema.String })

const decideSuggestion = <M>(id: string, accept: boolean, value: string, ok: NoInfer<M>, failed: (reason: string) => M) =>
	DecideSuggestion.make({ id, accept, value }).pipe(
		Command.match({ onSuccess: () => ok, onFailure: ({ reason }) => failed(reason) }),
		Command.afterRefetch("3 seconds"),
	)


const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	// Detail pads itself to the screen's gutter
	content: { paddingBottom: t.space.xxl },
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	body: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	empty: { ...t.type.body, color: t.color.faint },
	entry: { ...t.type.body, color: t.color.muted },
	who: { color: t.color.fg, fontWeight: t.weight.medium },
	pull: { gap: t.space.xs, paddingVertical: t.space.sm, alignItems: "flex-start" },
	pullTitle: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	pressed: { opacity: t.state.pressed },
	summary: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, alignItems: "flex-start" },
	error: { ...t.type.meta, color: t.color.danger },
	subHead: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	count: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	subs: { marginHorizontal: -t.space.sm },
	sub: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row, paddingHorizontal: t.space.sm, borderRadius: t.corner.control, borderCurve: "continuous" },
	subPressed: { backgroundColor: t.color.hover },
	subKey: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	subTitle: { ...t.type.body, color: t.color.fg, flex: 1 },
} as const))

/** A comment's write, answering its request: accepted, or refused with the service's reason. */
const answer = (request: string, write: ReturnType<typeof ChangeComment.make>) =>
	write.pipe(Command.match({
		onSuccess: () => IssueMessage.SucceededEdit({ request }),
		onFailure: (e) => IssueMessage.FailedEdit({ request, reason: reasonOf(e) }),
	}))

/** Saves the description still waiting on the autosave as the person goes Back. */
const SaveDescriptionOnLeave = SaveOnLeave(
	"IssueScreen.SaveDescriptionOnLeave",
	Schema.Struct({ id: Schema.String, blocks: Schema.NullOr(Schema.Array(Block)) }),
	({ id, blocks }) => (blocks === null ? null : { id, blocks }),
	Effect.fnUntraced(function* ({ id, blocks }) {
		yield* (yield* Issues).keepDescription(id, blocks)
		yield* GetIssue.invalidate({ id })
	}),
)

export const IssueScreen = Native.component({
	name: "IssueScreen",
	props: IssueProps,
	model: Schema.Struct({ outcomes: Schema.Array(Outcome), reacting: Schema.Array(Reacting), linksOutcome: Schema.NullOr(Outcome), filesOutcome: Schema.NullOr(Outcome),
		/** the pull request merging, and the app's refusal */
		merging: Schema.NullOr(Schema.String), mergeError: Schema.NullOr(Schema.String),
		summarizing: Schema.Boolean, summaryError: Schema.NullOr(Schema.String), notices: Schema.Record(Schema.String, Schema.String),
		/** the description as typed, until it's saved and read back; `edits` keys the autosave's pause */
		description: Schema.NullOr(Schema.Array(Block)), unsaved: Schema.Boolean, edits: Schema.Number, saveError: Schema.NullOr(Schema.String),
		/** the description's history is open; `restored` counts versions put back, each drawing the editor again */
		history: Schema.Boolean, restored: Schema.Number,
		/** sub-issues on their way, and the answers to each */
		subPending: Schema.Array(Schema.Struct({ request: Schema.String, title: Schema.String })), subOutcomes: Schema.Array(Outcome),
		/** a new issue started from a comment, open in its sheet; `n` starts each one afresh */
		fromComment: Schema.NullOr(Schema.Struct({ n: Schema.Number, text: NewIssueText, values: Schema.Record(Schema.String, Value) })) }),
	message: IssueMessage,
	reads: { theme: themeSource },
	queries: {
		detail: { query: GetIssue, args: ({ props }) => ({ id: props.id }) },
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		suggestions: { query: ListSuggestions, args: () => ({}) },
	},
}).make({
	init: () => ({ outcomes: [], reacting: [], linksOutcome: null, filesOutcome: null, merging: null, mergeError: null, summarizing: false, summaryError: null, notices: {}, description: null, unsaved: false, edits: 0, saveError: null, history: false, restored: 0, subPending: [], subOutcomes: [], fromComment: null }),
	subscriptions: ({ model }) => [
		model.unsaved && Subscription.make("IssueScreen/autosave", model.edits, () =>
			Stream.fromEffect(Effect.as(Effect.sleep("1 second"), IssueMessage.PausedDescription()))),
	],
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		// every edit says what changed in a toast whose Undo puts the old value back
		RequestedEdit: ($, { request, item, key, value }) => {
			const step = $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(
				EditIssue.make({ id: item, key, value }).pipe(Command.match({
					onSuccess: () => IssueMessage.SucceededEdit({ request }),
					onFailure: (e) => IssueMessage.FailedEdit({ request, reason: reasonOf(e) }),
				})),
			)
			const issue = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.issue : undefined
			const all = AsyncResult.getOrElse($.queries.issues, () => [])
			const records = issue === undefined || all.some((i) => i.id === issue.id) ? all : [...all, issue]
			const [change] = changeOf([{ item, key, value }], records)
			if (change === undefined) return step
			const fields = issueFieldsFor(AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace), all)
			const title = editSaid(change) ?? describeChange([change], fields, records, { one: "issue", other: "issues" })
			return step.send(ToastProvider, showToast({ id: undoToastId({ item, key, value: change.before }), title }))
		},
		SucceededEdit: ($, { request }) => $.evolve({ reacting: (all) => all.filter((r) => r.request !== request), outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEdit: ($, { request, reason }) => $.evolve({ reacting: (all) => all.filter((r) => r.request !== request), outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		RequestedComment: ($, { request, thread, body, mentions }) => $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(answer(request, ChangeComment.make({ issue: $.props.id, change: { _tag: "Post", thread, body, mentions } }))),
		RequestedReaction: ($, { comment, emoji, on }) => {
			const request = `react:${comment}:${emoji}:${$.model.reacting.length}:${on}`
			return $.evolve({ reacting: (all) => [...all, { request, comment, emoji, on }] })
				.run(answer(request, ChangeComment.make({ issue: $.props.id, change: { _tag: "React", comment, emoji, on } })).pipe(Command.afterRefetch("3 seconds")))
		},
		RequestedEditComment: ($, { request, comment, body }) => $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(answer(request, ChangeComment.make({ issue: $.props.id, change: { _tag: "Edit", comment, body } }))),
		DecidedSuggestion: ($, { id, accept, value }) =>
			$.evolve({ notices: Object.fromEntries(Object.entries($.model.notices).filter(([key]) => key !== id)) }).run(
				decideSuggestion<typeof IssueMessage.Type>(id, accept, value, IssueMessage.SucceededSuggestion(), (reason) => IssueMessage.FailedSuggestion({ id, reason })),
			),
		SucceededSuggestion: ($) => $.model,
		// the row shows at once, and settles when the list comes back
		RequestedSubIssue: ($, { request, title, description, values }) =>
			$.evolve({ subPending: (p) => [...p, { request, title }], subOutcomes: (o) => [...o.slice(-20), pending(request)] }).run(
				CreateIssue.make({ issue: { title, values, ...(description === "" ? {} : { description }) } }).pipe(
					Command.match({ onSuccess: () => IssueMessage.AnsweredSubIssue({ request, reason: null }), onFailure: ({ reason }) => IssueMessage.AnsweredSubIssue({ request, reason }) }),
					Command.afterRefetch("3 seconds"),
				),
			),
		AnsweredSubIssue: ($, { request, reason }) => $.evolve({
			subPending: (p) => p.filter((x) => x.request !== request),
			subOutcomes: (o) => [...o.filter((x) => x.request !== request), reason === null ? accepted(request) : refused(request, reason)],
		}),
		FailedSuggestion: ($, { id, reason }) => $.evolve({ notices: (n) => ({ ...n, [id]: reason }) }),
		RequestedLinks: ($, { request, change }) =>
			$.evolve({ linksOutcome: pending(request) }).run(
				ChangeLinks.make({ issue: $.props.id, change }).pipe(
					Command.match({
						onSuccess: () => IssueMessage.AnsweredLinks({ request, reason: null }),
						onFailure: (e) => IssueMessage.AnsweredLinks({ request, reason: reasonOf(e) }),
					}),
					Command.afterRefetch("3 seconds"),
				),
			),
		RequestedFiles: ($, { request, change }) =>
			$.evolve({ filesOutcome: pending(request) }).run(
				ChangeFiles.make({ issue: $.props.id, change }).pipe(
					Command.match({
						onSuccess: () => IssueMessage.AnsweredFiles({ request, reason: null }),
						onFailure: (e) => IssueMessage.AnsweredFiles({ request, reason: reasonOf(e) }),
					}),
					Command.afterRefetch("3 seconds"),
				),
			),
		AnsweredFiles: ($, { request, reason }) => $.evolve({ filesOutcome: reason === null ? accepted(request) : refused(request, reason) }),
		AnsweredLinks: ($, { request, reason }) => $.evolve({ linksOutcome: reason === null ? accepted(request) : refused(request, reason) }),
		PressedMerge: ($, { pr }) => ($.model.merging !== null ? $.model : $.evolve({ merging: pr, mergeError: null }).run(
			ChangePullRequest.make({ issue: $.props.id, pr, change: { _tag: "Merge" } }).pipe(Command.match({
				onSuccess: () => IssueMessage.AnsweredMerge({ pr, reason: null }),
				onFailure: (error) => IssueMessage.AnsweredMerge({ pr, reason: reasonOf(error) }),
			})),
		)),
		PressedSummarize: ($) => ($.model.summarizing ? $.model : $.evolve({ summarizing: true, summaryError: null }).run(
			SummarizeDiscussion.make({ issue: $.props.id }).pipe(Command.match({
				onSuccess: () => IssueMessage.AnsweredSummary({ reason: null }),
				onFailure: (error) => IssueMessage.AnsweredSummary({ reason: reasonOf(error) }),
			})),
		)),
		AnsweredSummary: ($, { reason }) => $.evolve({ summarizing: false, summaryError: reason }),
		AnsweredMerge: ($, { reason }) => $.evolve({ merging: null, mergeError: reason }),
		PressedLink: ($, { url }) => $.run(Open.make({ url }).pipe(Command.asNoop)),
		RequestedNewLabel: ($, { label }) => $.run(AddLabelTo.make({ name: label, items: [$.props.id] }).pipe(Command.match({
			onSuccess: () => IssueMessage.AddedLabel(),
			onFailure: ({ reason }) => IssueMessage.FailedNewLabel({ reason }),
		}))),
		AddedLabel: ($) => $.model,
		FailedNewLabel: ($, { reason }) => $.send(ToastProvider, showToast({ id: "new-label", title: reason, variant: "danger" })),
		Copied: ($, { id }) => $.send(ToastProvider, showToast({ id: `copied:${$.props.id}`, title: copiedTitle(id) })),
		CopyFailed: ($, { id }) => $.send(ToastProvider, showToast({ id: `copied:${$.props.id}`, title: copiedToast(false, id === "link" ? "link" : id === "id" ? "ID" : id === "branch" ? "branch name" : "text") })),
		PickedCommentAction: ($, { action, comment }) => {
			if (action === "copy-link") return $.run(CopyText.make({ text: commentLink("", $.props.id, comment) }).pipe(Command.map((copied) => IssueMessage.CopiedCommentLink({ copied }))))
			const detail = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value : undefined
			const said = detail === undefined ? undefined : findComment(detail.threads, comment)
			if (action !== "new-issue" || detail === undefined || said === undefined) return $.model
			const { title, description, values } = issueFromComment(detail.issue, said)
			return $.evolve({ fromComment: { n: ($.model.fromComment?.n ?? 0) + 1, text: { title, description }, values } })
		},
		CopiedCommentLink: ($, { copied }) => $.send(ToastProvider, showToast({ id: "comment-link", title: copiedToast(copied, "link to the comment") })),
		ClosedNewIssue: ($) => $.evolve({ fromComment: null }),
		EditedDescription: ($, { blocks }) => $.evolve({ description: blocks, unsaved: true, saveError: null, edits: (n) => n + 1 }),
		PausedDescription: ($) => ($.model.unsaved && $.model.description !== null
			? $.evolve({ unsaved: false }).run(DescribeIssue.make({ id: $.props.id, blocks: $.model.description }).pipe(Command.match({
				onSuccess: () => IssueMessage.SavedDescription(),
				onFailure: () => IssueMessage.FailedDescription({ reason: "This issue no longer exists, so the description wasn’t saved." }),
			})))
			: $.model),
		SavedDescription: ($) => $.model,
		FailedDescription: ($, { reason }) => $.evolve({ saveError: reason }),
		PressedCopy: ($) => $.run(CopyIssue.make({ id: $.props.id }).pipe(Command.match({
			onSuccess: (copy) => IssueMessage.SucceededCopy({ id: copy.id }),
			onFailure: (e) => IssueMessage.FailedWrite({ reason: reasonOf(e) }),
		}))),
		SucceededCopy: ($, { id }) => $.send(ToastProvider, showToast({ id: `copied-issue:${id}`, title: `Made a copy: ${id}` }))
			.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
		PressedRemind: ($, { until, label }) => $.run(RemindAbout.make({ issue: $.props.id, until }).pipe(Command.match({
			onSuccess: () => IssueMessage.SucceededRemind({ label }),
			onFailure: (e) => IssueMessage.FailedWrite({ reason: reasonOf(e) }),
		}))),
		SucceededRemind: ($, { label }) => $.send(ToastProvider, showToast({ id: `remind:${$.props.id}`, title: `Back in your inbox ${label.toLowerCase()}` })),
		FailedWrite: ($, { reason }) => $.send(ToastProvider, showToast({ id: "issue-write", title: reason, variant: "danger" })),
		PressedConvert: ($) => $.run(ConvertToProject.make({ id: $.props.id }).pipe(Command.match({
			onSuccess: (project) => IssueMessage.SucceededConvert({ id: project.id, name: project.name }),
			onFailure: (e) => IssueMessage.FailedWrite({ reason: reasonOf(e) }),
		}))),
		SucceededConvert: ($, { id, name }) => $.send(ToastProvider, showToast({ id: `converted:${$.props.id}`, title: `${$.props.id} is now the project ${name}` }))
			.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Project({ params: { id } })).pipe(Command.asNoop)),
		PressedHistory: ($) => $.evolve({ history: true }),
		ClosedHistory: ($) => $.evolve({ history: false }),
		RestoredDescription: ($, { blocks }) => $.evolve({ history: false, description: blocks, unsaved: false, saveError: null, restored: (n) => n + 1 })
			.run(DescribeIssue.make({ id: $.props.id, blocks }).pipe(Command.match({
				onSuccess: () => IssueMessage.SavedDescription(),
				onFailure: () => IssueMessage.FailedDescription({ reason: "This issue no longer exists, so the description wasn’t restored." }),
			})))
			.send(ToastProvider, showToast({ id: `restored:${$.props.id}`, title: "Restored an earlier description" })),
		PressedIssue: ($, { id }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
		RequestedDeleteComment: ($, { request, comment }) => $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(answer(request, ChangeComment.make({ issue: $.props.id, change: { _tag: "Delete", comment } }))),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.detail
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the issue", fill: true, retry: IssueMessage.PressedRetry(), copy: { IssueNotFound: { sentence: "This issue is gone.", nextStep: "It may have been deleted or moved." } }, ready: () => null }),
			)
		}
		const { issue, description, threads, activity, links, pullRequests, summary, files }: IssueDetail = result.value
		const comments = commentCount(threads)
		const newSince = summary === null ? 0 : comments - summary.comments
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const fields = issueFieldsFor(workspace, issues)
		const text = toMarkdown(description).trim()
		const team = teamIn(workspace, String(issue.values["team"] ?? ""))
		const duplicate = issue.values["duplicateOf"]
		const children = issues.filter((i) => i.values["parent"] === issue.id)
		const closed = children.filter((i) => isClosed(workspace.states, i)).length
		const banner = isDeleted(issue)
			? { tone: "danger" as const, text: deletedBanner(issue, h.props.now), action: { id: "restore", label: "Restore" } }
			: isArchived(issue)
			? { tone: "neutral" as const, text: "Archived. It's out of every list until it's unarchived.", action: { id: "unarchive", label: "Unarchive" } }
			: typeof duplicate === "string" ? { tone: "neutral" as const, text: `Closed as a duplicate of ${duplicate}.`, action: { id: "unmark", label: "Remove duplicate" } }
			: null
		// the header's and banner's buttons are edits: Archive, Unarchive, Remove duplicate
		const acted = (picked: string) => {
			const command = commandOf(picked)
			if (command?._tag === "copy") return IssueMessage.PressedCopy()
			if (command?._tag === "convert") return IssueMessage.PressedConvert()
			if (command?._tag === "history") return IssueMessage.PressedHistory()
			if (command?._tag === "remind") return IssueMessage.PressedRemind({ until: command.until, label: command.label })
			const action = command?._tag === "delete" ? (command.on ? "delete" : "restore") : picked
			const request = `action:${action}:${model.outcomes.length}`
			return action === "archive" || action === "unarchive" ? IssueMessage.RequestedEdit({ request, item: issue.id, key: "archivedAt", value: action === "archive" ? h.props.now : null })
				: action === "delete" || action === "restore" ? IssueMessage.RequestedEdit({ request, item: issue.id, key: "deletedAt", value: action === "delete" ? h.props.now : null })
				: action === "unmark" && typeof duplicate === "string" ? IssueMessage.RequestedEdit({ request, item: issue.id, key: "duplicateOf", value: unrelatedValue(issue, "duplicateOf", duplicate) })
				: undefined
		}
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
			Detail(h, {
				key: issue.id,
				props: {
					record: issue,
					fields,
					panel: issuePanel(issue),
					outcomes: model.outcomes,
					titleEditable: true,
					today: h.props.now.slice(0, 10),
					// the bar's title is already the issue's id: the trail names its team alone
					...(team === undefined ? {} : { trail: [team.name] }),
					banner,
					actions: canArchive(workspace.states, issue) ? [{ id: "archive", label: "Archive" }] : [],
					// a copy, a reminder and Delete wait behind "…", away from a stray tap
					more: issueMore(issue, h.props.now),
				},
				// the screen shows no previous and next
				onEmit: { RequestedNewChoice: ({ key, label }) => (key === "labels" ? IssueMessage.RequestedNewLabel({ label }) : undefined), RequestedEdit: (e) => IssueMessage.RequestedEdit(e), RequestedAction: ({ action }) => acted(action), RequestedOpen: () => undefined },
				slots: {
					body: h.view.style(s.section).onMount(SaveDescriptionOnLeave({ id: issue.id, blocks: model.unsaved ? model.description : null })).children(
						h.text.style(s.heading).prop("role", "heading").children("Description"),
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
							onChange: (blocks) => IssueMessage.EditedDescription({ blocks }),
							onOpenIssue: (id) => IssueMessage.PressedIssue({ id }),
						}),
						model.saveError !== null && h.text.style(s.error).prop("role", "alert").children(model.saveError),
					),
					activity: h.view.style(s.section).children(
						h.view.style(s.subHead).children(
							h.text.style(s.heading).prop("role", "heading").children("Sub-issues"),
							children.length > 0 && ProgressCircle(h, { value: closed, max: children.length, size: "sm", label: "Sub-issues done", showLabel: false }),
							children.length > 0 && h.text.style(s.count).children(`${closed}/${children.length}`),
						),
						(children.length > 0 || model.subPending.length > 0) && h.view.style(s.subs).prop("testID", `subs-${issue.id}`).children(
							...children.map((child) => {
								const glyph = statusGlyph(workspace.states, issueValues(child).status)
								return Pressable(h, { onPress: IssueMessage.PressedIssue({ id: child.id }), props: { ...pressFeedback(s.subPressed) } })
									.key(child.id).style(s.sub).prop("role", "link").prop("accessibilityLabel", `${child.id} ${child.title}`).prop("testID", `sub-${child.id}`)
									.children(
										glyph !== undefined && GlyphView(h, glyph, 14),
										h.text.style(s.subKey).children(child.id),
										h.text.style(s.subTitle).prop("numberOfLines", 1).children(child.title),
									)
							}),
							...model.subPending.map((sub) => h.view.key(`pending:${sub.request}`).style({ ...s.sub, opacity: themeOf(h).state.disabled }).prop("accessibilityState", a11yState({ busy: true })).children(
								h.text.style(s.subKey).children("…"),
								h.text.style(s.subTitle).prop("numberOfLines", 1).children(sub.title),
							)),
						),
						InlineCreate(h, {
							key: `sub:${issue.id}`,
							props: { id: issue.id, label: "Add sub-issue", placeholder: "Sub-issue title", describe: true, ...subIssueStart(issue, fields, workspace.states), outcomes: model.subOutcomes },
							onEmit: { RequestedCreate: (e) => IssueMessage.RequestedSubIssue(e) },
						}),
						TriageSuggestions(h, {
							issue: issue.id,
							suggestions: AsyncResult.getOrElse(h.queries.suggestions, () => []),
							notices: model.notices,
							onDecide: (id, accept, value) => IssueMessage.DecidedSuggestion({ id, accept, value }),
						}),
						typeof duplicate !== "string" && SimilarList(h, {
							items: similarIssues(issues, workspace.states, issue.title, text, issue),
							onOpen: (id) => IssueMessage.PressedIssue({ id }),
							onMark: (target) => IssueMessage.RequestedEdit({ request: `similar:${target}:${model.outcomes.length}`, item: issue.id, key: "duplicateOf", value: target }),
							testID: `similar-${issue.id}`,
						}),
						h.text.style(s.heading).prop("role", "heading").children("Files"),
						RecordFiles(h, {
							key: `files:${issue.id}`,
							props: { id: issue.id, files, can: ["add", "remove"], outcome: model.filesOutcome },
							onEmit: {
								RequestedAdd: ({ request, files: added }) => IssueMessage.RequestedFiles({ request, change: { _tag: "Add", files: added } }),
								RequestedRemove: ({ request, file }) => IssueMessage.RequestedFiles({ request, change: { _tag: "Remove", file } }),
							},
						}),
						pullRequests.length > 0 && h.text.style(s.heading).prop("role", "heading").children("Pull requests"),
						...pullRequests.map((pr, i) => h.view.key(pr.id).style(s.pull).children(
							Pressable(h, { onPress: IssueMessage.PressedLink({ url: pr.href }), props: { ...pressFeedback(s.pressed) } })
								.prop("role", "link").prop("accessibilityLabel", `${pr.title}, ${pullRequestLine(pr)}`).prop("testID", `pr-${pr.id}`)
								.children(
									h.text.style(s.pullTitle).children(pr.title),
									h.text.style(s.entry).children(pullRequestLine(pr)),
								),
							pr.state === "open" && mergeProblem(pr) === null && Button(h, { label: "Squash and merge", size: "sm", tone: "success", emphasis: "solid", busy: model.merging === pr.id, onPress: IssueMessage.PressedMerge({ pr: pr.id }), testID: `merge-${pr.id}` }),
							pr.state === "open" && mergeProblem(pr) !== null && h.text.style(s.empty).children(mergeProblem(pr)),
							i < pullRequests.length - 1 && RowSeparator(h, { inset: 0 }),
						)),
						model.mergeError !== null && h.text.style(s.error).prop("role", "alert").children(model.mergeError),
						h.text.style(s.heading).prop("role", "heading").children("Links"),
						RecordLinks(h, {
							key: `links:${issue.id}`,
							props: { id: issue.id, links, can: ["attach", "detach"], outcome: model.linksOutcome },
							onEmit: {
								RequestedAttach: ({ request, url, title }) => IssueMessage.RequestedLinks({ request, change: { _tag: "Attach", url, title } }),
								RequestedDetach: ({ request, link }) => IssueMessage.RequestedLinks({ request, change: { _tag: "Detach", link } }),
								RequestedOpen: ({ url }) => IssueMessage.PressedLink({ url }),
							},
						}),
						CopyActions(h, {
							key: `copy:${issue.id}`,
							props: { label: "Copy", items: issueCopyActions(issue, `${WEB}${IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: issue.id } }))}`) },
							onEmit: { Copied: ({ id }) => IssueMessage.Copied({ id }), CopyFailed: ({ id }) => IssueMessage.CopyFailed({ id }) },
						}),
						activity.length > 0 && h.text.style(s.heading).prop("role", "heading").children("Activity"),
						...activity.slice(-6).map((entry) =>
							h.text.key(entry.id).style(s.entry).children(
								h.text.style(s.who).children(entry.actor.name),
								` ${entry.action}${entry.to?.label === undefined ? "" : ` to ${entry.to.label}`} · ${since(entry.at, h.props.now)}`,
							)),
						comments >= 2 && h.view.style(s.summary).prop("testID", `summary-${issue.id}`).children(
							h.text.style(s.heading).prop("role", "heading").children("Discussion summary"),
							summary !== null && Prose(h, { key: `summary:${issue.id}:${summary.generatedAt}`, props: { text: summary.text.replace(/ \[\d+\]/gu, ""), size: "body" } }),
							newSince > 0 && h.text.style(s.empty).children(newSince === 1 ? "1 new comment since" : `${newSince} new comments since`),
							model.summaryError !== null && h.text.style(s.error).prop("role", "alert").children(model.summaryError),
							Button(h, { label: summary === null ? "Summarize" : "Regenerate", size: "sm", emphasis: "outline", busy: model.summarizing, onPress: IssueMessage.PressedSummarize(), testID: `summarize-${issue.id}` }),
						),
						h.text.style(s.heading).prop("role", "heading").children("Comments"),
						Comments(h, {
							key: `comments:${issue.id}`,
							props: { label: `Comments on ${issue.id}`, threads: withReacting(threads, model.reacting, meActor.name), me: meActor, mentionables: members.filter((m) => m.id !== meActor.id), can: ["comment", "react"], outcomes: model.outcomes, now: h.props.now, empty: "", more: commentMenu },
							onEmit: {
								RequestedPost: ({ request, thread, body, mentions }) => IssueMessage.RequestedComment({ request, thread, body, mentions }),
								RequestedEdit: ({ request, comment, body }) => IssueMessage.RequestedEditComment({ request, comment, body }),
								RequestedDelete: ({ request, comment }) => IssueMessage.RequestedDeleteComment({ request, comment }),
								RequestedResolve: () => undefined,
								RequestedReaction: ({ comment, emoji, on }) => IssueMessage.RequestedReaction({ comment, emoji, on }),
								RequestedStop: () => undefined,
								RequestedAction: ({ action, comment }) => IssueMessage.PickedCommentAction({ action, comment }),
							},
						}),
					),
				},
			}),
			model.history && DescriptionHistory(h, {
				key: `history:${issue.id}`,
				props: { issue: issue.id, now: h.props.now },
				onEmit: { RequestedClose: () => IssueMessage.ClosedHistory(), RequestedRestore: ({ blocks }) => IssueMessage.RestoredDescription({ blocks }) },
			}),
			// a new issue from a comment: its words quoted, related back to this issue
			model.fromComment !== null && NewIssue(h, {
				key: `from-comment:${model.fromComment.n}`,
				props: { values: model.fromComment.values, text: model.fromComment.text },
				onEmit: { Created: () => IssueMessage.ClosedNewIssue(), Closed: () => IssueMessage.ClosedNewIssue() },
			}),
		)
	},
}).pipe(Component.provide(deviceClipboard))
