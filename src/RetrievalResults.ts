import { UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { formatNumber } from "./domain/Format.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { retrievalResultsLabels } from "./locale/en/retrievalResults.ts"
import { EnterNew } from "./Motion.ts"

const { t, tParts } = labels(retrievalResultsLabels)

// RetrievalResults: what a search over documents found for a question, before an assistant answers
// from it: each passage ranked by score, with its source and place, the question's words marked in
// it, and whether the answer used it. A line marks the score cutoff, so it's plain which passages
// made it in. Filter to one source; Exclude takes a passage out of the next run (the app hears the
// list and runs the search again). It's the screen for finding out why an answer was wrong: the
// right passage ranked low, or never found.
//
//   RetrievalResults(h, { props: { label: "Sources for this answer", query, chunks: run.chunks,
//     cutoff: 0.7, value: run.excluded },
//     onEmit: { RequestedChange: ({ value }) => Msg.Excluded({ ids: value }) } })
//
// `queryTerms` gives the words that get marked, for a server-side highlight.

export const RetrievedChunk = Schema.Struct({
	id: Schema.String,
	/** The document: "Refund policy.pdf". */
	source: Schema.String,
	/** Where in it: "page 3", "§ 4.2". */
	location: Schema.optional(Schema.String),
	text: Schema.String,
	/** 0 to 1, higher is closer. */
	score: Schema.Number,
	/** The answer cites it. */
	used: Schema.optional(Schema.Boolean),
})
export type RetrievedChunk = typeof RetrievedChunk.Type

const stop = new Set(["a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for", "from", "how", "i", "if", "in", "is", "it", "my", "of", "on", "or", "our", "the", "to", "we", "what", "when", "where", "which", "who", "why", "will", "with", "you", "your"])

/** The question's words worth marking: lower case, no short or common words, no repeats. */
export const queryTerms = (query: string): ReadonlyArray<string> =>
	[...new Set(query.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter((w) => w.length > 2 && !stop.has(w))

export const RetrievalResultsProps = Schema.Struct({
	/** What the list is: "Sources for this answer". */
	label: Schema.String,
	/** The question the search ran for. */
	query: Schema.String,
	/** Best first, or in any order: they're ranked by score. */
	chunks: Schema.Array(RetrievedChunk),
	/** The score a passage needs to go to the assistant; a line marks it. */
	cutoff: Schema.optional(Schema.Number),
	/** Ids taken out of the next run. */
	value: Schema.optional(Schema.Array(Schema.String)),
	/** Starts the ids inside it, unique on the page; "retrieval" by default. */
	id: Schema.optional(Schema.String),
	/** For the numbers; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type RetrievalResultsProps = typeof RetrievalResultsProps.Type

export const RetrievalResultsEvents = UiSchema.TaggedEnum({
	/** A passage was excluded or let back in: every excluded id. */
	RequestedChange: { value: Schema.Array(Schema.String) },
})

const RetrievalResultsMessage = UiSchema.TaggedEnum({
	PickedSource: { source: Schema.NullOr(Schema.String) },
	ToggledExcluded: { id: Schema.String },
	ToggledOpen: { id: Schema.String },
})

const rowIn = stylex.keyframes({ from: { opacity: 0, transform: "translateY(4px)" } })

const values = stylex.create({ fill: (share: string) => ({ inlineSize: share }) })

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.md, minInlineSize: 0 },
	head: { display: "grid", gap: space.xs },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg },
	query: { margin: 0, fontSize: font.sm, color: color.fg, overflowWrap: "anywhere" },
	queryLabel: { color: color.muted },
	tally: { margin: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	sources: { display: "flex", flexWrap: "wrap", gap: space.xs },
	source: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		maxInlineSize: "100%",
		minBlockSize: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":is([aria-pressed=true])": color.fg },
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":is([aria-pressed=true])": color.fg },
		color: { default: color.fg, ":is([aria-pressed=true])": color.panel },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, color, transform",
		transitionDuration: motion.fast,
	},
	sourceName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	sourceCount: { fontVariantNumeric: "tabular-nums", opacity: 0.7 },
	list: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	item: {
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr)",
		columnGap: space.md,
		rowGap: space.xs,
		padding: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		animationName: { default: rowIn, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
	},
	itemUsed: { borderColor: color.success },
	itemOut: { backgroundColor: color.app, borderStyle: "dashed" },
	rank: { gridRowStart: "1", gridRowEnd: "span 3", display: "grid", justifyItems: "center", alignContent: "start", gap: space.xs, minInlineSize: "2.75rem" },
	rankNumber: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	score: { fontSize: font.sm, fontWeight: weight.semibold, color: color.fg, fontVariantNumeric: "tabular-nums" },
	meter: { inlineSize: "2.5rem", blockSize: 4, borderRadius: corner.pill, backgroundColor: color.raised, overflow: "hidden" },
	meterFill: { blockSize: "100%", backgroundColor: color.accent },
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, fontSize: font.xs, color: color.muted, minInlineSize: 0 },
	sourceTitle: { fontWeight: weight.semibold, color: color.fg, overflowWrap: "anywhere" },
	badge: { display: "inline-flex", alignItems: "center", paddingInline: space.xs, borderRadius: corner.tag, fontSize: font.xs, fontWeight: weight.semibold, color: color.success, backgroundColor: `color-mix(in srgb, ${color.success} 8%, transparent)` },
	outBadge: { color: color.muted, backgroundColor: color.raised },
	text: { margin: 0, fontSize: font.sm, lineHeight: 1.6, color: color.fg, overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
	clamped: { display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" },
	faded: { color: color.muted },
	mark: { backgroundColor: `color-mix(in srgb, ${color.warning} 30%, transparent)`, color: color.fg, borderRadius: `calc(${corner.tag} / 2)` },
	actions: { display: "flex", flexWrap: "wrap", gap: space.md },
	link: {
		position: "relative",
		minInlineSize: { default: null, "@media (pointer: coarse)": 44 },
		minBlockSize: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.accent,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	cutoff: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.xs, fontWeight: weight.medium, color: color.muted, listStyle: "none" },
	rule: { flexGrow: 1, blockSize: 0, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "dashed", borderBlockStartColor: color.lineStrong },
	srOnly: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	empty: { margin: 0, padding: space.lg, textAlign: "center", fontSize: font.sm, color: color.muted, borderWidth: stroke.hairline, borderStyle: "dashed", borderColor: color.line, borderRadius: corner.card },
})

