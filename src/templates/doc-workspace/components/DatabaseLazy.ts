import { Component } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { DatabaseLayout } from "../../../domain/Database.ts"
import { filterItems } from "../../../domain/RecordQuery.ts"
import { InlineDatabase } from "../../../InlineDatabase.ts"
import { Skeleton, SkeletonGroup } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { color, density, space, stroke } from "../../../tokens.stylex.ts"
import { weeksOf } from "../../../Calendar.core.ts"
import { askedFields } from "../../../FormView.core.ts"
import { type Collection, fieldsOf, firstMonth, formConfigOf, schemaOf, shownView, tabsOf, viewsOf } from "../domain/Doc.ts"

// A database view's grids, boards, calendars, timelines, forms and charts load with the first
// database a person opens, so a page without one doesn't wait for them. Place it as `Database`,
// with `DatabaseLoading` as its fallback: the block keeps the size of the view on its way.
export const Database = Component.lazy("Database", () => import("./Database.ts").then((module) => module.Database))

/** A row of a table or list view. */
export const ROW = 37

/**
 * The most a view's records take in a page. A longer database scrolls inside it, so a page with
 * 10,000 records draws the few that show, not all of them.
 */
export const MOST_IN_PAGE = 1200

/**
 * How tall a view's records are drawn in a page, for `shown` records; undefined where the view
 * takes the height it needs (a board, a calendar, a form). On a screen of its own, most fill the window.
 */
export const stageHeight = (layout: DatabaseLayout, shown: number, full: boolean): string | undefined => {
	switch (layout) {
		case "table":
		case "list":
			return full ? `min(70svh, ${Math.max(6, shown + 2) * ROW + 46}px)` : `${Math.min(MOST_IN_PAGE, Math.max(3, shown + 2) * ROW + 46)}px`
		case "gallery":
			return full ? "70svh" : "440px"
		case "timeline":
			return full ? "70svh" : `${Math.min(MOST_IN_PAGE, Math.max(4, shown + 3) * 36 + 60)}px`
		case "chart":
			return full ? "360px" : "240px"
		default:
			return undefined
	}
}

/** The title, tabs and toolbar around a view's records in a page, and the block's own padding. */
const CHROME = 108

// What a board, a calendar and a form draw in a page, in pixels, from the kit's sizes: the toolbar
// above them and the room around, a board column's header, a card and its wrapped title line, a
// calendar's week row, a form question with its label (and its help line).
 const BOARD = 115
// a card's title is the page's text size (14px, a 21px line), the same as a list row's
const CARD = 74.5
const CARD_LINE = 21
const CARD_GAP = 6
const CALENDAR = 140
const WEEK = 121
const FORM = 387
const QUESTION = 62
const HELP = 23
const QUESTION_GAP = 28

/** The width a card's title has to wrap in, in a page's board column: the card's room, less the peek button's where the title is its first row. */
const TITLE_WIDTH = 178

// rough widths of a 14px medium sans's letters (em): how a title's lines are counted where no page can
// measure, as on a server
const wide: Readonly<Record<string, number>> = { f: 0.34, i: 0.25, j: 0.25, l: 0.25, m: 0.87, r: 0.37, t: 0.35, w: 0.78, " ": 0.28, "-": 0.4 }
const estimatedWidth = (text: string) => [...text].reduce((sum, c) => sum + (wide[c] ?? (c >= "a" && c <= "z" ? 0.56 : 0.68)) * 14, 0)

/** The kit's sans as text (`family.sans` in the tokens, a variable there): a canvas takes a font as text. `test/templates/doc-workspace.test.ts` holds it to the theme's. */
export const SANS = "\"Inter Variable\", \"Inter\", \"Inter Fallback\", ui-sans-serif, system-ui, -apple-system, sans-serif"

let measured: ((text: string) => number) | undefined

