import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Tabs } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../Sx.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, tracking, weight } from "../../tokens.stylex.ts"
import { PathIcon, checkIcon, type IconPaths } from "../saas/Icons.ts"
import { type Action, ArrowLink, Section, SectionHeader, sectionStyles } from "./Section.ts"

// What the product does, four ways:
//
// - `FeatureGrid`: short claims with an icon each, three to a row on a wide screen.
// - `FeatureRows`: one feature per row, its words beside a screen of it, sides alternating.
// - `FeatureBento`: cards of different sizes, the big ones holding a screen.
// - `FeatureTabs`: one screen at a time, picked from a row of tabs. The caller keeps which tab
//   shows, as with any controlled control; the arrow keys move between tabs.
//
// Screens are ProductShots of the real app, passed as `media`.

export interface Feature {
	readonly title: string
	readonly body: string
	/** an icon from the blocks' set: `boltIcon`, `chartIcon` */
	readonly icon?: IconPaths
	readonly action?: Action
}

export interface FeatureRow<M> extends Feature {
	/** a line above the title that names the area: "Automations" */
	readonly eyebrow?: string
	/** short lines under the body, each with a check */
	readonly points?: ReadonlyArray<string>
	readonly media: View.Content<M>
}

export interface BentoCell<M> extends Feature {
	readonly media?: View.Content<M>
}

export interface FeatureTab<M> extends Feature {
	readonly value: string
	/** the tab's words, short: "Issues" */
	readonly label: string
	readonly media: View.Content<M>
}

interface Header {
	readonly id?: string
	readonly eyebrow?: string
	readonly title: string
	readonly lede?: string
	readonly muted?: boolean
}

const styles = stylex.create({
	grid: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 560px) and (max-width: 1023.98px)": "repeat(2, minmax(0, 1fr))", "@container (min-width: 1024px)": "repeat(3, minmax(0, 1fr))" },
		columnGap: { default: space.xxl, "@container (min-width: 1024px)": 40 },
		rowGap: { default: space.xxl, "@container (min-width: 768px)": 40 },
	},
	item: { display: "grid", gap: space.md, alignContent: "start", justifyItems: "start" },
	icon: {
		display: "grid",
		placeItems: "center",
		inlineSize: 36,
		blockSize: 36,
		marginBlockEnd: space.xs,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		color: color.fg,
	},
	text: { maxInlineSize: "40ch" },
	rows: { display: "grid", gap: { default: 56, "@container (min-width: 1024px)": 96 } },
	row: {
		display: "grid",
		alignItems: "center",
		gap: { default: space.xxl, "@container (min-width: 1024px)": 64 },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "minmax(0, 5fr) minmax(0, 7fr)" },
	},
	rowFlip: { gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "minmax(0, 7fr) minmax(0, 5fr)" } },
	rowCopy: { display: "grid", gap: space.lg, justifyItems: "start" },
	// on a wide screen every other row puts its screen first; on a phone the words always lead
	rowMediaFirst: { order: { default: 0, "@container (min-width: 1024px)": -1 } },
	eyebrow: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted },
	rowTitle: { margin: 0, fontSize: "clamp(1.375rem, 1.1rem + 1.2cqi, 2rem)", lineHeight: leading.title, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.display, textWrap: "balance" },
	rowBody: { fontSize: font.lg, maxInlineSize: "44ch" },
	points: { display: "grid", gap: space.md, margin: 0, padding: 0, listStyle: "none", fontSize: font.base },
	point: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", gap: space.md, alignItems: "start", lineHeight: leading.body },
	check: { color: color.success, marginBlockStart: space.xxs, display: "inline-flex" },
	bento: {
		display: "grid",
		gap: space.xl,
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 768px) and (max-width: 1023.98px)": "repeat(2, minmax(0, 1fr))", "@container (min-width: 1024px)": "repeat(6, minmax(0, 1fr))" },
	},
	cell: {
		display: "grid",
		gridTemplateRows: "auto 1fr",
		gap: space.xl,
		minInlineSize: 0,
		overflow: "hidden",
		padding: { default: space.xxl, "@container (min-width: 1024px)": 28 },
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
	},
	cellMuted: { backgroundColor: color.app },
	cellCopy: { display: "grid", gap: space.sm, alignContent: "start", justifyItems: "start" },
	// the screen runs off the card's bottom and end edges, cropped as if the app goes on
	cellMedia: {
		alignSelf: "end",
		marginInlineEnd: { default: `calc(-1 * ${space.xxl})`, "@container (min-width: 1024px)": -28 },
		marginBlockEnd: { default: `calc(-1 * ${space.xxl})`, "@container (min-width: 1024px)": -28 },
	},
	span0: { gridColumn: { default: "auto", "@container (min-width: 768px) and (max-width: 1023.98px)": "span 2", "@container (min-width: 1024px)": "span 4" }, gridRow: { default: "auto", "@container (min-width: 1024px)": "span 2" } },
	span12: { gridColumn: { default: "auto", "@container (min-width: 1024px)": "span 2" } },
	span34: { gridColumn: { default: "auto", "@container (min-width: 1024px)": "span 3" } },
	tabsRoot: { display: "grid", gap: { default: space.xxl, "@container (min-width: 768px)": 40 } },
	tabList: {
		position: "relative",
		display: "flex",
		gap: space.xs,
		justifySelf: { default: "stretch", "@container (min-width: 768px)": "center" },
		maxInlineSize: "100%",
		overflowX: "auto",
		scrollbarWidth: "none",
		// on a narrow screen the row runs past its end; the fade says there's more to swipe to
		maskImage: {
			default: "linear-gradient(to right, #000 calc(100% - 40px), transparent)",
			":dir(rtl)": "linear-gradient(to left, #000 calc(100% - 40px), transparent)",
			"@container (min-width: 768px)": "none",
		},
		padding: space.xs,
		borderRadius: corner.pill,
		backgroundColor: color.raised,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
	},
	tab: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		flexGrow: { default: 1, "@container (min-width: 768px)": 0 },
		gap: space.sm,
		blockSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.xl,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":is([aria-selected=true])": color.panel },
		boxShadow: { default: "none", ":is([aria-selected=true])": `0 0 0 ${stroke.hairline} ${color.line}, ${elevation.control}` },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg }, ":is([aria-selected=true])": color.fg },
		fontFamily: "inherit",
		fontSize: font.base,
		fontWeight: `calc(${weight.medium} + 50)`,
		whiteSpace: "nowrap",
		cursor: "pointer",
		transitionProperty: "background-color, color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	tabIcon: { display: "inline-flex" },
	panel: {
		display: "grid",
		alignItems: "center",
		gap: { default: space.xxl, "@container (min-width: 1024px)": 56 },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "minmax(0, 4fr) minmax(0, 8fr)" },
		outline: "none",
		// a new tab's screen fades in; with reduced motion it only fades
		opacity: { default: 1, "@starting-style": 0 },
		transitionProperty: "opacity",
		transitionDuration: motion.enter,
		transitionTimingFunction: motion.easeOut,
	},
	panelCopy: { display: "grid", gap: space.lg, justifyItems: "start" },
})

