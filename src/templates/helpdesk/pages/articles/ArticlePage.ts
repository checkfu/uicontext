import { Command, Component, Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Duration, Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { CopyButton } from "../../../../CopyButton.ts"
import { Input, Select, Textarea } from "../../../../FormControls.ts"
import { Prose } from "../../../../Prose.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight, family } from "../../../../tokens.stylex.ts"
import { SaveOnLeave } from "../../../shared/leave.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { TrackWidth } from "../../../shared/width.ts"
import { day, percent } from "../../components/format.ts"
import { type Article, ArticleStatus, articleUrl, HelpdeskTag, sections } from "../../domain/Helpdesk.ts"
import { GetArticle } from "../../queries/GetArticle.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { HelpdeskRoute, SIDEBAR } from "../../routes.ts"
import { Helpdesk, HelpdeskLive } from "../../services/Helpdesk.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/articles/:id`: one help article, written in Markdown beside its preview (or one at a time on a
// phone). It saves as you pause; leaving right after typing saves too. Publishing puts it on the
// help center, where replies link to it; a draft stays private.

const Draft = Schema.Struct({ title: Schema.String, section: Schema.String, body: Schema.String, status: ArticleStatus })
type Draft = typeof Draft.Type

const ArticlePageMessage = UiSchema.TaggedEnum({
	EditedTitle: { title: Schema.String },
	EditedBody: { body: Schema.String },
	PickedSection: { section: Schema.String },
	ClickedPublish: { publish: Schema.Boolean },
	PickedPane: { pane: Schema.String },
	Resized: { wide: Schema.Boolean },
	SucceededSave: { version: Schema.Number },
	FailedSave: { version: Schema.Number, reason: Schema.String },
	ClickedRetry: {},
})

/** Saves the draft after a pause in the typing; a newer keystroke cancels the wait, never the save. */
export class SaveArticle extends Command.Service<SaveArticle>()("helpdesk/SaveArticle", {
	args: { id: Schema.String, draft: Draft, version: Schema.Number, wait: Schema.Boolean },
	success: ArticlePageMessage,
	mode: "switch",
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ id, draft, version, wait }) =>
		Effect.andThen(wait ? Effect.sleep(Duration.millis(700)) : Effect.void, desk.saveArticle({ id, ...draft }).pipe(Effect.match({
			onSuccess: () => ArticlePageMessage.SucceededSave({ version }),
			onFailure: (error) => ArticlePageMessage.FailedSave({ version, reason: error._tag === "HelpdeskRefused" ? error.reason : "This article no longer exists." }),
		}), Effect.uninterruptible))))
}

/** Saves what the autosave hasn't yet when the person leaves the article. */
const SaveArticleOnLeave = SaveOnLeave(
	"ArticlePage.SaveArticleOnLeave",
	Schema.Struct({ id: Schema.String, draft: Schema.NullOr(Draft) }),
	(_node, { id, draft }) => (draft === null ? null : { id, draft }),
	({ id, draft }) => Effect.gen(function* () {
		// a publish that can't go through yet still keeps the words, as a draft
		yield* Effect.ignore((yield* Helpdesk).saveArticle({ id, ...draft, status: draft.status === "published" && (draft.title.trim() === "" || draft.body.trim() === "") ? "draft" : draft.status }))
		yield* GetArticle.invalidate({ id })
	}),
)

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0 },
	body: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) minmax(0, 1fr)", "@container (max-width: 900px)": "minmax(0, 1fr)" }, flexGrow: 1, minHeight: 0 },
	pane: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.md } },
	previewPane: { backgroundColor: color.app, borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line },
	title: { fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.01em", minBlockSize: 44 },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	section: { width: "14rem", maxWidth: "100%" },
	text: { flexGrow: 1, minBlockSize: 320, resize: "vertical", fontFamily: family.mono, fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, lineHeight: 1.6 },
	status: { color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	previewTitle: { margin: 0, fontSize: font.xxl, fontWeight: weight.semibold, letterSpacing: "-0.015em", textWrap: "balance" },
	previewMeta: { margin: 0, color: color.muted, fontSize: font.sm },
	previewEmpty: { margin: 0, color: color.faint, fontSize: font.sm },
	paper: { display: "grid", gap: space.md, maxWidth: "65ch" },
	link: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, padding: space.sm, borderRadius: corner.control, backgroundColor: color.raised, fontSize: font.xs, color: color.muted },
	url: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: family.mono },
	paneSwitch: { display: { default: "none", "@container (max-width: 900px)": "flex" } },
	hide: { display: "none" },
})

