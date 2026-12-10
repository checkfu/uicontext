import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { Avatar } from "../../Avatar.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, leading, space, stroke, tracking, weight, family } from "../../tokens.stylex.ts"
import { PathIcon, arrowLeftIcon, infoIcon } from "../saas/Icons.ts"
import { longDate, readingTime } from "./Content.ts"
import { rhythm, type } from "./marketing.stylex.ts"
import { Action, sectionStyles } from "./Section.ts"
import { localeOf, localeSource } from "../../Locale.ts"

// A blog post: the headline, who wrote it and when, then the text at a reading width (about 65
// characters a line) with a list of its sections beside it on a wide screen and above it on a
// phone. The list marks the section being read as the page scrolls.
//
// The body is data, not HTML: paragraphs with links, code and bold, headings with anchors, lists,
// quotes, code blocks, notes and pictures with their size, so nothing moves as they load.

export const Inline = /* @__PURE__ */ Schema.Union([
	Schema.String,
	Schema.Struct({ text: Schema.String, href: Schema.optional(Schema.String), code: Schema.optional(Schema.Boolean), strong: Schema.optional(Schema.Boolean) }),
])
export type Inline = typeof Inline.Type

export const ArticleBlock = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Paragraph", { text: Schema.Array(Inline) }),
	/** a section's heading: 2 for a section, 3 for a part of one; `id` is its anchor */
	Schema.TaggedStruct("Heading", { id: Schema.String, text: Schema.String, level: Schema.Literals([2, 3]) }),
	Schema.TaggedStruct("List", { items: Schema.Array(Schema.Array(Inline)), ordered: Schema.optional(Schema.Boolean) }),
	Schema.TaggedStruct("Quote", { text: Schema.String, cite: Schema.optional(Schema.String) }),
	Schema.TaggedStruct("Code", { code: Schema.String, language: Schema.optional(Schema.String) }),
	Schema.TaggedStruct("Note", { text: Schema.Array(Inline) }),
	Schema.TaggedStruct("Figure", { src: Schema.String, width: Schema.Number, height: Schema.Number, alt: Schema.String, caption: Schema.optional(Schema.String) }),
])
export type ArticleBlock = typeof ArticleBlock.Type

export const BlogPostProps = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	/** the sentence under the headline */
	dek: Schema.optional(Schema.String),
	/** the post's category, linking to the others in it */
	category: Schema.optional(Action),
	author: Schema.Struct({ name: Schema.String, role: Schema.optional(Schema.String), avatar: Schema.optional(Schema.String) }),
	/** the ISO day it was published */
	date: Schema.String,
	minutes: Schema.Number,
	body: Schema.Array(ArticleBlock),
	/** "All posts", above the headline */
	back: Schema.optional(Action),
	locale: Schema.optional(Schema.String),
})
export type BlogPostProps = typeof BlogPostProps.Type

export const BlogPostMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ScrolledTo: { id: Schema.String } })