const header = <M>(h: Html.H<M>, id: string, options: Header, center = true) =>
	SectionHeader(h, {
		id,
		title: options.title,
		...(center ? { align: "center" as const } : {}),
		...(options.eyebrow === undefined ? {} : { eyebrow: options.eyebrow }),
		...(options.lede === undefined ? {} : { lede: options.lede }),
	})

const FeatureIcon = <M>(h: Html.H<M>, icon: IconPaths | undefined) => {
	return icon === undefined ? null : h.span.attrs(sx(styles.icon)).children(PathIcon(h, icon, 18))
}

/** Short claims with an icon each: one column on a phone, two, then three. */
export const FeatureGrid = <M>(h: Html.H<M>, options: Header & { readonly features: ReadonlyArray<Feature>; readonly center?: boolean }) => {
	const id = options.id ?? "features-title"
	return Section(h, {
		labelledBy: id,
		...(options.muted === undefined ? {} : { muted: options.muted }),
		children: [
			header(h, id, options, options.center !== false),
			h.ul.attrs(sx(sectionStyles.list, styles.grid)).children(
				options.features.map((feature) =>
					h.li.key(feature.title).attrs(sx(styles.item)).children(
						FeatureIcon(h, feature.icon),
						h.h3.attrs(sx(sectionStyles.heading)).children(feature.title),
						h.p.attrs(sx(sectionStyles.body, styles.text)).children(feature.body),
						feature.action !== undefined && ArrowLink(h, feature.action),
					),
				),
			),
		],
	})
}

