import { Component, Mount } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Stream } from "effect"
import { sx } from "./Sx.ts"
import { Prose } from "./Prose.ts"
import { color, corner, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { citeHost, citeTouch } from "./cite.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { citeLabels } from "./locale/en/cite.ts"
import { Citation } from "./Conversation.core.ts"

export { Citation }

const { t } = labels(citeLabels)

// Citations: links a claim or a number to where it came from: a page, a message, a file, a row, a web
// page. A chip is a real link when the source has a URL, a button when the app opens it itself
// (`onOpen`), and plain text when the source is no longer reachable. Its accessible name says what
// it points to, so a screen reader hears "Source 2: Q3 forecast (Drive)" rather than "2".
//
//   CiteChip(h, citation)                                    // a link
//   CiteChip(h, citation, { onOpen: (id) => Msg.OpenedSource({ id }) })
//   CitedProse(h, "Revenue grew 12% [1].", citations)       // `[n]` markers become chips
//   CiteList(h, { citations })                               // a numbered list of sources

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

const shownHover = ":hover:not([data-dismissed])"
const shownFocus = ":focus-within:not([data-dismissed])"
const nearEnd = ":is([data-end])"

/**
 * Escape hides a chip's source card while the pointer or focus is still on it, as a hover card must
 * allow; it shows again once the pointer leaves and comes back, or focus moves away and returns.
 */
const DismissCard = /* @__PURE__ */ Mount.makeStream("Cite.DismissCard", {}, (node: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const keydown = (event: KeyboardEvent) => {
					if (event.key !== "Escape" || event.defaultPrevented || node.hasAttribute("data-dismissed")) return
					if (!node.matches(":hover, :focus-within")) return
					node.setAttribute("data-dismissed", "")
					event.preventDefault()
				}
				const reset = () => node.removeAttribute("data-dismissed")
				// a card that would run past the window, or past a container that clips it, lines up with
				// the chip's end instead (on a phone the card is a strip along the bottom of the screen)
				const place = () => {
					let edge = window.innerWidth
					for (let up = node.parentElement; up !== null; up = up.parentElement) {
						if (getComputedStyle(up).overflowX !== "visible") edge = Math.min(edge, up.getBoundingClientRect().right)
					}
					const room = edge - node.getBoundingClientRect().left
					node.toggleAttribute("data-end", window.innerWidth > 480 && room < 300 + 8)
				}
				const left = (event: FocusEvent) => {
					if (!(event.relatedTarget instanceof Node && node.contains(event.relatedTarget))) reset()
				}
				document.addEventListener("keydown", keydown)
				node.addEventListener("pointerenter", place)
				node.addEventListener("focusin", place)
				node.addEventListener("pointerleave", reset)
				node.addEventListener("focusout", left)
				return () => {
					document.removeEventListener("keydown", keydown)
					node.removeEventListener("pointerenter", place)
					node.removeEventListener("focusin", place)
					node.removeEventListener("pointerleave", reset)
					node.removeEventListener("focusout", left)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

const styles = stylex.create({
	chip: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		maxWidth: 240,
		height: 18,
		paddingInline: space.sm,
		// on a touch screen neighbouring chips sit apart, so one's grown hit area doesn't reach the next
		marginInline: { default: space.px, "@media (pointer: coarse)": space.xs },
		verticalAlign: "baseline",
		borderRadius: corner.pill,
		borderWidth: 0,
		backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		lineHeight: 1,
		textDecoration: "none",
		whiteSpace: "nowrap",
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 1,
		position: "relative",
		// a fingertip needs more than an 18px chip: the hit area grows, the chip doesn't
		"::before": {
			content: "''",
			position: "absolute",
			inset: citeTouch.hitInset,
		},
	},
	number: { minWidth: 18, justifyContent: "center", paddingInline: space.xxs },
	// the chip and its source card
	frame: { position: "relative", display: "inline-block", verticalAlign: "baseline", textIndent: 0 },
	// above its chip; on a phone, where a card beside a chip runs off the screen, a strip along the
	// bottom of the screen
	card: {
		position: { default: "absolute", "@media (max-width: 480px)": "fixed" },
		zIndex: 20,
		bottom: { default: "calc(100% + 6px)", "@media (max-width: 480px)": space.sm },
		insetInlineStart: { default: 0, [stylex.when.ancestor(nearEnd, citeHost)]: "auto", "@media (max-width: 480px)": space.sm },
		insetInlineEnd: { default: "auto", [stylex.when.ancestor(nearEnd, citeHost)]: 0, "@media (max-width: 480px)": space.sm },
		boxSizing: "border-box",
		width: { default: "max-content", "@media (max-width: 480px)": "auto" },
		maxWidth: { default: "min(300px, calc(100vw - 16px))", "@media (max-width: 480px)": "none" },
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderRadius: `calc(${corner.popover} - 4px)`,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		color: color.fg,
		fontSize: font.sm,
		fontWeight: weight.regular,
		lineHeight: 1.45,
		whiteSpace: "normal",
		textAlign: "start",
		pointerEvents: "none",
		// shown while its chip is hovered or focused, unless Escape dismissed it (`DismissCard`)
		// hidden, it takes no room, so a card near the edge never makes its container scroll sideways
		display: { default: "none", [stylex.when.ancestor(shownHover, citeHost)]: { default: null, "@media (hover: hover) and (pointer: fine)": "block" }, [stylex.when.ancestor(shownFocus, citeHost)]: "block" },
		// the null keys emit no CSS: they give both branches the same keys, so TypeScript doesn't add
		// `?: undefined` members that StyleX's types reject in apps without exactOptionalPropertyTypes
		opacity: {
			default: 0,
			[stylex.when.ancestor(shownHover, citeHost)]: { default: null, "@media (hover: hover) and (pointer: fine)": { default: 1, "@starting-style": 0 }, "@starting-style": null },
			[stylex.when.ancestor(shownFocus, citeHost)]: { default: 1, "@media (hover: hover) and (pointer: fine)": null, "@starting-style": 0 },
		},
		translate: {
			default: "0 2px",
			[stylex.when.ancestor(shownHover, citeHost)]: { default: null, "@media (hover: hover) and (pointer: fine)": { default: "0 0", "@starting-style": "0 2px" }, "@starting-style": null },
			[stylex.when.ancestor(shownFocus, citeHost)]: { default: "0 0", "@media (hover: hover) and (pointer: fine)": null, "@starting-style": "0 2px" },
		},
		transitionProperty: "opacity, translate, display",
		transitionBehavior: "allow-discrete",
		transitionDuration: motion.fast,
		transitionDelay: { default: "0s", [stylex.when.ancestor(":hover", citeHost)]: { default: null, "@media (hover: hover) and (pointer: fine)": "120ms" } },
	},
	cardTitle: { display: "block", fontWeight: weight.semibold, overflowWrap: "anywhere" },
	cardSource: { display: "block", marginTop: space.xxs, color: color.muted, fontSize: font.xs },
	cardSnippet: {
		display: "block",
		marginTop: space.sm,
		paddingInlineStart: space.md,
		borderInlineStartWidth: 2,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.lineStrong,
		color: color.muted,
		overflowWrap: "anywhere",
	},
	unavailable: {
		cursor: "default",
		color: color.faint,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "transparent" } },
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
		citation.unavailable && styles.unavailable,
	)
	const content = [
		variant === "chip" &&
			citation.kind !== undefined &&
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.kind) }).children(KIND_MARK.get(citation.kind) ?? "•"),
		h.span.attrs(sx(styles.text)).children(citation.label),
	]
	// the snippet is the chip's description; the card shows it to sighted people on hover and focus
	const common = { "aria-label": citationName(citation), "aria-description": citation.snippet }
	const chip = (() => {
		if (citation.unavailable === true) {
			// a marker that does nothing on its own: read as one named image, not as its bare label
			return h.span.attrs({ role: "img", tabindex: "0", ...common, ...style }).children(...content)
		}
		if (options.onOpen !== undefined) {
			return h.button
				.attrs({ type: "button", ...common, ...style })
				.on("click", options.onOpen(citation.id))
				.children(...content)
		}
		if (citation.href !== undefined) return h.a.attrs({ href: citation.href, ...common, ...style }).children(...content)
		return h.span.attrs({ role: "img", tabindex: "0", ...common, ...style }).children(...content)
	})()
	return h.span
		.attrs(sx(styles.frame, citeHost))
		.onMount(DismissCard({}).pipe(Mount.map(() => Component.noop)))
		.children(
			chip,
			h.span
				.attrs({ "aria-hidden": "true", ...sx(styles.card) })
				.children(
					h.span.attrs(sx(styles.cardTitle)).children(citation.title),
					(citation.source !== undefined || citation.unavailable === true) &&
						h.span
							.attrs(sx(styles.cardSource))
							.children(
								citation.unavailable === true ? t(h, "cite.valueNoLongerAvailable", { value: (citation.source === undefined ? "" : `${citation.source} · `) }) : citation.source!,
							),
					citation.snippet !== undefined && h.span.attrs(sx(styles.cardSnippet)).children(`“${citation.snippet}”`),
				),
		)
}

