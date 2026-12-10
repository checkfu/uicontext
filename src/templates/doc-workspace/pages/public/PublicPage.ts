import { Command, Component, Head, Router, UiSchema } from "effect/ui"
import { Html, HtmlHead } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Editor } from "../../../../Editor.ts"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, leading, space, tracking, weight } from "../../../../tokens.stylex.ts"
import { Database } from "../../components/DatabaseLazy.ts"
import { company } from "../../domain/Doc.ts"
import { GetPublicPage } from "../../queries/GetPublicPage.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { DocWorkspaceRoute, publicHref, publicRoute } from "../../routes.ts"
import { DocsLive } from "../../services/Docs.ts"
import { AddRecord, EditCollection, EditRecord, FillAi, GenerateRow, ImportRows, SetRowDefault, SetProperty, SubmitForm } from "../../writes.ts"

// `/public/:link`: a page Publish to web put on the open web, as anyone with the link reads it, with
// no sign-in and no app around it. The title, the body, its databases (their tabs switch, nothing
// else changes) and the pages under it, each at the same link. Comments, sharing and history are
// never here. A page that search engines may not list says so in the document's head.

const PublicPageMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	OpenedPage: { page: Schema.String },
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", blockSize: "100%", minBlockSize: 0, backgroundColor: color.app, color: color.fg },
	bar: {
		display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minWidth: 0, paddingBlock: space.md, paddingInline: space.xl,
		borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: color.line, fontSize: font.sm, color: color.muted,
	},
	brand: { flexShrink: 0, fontWeight: weight.semibold, color: color.fg },
	trail: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0, overflow: "hidden", margin: 0, padding: 0, listStyle: "none" },
	crumb: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.muted, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	here: { color: color.fg },
	readOnly: { flexShrink: 0, marginInlineStart: "auto", paddingInline: space.sm, paddingBlock: space.xxs, borderRadius: corner.pill, backgroundColor: color.raised, fontSize: font.xs },
	scroll: { flexGrow: 1, minBlockSize: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { inlineSize: "100%", maxInlineSize: 760, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xxl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	icon: { fontSize: 44, lineHeight: leading.title },
	title: { margin: 0, marginBlockEnd: space.lg, fontSize: "2.1em", fontWeight: weight.bold, letterSpacing: tracking.display, lineHeight: leading.title, overflowWrap: "anywhere" },
	section: { marginBlockStart: space.xxl, display: "grid", gap: space.sm },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.muted },
	list: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: space.xxs },
	child: {
		display: "flex", alignItems: "center", gap: space.sm, paddingBlock: space.sm, paddingInline: space.sm, borderRadius: corner.control, color: color.fg, textDecoration: "none",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
	},
	foot: { marginBlockStart: space.xxl, fontSize: font.xs, color: color.faint },
})

export const PublicPageNoDeps = Html.component({
	name: "DocPublicPage",
	props: Schema.Struct({ link: Schema.String, page: Schema.NullOr(Schema.String), now: Schema.String }),
	model: Schema.Struct({}),
	message: PublicPageMessage,
	queries: { detail: { query: GetPublicPage, args: ({ props }) => ({ link: props.link, page: props.page }) } },
}).make({
	init: () => ({}),
	head: ($) => {
		const detail = AsyncResult.getOrElse($.queries.detail, () => null)
		return [
			Head.title(detail === null ? company : detail.page.title || "Untitled"),
			// a page the person keeps off search engines asks them to leave it out
			...(detail !== null && !detail.indexing ? [HtmlHead.meta({ name: "robots", content: "noindex" })] : []),
		]
	},
	update: {
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		OpenedPage: ($, { page }) => $.run(Router.push(DocWorkspaceRoute, publicRoute($.props.link, page)).pipe(Command.asNoop)),
	},
	view: (h) => {
		const { link, now } = h.props
		const loaded = AsyncResult.getOrElse(h.queries.detail, () => null)
		return h.div.attrs(sx(styles.root)).children(
			h.header.attrs(sx(styles.bar)).children(
				h.span.attrs(sx(styles.brand)).children(company),
				loaded !== null && h.ol.attrs({ "aria-label": "Pages", ...sx(styles.trail) }).children(loaded.trail.map((p, i) => {
					const last = i === loaded.trail.length - 1
					return h.li.key(p.id).attrs(sx(styles.crumb)).children(
						"/ ",
						last
							? h.span.attrs({ "aria-current": "page", ...sx(styles.here) }).children(p.title)
							: h.a.attrs({ href: publicHref(link, i === 0 ? null : p.id), ...sx(styles.crumb) }).children(p.title),
					)
				})),
				h.span.attrs(sx(styles.readOnly)).children("Read-only"),
			),
			h.div.attrs(sx(styles.scroll)).children(QueryView(h, h.queries.detail, {
				label: "Loading the page",
				fill: true,
				loading: () => h.div.attrs(sx(styles.body)).children(SkeletonList(h, { label: "Loading the page", shape: "text", count: 8 })),
				copy: {
					Unreachable: "Couldn’t load this page.",
					PageNotFound: { sentence: "This page isn’t on the web.", nextStep: "Its link may have been turned off, or it moved." },
				},
				retry: PublicPageMessage.ClickedRetry(),
				ready: ({ page, children, collections }) => {
					const databases = page.blocks.filter((b) => b.type === "database" && b.embed !== undefined)
					return h.article.attrs(sx(styles.body)).children(
						page.icon !== undefined && h.div.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(page.icon),
						h.h1.attrs(sx(styles.title)).children(page.title || "Untitled"),
						Editor(h, {
							key: page.id,
							props: { id: `public-${page.id}`, label: `${page.title || "Untitled"} content`, blocks: page.blocks, readOnly: true, mentions: true },
							onEmit: only({ RequestedOpenMention: ({ mention }) => (mention.kind === "page" && mention.href !== undefined ? PublicPageMessage.OpenedPage({ page: mention.id }) : undefined) }),
							slots: {
								databases: databases.map((block) => {
									const collection = block.embed!.id
									const found = collections[collection]
									return found === undefined ? null : Database(h, { key: block.id, props: { block: block.id, collection, now, found, readOnly: "Read-only on the web" } })
								}),
							},
						}),
						children.length > 0 && h.section.attrs({ "aria-labelledby": "public-children", ...sx(styles.section) }).children(
							h.h2.attrs({ id: "public-children", ...sx(styles.heading) }).children("Pages inside"),
							h.ul.attrs(sx(styles.list)).children(children.map((c) => h.li.key(c.id).children(
								h.a.attrs({ href: publicHref(link, c.id), ...sx(styles.child) }).children(h.span.attrs({ "aria-hidden": "true" }).children(c.icon ?? "📄"), c.title || "Untitled"),
							))),
						),
						h.p.attrs(sx(styles.foot)).children(`Published by ${company} · read-only`),
					)
				},
			})),
		)
	},
})

export const PublicPage = PublicPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetPublicPage.layer, EditCollection.layer, AddRecord.layer, EditRecord.layer, SetProperty.layer, FillAi.layer, GenerateRow.layer, ImportRows.layer, SetRowDefault.layer, SubmitForm.layer).pipe(Layer.provide(DocsLive)),
))
