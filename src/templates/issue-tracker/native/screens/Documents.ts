import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Subscription, UiSchema } from "effect/ui"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Block } from "../../../../Blocks.ts"
import { accepted, Outcome, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { pushTo } from "../../../../layout/stack.ts"
import { Button } from "../../../../native/Button.ts"
import { Comments } from "../../../../native/Comments.ts"
import { Editor } from "../../../../native/Editor.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import { DocumentCommentChange, DocumentHome, documentsIn, titleProblem } from "../../domain/Documents.ts"
import { meActor, members } from "../../domain/Issue.ts"
import { activeTeams, emptyWorkspace, personName, startingTeams } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { GetDocument, ListDocuments } from "../../queries/Documents.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ChangeDocumentComment, CreateDocument, SaveDocument, TrashDocument } from "../../writes.ts"
import { AiMenu } from "../AiMenu.ts"

// Documents on a phone: the list a project, an issue or a team shows (newest edit first, New
// document, the trash folded with Restore), the team's documents as their own screen, and a document
// to read and write, with its discussion. The rules and the service are the browser's.

const push = pushTo(IssueTrackerRoute)

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { gap: t.space.lg, padding: t.space.lg, paddingBottom: t.space.xxl },
	section: { gap: t.space.sm },
	headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	pressed: { backgroundColor: t.color.hover },
	icon: { width: 22, textAlign: "center", ...t.type.body },
	rowText: { flex: 1, minWidth: 0, gap: 2 },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	meta: { ...t.type.meta, color: t.color.muted },
	empty: { ...t.type.body, color: t.color.muted },
	problem: { ...t.type.body, color: t.color.danger },
	form: { gap: t.space.sm },
	actions: { flexDirection: "row", gap: t.space.sm, justifyContent: "flex-end" },
	trashRow: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	title: { ...t.type.pageTitle, color: t.color.fg },
	banner: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.card, backgroundColor: t.color.hover },
} as const))

// --- the list ---------------------------------------------------------------------------------------

const ListMessage = UiSchema.TaggedEnum({
	PressedNew: {},
	EditedTitle: { title: Schema.String },
	PressedCreate: {},
	PressedCancel: {},
	SucceededCreate: { id: Schema.String },
	PressedDocument: { id: Schema.String },
	PressedRestore: { id: Schema.String },
	PressedShowTrash: {},
	Failed: { reason: Schema.String },
	Settled: {},
})