/** The sources of an answer or a summary, as a numbered list. */
export const CiteList = <M>(
	h: Html.H<M>,
	options: {
		/** the sources, numbered in the order they come */
		readonly citations: ReadonlyArray<Citation>
		/** the list's accessible name; "Sources" by default */
		readonly label?: string
		/** the message to send when a source is opened; without it, sources with a link open it */
		readonly onOpen?: (id: string) => M
	},
) =>
	h.ol.attrs({ "aria-label": options.label ?? t(h, "cite.sources"), ...sx(styles.list) }).children(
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

const sourceStyles = stylex.create({
	list: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	item: {
		display: "grid",
		gridTemplateColumns: "20px minmax(0, 1fr)",
		columnGap: space.md,
		rowGap: space.xxs,
		paddingBlock: space.md,
		paddingInline: space.md,
		borderRadius: corner.control,
		color: color.fg,
		textDecoration: "none",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	gone: { opacity: 0.6 },
	number: { gridRowStart: "1", gridRowEnd: "span 3", alignSelf: "start", paddingTop: 1, color: color.faint, fontSize: font.xs, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", textAlign: "end" },
	host: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, color: color.muted, fontSize: font.xs },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, width: 16, height: 16, borderRadius: corner.pill, backgroundColor: color.selected, fontSize: 9, fontWeight: weight.bold, textTransform: "uppercase" },
	hostName: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	title: { fontSize: font.sm, fontWeight: weight.semibold, lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" },
	snippet: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" },
})

/** Where a source lives, for its line: its `source`, or its link's host ("docs.example.dev"). */
export const sourceHost = (c: Citation) => c.source ?? /^https?:\/\/(?:www\.)?([^/?#]+)/iu.exec(c.href ?? "")?.[1]

/**
 * An answer's sources in full, for a panel beside it: each one's number, where it lives, its title
 * and the passage used. A source with a link opens it in a new tab.
 */
export const SourceList = <M>(
	h: Html.H<M>,
	options: {
		readonly citations: ReadonlyArray<Citation>
		/** the list's accessible name; "Sources" by default */
		readonly label?: string
	},
) =>
	h.ol.attrs({ "aria-label": options.label ?? t(h, "cite.sources"), ...sx(sourceStyles.list) }).children(
		...options.citations.map((c) => {
			const host = sourceHost(c)
			const inner = [
				h.span.attrs({ "aria-hidden": "true", ...sx(sourceStyles.number) }).children(c.label),
				h.span.attrs(sx(sourceStyles.host)).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(sourceStyles.mark) }).children((host ?? c.title).slice(0, 1)),
					h.span.attrs(sx(sourceStyles.hostName)).children(c.unavailable === true ? t(h, "cite.hostNoLongerAvailable", { host: (host ?? "") }) : (host ?? "")),
				),
				h.span.attrs(sx(sourceStyles.title)).children(c.title),
				c.snippet !== undefined && h.p.attrs(sx(sourceStyles.snippet)).children(c.snippet),
			]
			return h.li.key(c.id).children(
				c.href === undefined || c.unavailable === true
					? h.div.attrs(sx(sourceStyles.item, c.unavailable && sourceStyles.gone)).children(...inner)
					: h.a.attrs({ href: c.href, target: "_blank", rel: "noopener noreferrer", ...sx(sourceStyles.item) }).children(...inner),
			)
		}),
	)
