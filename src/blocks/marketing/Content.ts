import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../Avatar.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, leading, motion, space, stroke, tracking, weight, family } from "../../tokens.stylex.ts"
import { type Action, ArrowLink, Section, SectionHeader, sectionStyles } from "./Section.ts"

// The pages that change every week: the changelog and the blog's index. (The article itself is
// `BlogPost`, in Article.ts.) Dates arrive as ISO days ("2026-11-28") and are written for the
// reader's locale; each sits in a `<time>` with the machine-readable day.

export interface Author {
	readonly name: string
	readonly role?: string
	readonly avatar?: string
}

export interface Change {
	readonly kind: "Added" | "Improved" | "Fixed"
	readonly text: string
}

export interface ChangelogEntry<M = never> {
	/** the anchor: "2026-11-28" */
	readonly id: string
	/** the ISO day it shipped */
	readonly date: string
	readonly version?: string
	readonly title: string
	readonly body: string
	readonly changes?: ReadonlyArray<Change>
	/** a ProductShot of what changed */
	readonly media?: View.Content<M>
}

export interface Post {
	readonly href: string
	readonly title: string
	readonly excerpt: string
	readonly category: string
	readonly date: string
	readonly minutes: number
	readonly author: Author
}

/** "November 28, 2026", in UTC so the day doesn't move with the reader's time zone. */
export const longDate = (iso: string, locale?: string) =>
	new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`))

/** "6 min read" */
export const readingTime = (minutes: number) => `${Math.max(1, Math.round(minutes))} min read`

const styles = stylex.create({
	entries: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	entry: {
		display: "grid",
		gap: { default: space.lg, "@container (min-width: 768px)": 40 },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 768px)": "11rem minmax(0, 1fr)" },
		paddingBlock: { default: space.xxl, "@container (min-width: 768px)": 40 },
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	when: {
		display: "flex",
		flexDirection: { default: "row", "@container (min-width: 768px)": "column" },
		alignItems: { default: "center", "@container (min-width: 768px)": "flex-start" },
		gap: space.md,
		alignSelf: "start",
		position: { default: "static", "@container (min-width: 768px)": "sticky" },
		insetBlockStart: space.xxl,
		fontSize: font.sm,
		color: color.muted,
	},
	version: {
		fontFamily: family.mono,
		fontSize: font.xs,
		paddingInline: space.sm,
		paddingBlock: space.xxs,
		borderRadius: corner.tag,
		backgroundColor: color.raised,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		color: color.fg,
	},
	entryBody: { display: "grid", gap: space.lg, minInlineSize: 0, maxInlineSize: "44rem" },
	entryTitle: { margin: 0, fontSize: "clamp(1.25rem, 1.1rem + 0.6cqi, 1.5rem)", lineHeight: leading.title, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.display },
	anchor: {
		color: "inherit",
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		textUnderlineOffset: 4,
		textDecorationThickness: 1,
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	text: { margin: 0, fontSize: font.lg, lineHeight: leading.prose, color: color.muted, maxInlineSize: "65ch" },
	changes: { display: "grid", gap: space.md, margin: 0, padding: 0, listStyle: "none", fontSize: font.base, lineHeight: leading.body },
	change: { display: "grid", gridTemplateColumns: "5.5rem minmax(0, 1fr)", gap: space.md, alignItems: "baseline" },
	kind: { fontSize: font.xs, fontWeight: weight.semibold, letterSpacing: tracking.label },
	added: { color: color.success },
	improved: { color: color.info },
	fixed: { color: color.warning },
	media: { marginBlockStart: space.md },
	// the blog index: the newest post large, then the rest in a grid
	posts: {
		display: "grid",
		gap: { default: space.xl, "@container (min-width: 768px)": space.xxl },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 768px) and (max-width: 1023.98px)": "repeat(2, minmax(0, 1fr))", "@container (min-width: 1024px)": "repeat(3, minmax(0, 1fr))" },
	},
	post: {
		position: "relative",
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.xxl,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":has(a:hover)": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: { default: color.panel, ":has(a:hover)": { default: null, "@media (hover: hover) and (pointer: fine)": color.raised } },
		transitionProperty: "background-color, border-color",
		transitionDuration: motion.fast,
		minInlineSize: 0,
		outline: { default: "none", ":has(a:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	lead: {
		gridColumn: { default: "auto", "@container (min-width: 768px)": "1 / -1" },
		padding: { default: space.xxl, "@container (min-width: 1024px)": 40 },
		backgroundColor: { default: color.app, ":has(a:hover)": { default: null, "@media (hover: hover) and (pointer: fine)": color.raised } },
	},
	category: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted },
	postTitle: { margin: 0, fontSize: "1.0625rem", lineHeight: leading.label, fontWeight: weight.semibold, letterSpacing: tracking.title, textWrap: "balance" },
	leadTitle: { fontSize: "clamp(1.5rem, 1.2rem + 1.4cqi, 2.25rem)", lineHeight: leading.title, letterSpacing: tracking.display, maxInlineSize: "24ch" },
	// the title's link covers the whole card, so the card is one target and one tab stop
	postLink: {
		color: "inherit",
		textDecoration: "none",
		outline: "none",
		"::after": { content: "''", position: "absolute", inset: 0, borderRadius: `calc(${corner.card} + 4px)` },
	},
	excerpt: { margin: 0, flexGrow: 1, fontSize: font.base, lineHeight: leading.prose, color: color.muted, textWrap: "pretty" },
	leadExcerpt: { fontSize: font.lg, maxInlineSize: "60ch" },
	byline: { display: "flex", alignItems: "center", gap: space.md, marginBlockStart: space.md, fontSize: font.sm, color: color.muted, minInlineSize: 0 },
	bylineText: { display: "grid", minInlineSize: 0, lineHeight: leading.label },
	bylineName: { color: color.fg, fontWeight: weight.medium, overflowWrap: "anywhere" },
	sep: { color: color.faint },
	nowrap: { whiteSpace: "nowrap" },
})

const kindStyle = { Added: styles.added, Improved: styles.improved, Fixed: styles.fixed }

/** What shipped, newest first: the day and version, a headline, why it matters, and each change. */
export const Changelog = <M>(
	h: Html.H<M>,
	options: {
		readonly id?: string
		readonly title: string
		readonly lede?: string
		/** 1 when the changelog is the page */
		readonly headingLevel?: 1 | 2
		/** @deprecated Use `headingLevel`. */
		readonly level?: 1 | 2
		readonly entries: ReadonlyArray<ChangelogEntry<M>>
		/** under the header: a feed, a newsletter */
		readonly subscribe?: Action
		readonly locale?: string
	},
) => {
	const id = options.id ?? "changelog-title"
	const page = (options.headingLevel ?? options.level) === 1
	const entryHeading = page ? h.h2 : h.h3
	return Section(h, {
		labelledBy: id,
		children: [
			SectionHeader(h, {
				id,
				title: options.title,
				...(page ? { headingLevel: 1 as const } : {}),
				...(options.lede === undefined ? {} : { lede: options.lede }),
				...(options.subscribe === undefined ? {} : { actions: ArrowLink(h, options.subscribe) }),
			}),
			h.ol.attrs({ reversed: "", ...sx(styles.entries) }).children(
				options.entries.map((entry) =>
					h.li.key(entry.id).attrs({ id: entry.id, ...sx(styles.entry) }).children(
						h.div.attrs(sx(styles.when)).children(
							h.time.attrs({ datetime: entry.date }).children(longDate(entry.date, options.locale)),
							entry.version !== undefined && h.span.attrs(sx(styles.version)).children(entry.version),
						),
						h.article.attrs({ "aria-labelledby": `${entry.id}-title`, ...sx(styles.entryBody) }).children(
							entryHeading.attrs({ id: `${entry.id}-title`, ...sx(styles.entryTitle) }).children(
								h.a.attrs({ href: `#${entry.id}`, ...sx(styles.anchor) }).children(entry.title),
							),
							h.p.attrs(sx(styles.text)).children(entry.body),
							entry.media !== undefined && h.div.attrs(sx(styles.media)).children(entry.media),
							entry.changes !== undefined && entry.changes.length > 0 && h.ul.attrs({ "aria-label": "Changes", ...sx(styles.changes) }).children(
								entry.changes.map((change, i) =>
									h.li.key(`${i}`).attrs(sx(styles.change)).children(h.span.attrs(sx(styles.kind, kindStyle[change.kind])).children(change.kind), h.span.children(change.text)),
								),
							),
						),
					),
				),
			),
		],
	})
}