const styles = stylex.create({
	root: { containerType: "inline-size", inlineSize: "100%", backgroundColor: color.panel, color: color.fg, fontFamily: family.sans },
	inner: {
		boxSizing: "border-box",
		maxInlineSize: `calc(${rhythm.page} + 2 * ${rhythm.gutter})`,
		marginInline: "auto",
		paddingInline: rhythm.gutter,
		paddingBlock: rhythm.section,
		display: "grid",
		gap: { default: space.xxl, "@container (min-width: 1024px)": 48 },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "minmax(0, 1fr) minmax(0, 42rem) minmax(0, 1fr)" },
	},
	header: { display: "grid", gap: space.xl, gridColumn: { default: "auto", "@container (min-width: 1024px)": "2" }, paddingBlockEnd: { default: space.md, "@container (min-width: 768px)": space.xxl } },
	back: { display: "inline-flex", alignItems: "center", gap: space.xs, justifySelf: "start", fontSize: font.sm, color: color.muted, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 3 },
	category: { justifySelf: "start", fontSize: font.sm, fontWeight: weight.semibold, color: color.muted, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 3 },
	title: { margin: 0, fontSize: "clamp(2rem, 1.4rem + 2.6cqi, 3.25rem)", lineHeight: leading.title, fontWeight: weight.bold, letterSpacing: tracking.display, textWrap: "balance" },
	dek: { margin: 0, fontSize: type.lede, lineHeight: leading.body, color: color.muted, textWrap: "pretty" },
	byline: { display: "flex", alignItems: "center", gap: space.lg, flexWrap: "wrap", marginBlockStart: space.sm },
	bylineText: { display: "grid", fontSize: font.sm, lineHeight: leading.label, minInlineSize: 0 },
	bylineName: { fontWeight: weight.semibold, color: color.fg },
	bylineMeta: { color: color.muted },
	toc: {
		gridColumn: { default: "auto", "@container (min-width: 1024px)": "3" },
		gridRow: { default: "auto", "@container (min-width: 1024px)": "2" },
		alignSelf: "start",
		position: { default: "static", "@container (min-width: 1024px)": "sticky" },
		insetBlockStart: space.xxl,
		padding: { default: space.xl, "@container (min-width: 1024px)": 0 },
		paddingInlineStart: { default: space.xl, "@container (min-width: 1024px)": space.xxl },
		borderWidth: { default: 1, "@container (min-width: 1024px)": 0 },
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: { default: corner.card, "@container (min-width: 1024px)": 0 },
		fontSize: font.sm,
	},
	tocTitle: { margin: 0, marginBlockEnd: space.md, fontSize: font.sm, fontWeight: weight.semibold },
	tocList: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	tocLink: {
		display: "block",
		paddingBlock: { default: space.xs, "@media (pointer: coarse)": space.md },
		paddingInlineStart: space.md,
		marginInlineStart: { default: 0, "@container (min-width: 1024px)": -1 },
		borderInlineStartWidth: { default: 0, "@container (min-width: 1024px)": 1 },
		borderInlineStartStyle: "solid",
		borderInlineStartColor: { default: "transparent", ":is([aria-current=true])": color.fg },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg }, ":is([aria-current=true])": color.fg },
		fontWeight: { default: weight.regular, ":is([aria-current=true])": `calc(${weight.medium} + 50)` },
		lineHeight: leading.body,
		textDecoration: "none",
		borderRadius: { default: `calc(${corner.control} - 2px)`, "@container (min-width: 1024px)": 0 },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	tocSub: { paddingInlineStart: space.xxl },
	tocRail: { borderInlineStartWidth: { default: 0, "@container (min-width: 1024px)": 1 }, borderInlineStartStyle: "solid", borderInlineStartColor: color.line },
	body: { gridColumn: { default: "auto", "@container (min-width: 1024px)": "2" }, gridRow: { default: "auto", "@container (min-width: 1024px)": "2" }, minInlineSize: 0, maxInlineSize: "65ch", fontSize: type.prose, lineHeight: leading.prose },
	p: { margin: 0, marginBlockEnd: "1.25em", textWrap: "pretty" },
	h2: { margin: 0, marginBlockStart: "2.2em", marginBlockEnd: "0.6em", fontSize: "1.5em", lineHeight: leading.title, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.display, scrollMarginBlockStart: 96 },
	h3: { margin: 0, marginBlockStart: "1.8em", marginBlockEnd: "0.5em", fontSize: "1.2em", lineHeight: leading.label, fontWeight: weight.semibold, letterSpacing: tracking.title, scrollMarginBlockStart: 96 },
	first: { marginBlockStart: 0 },
	list: { margin: 0, marginBlockEnd: "1.25em", paddingInlineStart: "1.35em" },
	li: { marginBlockEnd: "0.4em", paddingInlineStart: "0.25em" },
	quote: {
		margin: 0,
		marginBlock: "1.75em",
		paddingInlineStart: "1.1em",
		borderInlineStartWidth: 2,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.fg,
		fontSize: "1.125em",
		lineHeight: leading.prose,
	},
	quoteText: { margin: 0 },
	cite: { display: "block", marginBlockStart: "0.5em", fontSize: font.sm, fontStyle: "normal", color: color.muted },
	pre: {
		margin: 0,
		marginBlockEnd: "1.5em",
		padding: space.xl,
		overflowX: "auto",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.raised,
		fontFamily: family.mono,
		fontSize: font.sm,
		lineHeight: leading.prose,
		tabSize: 2,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	code: { fontFamily: family.mono, fontSize: "0.875em", paddingInline: "0.35em", paddingBlock: "0.1em", borderRadius: corner.tag, backgroundColor: color.raised, overflowWrap: "anywhere" },
	link: { color: color.fg, textDecoration: "underline", textDecorationColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, textUnderlineOffset: 3, textDecorationThickness: 1, overflowWrap: "anywhere" },
	note: {
		display: "flex",
		gap: space.lg,
		margin: 0,
		marginBlockEnd: "1.5em",
		padding: space.xl,
		borderRadius: corner.card,
		backgroundColor: `color-mix(in srgb, ${color.info} 8%, ${color.panel})`,
		fontSize: "0.9375em",
		lineHeight: leading.prose,
	},
	noteIcon: { display: "inline-flex", color: color.info, marginBlockStart: 3 },
	figure: { margin: 0, marginBlock: "1.75em" },
	img: { display: "block", inlineSize: "100%", blockSize: "auto", borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	caption: { marginBlockStart: space.md, fontSize: font.sm, lineHeight: leading.body, color: color.muted },
})

