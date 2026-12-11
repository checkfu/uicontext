import type * as Native from "@effect/ui-native/Native"
import { diffStatText } from "../DiffStat.core.ts"
import { formatNumber } from "../domain/Format.ts"
import { localeRead } from "../locale/labels.ts"
import { lineOf, themed, themeOf } from "./Theme.ts"

export { changeCount, sumChanges } from "../domain/Diff.ts"
export { diffStatText } from "../DiffStat.core.ts"

// Diff Stat on a phone, as in the browser's DiffStat.ts: "+297 −2" in green and red, in tabular
// figures that never truncate. A screen reader hears "297 lines added, 2 removed" as one element.
//
//   DiffStat(h, { additions: 297, deletions: 2 })

export interface DiffStatOptions {
	readonly additions: number
	readonly deletions: number
	/** in a quiet box, as a badge beside a name */
	readonly boxed?: boolean | undefined
	/** leave out a side that's zero: "+83" rather than "+83 −0"; off by default */
	readonly hideZero?: boolean | undefined
	readonly size?: "xs" | "sm" | undefined
	readonly locale?: string | undefined
}

const styles = themed((t) => ({
	root: { flexDirection: "row", alignItems: "baseline", gap: t.space.xs, flexShrink: 0 },
	boxed: { paddingHorizontal: t.space.sm, borderRadius: t.corner.tag, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	xs: { ...t.type.code, fontSize: t.font.xs, lineHeight: lineOf(t, "label", t.font.xs), fontVariant: ["tabular-nums"] },
	sm: { ...t.type.code, fontSize: t.font.meta, lineHeight: lineOf(t, "label", t.font.meta), fontVariant: ["tabular-nums"] },
} as const))

export const DiffStat = <M>(h: Native.H<M>, o: DiffStatOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const locale = o.locale ?? localeRead(h)?.locale
	const text = s[o.size ?? "xs"]
	const shown = (n: number) => o.hideZero !== true || n !== 0
	const nothing = o.additions === 0 && o.deletions === 0
	return h.view.style({ ...s.root, ...(o.boxed === true ? s.boxed : {}) }).prop("accessible", true).prop("role", "img").prop("accessibilityLabel", diffStatText(o.additions, o.deletions, locale, h)).children(
		nothing && o.hideZero === true && h.text.style({ ...text, color: theme.color.faint }).children("0"),
		!(nothing && o.hideZero === true) && shown(o.additions) && h.text.style({ ...text, color: theme.color.success }).children(`+${formatNumber(o.additions, locale)}`),
		!(nothing && o.hideZero === true) && shown(o.deletions) && h.text.style({ ...text, color: theme.color.danger }).children(`−${formatNumber(o.deletions, locale)}`),
	)
}