/** The blog's index: the newest post across the top, the rest in a grid, each card one link. */
export const BlogIndex = <M>(
	h: Html.H<M>,
	options: { readonly id?: string; readonly title: string; readonly lede?: string; readonly headingLevel?: 1 | 2; /** @deprecated Use `headingLevel`. */ readonly level?: 1 | 2; readonly posts: ReadonlyArray<Post>; readonly locale?: string; readonly more?: Action },
) => {
	const id = options.id ?? "blog-title"
	const page = (options.headingLevel ?? options.level) === 1
	const postHeading = page ? h.h2 : h.h3
	return Section(h, {
		labelledBy: id,
		children: [
			SectionHeader(h, {
				id,
				title: options.title,
				...(page ? { headingLevel: 1 as const } : {}),
				...(options.lede === undefined ? {} : { lede: options.lede }),
			}),
			h.ul.attrs(sx(sectionStyles.list, styles.posts)).children(
				options.posts.map((post, i) => {
					const lead = i === 0
					return h.li.key(post.href).attrs(sx(styles.post, lead && styles.lead)).children(
						h.p.attrs(sx(styles.category)).children(post.category),
						postHeading.attrs(sx(styles.postTitle, lead && styles.leadTitle)).children(h.a.attrs({ href: post.href, ...sx(styles.postLink) }).children(post.title)),
						h.p.attrs(sx(styles.excerpt, lead && styles.leadExcerpt)).children(post.excerpt),
						h.p.attrs(sx(styles.byline)).children(
							Avatar(h, { key: `${post.href}:${post.author.name}`, id: post.author.name, name: post.author.name, size: "sm", decorative: true, ...(post.author.avatar === undefined ? {} : { image: post.author.avatar }) }),
							h.span.attrs(sx(styles.bylineText)).children(
								h.span.attrs(sx(styles.bylineName)).children(post.author.name),
								h.span.children(
									h.time.attrs({ datetime: post.date, ...sx(styles.nowrap) }).children(longDate(post.date, options.locale)),
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.sep) }).children(" · "),
									h.span.attrs(sx(styles.nowrap)).children(readingTime(post.minutes)),
								),
							),
						),
					)
				}),
			),
			options.more !== undefined && ArrowLink(h, options.more),
		],
	})
}