const DocumentListNoDeps = Native.component({
	name: "TrackerDocumentList",
	props: Schema.Struct({ home: DocumentHome, now: Schema.String, label: Schema.optional(Schema.String) }),
	model: Schema.Struct({ title: Schema.NullOr(Schema.String), problem: Schema.NullOr(Schema.String), busy: Schema.Boolean, trash: Schema.Boolean }),
	message: ListMessage,
	reads: { theme: themeSource },
	queries: { documents: { query: ListDocuments, args: () => ({}) } },
}).make({
	init: () => ({ title: null, problem: null, busy: false, trash: false }),
	update: {
		PressedNew: ($) => $.evolve({ title: "", problem: null }),
		EditedTitle: ($, { title }) => $.evolve({ title, problem: null }),
		PressedCancel: ($) => ($.model.busy ? $.model : $.evolve({ title: null, problem: null })),
		PressedCreate: ($) => {
			const title = $.model.title ?? ""
			if ($.model.busy) return $.model
			const problem = titleProblem(title)
			if (problem !== null) return $.evolve({ problem })
			return $.evolve({ busy: true }).run(CreateDocument.make({ home: $.props.home, title }).pipe(Command.match({
				onSuccess: (id) => ListMessage.SucceededCreate({ id }),
				onFailure: ({ reason }) => ListMessage.Failed({ reason }),
			})))
		},
		SucceededCreate: ($, { id }) => $.evolve({ busy: false, title: null }).run(push(IssueTrackerRoute.Document({ params: { id } }))),
		PressedDocument: ($, { id }) => $.run(push(IssueTrackerRoute.Document({ params: { id } }))),
		PressedRestore: ($, { id }) => $.run(TrashDocument.make({ id, trashed: false }).pipe(Command.match({
			onSuccess: () => ListMessage.Settled(),
			onFailure: ({ reason }) => ListMessage.Failed({ reason }),
		}))),
		PressedShowTrash: ($) => $.evolve({ trash: !$.model.trash }),
		Failed: ($, { reason }) => $.evolve({ busy: false, problem: reason }),
		Settled: ($) => $.model,
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { live, trashed } = documentsIn(AsyncResult.getOrElse(h.queries.documents, () => []), h.props.home)
		return h.view.style(s.section).children(
			h.view.style(s.headRow).children(
				h.text.style(s.heading).prop("role", "heading").children(h.props.label ?? "Documents"),
				model.title === null && Button(h, { label: "New document", size: "sm", emphasis: "ghost", onPress: ListMessage.PressedNew(), testID: "new-document" }),
			),
			model.title !== null && h.view.style(s.form).children(
				TextField(h, { key: "title", label: "Title", value: model.title, placeholder: "Title", onChange: (title) => ListMessage.EditedTitle({ title }), onSubmit: ListMessage.PressedCreate(), returnKey: "done", testID: "new-document-title" }),
				h.view.style(s.actions).children(
					Button(h, { label: "Cancel", size: "sm", emphasis: "outline", onPress: ListMessage.PressedCancel() }),
					Button(h, { label: "Create", size: "sm", tone: "primary", busy: model.busy, onPress: ListMessage.PressedCreate(), testID: "create-document" }),
				),
			),
			model.problem !== null && h.text.style(s.problem).prop("role", "alert").children(model.problem),
			live.length === 0
				? model.title === null && h.text.style(s.empty).children("No documents yet.")
				: h.view.style(s.list).children(...live.map((d, i) =>
					Pressable(h, { onPress: ListMessage.PressedDocument({ id: d.id }), props: { ...pressFeedback(s.pressed) } })
						.key(d.id).style(s.row).prop("role", "link")
						.prop("accessibilityLabel", `${d.title}. Edited by ${personName(d.updatedBy)} ${since(d.updatedAt, h.props.now)}`)
						.prop("testID", `document-row-${d.id}`)
						.children(
							h.text.style(s.icon).prop("accessibilityElementsHidden", true).children(d.icon === "" ? "📄" : d.icon),
							h.view.style(s.rowText).children(
								h.text.style(s.name).prop("numberOfLines", 1).children(d.title),
								h.text.style(s.meta).prop("numberOfLines", 1).children(`${personName(d.updatedBy)} · ${since(d.updatedAt, h.props.now)}`),
							),
							i < live.length - 1 && RowSeparator(h, { inset: themeOf(h).space.lg + 22 + themeOf(h).space.md }),
						))),
			trashed.length > 0 && Button(h, { label: model.trash ? "Hide the trash" : `In the trash (${trashed.length})`, size: "sm", emphasis: "ghost", onPress: ListMessage.PressedShowTrash(), testID: "document-trash" }),
			model.trash && trashed.map((d) => h.view.key(d.id).style(s.trashRow).children(
				h.text.style({ ...s.name, flex: 1 }).prop("numberOfLines", 1).children(d.title),
				Button(h, { label: "Restore", size: "sm", emphasis: "outline", onPress: ListMessage.PressedRestore({ id: d.id }), testID: `restore-${d.id}` }),
			)),
		)
	},
})

/** A project's, an issue's or a team's documents, as a section of its screen. */
export const DocumentList = DocumentListNoDeps.pipe(Component.provide(Layer.mergeAll(ListDocuments.layer, CreateDocument.layer, TrashDocument.layer).pipe(Layer.provide(IssuesLive))))

const TeamsMessage = UiSchema.TaggedEnum({ PickedTeam: { team: Schema.String } })