/** Marks the heading nearest the top of the screen as the one being read. */
const TrackSection = /* @__PURE__ */ Mount.makeStream("BlogPost.TrackSection", { args: { ids: Schema.Array(Schema.String) } }, (article: HTMLElement, args) =>
	Stream.callback<typeof BlogPostMessage.Type>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				if (typeof IntersectionObserver === "undefined") return () => {}
				const headings = args.ids.map((id) => article.querySelector<HTMLElement>(`#${CSS.escape(id)}`)).filter((el): el is HTMLElement => el !== null)
				const visible = new Set<HTMLElement>()
				let last = ""
				const pick = () => {
					// the first heading in the top of the view, or the last one scrolled past; at the end of
					// the page, the last one on screen, since it may never reach the top
					const page = document.scrollingElement
					const atEnd = page !== null && page.scrollTop + window.innerHeight >= page.scrollHeight - 2
					const inView = headings.find((el) => visible.has(el))
					const passed = [...headings].reverse().find((el) => el.getBoundingClientRect().top < (atEnd ? window.innerHeight : 120))
					const id = ((atEnd ? passed : inView ?? passed) ?? headings[0])?.id ?? ""
					if (id !== "" && id !== last) {
						last = id
						Queue.offerUnsafe(queue, BlogPostMessage.ScrolledTo({ id }))
					}
				}
				const observer = new IntersectionObserver(
					(entries) => {
						for (const entry of entries) {
							if (entry.isIntersecting) visible.add(entry.target as HTMLElement)
							else visible.delete(entry.target as HTMLElement)
						}
						pick()
					},
					{ rootMargin: "0px 0px -60% 0px" },
				)
				let frame = 0
				const onScroll = () => {
					if (frame === 0) frame = requestAnimationFrame(() => ((frame = 0), pick()))
				}
				headings.forEach((el) => observer.observe(el))
				window.addEventListener("scroll", onScroll, { passive: true })
				return () => (observer.disconnect(), window.removeEventListener("scroll", onScroll), cancelAnimationFrame(frame))
			}),
			(stop) => Effect.sync(stop),
		),
	),
)

