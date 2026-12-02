import { Command, Component, Router, Subscription, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Value } from "../../../../domain/Record.ts"
import { Activity } from "../../../../kit/Activity.ts"
import { Block } from "../../../../kit/Blocks.ts"
import { CommandMenu } from "../../../../kit/CommandMenu.ts"
import { Comments } from "../../../../kit/Comments.ts"
import { Detail } from "../../../../kit/Detail.ts"
import { Editor } from "../../../../kit/Editor.ts"
import { unsentBlocks } from "../../../../kit/EditorMount.ts"
import { Edit } from "../../../../kit/Property.ts"
import { Empty, Skeleton } from "../../../../kit/States.ts"
import { sx } from "../../../../Sx.ts"
import { Toaster } from "../../../../Toast.ts"
import { color, font, space } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../shared/Frame.ts"
import { SaveOnLeave } from "../../../shared/leave.ts"
import { commandOf, issueCommands, navigationCommands } from "../../commands.ts"
import { IssuesTag, issueFields, meActor, members } from "../../domain/Issue.ts"
import { GetIssue } from "../../queries/GetIssue.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { Issues, IssuesLive } from "../../services/Issues.ts"

// `/issues/:id`: one issue on its own page. Every field is editable in place, the description is a
// block editor that saves a second after typing stops (and when focus leaves it), and below it are the issue's history and its
// discussion. Mod+K changes this issue's fields or jumps anywhere. The link is the one to share; the
// list's Space peek is the quick look.

export const IssuePageMessage = UiSchema.TaggedEnum({
	RequestedEdit: Edit.fields,
	SucceededEditIssue: { request: Schema.String },
	FailedEditIssue: { request: Schema.String, reason: Schema.String },
	EditedDescription: { blocks: Schema.Array(Block) },
	/** focus left the editor, or typing paused: save */
	BlurredDescription: {},
	SavedDescription: {},
	FailedDescription: { reason: Schema.String },
	RequestedComment: { request: Schema.String, thread: Schema.NullOr(Schema.String), body: Schema.String },
	RequestedEditComment: { request: Schema.String, comment: Schema.String, body: Schema.String },
	RequestedDeleteComment: { request: Schema.String, comment: Schema.String },
	SucceededComment: { request: Schema.String },
	FailedComment: { request: Schema.String, reason: Schema.String },
	RequestedCommand: { id: Schema.String },
})

const reasonOf = (error: { readonly _tag: string; readonly reason?: string }) =>
	error._tag === "IssueRefused" && error.reason !== undefined ? error.reason : "This issue no longer exists."

/** The issue page's own write; it shares `Issues.update` with the list's UpdateIssue. */
export class EditIssue extends Command.Service<EditIssue>()("issue-tracker/EditIssue", {
	args: { request: Schema.String, id: Schema.String, key: Schema.String, value: Value },
	success: IssuePageMessage,
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ request, id, key, value }) =>
		issues.update({ id, key, value }).pipe(Effect.match({
			onSuccess: () => IssuePageMessage.SucceededEditIssue({ request }),
			onFailure: (error) => IssuePageMessage.FailedEditIssue({ request, reason: reasonOf(error) }),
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

/** Posts, edits and deletes a comment; each answers its request. */
export class ChangeComment extends Command.Service<ChangeComment>()("issue-tracker/ChangeComment", {
	args: {
		request: Schema.String,
		issue: Schema.String,
		change: Schema.Union([
			Schema.TaggedStruct("Post", { thread: Schema.NullOr(Schema.String), body: Schema.String }),
			Schema.TaggedStruct("Edit", { comment: Schema.String, body: Schema.String }),
			Schema.TaggedStruct("Delete", { comment: Schema.String }),
		]),
	},
	success: IssuePageMessage,
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ request, issue, change }) => {
		const run: Effect.Effect<unknown, { readonly _tag: string; readonly reason?: string }> = change._tag === "Post"
			? issues.comment({ issue, thread: change.thread, body: change.body })
			: change._tag === "Edit" ? issues.editComment(issue, change.comment, change.body) : issues.deleteComment(issue, change.comment)
		return run.pipe(Effect.match({
			onSuccess: () => IssuePageMessage.SucceededComment({ request }),
			onFailure: (error) => IssuePageMessage.FailedComment({ request, reason: reasonOf(error) }),
		}))
	}))
}

const narrow = "@container (max-width: 640px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 960, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg } },
	description: { marginInline: `calc(-1 * ${space.sm})` },
	section: { display: "grid", gap: space.md, paddingTop: space.lg },
	heading: { margin: 0, fontSize: font.sm, fontWeight: 600, color: color.fg },
	saveError: { margin: 0, color: color.danger, fontSize: font.sm },
})