/** A team's own documents, with the teams to pick from. */
export const DocumentsScreen = Native.component({
	name: "TrackerDocuments",
	props: Schema.Struct({ team: Schema.NullOr(Schema.String), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ team: Schema.NullOr(Schema.String) }),
	message: TeamsMessage,
	reads: { theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: ($) => ({ team: $.props.team }),
	update: { PickedTeam: ($, { team }) => $.evolve({ team }) },
	view: (h, model) => {
		const s = styles(themeOf(h))
		const teams = activeTeams(AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace))
		const current = teams.find((t) => t.id === model.team) ?? teams[0] ?? startingTeams[0]!
		const page = h.props.page
		return h.view.style(s.screen).children(h.scroll.style(s.scroll).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.key("documents").style(s.content).children(
				SegmentedControl(h, {
					key: "team", label: "Team", value: current.id, fullWidth: true, size: "sm", testID: "documents-team",
					options: teams.map((t) => ({ value: t.id, label: t.name })),
					onChange: (team) => TeamsMessage.PickedTeam({ team }),
				}),
				DocumentList(h, { key: `docs:team:${current.id}`, props: { home: { _tag: "Team", team: current.id }, now: h.props.now, label: `${current.name} documents` } }),
			),
		))
	},
})

// --- one document -----------------------------------------------------------------------------------

const DocumentMessage = UiSchema.TaggedEnum({
	EditedTitle: { title: Schema.String },
	EditedContent: { blocks: Schema.Array(Block) },
	PausedEditing: {},
	SucceededSave: {},
	Failed: { reason: Schema.String },
	PressedTrash: { trashed: Schema.Boolean },
	RequestedComment: { request: Schema.String, change: DocumentCommentChange },
	SucceededComment: { request: Schema.String },
	FailedComment: { request: Schema.String, reason: Schema.String },
	PressedRetry: {},
})