export const BlogPost = /* @__PURE__ */ Html.component({
	name: "BlogPost",
	props: BlogPostProps,
	model: Schema.Struct({ active: Schema.NullOr(Schema.String) }),
	message: BlogPostMessage,
	reads: { locale: localeSource },
	restore: false,
}).make({
	init: () => ({ active: null }),
	update: { ScrolledTo: ($, { id }) => $.evolve({ active: id }) },
	view: (h, model) => {
		const props = h.props
		const headings = props.body.filter((block): block is Extract<ArticleBlock, { _tag: "Heading" }> => block._tag === "Heading")
		const active = model.active ?? headings[0]?.id ?? null
		const inline = (runs: ReadonlyArray<Inline>) =>
			runs.map((run) =>
				typeof run === "string"
					? run
					: run.href !== undefined
						? h.a.attrs({ href: run.href, ...sx(styles.link) }).children(run.code === true ? h.code.attrs(sx(styles.code)).children(run.text) : run.text)
						: run.code === true
							? h.code.attrs(sx(styles.code)).children(run.text)
							: run.strong === true
								? h.strong.children(run.text)
								: run.text,
			)
		return h.article.attrs({ "aria-labelledby": "post-title", ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.inner)).children(
				h.header.attrs(sx(styles.header)).children(
					props.back !== undefined && h.a.attrs({ href: props.back.href, ...sx(styles.back, sectionStyles.focus) }).children(
						h.span.attrs(sx(sectionStyles.arrowFlip)).children(PathIcon(h, arrowLeftIcon, 14)),
						props.back.label,
					),
					props.category !== undefined && h.a.attrs({ href: props.category.href, ...sx(styles.category, sectionStyles.focus) }).children(props.category.label),
					h.h1.attrs({ id: "post-title", ...sx(styles.title) }).children(props.title),
					props.dek !== undefined && h.p.attrs(sx(styles.dek)).children(props.dek),
					h.div.attrs(sx(styles.byline)).children(
						Avatar(h, { key: "author", id: props.author.name, name: props.author.name, size: "lg", decorative: true, ...(props.author.avatar === undefined ? {} : { image: props.author.avatar }) }),
						h.p.attrs(sx(styles.bylineText, sectionStyles.list)).children(
							h.span.attrs(sx(styles.bylineName)).children(props.author.name),
							props.author.role !== undefined && h.span.attrs(sx(styles.bylineMeta)).children(props.author.role),
							h.span.attrs(sx(styles.bylineMeta)).children(h.time.attrs({ datetime: props.date }).children(longDate(props.date, localeOf(h, props.locale))), " · ", readingTime(props.minutes)),
						),
					),
				),
				headings.length > 1 && h.nav.attrs({ "aria-labelledby": "post-toc", ...sx(styles.toc) }).children(
					h.h2.attrs({ id: "post-toc", ...sx(styles.tocTitle) }).children("On this page"),
					h.ul.attrs(sx(styles.tocList, styles.tocRail)).children(
						headings.map((heading) =>
							h.li.key(heading.id).children(
								h.a.attrs({ href: `#${heading.id}`, "aria-current": heading.id === active ? "true" : undefined, ...sx(styles.tocLink, heading.level === 3 && styles.tocSub) }).children(heading.text),
							),
						),
					),
				),
				h.div.attrs(sx(styles.body)).onMount(TrackSection({ ids: headings.map((heading) => heading.id) })).children(
					props.body.map((block, i) => {
						switch (block._tag) {
							case "Paragraph":
								return h.p.key(`${i}`).attrs(sx(styles.p)).children(inline(block.text))
							case "Heading":
								return (block.level === 2 ? h.h2 : h.h3).key(block.id).attrs({ id: block.id, ...sx(block.level === 2 ? styles.h2 : styles.h3, i === 0 && styles.first) }).children(block.text)
							case "List":
								return (block.ordered === true ? h.ol : h.ul).key(`${i}`).attrs(sx(styles.list)).children(block.items.map((item, j) => h.li.key(`${j}`).attrs(sx(styles.li)).children(inline(item))))
							case "Quote":
								return h.figure.key(`${i}`).attrs(sx(styles.quote)).children(
									h.blockquote.attrs(sx(styles.quoteText)).children(block.text),
									block.cite !== undefined && h.figcaption.attrs(sx(styles.cite)).children(`— ${block.cite}`),
								)
							case "Code":
								return h.pre.key(`${i}`).attrs({ tabindex: "0", "aria-label": block.language === undefined ? "Code" : `${block.language} code`, ...sx(styles.pre) }).children(h.code.children(block.code))
							case "Note":
								return h.p.key(`${i}`).attrs(sx(styles.note)).children(h.span.attrs(sx(styles.noteIcon)).children(PathIcon(h, infoIcon, 18)), h.span.children(inline(block.text)))
							case "Figure":
								return h.figure.key(`${i}`).attrs(sx(styles.figure)).children(
									h.img.attrs({ src: block.src, width: String(block.width), height: String(block.height), alt: block.alt, loading: "lazy", decoding: "async", ...sx(styles.img) }),
									block.caption !== undefined && h.figcaption.attrs(sx(styles.caption)).children(block.caption),
								)
						}
					}),
				),
			),
		)
	},
})