/**
 * The width of `text` in a card's title font, the kit's sans at 14px medium. Where there is a page,
 * its canvas measures with the fonts the page has, so a machine without the kit's font (a CI runner)
 * counts the lines it will draw; where there is none, the letters' widths are estimated.
 */
const textWidth = (text: string): number => {
	if (measured === undefined) {
		if (typeof document === "undefined") return estimatedWidth(text)
		const context = document.createElement("canvas").getContext("2d")
		if (context === null) return estimatedWidth(text)
		context.font = `500 14px ${SANS}`
		measured = (words) => context.measureText(words).width
	}
	return measured(text)
}
/** Lines a card's title takes in a narrow board column (two at most). */
const titleLines = (title: string) => {
	let lines = 1
	let line = 0
	for (const word of title.split(" ")) {
		const width = textWidth(word)
		const next = line === 0 ? width : line + textWidth(" ") + width
		if (next > TITLE_WIDTH && line > 0) {
			lines += 1
			line = width
		} else line = next
	}
	return Math.min(2, lines)
}

/** How tall the shown view's records are drawn in a page: rows, cards, weeks or questions, whichever it shows. */
export const viewHeight = (found: Collection, now: string): number => {
	const saved = shownView(found)
	const fields = fieldsOf(found)
	const items = filterItems(found.items, saved.view.filter, fields)
	switch (saved.view.layout) {
		case "board": {
			// the tallest column sets the board's height
			const key = saved.view.groupBy ?? schemaOf(found).groupBy
			const columns = new Map<string, number>()
			for (const item of items) {
				const group = String(item.values[key] ?? "")
				const card = CARD + (titleLines(item.title) - 1) * CARD_LINE
				columns.set(group, (columns.get(group) ?? -CARD_GAP) + card + CARD_GAP)
			}
			return Math.min(MOST_IN_PAGE, BOARD + Math.max(40, ...columns.values()))
		}
		case "calendar":
			return CALENDAR + WEEK * weeksOf(firstMonth(found.items, saved.view, now)).length
		case "form": {
			// a question asked only after an earlier answer isn't drawn at first
			const form = formConfigOf(saved.view, found.title, fields)
			const questions = askedFields({ label: saved.label, fields, view: { ...saved.view, form } }).filter((q) => q.when === undefined)
			return FORM + questions.reduce((sum, q) => sum + QUESTION + (q.help === undefined ? 0 : HELP), 0) + QUESTION_GAP * Math.max(0, questions.length - 1)
		}
		default:
			return Number.parseFloat(stageHeight(saved.view.layout, items.length, false) ?? "240px")
	}
}

/** How tall a database block will be in a page, once its view is in: the size to keep while it loads. */
export const blockHeight = (found: Collection, now: string): number => CHROME + viewHeight(found, now)

const styles = stylex.create({
	body: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	// the view's toolbar: Filter at the start, Display and the count at the end
	toolbar: { display: "flex", alignItems: "center", justifyContent: "space-between", height: density.field },
	pill: { width: 64, height: 20 },
	stage: { display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 },
	height: (height: string) => ({ height }),
	row: { display: "flex", alignItems: "center", gap: space.lg, flexShrink: 0, height: ROW, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	cell: { width: 120, height: 12 },
	wide: { width: 220 },
})

/**
 * A database block while its views load: its frame, title and tabs, and grey rows as tall as its
 * view will be. `full`: on the database's own screen, where a table fills the window.
 */
export const DatabaseLoading = <M>(h: Html.H<M>, options: { readonly block: string; readonly found: Collection; readonly now: string; readonly readOnly?: boolean; readonly full?: boolean }) => {
	const { block, found } = options
	const saved = shownView(found)
	const shown = filterItems(found.items, saved.view.filter, fieldsOf(found)).length
	const height = (options.full === true ? stageHeight(saved.view.layout, shown, true) : undefined) ?? `${viewHeight(found, options.now)}px`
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
