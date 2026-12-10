import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CiteChip } from "../../../../src/Cite.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, leading, space } from "../../../../src/tokens.stylex.ts"

// Every kind of chip: a number in running text, a named chip with its source's kind, a link that
// follows `href`, and a source that was deleted, which still says what it was.

const styles = stylex.create({
	list: { display: "grid", gap: space.lg, margin: 0, padding: 0, paddingBlockStart: space.xxl, listStyle: "none", inlineSize: "min(34rem, 100%)" },
	row: { display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: space.md, color: color.fg, fontSize: font.base, lineHeight: leading.prose },
	label: { minInlineSize: "9rem", color: color.muted, fontSize: font.sm },
})

export const CitationChips = <M>(h: Html.H<M>) =>
	h.ul.attrs(sx(styles.list)).children(
		h.li.attrs(sx(styles.row)).children(
			h.span.attrs(sx(styles.label)).children("A number"),
			h.span.children(
				"Response times halved after the queue split",
				CiteChip(h, { id: "a", label: "1", title: "Support metrics, October", kind: "row", source: "Support dashboard", snippet: "Median first reply: 2h 10m → 58m." }),
				".",
			),
		),
		h.li.attrs(sx(styles.row)).children(
			h.span.attrs(sx(styles.label)).children("A named chip"),
			CiteChip(h, { id: "b", label: "billing-api", title: "Retry failed charges", kind: "code", source: "northwind/billing-api #412", snippet: "Retries back off for up to 24 hours." }),
		),
		h.li.attrs(sx(styles.row)).children(
			h.span.attrs(sx(styles.label)).children("A web page"),
			CiteChip(h, { id: "c", label: "Card rules", title: "Card network dispute timelines", kind: "web", source: "example.com", href: "https://example.com/disputes" }),
		),
		h.li.attrs(sx(styles.row)).children(
			h.span.attrs(sx(styles.label)).children("No longer available"),
			CiteChip(h, { id: "d", label: "4", title: "Vendor contract draft", kind: "file", source: "Legal", unavailable: true }),
		),
	)

export const example = {
	title: "Chips",
	description: "A number, a named chip, a link and a deleted source. Each has a full accessible name and shows its source on hover or focus.",
	order: 1,
}
