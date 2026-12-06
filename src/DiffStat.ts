import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatNumber } from "./domain/Format.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, space, stroke } from "./tokens.stylex.ts"
import { diffLines } from "./Diff.ts"
import { countLabel, localeOf, t } from "./Locale.ts"

// Diff Stat: the size of a change, "+297 −2", in green and red. It goes everywhere a change is
// named: a workspace row, a file in a list, a pull request, a branch. Numbers never truncate and use
// tabular figures, so a column of stats lines up. A screen reader hears "297 lines added, 2 removed".
//
//   DiffStat(h, { additions: 297, deletions: 2, boxed: true })
//   DiffStat(h, changeCount(before, after))

export interface DiffStatOptions {
	readonly additions: number
	readonly deletions: number
	/** in a quiet box, as a badge beside a name */
	readonly boxed?: boolean
	/** leave out a side that's zero: "+83" rather than "+83 −0"; off by default */
	readonly hideZero?: boolean
	readonly size?: "xs" | "sm"
	readonly locale?: string
}

/** Lines added and removed between two texts. */
export const changeCount = (before: string, after: string) => {
	let additions = 0
	let deletions = 0
	for (const line of diffLines(before, after)) {
		if (line.op === "insert") additions++
		if (line.op === "delete") deletions++
	}
	return { additions, deletions }
}

/** The totals of several changes. */
export const sumChanges = (changes: ReadonlyArray<{ readonly additions: number; readonly deletions: number }>) =>
	changes.reduce((sum, c) => ({ additions: sum.additions + c.additions, deletions: sum.deletions + c.deletions }), { additions: 0, deletions: 0 })

/** "297 lines added, 2 removed": the stat in words; in the reader's language when given `h`. */
export const diffStatText = (additions: number, deletions: number, locale?: string, from: object = {}) => {
	const lines = (n: number) => countLabel(from, n, "line", locale)
	if (additions === 0 && deletions === 0) return t(from, "diffStat.noChanges")
	if (deletions === 0) return t(from, "diffStat.added", { lines: lines(additions) })
	if (additions === 0) return t(from, "diffStat.removed", { lines: lines(deletions) })
	return t(from, "diffStat.addedRemoved", { lines: lines(additions), removed: formatNumber(deletions, locale) })
}

const styles = stylex.create({
	root: {
		display: "inline-flex",
		alignItems: "baseline",
		gap: space.xs,
		flexShrink: 0,
		whiteSpace: "nowrap",
		fontFamily: font.mono,
		fontVariantNumeric: "tabular-nums",
		lineHeight: 1.4,
	},
	xs: { fontSize: font.xs },
	sm: { fontSize: font.sm },
	boxed: {
		paddingInline: space.sm,
		paddingBlock: 1,
		borderRadius: corner.tag,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	add: { color: color.success },
	del: { color: color.danger },
	none: { color: color.faint },
})

export const DiffStat = <M>(h: Html.H<M>, o: DiffStatOptions) => {
	const shown = (n: number) => o.hideZero !== true || n !== 0
	const nothing = o.additions === 0 && o.deletions === 0
	return h.span.attrs({ "aria-label": diffStatText(o.additions, o.deletions, localeOf(h, o.locale), h), role: "img", ...sx(styles.root, styles[o.size ?? "xs"], o.boxed && styles.boxed) }).children(
		nothing && o.hideZero === true
			? h.span.attrs({ "aria-hidden": "true", ...sx(styles.none) }).children("0")
			: [
				shown(o.additions) && h.span.attrs({ "aria-hidden": "true", ...sx(styles.add) }).children(`+${formatNumber(o.additions, localeOf(h, o.locale))}`),
				shown(o.deletions) && h.span.attrs({ "aria-hidden": "true", ...sx(styles.del) }).children(`−${formatNumber(o.deletions, localeOf(h, o.locale))}`),
			],
	)
}
