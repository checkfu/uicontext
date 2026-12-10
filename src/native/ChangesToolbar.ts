import type * as Native from "@effect/ui-native/Native"
import { type ChangesView, CHANGES_VIEWS } from "../ChangesToolbar.core.ts"
import { formatNumber } from "../domain/Format.ts"
import { labels } from "../locale/labels.ts"
import { changesToolbarLabels } from "../locale/en/changesToolbar.ts"
import { TabRow } from "./Tabs.ts"
import { themed, themeOf } from "./Theme.ts"

export { type ChangesView, CHANGES_VIEWS, stepView } from "../ChangesToolbar.core.ts"

const { t } = labels(changesToolbarLabels)

// Changes Toolbar on a phone, as in the browser's ChangesToolbar.ts: Files and Commits as pills with
// their counts, the change's size, and the app's controls at the end.

export interface ChangesToolbarOptions<M, R = never> {
	readonly key?: string
	readonly view: ChangesView
	readonly files: number
	readonly commits: number
	readonly additions?: number
	readonly deletions?: number
	readonly onView: (view: ChangesView) => M
	readonly end?: Native.NoTextInput<M, R>
	readonly testID?: string
}

const styles = themed((t) => ({
	root: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.space.md, minHeight: t.density.header },
	tabs: { flexShrink: 1 },
	add: { ...t.type.code, fontSize: t.type.meta.fontSize, color: t.color.success },
	del: { ...t.type.code, fontSize: t.type.meta.fontSize, color: t.color.danger },
	size: { flexDirection: "row", gap: t.space.xs },
	end: { flexDirection: "row", alignItems: "center", gap: t.space.xs, marginStart: "auto" },
} as const))

export const ChangesToolbar = <M, R = never>(h: Native.H<M>, o: ChangesToolbarOptions<M, R>) => {
	const s = styles(themeOf(h))
	const counts: Readonly<Record<ChangesView, number>> = { files: o.files, commits: o.commits }
	const root = h.view.style(s.root).prop("testID", o.testID).children(
		h.view.style(s.tabs).children(TabRow(h, {
			label: t(h, "changesToolbar.label"),
			variant: "pills",
			value: o.view,
			items: CHANGES_VIEWS.map((view) => ({ value: view, label: t(h, `changesToolbar.${view}`), count: counts[view] })),
			onChange: (view) => o.onView(view),
		})),
		o.additions !== undefined && o.deletions !== undefined && h.view.style(s.size).prop("accessible", true).prop("accessibilityLabel", t(h, "changesToolbar.size", { added: formatNumber(o.additions), removed: formatNumber(o.deletions) })).children(
			h.text.style(s.add).children(`+${formatNumber(o.additions)}`),
			h.text.style(s.del).children(`−${formatNumber(o.deletions)}`),
		),
		o.end !== undefined && h.view.style(s.end).children(o.end),
	)
	return o.key === undefined ? root : root.key(o.key)
}
