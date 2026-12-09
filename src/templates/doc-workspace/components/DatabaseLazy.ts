import { Component } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { DatabaseLayout } from "../../../domain/Database.ts"
import { filterItems } from "../../../domain/RecordQuery.ts"
import { InlineDatabase } from "../../../InlineDatabase.ts"
import { Skeleton, SkeletonGroup } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { color, density, space, stroke } from "../../../tokens.stylex.ts"
import { type Collection, fieldsOf, shownView, tabsOf, viewsOf } from "../domain/Doc.ts"

// A database view's grids, boards, calendars, timelines, forms and charts load with the first
// database a person opens, so a page without one doesn't wait for them. Place it as `Database`,
// with `DatabaseLoading` as its fallback: the block keeps the size of the view on its way.
export const Database = Component.lazy("Database", () => import("./Database.ts").then((module) => module.Database))

/** A row of a table or list view. */
export const ROW = 37

/**
 * How tall a view's records are drawn in a page, for `shown` records; undefined where the view
 * takes the height it needs (a board, a calendar, a form). On a screen of its own, most fill the window.
 */
export const stageHeight = (layout: DatabaseLayout, shown: number, full: boolean): string | undefined => {
	switch (layout) {
		case "table":
		case "list":
			return full ? `min(70svh, ${Math.max(6, shown + 2) * ROW + 46}px)` : `${Math.max(3, shown + 2) * ROW + 46}px`
		case "gallery":
			return full ? "70svh" : "440px"
		case "timeline":
			return full ? "70svh" : `${Math.max(4, shown + 3) * 36 + 60}px`
		case "chart":
			return full ? "360px" : "240px"
		default:
			return undefined
	}
}

/** The title, tabs and toolbar around a view's records in a page, and the block's own padding. */
const CHROME = 108

/** How tall a database block will be in a page, once its view is in: the size to keep while it loads. */
export const blockHeight = (found: Collection): number => {
	const saved = shownView(found)
	const shown = filterItems(found.items, saved.view.filter, fieldsOf(found)).length
	return CHROME + Number.parseFloat(stageHeight(saved.view.layout, shown, false) ?? "240px")
}

const styles = stylex.create({
	body: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	// the view's toolbar: Filter at the start, Display and the count at the end
	toolbar: { display: "flex", alignItems: "center", justifyContent: "space-between", height: density.control },
	pill: { width: 64, height: 20 },
	stage: { display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 },
	height: (height: string) => ({ height }),
	row: { display: "flex", alignItems: "center", gap: space.lg, flexShrink: 0, height: ROW, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	cell: { width: 120, height: 12 },
	wide: { width: 220 },
})

/** A database block while its views load: its frame, title and tabs, and grey rows as tall as its view will be. */
export const DatabaseLoading = <M>(h: Html.H<M>, options: { readonly block: string; readonly found: Collection; readonly readOnly?: boolean }) => {
	const { block, found } = options
	const saved = shownView(found)
	const shown = filterItems(found.items, saved.view.filter, fieldsOf(found)).length
	const height = stageHeight(saved.view.layout, shown, false) ?? "240px"
	const rows = Math.max(3, shown + 1)
	return InlineDatabase(h, {
		key: block,
		props: { block, title: found.title, views: tabsOf(viewsOf(found)), view: saved.id, can: [], openable: false },
		slots: {
			view: SkeletonGroup(h, { label: `Loading ${found.title}`, delay: false, style: styles.body }).children(
				options.readOnly !== true && h.div.attrs(sx(styles.toolbar)).children(Skeleton(h, { style: styles.pill }), Skeleton(h, { style: styles.pill })),
				h.div.attrs(sx(styles.stage, styles.height(height))).children(
					...Array.from({ length: rows }, (_, i) =>
						h.div.key(String(i)).attrs(sx(styles.row)).children(Skeleton(h, { style: [styles.cell, styles.wide] }), Skeleton(h, { style: styles.cell }), Skeleton(h, { style: styles.cell })),
					),
				),
			),
		},
	})
}
