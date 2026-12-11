import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type ChangesView, CHANGES_VIEWS } from "./ChangesToolbar.core.ts"
import { DiffStat } from "./DiffStat.ts"
import { labels, localeOf } from "./Locale.ts"
import { changesToolbarLabels } from "./locale/en/changesToolbar.ts"
import { sx } from "./Sx.ts"
import { color, density, space } from "./tokens.stylex.ts"
import { viewPill } from "./ViewPill.ts"

export { type ChangesView, CHANGES_VIEWS, stepView } from "./ChangesToolbar.core.ts"

const { t } = labels(changesToolbarLabels)

// Changes Toolbar: the bar over a change under review. Files and Commits switch what shows under it,
// each with its count; the change's size sits beside them, and the app's own controls (unified or
// split, a filter) go at the end. The view is the caller's.
//
//   ChangesToolbar(h, { view: model.view, files: 6, commits: 3, additions: 120, deletions: 14,
//     onView: (view) => Msg.PickedView({ view }), end: [splitToggle] })

export interface ChangesToolbarOptions<M> {
	readonly key?: string | undefined
	readonly view: ChangesView
	readonly files: number
	readonly commits: number
	readonly additions?: number | undefined
	readonly deletions?: number | undefined
	readonly onView: (view: ChangesView) => M
	/** the app's controls at the bar's end */
	readonly end?: View.Input<M> | undefined
}

const styles = stylex.create({
	root: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md, minBlockSize: density.header, minWidth: 0 },
	views: { display: "flex", gap: space.xxs },
	count: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	end: { display: "flex", alignItems: "center", gap: space.xs, marginInlineStart: "auto" },
})

export const ChangesToolbar = <M>(h: Html.H<M>, o: ChangesToolbarOptions<M>) => {
	const locale = localeOf(h, undefined)
	const counts: Readonly<Record<ChangesView, number>> = { files: o.files, commits: o.commits }
	const tab = (view: ChangesView) =>
		h.button
			.key(view)
			.attrs({ type: "button", role: "tab", "aria-selected": view === o.view ? "true" : "false", ...sx(viewPill.pill, view === o.view && viewPill.current) })
			.on("click", (): M | undefined => (view === o.view ? undefined : o.onView(view)))
			.children(t(h, `changesToolbar.${view}`), h.span.attrs(sx(styles.count)).children(counts[view].toLocaleString(locale)))
	const root = h.div.attrs({ role: "toolbar", "aria-label": t(h, "changesToolbar.label"), ...sx(styles.root) }).children(
		h.div.attrs({ role: "tablist", "aria-label": t(h, "changesToolbar.label"), ...sx(styles.views) }).children(CHANGES_VIEWS.map(tab)),
		o.additions !== undefined && o.deletions !== undefined && DiffStat(h, { additions: o.additions, deletions: o.deletions, ...(locale === undefined ? {} : { locale }) }),
		o.end !== undefined && h.div.attrs(sx(styles.end)).children(o.end),
	)
	return o.key === undefined ? root : root.key(o.key)
}
