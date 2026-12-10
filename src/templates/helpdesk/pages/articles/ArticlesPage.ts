import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { Input } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { sx } from "../../../../Sx.ts"
import { tint } from "../../../../tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar, FrameIcon } from "../../../../AppFrame.ts"
import { directory } from "../../components/Directory.ts"
import { count, day, percent } from "../../components/format.ts"
import { type Article, HelpdeskTag, sections } from "../../domain/Helpdesk.ts"
import { ListArticles } from "../../queries/ListArticles.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { articleHref, HelpdeskRoute, SIDEBAR } from "../../routes.ts"
import { Helpdesk, HelpdeskLive } from "../../services/Helpdesk.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/articles`: the knowledge base, by section. Each article shows whether it's live on the help
// center, how often it's read and how often it helps. New article starts a draft and opens it.

const Filter = Schema.Literals(["all", "published", "draft"])

const ArticlesPageMessage = UiSchema.TaggedEnum({
	SearchedArticles: { query: Schema.String },
	PickedFilter: { filter: Schema.String },
	ClickedNew: {},
	CreatedArticle: { id: Schema.String },
	ClickedRetry: {},
})

export class CreateArticle extends Command.Service<CreateArticle>()("helpdesk/CreateArticle", {
	args: { section: Schema.String },
	success: ArticlesPageMessage,
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ section }) => Effect.map(desk.createArticle(section), (a) => ArticlesPageMessage.CreatedArticle({ id: a.id }))))
}

const styles = stylex.create({
	section: { display: "grid", gap: space.sm },
	sectionTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted },
	list: { listStyle: "none", margin: 0, padding: space.xs, display: "grid", borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	row: {
		display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) auto auto auto", "@container (max-width: 639px)": "minmax(0, 1fr) auto" }, alignItems: "center", columnGap: space.lg,
		minHeight: `calc(${density.row} + 8px)`, paddingInline: space.md, borderRadius: corner.control, textDecoration: "none", color: color.fg,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: -2,
	},
	name: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: weight.medium, fontSize: font.sm },
	untitled: { color: color.muted, fontStyle: "italic" },
	stat: { color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", display: { default: "block", "@container (max-width: 639px)": "none" } },
	draft: { display: "inline-flex", alignItems: "center", height: 20, paddingInline: space.sm, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.medium, color: color.muted, backgroundColor: color.selected },
	live: { display: "inline-flex", alignItems: "center", height: 20, paddingInline: space.sm, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.medium, color: color.success,
		backgroundColor: tint.successSoft },
	tools: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
})

const ArticlesPageAgent = Agent.contract({
	component: "ArticlesPage", message: ArticlesPageMessage, id: () => "helpdesk-articles", label: () => "Knowledge base",
	snapshot: { schema: Schema.Struct({ search: Schema.String, filter: Schema.String }), from: (model: { readonly query: string; readonly filter: string }) => ({ search: model.query, filter: model.filter }) },
	actions: {
		SearchedArticles: { description: "Search articles by title or text" },
		PickedFilter: { description: "Show all articles, only published ones, or only drafts" },
		ClickedNew: { description: "Start a new draft article and open it" },
	},
})