const ArticlePageModel = Schema.Struct({
	/** the article as edited on this visit; null until the first change */
	draft: Schema.NullOr(Draft),
	/** the newest change, and the newest the service has */
	version: Schema.Number,
	saved: Schema.Number,
	error: Schema.NullOr(Schema.String),
	pane: Schema.Literals(["write", "preview"]),
	wide: Schema.Boolean,
})
type ArticlePageModel = typeof ArticlePageModel.Type

const ArticlePageAgent = Agent.contract({
	component: "ArticlePage", message: ArticlePageMessage, id: (props: { readonly id: string }) => `helpdesk-article:${props.id}`, label: () => "Article editor",
	snapshot: { schema: Schema.Struct({ id: Schema.String, unsaved: Schema.Boolean }), from: (model: ArticlePageModel, props) => ({ id: props.id, unsaved: model.version !== model.saved }) },
	actions: {
		EditedTitle: { description: "Set the article's title" },
		EditedBody: { description: "Replace the article's Markdown text" },
		PickedSection: { description: `Move the article to a section: ${sections.join(", ")}` },
		ClickedPublish: { description: "Publish the article to the help center (true) or take it back to a draft (false)" },
	},
})

export const ArticlePageNoDeps = Html.component({
	name: "ArticlePage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: ArticlePageModel,
	message: ArticlePageMessage,
	reads: { locale: localeSource },
	queries: { article: { query: GetArticle, args: ({ props }) => ({ id: props.id }) } },
	restore: (model) => ({ ...model, error: null }),
}).make({
	init: () => ({ draft: null, version: 0, saved: 0, error: null, pane: "write", wide: true }),
	subscriptions: ($) => [ArticlePageAgent($)],
	update: {
		EditedTitle: ($, { title }) => {
			const patch = edited($.model, $.queries.article, (d) => ({ ...d, title }))
			return patch === undefined ? $.model : $.evolve(patch).run(save($.props.id, patch, true))
		},
		EditedBody: ($, { body }) => {
			const patch = edited($.model, $.queries.article, (d) => ({ ...d, body }))
			return patch === undefined ? $.model : $.evolve(patch).run(save($.props.id, patch, true))
		},
		PickedSection: ($, { section }) => {
			const patch = edited($.model, $.queries.article, (d) => ({ ...d, section }))
			return patch === undefined ? $.model : $.evolve(patch).run(save($.props.id, patch, false))
		},
		ClickedPublish: ($, { publish }) => {
			const patch = edited($.model, $.queries.article, (d) => ({ ...d, status: publish ? "published" as const : "draft" as const }))
			return patch === undefined ? $.model : $.evolve(patch).run(save($.props.id, patch, false))
		},
		PickedPane: ($, { pane }) => $.evolve({ pane: pane === "preview" ? "preview" : "write" }),
		Resized: ($, { wide }) => $.evolve({ wide }),
		ClickedRetry: ($) => $.run(ReloadDesk.make()),
		SucceededSave: ($, { version }) => $.evolve({ saved: (s) => Math.max(s, version), error: null }),
		FailedSave: ($, { version, reason }) => $.evolve({
			error: reason,
			saved: (s) => Math.max(s, version),
			// a publish that was refused goes back to a draft, so the switch says what's true
			draft: (d) => (d === null ? null : { ...d, status: "draft" }),
		}),
	},
	view: (h, model) => {
		const result = h.queries.article
		const back = HelpdeskRoute.print(HelpdeskRoute.Articles())
		const title = AsyncResult.isSuccess(result) ? (model.draft?.title ?? result.value.title) || "Untitled article" : "Article"
		const missing = AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "HelpdeskNotFound")
		return h.div.attrs(sx(styles.page)).onMount(TrackWidth({ at: 900 }).pipe(Mount.map((wide) => ArticlePageMessage.Resized({ wide })))).children(
			!AsyncResult.isSuccess(result) && PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Knowledge base", href: back }, { label: missing ? "Not found" : "Article" }] }),
			missing
				? EmptyState(h, { headingLevel: 2, title: "This article doesn’t exist", hint: "It may have been deleted, or the link is mistyped.", actions: [h.a.attrs({ href: back }).children("Back to the knowledge base")] })
				: QueryView(h, result, {
					label: "Loading article",
					fill: true,
					loading: () => h.div.attrs(sx(styles.pane)).children(SkeletonList(h, { label: "Loading article", shape: "text", count: 8 })),
					copy: { Unreachable: "Couldn’t load this article." },
					retry: ArticlePageMessage.ClickedRetry(),
					ready: (value) => Editor(h, value, model, h.props.now, title, back),
				}),
		)
	},
})