const IssuePageModel = Schema.Struct({
	outcomes: Schema.Array(Outcome),
	/** the description as the person is writing it; null until they change it */
	description: Schema.NullOr(Schema.Array(Block)),
	/** the description changed since it was last sent */
	unsaved: Schema.Boolean,
	/** changes to the description so far: each one restarts the autosave's wait */
	edits: Schema.Number,
	saveError: Schema.NullOr(Schema.String),
	commentOutcomes: Schema.Array(Outcome),
})

const push = (route: IssueTrackerRoute) => Router.push(IssueTrackerRoute, route).pipe(Command.asNoop)

export const IssuePageNoDeps = Html.component({
	name: "IssuePage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: IssuePageModel,
	message: IssuePageMessage,
	queries: {
		detail: { query: GetIssue, args: ({ props }) => ({ id: props.id }) },
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
	},
	restore: (model) => ({ ...model, outcomes: [], commentOutcomes: [] }),
}).make({
	init: () => ({ outcomes: [], description: null, unsaved: false, edits: 0, saveError: null, commentOutcomes: [] }),
	// autosave while the description has unsaved changes; `edits` in the key makes it a debounce
	subscriptions: ({ model }) => [
		model.unsaved && Subscription.make("IssuePage/autosave", model.edits, () =>
			Stream.fromEffect(Effect.as(Effect.sleep("1 second"), IssuePageMessage.BlurredDescription()))),
	],
	update: {
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(EditIssue.make({ request, id: item, key, value }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededEditIssue: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEditIssue: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		EditedDescription: ($, { blocks }) => $.evolve({ description: blocks, unsaved: true, saveError: null, edits: (n) => n + 1 }),
		BlurredDescription: ($) => ($.model.unsaved && $.model.description !== null
			? $.evolve({ unsaved: false }).run(SaveDescription.make({ id: $.props.id, blocks: $.model.description }))
			: $.model),
		SavedDescription: ($) => $.model,
		FailedDescription: ($, { reason }) => $.evolve({ saveError: reason }),
		RequestedComment: ($, { request, thread, body }) =>
			$.run(ChangeComment.make({ request, issue: $.props.id, change: { _tag: "Post", thread, body } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedEditComment: ($, { request, comment, body }) =>
			$.run(ChangeComment.make({ request, issue: $.props.id, change: { _tag: "Edit", comment, body } }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedDeleteComment: ($, { request, comment }) =>
			$.run(ChangeComment.make({ request, issue: $.props.id, change: { _tag: "Delete", comment } }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededComment: ($, { request }) => $.evolve({ commentOutcomes: (o) => [...o.slice(-40).filter((x) => x.request !== request), accepted(request)] }),
		FailedComment: ($, { request, reason }) => $.evolve({ commentOutcomes: (o) => [...o.slice(-40).filter((x) => x.request !== request), refused(request, reason)] }),
		RequestedCommand: ($, { id }) => {
			const command = commandOf(id)
			if (command === undefined) return $.model
			switch (command._tag) {
				case "view": {
					const first = AsyncResult.getOrElse($.queries.views, () => [])[0]?.id
					return $.run(push(command.id === first ? IssueTrackerRoute.Issues() : IssueTrackerRoute.View({ params: { view: command.id } })))
				}
				case "issue": return command.id === $.props.id ? $.model : $.run(push(IssueTrackerRoute.Issue({ params: { id: command.id } })))
				case "create": return $.model
				case "set": {
					// a command's request id only has to be unique among this page's edits
					const request = `command:${$.model.outcomes.length}:${command.key}:${String(command.value)}`
					return $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
						.run(EditIssue.make({ request, id: $.props.id, key: command.key, value: command.value }).pipe(Command.afterRefetch("3 seconds")))
				}
			}
		},
	},
	view: (h, model) => {
		const { outcomes } = model
		const result = h.queries.detail
		const home = IssueTrackerRoute.print(IssueTrackerRoute.Issues())
		const current = AsyncResult.isSuccess(result) ? (result.value.issue.prefix ?? result.value.issue.title) : `ENG-${h.props.id}`
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const issue = AsyncResult.isSuccess(result) ? result.value.issue : undefined
		return h.div.attrs(sx(frame.page)).children(Toaster(h, { style: frame.page, children: [h.div.attrs(sx(frame.page)).children(
			PageBar(h, { trail: [{ label: "Engineering", href: home }, { label: "Issues", href: home }, { label: current }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(AsyncResult.match(result, {
				onInitial: () => Skeleton(h, { label: "Loading issue", shape: "text", count: 6 }),
				onFailure: () => Empty(h, { heading: "h2", title: "This issue doesn’t exist", hint: "It may have been deleted, or the link is mistyped.",
					actions: [h.a.attrs({ href: home }).children("Back to issues")] }),
				onSuccess: ({ value: { issue, description, threads, activity } }) => Detail(h, {
					key: issue.id,
					props: { record: issue, fields: issueFields, outcomes, titleEditable: true, agentId: `issue-tracker-issue:${issue.id}`, locale: "en-US" },
					slots: {
						body: h.div.attrs(sx(styles.description)).onMount(SaveDescriptionOnLeave({ id: issue.id, blocks: model.unsaved ? model.description : null })).children(
							Editor(h, {
								key: `description:${issue.id}`,
								props: {
									id: `issue-${issue.id}-description`,
									label: "Description",
									blocks: model.description ?? description,
									compact: true,
									// pictures need an upload store; add "image" once your backend has one
									blockTypes: ["paragraph", "heading2", "heading3", "bulleted", "numbered", "todo", "toggle", "quote", "callout", "code", "divider"],
									mentions: true,
									mentionOptions: members.map((m) => ({ id: m.id, kind: "person" as const, label: m.name })),
									emptyPlaceholder: "Add a description…",
									placeholder: "Type / for blocks",
								},
								onEmit: {
									Changed: ({ blocks }) => IssuePageMessage.EditedDescription({ blocks }),
									Blurred: () => IssuePageMessage.BlurredDescription(),
									ChoseCommand: () => undefined,
									QueriedMention: () => undefined,
									RequestedAction: () => undefined,
									OpenedLink: () => undefined,
									OpenedMention: () => undefined,
									OpenedComment: () => undefined,
									RequestedUpload: () => undefined,
								},
							}),
							model.saveError !== null && h.p.attrs({ role: "alert", ...sx(styles.saveError) }).children(model.saveError),
						),
						activity: [
							h.section.attrs({ "aria-labelledby": `issue-${issue.id}-activity`, ...sx(styles.section) }).children(
								h.h2.attrs({ id: `issue-${issue.id}-activity`, ...sx(styles.heading) }).children("Activity"),
								Activity(h, { key: `activity:${issue.id}`, props: {
									label: `History of ${issue.prefix ?? issue.title}`, entries: activity, now: h.props.now, presentation: "compact", locale: "en-US",
								}, onEmit: { RequestedRestore: () => undefined } }),
							),
							h.section.attrs({ "aria-labelledby": `issue-${issue.id}-comments`, ...sx(styles.section) }).children(
								h.h2.attrs({ id: `issue-${issue.id}-comments`, ...sx(styles.heading) }).children("Comments"),
								Comments(h, {
									key: `comments:${issue.id}`,
									props: {
										label: `Comments on ${issue.prefix ?? issue.title}`,
										agentId: `issue-tracker-comments:${issue.id}`,
										threads,
										me: meActor,
										mentionables: members,
										can: ["comment"],
										outcomes: model.commentOutcomes,
										now: h.props.now,
										locale: "en-US",
										empty: "",
									},
									onEmit: {
										RequestedPost: ({ request, thread, body }) => IssuePageMessage.RequestedComment({ request, thread, body }),
										RequestedEdit: ({ request, comment, body }) => IssuePageMessage.RequestedEditComment({ request, comment, body }),
										RequestedDelete: ({ request, comment }) => IssuePageMessage.RequestedDeleteComment({ request, comment }),
										RequestedReaction: () => undefined,
										RequestedResolve: () => undefined,
										RequestedStop: () => undefined,
									},
								}),
							),
						],
					},
					onEmit: { RequestedOpen: () => undefined, RequestedEdit: (e) => IssuePageMessage.RequestedEdit(e), RequestedAction: () => undefined },
				}),
			}))),
			CommandMenu(h, {
				key: "commands",
				props: {
					label: "Commands",
					agentId: "issue-tracker-commands",
					placeholder: issue === undefined ? "Jump to a view or an issue…" : "Change this issue, or jump anywhere…",
					context: issue === undefined ? null : `${issue.prefix ?? ""} ${issue.title}`.trim(),
					commands: [...(issue === undefined ? [] : issueCommands(issue)), ...navigationCommands(issues, views, { create: false })],
				},
				onEmit: { RequestedCommand: ({ id }) => IssuePageMessage.RequestedCommand({ id }), Searched: () => undefined, Opened: () => undefined, Closed: () => undefined },
			}),
		)] }))
	},
})

export const IssuePage = IssuePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetIssue.layer, ListIssues.layer, ListViews.layer, EditIssue.layer, SaveDescription.layer, ChangeComment.layer).pipe(Layer.provide(IssuesLive)),
))
