import { Command, Component, Subscription, UiSchema } from "effect/ui"
import { FavoriteStar } from "../../components/FavoriteStar.ts"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Block } from "../../../../Blocks.ts"
import { Button } from "../../../../Button.ts"
import { Comments } from "../../../../Comments.ts"
import { accepted, Outcome, refused } from "../../../../domain/Outcome.ts"
import { Editor } from "../../../../Editor.ts"
import { unsentBlocks } from "../../../../EditorMount.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, corner, font, space, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { SaveOnLeave } from "../../../shared/leave.ts"
import { ago } from "../../components/ago.ts"
import { DocumentCommentChange, type DocumentDetail, type DocumentHome, titleProblem } from "../../domain/Documents.ts"
import { meActor, members } from "../../domain/Issue.ts"
import { personName, type Workspace, emptyWorkspace, teamIn } from "../../domain/Workspace.ts"
import { GetDocument } from "../../queries/Documents.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, issueHref, SIDEBAR } from "../../routes.ts"
import { Issues, IssuesLive } from "../../services/Issues.ts"
import { ChangeDocumentComment, SaveDocument, TrashDocument } from "../../writes.ts"
import { AiMenu } from "../../components/AiMenu.ts"

// `/documents/:id`: one document. Its title and content save themselves a moment after typing stops,
// as focus leaves, and as the person leaves the page; who edited it last shows under the title. Its
// discussion is threads below. A document in the trash reads only, with Restore.

export const DocumentPageMessage = UiSchema.TaggedEnum({
	EditedTitle: { title: Schema.String },
	EditedContent: { blocks: Schema.Array(Block) },
	/** typing paused or focus left: save */
	PausedEditing: {},
	SucceededSave: {},
	FailedSave: { reason: Schema.String },
	ClickedTrash: { trashed: Schema.Boolean },
	SucceededTrash: {},
	RequestedComment: { request: Schema.String, change: DocumentCommentChange },
	SucceededComment: { request: Schema.String },
	FailedComment: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

const Draft = Schema.Struct({ title: Schema.NullOr(Schema.String), blocks: Schema.NullOr(Schema.Array(Block)) })

const styles = stylex.create({
	body: { width: "100%", maxWidth: 760, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box", display: "grid", gap: space.lg },
	icon: { fontSize: 32, lineHeight: 1 },
	titleHeading: { margin: 0 },
	title: {
		inlineSize: "100%", margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg,
		fontFamily: "inherit", fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.015em", lineHeight: 1.25,
		outline: "none",
	},
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, margin: 0, color: color.muted, fontSize: font.sm },
	spacer: { flexGrow: 1 },
	banner: { display: "flex", alignItems: "center", gap: space.md, paddingBlock: space.sm, paddingInline: space.md, borderRadius: corner.card, backgroundColor: color.hover, fontSize: font.sm },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	discussion: { display: "grid", gap: space.md },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	loading: { padding: space.xl },
})

/** Saves what's still waiting on the autosave as the person leaves the document. */
const SaveOnLeaveDocument = SaveOnLeave(
	"DocumentPage.SaveOnLeave",
	Schema.Struct({ id: Schema.String, title: Schema.String, icon: Schema.String, blocks: Schema.Array(Block), unsaved: Schema.Boolean }),
	(node, { id, title, icon, blocks, unsaved }) => {
		const editor = node.querySelector("[data-editor]")
		const typed = editor === null ? null : unsentBlocks(editor)
		return !unsaved && typed === null ? null : { id, title, icon, blocks: typed ?? blocks }
	},
	(save) => Effect.ignore(Effect.gen(function* () {
		yield* (yield* Issues).saveDocument(save)
		yield* GetDocument.invalidate({ id: save.id })
	})),
)

const reasonOf = (error: { readonly reason?: string }) => error.reason ?? "This document no longer exists."

/** Where a document lives, as a crumb. */
const homeCrumb = (home: DocumentHome, workspace: Workspace) => {
	switch (home._tag) {
		case "Project": {
			const project = workspace.projects.find((p) => p.id === home.project)
			return { label: project?.name ?? "Project", href: IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id: home.project } })) }
		}
		case "Issue": return { label: home.issue, href: issueHref(home.issue) }
		case "Team": return { label: `${teamIn(workspace, home.team)?.name ?? home.team} documents`, href: IssueTrackerRoute.print(IssueTrackerRoute.Documents({ search: { team: home.team } })) }
	}
}