/** One feature a row, its words beside a screen of it, the sides alternating on a wide screen. */
export const FeatureRows = <M>(h: Html.H<M>, options: Partial<Header> & { readonly label?: string; readonly rows: ReadonlyArray<FeatureRow<M>> }) => {
	const id = options.id ?? "feature-rows-title"
	return Section(h, {
		...(options.title === undefined ? { label: options.label ?? "Features" } : { labelledBy: id }),
		...(options.muted === undefined ? {} : { muted: options.muted }),
		children: [
			options.title !== undefined && header(h, id, { ...options, title: options.title }),
			h.div.attrs(sx(styles.rows)).children(
				options.rows.map((row, i) => {
					const flip = i % 2 === 1
					return h.article.key(row.title).attrs({ "aria-labelledby": `${id}-${i}`, ...sx(styles.row, flip && styles.rowFlip) }).children(
						h.div.attrs(sx(styles.rowCopy)).children(
							row.eyebrow !== undefined && h.p.attrs(sx(styles.eyebrow)).children(row.eyebrow),
							(options.title === undefined ? h.h2 : h.h3).attrs({ id: `${id}-${i}`, ...sx(styles.rowTitle) }).children(row.title),
							h.p.attrs(sx(sectionStyles.body, styles.rowBody)).children(row.body),
							row.points !== undefined && row.points.length > 0 && h.ul.attrs(sx(styles.points)).children(
								row.points.map((point) => h.li.key(point).attrs(sx(styles.point)).children(h.span.attrs(sx(styles.check)).children(PathIcon(h, checkIcon, 16)), point)),
							),
							row.action !== undefined && ArrowLink(h, row.action),
						),
						h.div.attrs(sx(flip && styles.rowMediaFirst)).children(row.media),
					)
				}),
			),
		],
	})
}

const spans = [styles.span0, styles.span12, styles.span12, styles.span34, styles.span34] as const

/**
 * Five cards in a grid: a large one with a screen, two small, two halves. Past five, cards take a
 * third of the row each.
 */
export const FeatureBento = <M>(h: Html.H<M>, options: Header & { readonly cells: ReadonlyArray<BentoCell<M>> }) => {
	const id = options.id ?? "bento-title"
	return Section(h, {
		labelledBy: id,
		...(options.muted === undefined ? {} : { muted: options.muted }),
		children: [
			header(h, id, options),
			h.ul.attrs(sx(sectionStyles.list, styles.bento)).children(
				options.cells.map((cell, i) =>
					h.li.key(cell.title).attrs(sx(styles.cell, cell.media === undefined && styles.cellMuted, spans[i] ?? styles.span12)).children(
						h.div.attrs(sx(styles.cellCopy)).children(
							FeatureIcon(h, cell.icon),
							h.h3.attrs(sx(sectionStyles.heading)).children(cell.title),
							h.p.attrs(sx(sectionStyles.body, styles.text)).children(cell.body),
							cell.action !== undefined && ArrowLink(h, cell.action),
						),
						cell.media !== undefined && h.div.attrs(sx(styles.cellMedia)).children(cell.media),
					),
				),
			),
		],
	})
}

/** A row of tabs over one screen at a time, with the selected feature's words beside it. */
export const FeatureTabs = <M>(
	h: Html.H<M>,
	options: Header & {
		readonly tabs: ReadonlyArray<FeatureTab<M>>
		/** the selected tab's value; the caller keeps it */
		readonly value: string
		readonly onChange: (value: string) => M
	},
) => {
	const id = options.id ?? "feature-tabs-title"
	return Section(h, {
		labelledBy: id,
		...(options.muted === undefined ? {} : { muted: options.muted }),
		children: [
			header(h, id, options),
			Tabs(h, {
				key: id,
				props: { value: options.value, tabs: options.tabs.map((tab) => ({ value: tab.value })), activateOnFocus: true },
				onEmit: { Selected: ({ value }) => options.onChange(value) },
				view: (tabs) =>
					tabs.root(h.div.attrs(sx(styles.tabsRoot))).children(
						tabs.list(h.div.attrs({ "aria-label": options.title, ...sx(styles.tabList) })).children(
							options.tabs.map((tab) => {
								const icon = tab.icon
								return tabs.tab({ element: h.button.attrs(sx(styles.tab)), value: tab.value }).children(
									icon !== undefined && h.span.attrs(sx(styles.tabIcon)).children(PathIcon(h, icon, 16)),
									tab.label,
								)
							}),
						),
						options.tabs.map((tab) =>
							tabs.panel({ element: h.div.key(tab.value).attrs(sx(styles.panel)), value: tab.value })?.children(
								h.div.attrs(sx(styles.panelCopy)).children(
									h.h3.attrs(sx(styles.rowTitle)).children(tab.title),
									h.p.attrs(sx(sectionStyles.body, styles.rowBody)).children(tab.body),
									tab.action !== undefined && ArrowLink(h, tab.action),
								),
								h.div.children(tab.media),
							),
						),
					),
			}),
		],
	})
}