/** The draft after one edit, from what's typed so far or the stored article; undefined until it loads. */
const edited = (model: ArticlePageModel, article: AsyncResult.AsyncResult<Article, unknown>, edit: (draft: Draft) => Draft) => {
	if (!AsyncResult.isSuccess(article)) return undefined
	const stored = article.value
	return { draft: edit(model.draft ?? { title: stored.title, section: stored.section, body: stored.body, status: stored.status }), version: model.version + 1, error: null }
}
const save = (id: string, patch: { readonly draft: Draft; readonly version: number }, wait: boolean) =>
	SaveArticle.make({ id, draft: patch.draft, version: patch.version, wait }).pipe(Command.afterRefetch("3 seconds"))

type H = Html.H<typeof ArticlePageMessage.Type>

const Editor = (h: H, article: Article, model: ArticlePageModel, now: string, title: string, back: string) => {
	const draft = model.draft ?? { title: article.title, section: article.section, body: article.body, status: article.status }
	const unsaved = model.version !== model.saved
	const published = draft.status === "published"
	const showWrite = model.wide || model.pane === "write"
	const showPreview = model.wide || model.pane === "preview"
	return [
		PageBar(h, { heading: false, sidebarId: SIDEBAR,
			trail: [{ label: "Knowledge base", href: back }, { label: title }],
			actions: [
				h.span.attrs({ role: "status", ...sx(styles.status) }).children(unsaved ? "Saving…" : model.version > 0 ? "Saved" : `Updated ${day(article.updatedAt, now, localeOf(h, undefined) ?? "en-US")}`),
				Button(h, { size: "sm", tone: published ? "neutral" : "primary" }).on("click", ArticlePageMessage.ClickedPublish({ publish: !published })).children(published ? "Unpublish" : "Publish"),
			],
		}),
		h.div.key("switch").attrs(sx(frame.tools, styles.paneSwitch)).children(SegmentedControl(h, {
			label: "Show", size: "sm", value: model.pane, options: [{ value: "write", label: "Write" }, { value: "preview", label: "Preview" }],
			onChange: (pane) => ArticlePageMessage.PickedPane({ pane }),
		})),
		h.div.key("body").attrs(sx(styles.body)).onMount(SaveArticleOnLeave({ id: article.id, draft: unsaved ? draft : null })).children(
			h.div.attrs(sx(styles.pane, !showWrite && styles.hide)).children(
				Input(h, { style: styles.title }).attrs({ "aria-label": "Title", placeholder: "Article title", autocomplete: "off", autofocus: article.title === "" ? "" : undefined })
					.value(draft.title).on("input", ({ value }) => ArticlePageMessage.EditedTitle({ title: value })),
				h.div.attrs(sx(styles.row)).children(
					Select(h, { style: [frame.control, styles.section] }).attrs({ "aria-label": "Section" }).value(draft.section)
						.on("change", ({ value }) => ArticlePageMessage.PickedSection({ section: value }))
						.children(sections.map((s) => h.option.key(s).attrs({ value: s }).children(s))),
					h.span.attrs(sx(styles.status)).children(published ? `Live · ${formatNumber(article.views, localeOf(h, undefined) ?? "en-US")} views${article.helpful === null ? "" : ` · ${percent(article.helpful)} helpful`}` : "Draft: only your team can see it"),
				),
				model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
				Textarea(h, { style: styles.text }).attrs({ "aria-label": "Article text, in Markdown", placeholder: "Write the answer. Markdown works: **bold**, lists, [links](https://…)." })
					.value(draft.body).on("input", ({ value }) => ArticlePageMessage.EditedBody({ body: value })),
			),
			h.div.attrs({ "aria-label": "Preview", role: "region", ...sx(styles.pane, styles.previewPane, !showPreview && styles.hide) }).children(h.div.attrs(sx(styles.paper)).children(
				h.h1.attrs(sx(styles.previewTitle)).children(draft.title.trim() === "" ? "Untitled article" : draft.title),
				h.p.attrs(sx(styles.previewMeta)).children(draft.section),
				draft.body.trim() === "" ? h.p.attrs(sx(styles.previewEmpty)).children("The preview shows here as you write.") : Prose(h, draft.body),
				published && h.div.attrs(sx(styles.link)).children(
					h.span.attrs(sx(styles.url)).children(articleUrl({ id: article.id, title: draft.title })),
					CopyButton(h, { key: "copy-link", props: { value: articleUrl({ id: article.id, title: draft.title }), label: "Copy link" } }),
				),
			)),
		),
	]
}

export const ArticlePage = ArticlePageNoDeps.pipe(Component.provide(Layer.mergeAll(GetArticle.layer, SaveArticle.layer).pipe(Layer.provide(HelpdeskLive))))
