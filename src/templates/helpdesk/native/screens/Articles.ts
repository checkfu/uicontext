import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatNumber } from "../../../../domain/Format.ts"
import { Badge } from "../../../../native/Badge.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { since } from "../../../shared/clock.ts"
import { agentName, type Article, sections } from "../../domain/Helpdesk.ts"
import { GetArticle } from "../../queries/GetArticle.ts"
import { ListArticles } from "../../queries/ListArticles.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { HelpdeskRoute } from "../../routes.ts"

// The help center on a phone: articles under their sections, and one article to read. Writing and
// editing articles stays in the browser.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	group: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: 56, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: 2 },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	page: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	heading: { ...t.type.pageTitle, color: t.color.fg },
	paragraph: { ...t.type.body, fontSize: t.font.lg, lineHeight: 24, color: t.color.fg },
	strong: { fontWeight: t.weight.semibold },
} as const))

const views = (n: number) => (n === 1 ? "1 view" : `${formatNumber(n, "en-US")} views`)

const ArticlesMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedArticle: { id: Schema.String } })

export const Articles = Native.component({
	name: "Articles",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: ArticlesMessage,
	reads: { theme: themeSource },
	queries: { articles: { query: ListArticles, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadDesk.make()),
		PressedArticle: ($, { id }) => $.run(Router.push(HelpdeskRoute, HelpdeskRoute.Article({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.articles)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.articles, { label: "Loading articles", fill: true, retry: ArticlesMessage.PressedRetry(), ready: () => null }))
		const all = AsyncResult.getOrElse(h.queries.articles, () => [])
		if (all.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "No articles yet", hint: "Write one on the web." }))
		const row = (a: Article, last: boolean) =>
			Pressable(h, { onPress: ArticlesMessage.PressedArticle({ id: a.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(a.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", `${a.title}${a.status === "draft" ? ". Draft" : ""}. ${views(a.views)}`)
				.prop("testID", `article-row-${a.id}`)
				.children(
					h.view.style(s.text).children(
						h.text.style(s.title).prop("numberOfLines", 2).children(a.title),
						h.text.style(s.meta).children(views(a.views)),
					),
					a.status === "draft" && Badge(h, { label: "Draft" }),
					!last && RowSeparator(h),
				)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("accessibilityLabel", "Articles").pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			...sections.flatMap((section) => {
				const inSection = all.filter((a) => a.section === section)
				return inSection.length === 0 ? [] : [h.text.key(`g:${section}`).style(s.group).prop("role", "heading").children(section), ...inSection.map((a, i) => row(a, i === inSection.length - 1))]
			}),
		)
	},
})

/** `**bold**` spans in a line of Markdown, as runs of text. */
const runs = (line: string) => line.split(/(\*\*[^*]+\*\*)/u).filter((r) => r !== "").map((r) => (r.startsWith("**") ? { bold: true, text: r.slice(2, -2) } : { bold: false, text: r }))

const ArticleScreenMessage = UiSchema.TaggedEnum({ PressedRetry: {} })

export const ArticleScreen = Native.component({
	name: "ArticleScreen",
	props: Schema.Struct({ id: Schema.String, now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: ArticleScreenMessage,
	reads: { theme: themeSource },
	queries: { article: { query: GetArticle, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({}),
	update: { PressedRetry: ($) => $.run(ReloadDesk.make()) },
	view: (h) => {
		const s = styles(themeOf(h))
		const result = h.queries.article
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the article", fill: true, retry: ArticleScreenMessage.PressedRetry(), copy: { HelpdeskNotFound: { sentence: "This article is gone.", nextStep: "It may have been deleted." } }, ready: () => null }),
			)
		}
		const a = result.value
		const paragraph = (text: string, i: number) =>
			h.text.key(`p${i}`).style(s.paragraph).prop("selectable", true).children(runs(text).map((r, j) => (r.bold ? h.text.key(`r${j}`).style(s.strong).children(r.text) : r.text)))
		// the bar's title, the article's, fades in once this one is under the bar
		return h.scroll.style(s.screen).contentContainerStyle(s.page).pipe(pageScroll(h, h.props.page)).children(
			h.text.style(s.heading).prop("role", "heading").children(a.title),
			h.text.style(s.meta).children([a.section, `Updated ${since(a.updatedAt, h.props.now)} by ${agentName(a.author)}`, a.status === "draft" ? "Draft" : views(a.views)].join(" · ")),
			...a.body.split(/\n+/u).filter((p) => p.trim() !== "").map(paragraph),
		)
	},
})