const DocumentScreenNoDeps = Native.component({
	name: "TrackerDocument",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({
		title: Schema.NullOr(Schema.String), blocks: Schema.NullOr(Schema.Array(Block)), unsaved: Schema.Boolean, edits: Schema.Number,
		error: Schema.NullOr(Schema.String), outcomes: Schema.Array(Outcome),
	}),
	message: DocumentMessage,
	reads: { theme: themeSource },
	queries: { document: { query: GetDocument, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({ title: null, blocks: null, unsaved: false, edits: 0, error: null, outcomes: [] }),
	subscriptions: ({ model }) => [
		model.unsaved && Subscription.make("TrackerDocument/autosave", model.edits, () =>
			Stream.fromEffect(Effect.as(Effect.sleep("1 second"), DocumentMessage.PausedEditing()))),
	],
	update: {
		EditedTitle: ($, { title }) => $.evolve({ title, unsaved: true, edits: (n) => n + 1, error: null }),
		EditedContent: ($, { blocks }) => $.evolve({ blocks, unsaved: true, edits: (n) => n + 1, error: null }),
		PausedEditing: ($) => {
			const doc = AsyncResult.isSuccess($.queries.document) ? $.queries.document.value : undefined
			if (!$.model.unsaved || doc === undefined || doc.trashed) return $.model
			const title = $.model.title ?? doc.title
			const problem = titleProblem(title)
			if (problem !== null) return $.evolve({ error: problem })
			return $.evolve({ unsaved: false }).run(SaveDocument.make({ id: doc.id, title, icon: doc.icon, blocks: $.model.blocks ?? doc.blocks }).pipe(Command.match({
				onSuccess: () => DocumentMessage.SucceededSave(),
				onFailure: ({ reason }) => DocumentMessage.Failed({ reason }),
			})))
		},
		SucceededSave: ($) => $.model,
		Failed: ($, { reason }) => $.evolve({ error: reason }),
		PressedTrash: ($, { trashed }) => $.run(TrashDocument.make({ id: $.props.id, trashed }).pipe(Command.match({
			onSuccess: () => DocumentMessage.SucceededSave(),
			onFailure: ({ reason }) => DocumentMessage.Failed({ reason }),
		}))),
		RequestedComment: ($, { request, change }) => $.run(ChangeDocumentComment.make({ id: $.props.id, change }).pipe(
			Command.match({
				onSuccess: () => DocumentMessage.SucceededComment({ request }),
				onFailure: ({ reason }) => DocumentMessage.FailedComment({ request, reason }),
			}),
			Command.afterRefetch("3 seconds"),
		)),
		SucceededComment: ($, { request }) => $.evolve({ outcomes: (o) => [...o.slice(-40).filter((x) => x.request !== request), accepted(request)] }),
		FailedComment: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.slice(-40).filter((x) => x.request !== request), refused(request, reason)] }),
		PressedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.document
		if (!AsyncResult.isSuccess(result)) {
			return AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "DocumentNotFound")
				? EmptyState(h, { title: "This document isn't here", hint: "It may have been deleted." })
				: h.view.style(s.screen).children(QueryView(h, result, { label: "Loading the document", fill: true, retry: DocumentMessage.PressedRetry(), ready: () => null }))
		}
		const doc = result.value
		const title = model.title ?? doc.title
		const comment = (request: string, change: DocumentCommentChange) => DocumentMessage.RequestedComment({ request, change })
		return h.view.style(s.screen).children(h.scroll.style(s.scroll).contentContainerStyle(s.content).prop("keyboardShouldPersistTaps", "handled").children(
			doc.trashed && h.view.style(s.banner).prop("role", "alert").children(
				h.text.style(s.meta).children("This document is in the trash. Restore it to edit."),
				Button(h, { label: "Restore", size: "sm", emphasis: "outline", onPress: DocumentMessage.PressedTrash({ trashed: false }), testID: "restore-document" }),
			),
			doc.trashed
				? h.text.style(s.title).prop("role", "heading").children(title)
				: TextField(h, { key: "title", label: "Title", value: title, onChange: (value) => DocumentMessage.EditedTitle({ title: value }), testID: "document-title" }),
			h.text.style(s.meta).children(`Edited by ${personName(doc.updatedBy)} ${since(doc.updatedAt, h.props.now)}${model.unsaved ? " · Saving…" : ""}`),
			model.error !== null && h.text.style(s.problem).prop("role", "alert").children(model.error),
			Editor(h, {
				key: `document:${doc.id}:${doc.trashed}`,
				props: {
					id: `document-${doc.id}`, label: title, blocks: model.blocks ?? doc.blocks, readOnly: doc.trashed,
					blockTypes: ["paragraph", "heading2", "heading3", "bulleted", "numbered", "todo", "quote", "code", "divider"],
					mentions: true, mentionOptions: members.map((m) => ({ id: m.id, kind: "person" as const, label: m.name })),
					emptyPlaceholder: "Start writing…",
				},
				onEmit: only({ RequestedChange: ({ blocks }) => DocumentMessage.EditedContent({ blocks }) }),
			}),
			!doc.trashed && AiMenu(h, { key: `ai:${doc.id}`, props: { entity: "document", ref: doc.id, label: doc.title } }),
			h.text.style(s.heading).prop("role", "heading").children("Discussion"),
			Comments(h, {
				key: `comments:${doc.id}`,
				props: { label: `Comments on ${doc.title}`, threads: doc.threads, me: meActor, mentionables: members.filter((m) => m.id !== meActor.id), can: doc.trashed ? [] : ["comment", "react"], outcomes: model.outcomes, now: h.props.now, empty: "No comments yet." },
				onEmit: {
					RequestedPost: ({ request, thread, body }) => comment(request, { _tag: "Post", thread, body }),
					RequestedEdit: ({ request, comment: id, body }) => comment(request, { _tag: "Edit", comment: id, body }),
					RequestedDelete: ({ request, comment: id }) => comment(request, { _tag: "Delete", comment: id }),
					RequestedResolve: () => undefined,
					RequestedReaction: ({ comment: id, emoji, on }) => comment(`react:${id}:${emoji}:${on}`, { _tag: "React", comment: id, emoji, on }),
					RequestedStop: () => undefined,
				},
			}),
			!doc.trashed && Button(h, { label: "Move to trash", size: "sm", emphasis: "ghost", tone: "danger", onPress: DocumentMessage.PressedTrash({ trashed: true }), testID: "trash-document" }),
		))
	},
})

/** A document to read and write, pushed over the list it was opened from. */
export const DocumentScreen = DocumentScreenNoDeps.pipe(Component.provide(Layer.mergeAll(GetDocument.layer, SaveDocument.layer, TrashDocument.layer, ChangeDocumentComment.layer).pipe(Layer.provide(IssuesLive))))