export const DocumentPageNoDeps = Html.component({
	name: "DocumentPage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({ draft: Draft, unsaved: Schema.Boolean, edits: Schema.Number, error: Schema.NullOr(Schema.String), commentOutcomes: Schema.Array(Outcome) }),
	message: DocumentPageMessage,
	queries: {
		document: { query: GetDocument, args: ({ props }) => ({ id: props.id }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, commentOutcomes: [] }),
}).make({
	init: () => ({ draft: { title: null, blocks: null }, unsaved: false, edits: 0, error: null, commentOutcomes: [] }),
	// a second after the last change; `edits` in the key makes it a debounce
	subscriptions: ({ model }) => [
		model.unsaved && Subscription.make("DocumentPage/autosave", model.edits, () =>
			Stream.fromEffect(Effect.as(Effect.sleep("1 second"), DocumentPageMessage.PausedEditing()))),
	],
	update: {
		EditedTitle: ($, { title }) => $.evolve({ draft: (d) => ({ ...d, title }), unsaved: true, edits: (n) => n + 1, error: null }),
		EditedContent: ($, { blocks }) => $.evolve({ draft: (d) => ({ ...d, blocks }), unsaved: true, edits: (n) => n + 1, error: null }),
		PausedEditing: ($) => {
			const doc = AsyncResult.isSuccess($.queries.document) ? $.queries.document.value : undefined
			if (!$.model.unsaved || doc === undefined || doc.trashed) return $.model
			const title = $.model.draft.title ?? doc.title
			const problem = titleProblem(title)
			if (problem !== null) return $.evolve({ error: problem })
			return $.evolve({ unsaved: false }).run(SaveDocument.make({ id: doc.id, title, icon: doc.icon, blocks: $.model.draft.blocks ?? doc.blocks }).pipe(Command.match({
				onSuccess: () => DocumentPageMessage.SucceededSave(),
				onFailure: ({ reason }) => DocumentPageMessage.FailedSave({ reason }),
			})))
		},
		SucceededSave: ($) => $.model,
		FailedSave: ($, { reason }) => $.evolve({ error: reason }),
		ClickedTrash: ($, { trashed }) => $.run(TrashDocument.make({ id: $.props.id, trashed }).pipe(Command.match({
			onSuccess: () => DocumentPageMessage.SucceededTrash(),
			onFailure: ({ reason }) => DocumentPageMessage.FailedSave({ reason }),
		}))),
		SucceededTrash: ($) => $.model,
		RequestedComment: ($, { request, change }) => $.run(ChangeDocumentComment.make({ id: $.props.id, change }).pipe(
			Command.match({
				onSuccess: () => DocumentPageMessage.SucceededComment({ request }),
				onFailure: (error) => DocumentPageMessage.FailedComment({ request, reason: reasonOf(error) }),
			}),
			Command.afterRefetch("3 seconds"),
		)),
		SucceededComment: ($, { request }) => $.evolve({ commentOutcomes: (o) => [...o.slice(-40).filter((x) => x.request !== request), accepted(request)] }),
		FailedComment: ($, { request, reason }) => $.evolve({ commentOutcomes: (o) => [...o.slice(-40).filter((x) => x.request !== request), refused(request, reason)] }),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const doc = AsyncResult.getOrElse(h.queries.document, () => undefined)
		const ready = (doc: DocumentDetail) => {
			const title = model.draft.title ?? doc.title
			const blocks = model.draft.blocks ?? doc.blocks
			const comment = (request: string, change: DocumentCommentChange) => DocumentPageMessage.RequestedComment({ request, change })
			return h.article.attrs(sx(styles.body)).onMount(SaveOnLeaveDocument({ id: doc.id, title, icon: doc.icon, blocks, unsaved: model.unsaved && !doc.trashed })).children(
				doc.trashed && h.div.attrs(sx(styles.banner)).children(
					h.span.attrs(sx(styles.spacer)).children("This document is in the trash. Restore it to edit."),
					Button(h, { size: "sm" }).attr("type", "button").on("click", DocumentPageMessage.ClickedTrash({ trashed: false })).children("Restore"),
				),
				doc.icon !== "" && h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(doc.icon),
				h.h1.attrs(sx(styles.titleHeading)).children(h.input.attrs({ "aria-label": "Title", maxlength: "200", ...sx(styles.title) })
					.attr("readonly", doc.trashed ? "" : undefined)
					.value(title)
					.on("input", ({ value }) => DocumentPageMessage.EditedTitle({ title: value }))
					.on("blur", DocumentPageMessage.PausedEditing())),
				h.p.attrs(sx(styles.meta)).children(
					h.span.children(`Edited by ${personName(doc.updatedBy)} ${ago(doc.updatedAt, h.props.now)}`),
					h.span.attrs({ role: "status", ...sx(liveRegion.quiet) }).children(model.unsaved ? "Saving…" : null),
					h.span.attrs(sx(styles.spacer)),
					!doc.trashed && Button(h, { size: "sm", emphasis: "ghost", tone: "danger" }).attr("type", "button").on("click", DocumentPageMessage.ClickedTrash({ trashed: true })).children("Move to trash"),
				),
				model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
				Editor(h, {
					key: `document:${doc.id}:${doc.trashed}`,
					props: {
						id: `document-${doc.id}`,
						label: title,
						blocks,
						readOnly: doc.trashed,
						blockTypes: ["paragraph", "heading2", "heading3", "bulleted", "numbered", "todo", "toggle", "quote", "callout", "code", "divider"],
						mentions: true,
						mentionOptions: members.map((m) => ({ id: m.id, kind: "person" as const, label: m.name })),
						emptyPlaceholder: "Start writing…",
						placeholder: "Type / for blocks",
					},
					onEmit: only({
						RequestedChange: ({ blocks }) => DocumentPageMessage.EditedContent({ blocks }),
						Blurred: () => DocumentPageMessage.PausedEditing(),
					}),
				}),
				!doc.trashed && AiMenu(h, { key: `ai:${doc.id}`, props: { entity: "document", ref: doc.id, label: doc.title } }),
				h.section.attrs({ "aria-labelledby": "document-discussion", ...sx(styles.discussion) }).children(
					h.h2.attrs({ id: "document-discussion", ...sx(styles.heading) }).children("Discussion"),
					Comments(h, {
						key: `comments:${doc.id}`,
						props: {
							label: `Comments on ${doc.title}`,
							agentId: `issue-tracker-document-comments:${doc.id}`,
							threads: doc.threads,
							me: meActor,
							mentionables: members.filter((m) => m.id !== meActor.id),
							can: doc.trashed ? [] : ["comment", "react"],
							outcomes: model.commentOutcomes,
							now: h.props.now,
							locale: localeOf(h, undefined) ?? "en-US",
							empty: "No comments yet.",
						},
						onEmit: only({
							RequestedPost: ({ request, thread, body }) => comment(request, { _tag: "Post", thread, body }),
							RequestedReaction: ({ comment: id, emoji, on }) => comment(`react:${id}:${emoji}:${on}`, { _tag: "React", comment: id, emoji, on }),
							RequestedEdit: ({ request, comment: id, body }) => comment(request, { _tag: "Edit", comment: id, body }),
							RequestedDelete: ({ request, comment: id }) => comment(request, { _tag: "Delete", comment: id }),
						}),
					}),
				),
			)
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [...(doc === undefined ? [] : [homeCrumb(doc.home, workspace)]), { label: doc?.title ?? "Document" }],
				actions: doc === undefined ? [] : [FavoriteStar(h, { key: `favorite:${doc.id}`, props: { kind: "document", target: doc.id, label: doc.title || "Untitled" } })] }),
			h.div.attrs(sx(frame.scroll)).children(QueryView(h, h.queries.document, {
				label: "Loading the document",
				fill: true,
				loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading the document", shape: "text", count: 6 })),
				copy: { Unreachable: "Couldn’t load this document." },
				retry: DocumentPageMessage.ClickedRetry(),
				...(AsyncResult.isFailure(h.queries.document) && Option.exists(AsyncResult.error(h.queries.document), (e) => e._tag === "DocumentNotFound")
					? { failure: () => EmptyState(h, { headingLevel: 2, title: "This document doesn’t exist", hint: "It may have been deleted.",
						actions: [h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Documents({ search: {} })) }).children("All documents")] }) }
					: {}),
				ready,
			})),
		)
	},
})

export const DocumentPage = DocumentPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetDocument.layer, GetWorkspace.layer, SaveDocument.layer, TrashDocument.layer, ChangeDocumentComment.layer).pipe(Layer.provide(IssuesLive)),
))
