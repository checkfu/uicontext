import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatNumber } from "../../../../domain/Format.ts"
import { Badge } from "../../../../native/Badge.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import { agentName, type Article, sections } from "../../domain/Helpdesk.ts"
import { GetArticle } from "../../queries/GetArticle.ts"
import { ListArticles } from "../../queries/ListArticles.ts"
import { HelpdeskRoute } from "../../routes.ts"

// The help center on a phone: articles under their sections, and one article to read. Writing and
// editing articles stays in the browser.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	group: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: 56, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: 2 },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	page: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	heading: { ...t.type.pageTitle, color: t.color.fg },
	paragraph: { ...t.type.body, fontSize: t.font.lg, lineHeight: 24, color: t.color.fg },
	strong: { fontWeight: t.weight.semibold },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

const views = (n: number) => (n === 1 ? "1 view" : `${formatNumber(n, "en-US")} views`)

const ArticlesMessage = UiSchema.TaggedEnum({ PressedArticle: { id: Schema.String } })

export const Articles = Native.component({
	name: "Articles",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: ArticlesMessage,
	reads: { theme: themeSource },
	queries: { articles: { query: ListArticles, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedArticle: ($, { id }) => $.run(Router.push(HelpdeskRoute, HelpdeskRoute.Article({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		if (AsyncResult.isInitial(h.queries.articles)) return h.view.style(s.loading).children([0, 1, 2, 3].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 44 }))))
		const all = AsyncResult.getOrElse(h.queries.articles, () => [])
		if (all.length === 0) return EmptyState(h, { title: "No articles yet", hint: "Write one on the web." })
		const row = (a: Article) =>
			Pressable(h, { onPress: ArticlesMessage.PressedArticle({ id: a.id }), props: { pressedStyle: s.rowPressed } })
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
				)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("accessibilityLabel", "Articles").children(
			sections.flatMap((section) => {
				const inSection = all.filter((a) => a.section === section)
				return inSection.length === 0 ? [] : [h.text.key(`g:${section}`).style(s.group).prop("role", "heading").children(section), ...inSection.map(row)]
			}),
		)
	},
})

/** `**bold**` spans in a line of Markdown, as runs of text. */
const runs = (line: string) => line.split(/(\*\*[^*]+\*\*)/u).filter((r) => r !== "").map((r) => (r.startsWith("**") ? { bold: true, text: r.slice(2, -2) } : { bold: false, text: r }))

export const ArticleScreen = Native.component({
	name: "ArticleScreen",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { theme: themeSource },
	queries: { article: { query: GetArticle, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => {
		const s = styles(themeOf(h))
		const result = h.queries.article
		if (AsyncResult.isInitial(result)) return h.view.style(s.loading).children(Skeleton(h, { lines: 1 }), Skeleton(h, { lines: 6 }))
		if (!AsyncResult.isSuccess(result)) {
			const missing = Option.exists(AsyncResult.error(result), (e) => e._tag === "HelpdeskNotFound")
			return EmptyState(h, missing ? { title: "This article is gone", hint: "It may have been deleted." } : { title: "Couldn't load this article", hint: "Check your connection and go back." })
		}
		const a = result.value
		const paragraph = (text: string, i: number) =>
			h.text.key(`p${i}`).style(s.paragraph).prop("selectable", true).children(runs(text).map((r, j) => (r.bold ? h.text.key(`r${j}`).style(s.strong).children(r.text) : r.text)))
		return h.scroll.style(s.screen).contentContainerStyle(s.page).children(
			h.text.style(s.heading).prop("role", "heading").children(a.title),
			h.text.style(s.meta).children([a.section, `Updated ${since(a.updatedAt, h.props.now)} by ${agentName(a.author)}`, a.status === "draft" ? "Draft" : views(a.views)].join(" · ")),
			...a.body.split(/\n+/u).filter((p) => p.trim() !== "").map(paragraph),
		)
	},
})
