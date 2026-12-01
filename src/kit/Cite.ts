import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../Sx.ts"
import { Prose } from "./Prose.ts"
import { color, font, motion, radius, space } from "../tokens.stylex.ts"

// K-CITE: links a claim or a number to where it came from: a page, a message, a file, a row, a web
// page. A chip is a real link when the source has a URL, a button when the app opens it itself
// (`onOpen`), and plain text when the source is no longer reachable. Its accessible name says what
// it points to, so a screen reader hears "Source 2: Q3 forecast (Drive)" rather than "2".
//
//   CiteChip(h, citation)                                    // a link
//   CiteChip(h, citation, { onOpen: (id) => Msg.OpenedSource({ id }) })
//   CitedProse(h, "Revenue grew 12% [1].", citations)       // `[n]` markers become chips
//   CiteList(h, { citations })                               // a numbered list of sources

export const Citation = Schema.Struct({
	id: Schema.String,
	/** what the chip shows: "1", or a short name */
	label: Schema.String,
	/** what it points to: "Q3 forecast.xlsx", "Ana's email of 3 May" */
	title: Schema.String,
	href: Schema.optional(Schema.String),
	/** page, message, email, file, row, web, comment, code, or the app's own word */
	kind: Schema.optional(Schema.String),
	/** where it lives: "Drive", "#support", "acme/api" */
	source: Schema.optional(Schema.String),
	/** a short quote of what was used, shown on hover */
	snippet: Schema.optional(Schema.String),
	/** the source can't be opened any more (deleted, or its connection removed) */
	unavailable: Schema.optional(Schema.Boolean),
})
export type Citation = typeof Citation.Type

const KIND_MARK = new Map([
	["page", "▤"],
	["message", "✉"],
	["email", "✉"],
	["file", "▧"],
	["row", "▦"],
	["web", "◍"],
	["comment", "❝"],
	["code", "‹›"],
	["issue", "◎"],
])

const styles = stylex.create({
	chip: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		maxWidth: 240,
		height: 18,
		paddingInline: space.sm,
		marginInline: space.px,
		verticalAlign: "baseline",
		borderRadius: radius.full,
		borderWidth: 0,
		backgroundColor: { default: color.selected, ":hover": color.hover },
		color: { default: color.muted, ":hover": color.fg },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 500,
		lineHeight: 1,
		textDecoration: "none",
		whiteSpace: "nowrap",
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 1,
	},
	number: { minWidth: 18, justifyContent: "center", paddingInline: space.xxs },
	unavailable: {
		cursor: "default",
		color: color.faint,
		borderStyle: "dashed",
		backgroundColor: { default: "transparent", ":hover": "transparent" },
		textDecoration: "line-through",
	},
	text: { overflow: "hidden", textOverflow: "ellipsis" },
	kind: { color: color.faint },
	list: {
		display: "flex",
		flexDirection: "column",
		gap: space.xs,
		margin: 0,
		paddingInlineStart: 0,
		listStyle: "none",
	},
	item: { display: "flex", alignItems: "baseline", gap: space.sm, fontSize: font.sm, color: color.muted, minWidth: 0 },
	itemTitle: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg, minWidth: 0 },
	itemSource: { flexShrink: 0, color: color.faint },
})

/** What a screen reader hears for a citation. */
export const citationName = (c: Citation) =>
	`Source ${c.label}: ${c.title}${c.source === undefined ? "" : ` (${c.source})`}${c.unavailable === true ? ", no longer available" : ""}`

export interface CiteOptions<M> {
	/** the app opens the source itself (a side panel, a row); otherwise the chip follows `href` */
	readonly onOpen?: (id: string) => M
	/** "number" for an inline marker ("1"), "chip" for the label with the source's kind */
	readonly variant?: "number" | "chip"
}

/** One citation chip. */
export const CiteChip = <M>(h: Html.H<M>, citation: Citation, options: CiteOptions<M> = {}) => {
	const variant = options.variant ?? (/^\d+$/u.test(citation.label) ? "number" : "chip")
	const style = sx(
		styles.chip,
		variant === "number" && styles.number,
		citation.unavailable === true && styles.unavailable,
	)
	const content = [
		variant === "chip" &&
			citation.kind !== undefined &&
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.kind) }).children(KIND_MARK.get(citation.kind) ?? "•"),
		h.span.attrs(sx(styles.text)).children(citation.label),
	]
	const common = { "aria-label": citationName(citation), title: citation.snippet ?? citation.title }
	if (citation.unavailable === true) {
		return h.span.attrs({ ...common, title: "This source is no longer available", ...style }).children(...content)
	}
	if (options.onOpen !== undefined) {
		return h.button
			.attrs({ type: "button", ...common, ...style })
			.on("click", options.onOpen(citation.id))
			.children(...content)
	}
	if (citation.href !== undefined) return h.a.attrs({ href: citation.href, ...common, ...style }).children(...content)
	return h.span.attrs({ ...common, ...style }).children(...content)
}

/** The sources of an answer or a summary, as a numbered list. */
export const CiteList = <M>(
	h: Html.H<M>,
	options: {
		readonly citations: ReadonlyArray<Citation>
		readonly label?: string
		readonly onOpen?: (id: string) => M
	},
) =>
	h.ol.attrs({ "aria-label": options.label ?? "Sources", ...sx(styles.list) }).children(
		...options.citations.map((c) =>
			h.li
				.key(c.id)
				.attrs(sx(styles.item))
				.children(
					CiteChip(h, c, options.onOpen === undefined ? {} : { onOpen: options.onOpen }),
					h.span.attrs(sx(styles.itemTitle)).children(c.title),
					c.source !== undefined && h.span.attrs(sx(styles.itemSource)).children(c.source),
				),
		),
	)

const MARKER = /\[(\d+)\]/gu

/** Splits text on `[n]` markers, where n is a citation's label. */
export const splitCitations = (text: string, citations: ReadonlyArray<Citation>): ReadonlyArray<string | Citation> => {
	const parts: Array<string | Citation> = []
	let last = 0
	for (const match of text.matchAll(MARKER)) {
		const citation = citations.find((c) => c.label === match[1])
		if (citation === undefined) continue
		if (match.index > last) parts.push(text.slice(last, match.index))
		parts.push(citation)
		last = match.index + match[0].length
	}
	if (last < text.length) parts.push(text.slice(last))
	return parts
}

/**
 * Markdown from an agent, rendered by Prose (its elements and styles), with each `[n]` marker that names a
 * citation's label turned into its chip. Markers that name no citation stay as text.
 */
export const CitedProse = <M>(
	h: Html.H<M>,
	text: string,
	citations: ReadonlyArray<Citation>,
	options: CiteOptions<M> = {},
) => {
	const withChips = (value: string) => {
		const parts = splitCitations(value, citations)
		return parts.length === 1 && typeof parts[0] === "string"
			? value
			: h.span.children(...parts.map((p) => (typeof p === "string" ? p : CiteChip(h, p, options))))
	}
	return Prose(h, text, { views: { Text: (_h, node) => withChips(node.value) }, plain: withChips })
}
