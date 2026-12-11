import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { touchArea } from "./touch.stylex.ts"
import { Button } from "./Button.ts"
import { labels } from "./locale/labels.ts"
import { similarListLabels } from "./locale/en/similarList.ts"
import { sx } from "./Sx.ts"
import { color, density, font, space, weight } from "./tokens.stylex.ts"

const { t } = labels(similarListLabels)

// Records that read like this one (src/domain/Similarity.ts ranks them): likely duplicates while one
// is written, and on a record's page. Each is a link with how alike it is, and closed ones say so.
// A hint, so it stays out of the way: nothing shows until something is alike. With `onMark`, each
// row offers Mark as duplicate.
//
//   SimilarList(h, { items, onMark: (id) => Msg.MarkedDuplicate({ id }) })

export interface SimilarItem {
	readonly id: string
	/** the short key shown before the title: "WEB-12" */
	readonly key: string
	readonly title: string
	readonly href: string
	/** 0 to 1 */
	readonly score: number
	readonly closed?: boolean | undefined
}

export interface SimilarListOptions<M> {
	readonly items: ReadonlyArray<SimilarItem>
	/** "Similar issues" by default */
	readonly heading?: string | undefined
	/** the heading's level, 3 by default */
	readonly headingLevel?: 2 | 3 | 4 | undefined
	readonly onMark?: ((id: string) => M) | undefined
}

const styles = stylex.create({
	section: { display: "grid", gap: space.xs, minWidth: 0 },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	list: { margin: 0, padding: 0, listStyle: "none", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xxs },
	row: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, minHeight: `calc(${density.row} - 8px)`, fontSize: font.sm },
	key: { flexShrink: 0, color: color.faint, fontVariantNumeric: "tabular-nums" },
	title: {
		// a narrow column wraps a long title rather than cut it to a few words
		flexGrow: 1, flexShrink: 1, minWidth: 0, color: color.fg, textDecoration: "none", overflowWrap: "anywhere", textUnderlineOffset: 3, position: "relative",
		// a title that wraps to two lines still takes a finger's 44px
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
	},
	note: { flexShrink: 0, color: color.muted, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	push: { flexShrink: 0 },
})

export const SimilarList = <M>(h: Html.H<M>, options: SimilarListOptions<M>) => {
	if (options.items.length === 0) return h.div.attrs({ hidden: "" })
	const heading = options.heading ?? t(h, "similarList.heading")
	const tag = options.headingLevel === 2 ? h.h2 : options.headingLevel === 4 ? h.h4 : h.h3
	return h.section.attrs({ "aria-label": heading, "data-similar": "", ...sx(styles.section) }).children(
		tag.attrs(sx(styles.heading)).children(heading),
		h.ul.attrs(sx(styles.list)).children(...options.items.map((item) => {
			const percent = Math.round(item.score * 100)
			return h.li.key(item.id).attrs(sx(styles.row)).children(
				h.span.attrs(sx(styles.key)).children(item.key),
				h.a.attrs({ href: item.href, ...sx(styles.title) }).children(item.title),
				h.span.attrs(sx(styles.note)).children(t(h, item.closed === true ? "similarList.alikeClosed" : "similarList.alike", { percent })),
				options.onMark !== undefined && h.span.attrs(sx(styles.push)).children(
					Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button", "aria-label": t(h, "similarList.markDuplicateOf", { key: item.key }) })
						.on("click", options.onMark(item.id)).children(t(h, "similarList.markDuplicate")),
				),
			)
		})),
	)
}