export const ArticlesPageNoDeps = Html.component({
	name: "ArticlesPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ query: Schema.String, filter: Filter, creating: Schema.Boolean }),
	message: ArticlesPageMessage,
	reads: { locale: localeSource },
	queries: { articles: { query: ListArticles, args: () => ({}) } },
	restore: (model) => ({ ...model, creating: false }),
}).make({
	init: () => ({ query: "", filter: "all", creating: false }),
	subscriptions: ($) => [ArticlesPageAgent($)],
	update: {
		SearchedArticles: ($, { query }) => $.evolve({ query }),
		PickedFilter: ($, { filter }) => $.evolve({ filter: Schema.is(Filter)(filter) ? filter : "all" }),
		ClickedNew: ($) => ($.model.creating ? $.model : $.evolve({ creating: true }).run(CreateArticle.make({ section: sections[0] }))),
		ClickedRetry: ($) => $.run(ReloadDesk.make()),
		CreatedArticle: ($, { id }) => $.evolve({ creating: false }).run(Router.push(HelpdeskRoute, HelpdeskRoute.Article({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const result = h.queries.articles
		const locale = localeOf(h, undefined) ?? "en-US"
		const articles = AsyncResult.getOrElse(result, () => [])
		const needle = model.query.trim().toLowerCase()
		const shown = articles.filter((a) => (model.filter === "all" || a.status === model.filter) && (needle === "" || `${a.title} ${a.body}`.toLowerCase().includes(needle)))
		const drafts = articles.filter((a) => a.status === "draft").length
		const row = (a: Article) => h.li.key(a.id).children(h.a.attrs({ href: articleHref(a.id), ...sx(styles.row) }).children(
			h.span.attrs(sx(styles.name, a.title === "" && styles.untitled)).children(a.title === "" ? "Untitled article" : a.title),
			h.span.attrs(sx(styles.stat)).children(a.status === "draft" ? "—" : `${formatNumber(a.views, locale)} views`),
			h.span.attrs(sx(styles.stat)).children(a.helpful === null ? "No votes" : `${percent(a.helpful)} helpful`),
			a.status === "draft" ? h.span.attrs(sx(styles.draft)).children("Draft") : h.span.attrs({ title: `Updated ${day(a.updatedAt, h.props.now, locale)}`, ...sx(styles.live) }).children("Live"),
		))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR,
				trail: [{ label: "Knowledge base" }],
				actions: [Button(h, { size: "sm", tone: "primary" }).attrs({ "aria-busy": model.creating ? "true" : undefined }).on("click", ArticlesPageMessage.ClickedNew()).children(FrameIcon(h, "plus"), "New article")],
			}),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(directory.body)).children(
				h.div.attrs(sx(directory.head)).children(
					h.div.children(
						h.h1.attrs(sx(directory.title)).children("Knowledge base"),
						h.p.attrs(sx(directory.sub)).children(AsyncResult.isSuccess(result) ? `${count(articles.length - drafts, "article", "articles", locale)} live${drafts === 0 ? "" : `, ${count(drafts, "draft", "drafts", locale)}`}` : AsyncResult.isFailure(result) ? "" : "Loading…"),
					),
					h.div.attrs(sx(styles.tools)).children(
						SegmentedControl(h, { label: "Show", size: "sm", value: model.filter, options: [{ value: "all", label: "All" }, { value: "published", label: "Live" }, { value: "draft", label: "Drafts" }],
							onChange: (filter) => ArticlesPageMessage.PickedFilter({ filter }) }),
						h.div.attrs(sx(directory.search)).children(Input(h, { style: frame.control }).attrs({ type: "search", "aria-label": "Search articles", placeholder: "Search articles…", autocomplete: "off" })
							.value(model.query).on("input", ({ value }) => ArticlesPageMessage.SearchedArticles({ query: value }))),
					),
				),
				QueryView(h, result, {
					label: "Loading articles",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading articles", shape: "rows", count: 8 }),
					isEmpty: (all) => all.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No articles yet", hint: "Write the answers you give most often, and link them from replies.", actions: [Button(h, { tone: "primary" }).on("click", ArticlesPageMessage.ClickedNew()).children("Write the first article")] }),
					copy: { Unreachable: "Couldn’t load articles." },
					retry: ArticlesPageMessage.ClickedRetry(),
					ready: () => shown.length === 0
							? EmptyState(h, { headingLevel: 2, title: "No articles match", hint: needle === "" ? "Nothing here with that status." : `No title or text has “${model.query.trim()}”.` })
							: [...sections, ...new Set(shown.map((a) => a.section).filter((s) => !(sections as ReadonlyArray<string>).includes(s)))].map((section) => {
								const inSection = shown.filter((a) => a.section === section).sort((a, b) => b.views - a.views)
								return inSection.length === 0 ? null : h.section.key(section).attrs({ "aria-label": section, ...sx(styles.section) }).children(
									h.h2.attrs(sx(styles.sectionTitle)).children(section),
									h.ul.attrs(sx(styles.list)).children(inSection.map(row)),
								)
							}),
				}),
			)),
		)
	},
})

export const ArticlesPage = ArticlesPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListArticles.layer, CreateArticle.layer).pipe(Layer.provide(HelpdeskLive))))