/** A search's passages for a question, ranked by score, with the cutoff, the words marked and what the answer used. */
export const RetrievalResults = Html.component({
	name: "RetrievalResults",
	props: RetrievalResultsProps,
	model: Schema.Struct({ source: Schema.NullOr(Schema.String), open: Schema.Array(Schema.String) }),
	message: RetrievalResultsMessage,
	events: RetrievalResultsEvents,
	reads: { locale: localeSource },
}).make({
	// the excluded ids are the app's: drawn from `value`, changed only by asking
	init: () => ({ source: null, open: [] }),
	update: {
		PickedSource: ($, { source }) => $.evolve({ source: $.model.source === source ? null : source }),
		ToggledExcluded: ($, { id }) => {
			const now = $.props.value ?? []
			const excluded = now.includes(id) ? now.filter((x) => x !== id) : [...now, id]
			return $.emit(RetrievalResultsEvents.RequestedChange({ value: excluded }))
		},
		ToggledOpen: ($, { id }) => $.evolve({ open: $.model.open.includes(id) ? $.model.open.filter((x) => x !== id) : [...$.model.open, id] }),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "retrieval"
		const ranked = [...props.chunks].sort((a, b) => b.score - a.score)
		const excluded = props.value ?? []
		const terms = queryTerms(props.query)
		const pattern = terms.length === 0 ? null : new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "giu")
		const sources = [...new Set(ranked.map((c) => c.source))].map((s) => ({ source: s, count: ranked.filter((c) => c.source === s).length }))
		const shown = ranked.filter((c) => model.source === null || c.source === model.source)
		const used = ranked.filter((c) => c.used === true).length
		const score = (n: number) => formatNumber(n, localeOf(h, props.locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
		const marked = (text: string): Array<View.Content<typeof RetrievalResultsMessage.Type> | string> =>
			pattern === null ? [text] : text.split(pattern).map((part, i) => (i % 2 === 1 ? h.mark.attrs(sx(styles.mark)).children(part) : part))
		const cutAt = props.cutoff === undefined ? -1 : shown.findIndex((c) => c.score < props.cutoff!)
		const items: Array<View.Content<typeof RetrievalResultsMessage.Type> | string> = []
		shown.forEach((c, i) => {
			if (i === cutAt && props.cutoff !== undefined) {
				items.push(
					h.li.key("cutoff").attrs(sx(styles.cutoff)).children(
						h.span.children(t(h, "retrievalResults.belowTheScoreCutoff", { score: score(props.cutoff) })),
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.rule) }),
					),
				)
			}
			const out = excluded.includes(c.id)
			const below = props.cutoff !== undefined && c.score < props.cutoff
			const isOpen = model.open.includes(c.id)
			const long = c.text.length > 240
			const rank = ranked.indexOf(c) + 1
			items.push(
				h.li.key(c.id).attrs({ "aria-labelledby": `${base}-${c.id}-title`, ...sx(styles.item, c.used === true && !out && styles.itemUsed, out && styles.itemOut) }).children(
					h.div.attrs(sx(styles.rank)).children(
						h.span.attrs(sx(styles.rankNumber)).children(`#${rank}`),
						h.span.attrs(sx(styles.score)).children(h.span.attrs({ "aria-hidden": "true" }).children(score(c.score)), h.span.attrs(sx(styles.srOnly)).children(t(h, "retrievalResults.scoreScore", { score: score(c.score) }))),
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.meter) }).children(h.span.attrs(sx(styles.meterFill, values.fill(`${Math.round(Math.max(0, Math.min(1, c.score)) * 100)}%`)))),
					),
					h.div.attrs(sx(styles.meta)).children(
						h.span.attrs({ id: `${base}-${c.id}-title`, ...sx(styles.sourceTitle) }).children(c.location === undefined ? c.source : `${c.source}, ${c.location}`),
						c.used === true && !out ? h.span.attrs(sx(styles.badge)).children(t(h, "retrievalResults.usedInAnswer")) : null,
						out ? h.span.attrs(sx(styles.badge, styles.outBadge)).children(t(h, "retrievalResults.excluded")) : null,
					),
					h.p.attrs({ id: `${base}-${c.id}-text`, ...sx(styles.text, long && !isOpen && styles.clamped, (below || out) && styles.faded) }).children(...marked(c.text)),
					h.div.attrs(sx(styles.actions)).children(
						long
							? h.button
								.attrs({ type: "button", "aria-expanded": isOpen ? "true" : "false", "aria-controls": `${base}-${c.id}-text`, ...sx(styles.link) })
								.on("click", RetrievalResultsMessage.ToggledOpen({ id: c.id }))
								.children(isOpen ? t(h, "retrievalResults.showLess") : t(h, "retrievalResults.showAll"))
							: null,
						h.button
							.attrs({ type: "button", "aria-pressed": out ? "true" : "false", ...sx(styles.link) })
							.on("click", RetrievalResultsMessage.ToggledExcluded({ id: c.id }))
							.children(out ? t(h, "retrievalResults.include") : t(h, "retrievalResults.exclude")),
					),
				),
			)
		})
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
				h.p.attrs(sx(styles.query)).children(...tParts(h, "retrievalResults.searchedForQuery", { query: `“${props.query}”` }).map((part) => (part === `“${props.query}”` ? part : h.span.attrs(sx(styles.queryLabel)).children(part)))),
				h.p.attrs({ role: "status", ...sx(styles.tally) }).children(
					t(h, "retrievalResults.formatcountFromFormatcountFormatnumber", { formatCount: countLabel(h, ranked.length, "passage", localeOf(h, props.locale)), formatCount2: countLabel(h, sources.length, "source", localeOf(h, props.locale)), formatNumber: formatNumber(used, localeOf(h, props.locale)) }),
					excluded.length === 0 ? "" : t(h, "retrievalResults.formatnumberExcluded", { formatNumber: formatNumber(excluded.length, localeOf(h, props.locale)) }),
				),
			),
			sources.length < 2
				? null
				: h.div.attrs({ role: "group", "aria-label": t(h, "retrievalResults.showPassagesFrom"), ...sx(styles.sources) }).children(
					sources.map((s) =>
						h.button
							.key(s.source)
							.attrs({ type: "button", "aria-pressed": model.source === s.source ? "true" : "false", ...sx(styles.source) })
							.on("click", RetrievalResultsMessage.PickedSource({ source: s.source }))
							.children(h.span.attrs(sx(styles.sourceName)).children(s.source), h.span.attrs(sx(styles.sourceCount)).children(formatNumber(s.count, localeOf(h, props.locale))))),
				),
			shown.length === 0 ? h.p.attrs(sx(styles.empty)).children(t(h, "retrievalResults.nothingWasFound")) : h.ol.attrs({ "aria-label": props.label, ...sx(styles.list) }).onMount(EnterNew({ key: "" })).children(...items),
		)
	},
})
