import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatNumber } from "./domain/Format.ts"
import { Select } from "./FormControls.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { mirrorInRtl } from "./Direction.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeSource } from "./Locale.ts"
import { paginationLabels } from "./locale/en/pagination.ts"

const { t } = labels(paginationLabels)

// Pagination: move through a long list a page at a time. It shows where you are ("21–40 of 1,284"),
// the pages around the current one with the first and last always in reach, previous and next, and
// how many rows a page holds. The caller owns the page and the page size: pass them, store what
// `onPage` and `onPageSize` ask for, and fetch that page.
//
//   Pagination(h, { page: model.page, pageSize: 20, total: 1284,
//     onPage: (page) => Msg.RequestedPage({ page }) })
//
// When the total isn't known (a cursor from the server), pass `total: null` and `hasMore`: the range
// reads "21–40" and Next stays on while there's more. In a narrow container the numbered pages give
// way to "Page 2 of 65", so the bar never wraps.

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		inlineSize: "100%",
		minInlineSize: 0,
	},
	bar: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		// in a narrow box the range sits above the buttons instead of pushing them out
		flexWrap: "wrap",
		columnGap: space.lg,
		rowGap: space.sm,
		minInlineSize: 0,
		fontSize: font.sm,
		color: color.muted,
	},
	range: { flexShrink: 0, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	end: { display: "flex", alignItems: "center", gap: space.lg, minInlineSize: 0, marginInlineStart: "auto" },
	size: {
		display: { default: "flex", "@container (max-width: 520px)": "none" },
		alignItems: "center",
		gap: space.sm,
		whiteSpace: "nowrap",
	},
	select: { inlineSize: "auto", minBlockSize: density.control, paddingBlock: 0 },
	pages: { display: "flex", alignItems: "center", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	numbered: { display: { default: "flex", "@container (max-width: 420px)": "none" } },
	compact: {
		display: { default: "none", "@container (max-width: 420px)": "inline" },
		paddingInline: space.sm,
		fontVariantNumeric: "tabular-nums",
		whiteSpace: "nowrap",
		color: color.fg,
	},
	page: {
		boxSizing: "border-box",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		minInlineSize: { default: 32, "@media (pointer: coarse)": density.control },
		blockSize: { default: 32, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: "transparent", ":is([aria-current=page])": color.lineStrong },
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: {
			default: "transparent",
			":is([aria-current=page])": color.panel,
			"@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover:not(:disabled, [aria-current=page])": color.hover, ":is([aria-current=page])": color.panel },
		},
		color: { default: color.fg, ":disabled": color.faint },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: { default: weight.regular, ":is([aria-current=page])": weight.semibold },
		fontVariantNumeric: "tabular-nums",
		textDecoration: "none",
		cursor: { default: "pointer", ":disabled": "not-allowed", ":is([aria-current=page])": "default" },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active:not(:disabled, [aria-current=page])": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	step: { paddingInline: space.sm },
	stepLabel: { display: { default: "inline", "@container (max-width: 600px)": "none" } },
	gap: { display: "inline-flex", alignItems: "center", justifyContent: "center", minInlineSize: 24, color: color.faint, userSelect: "none" },
})

/**
 * The pages to show, as numbers and gaps: always the first and last, and `siblings` either side of the
 * current page. The count stays the same as the current page moves, so the bar doesn't jump.
 *
 *   pageItems(1, 65)  → [1, 2, 3, 4, 5, "gap", 65]
 *   pageItems(30, 65) → [1, "gap", 29, 30, 31, "gap", 65]
 */
export const pageItems = (page: number, pages: number, siblings = 1): ReadonlyArray<number | "gap"> => {
	const slots = siblings * 2 + 5
	if (pages <= slots) return Array.from({ length: pages }, (_, i) => i + 1)
	const current = Math.min(Math.max(1, page), pages)
	const near = slots - 2
	if (current <= near - siblings - 1) return [...Array.from({ length: near }, (_, i) => i + 1), "gap", pages]
	if (current >= pages - (near - siblings - 2)) return [1, "gap", ...Array.from({ length: near }, (_, i) => pages - near + 1 + i)]
	return [1, "gap", ...Array.from({ length: siblings * 2 + 1 }, (_, i) => current - siblings + i), "gap", pages]
}

/** The page that keeps the first row in view when the page size changes. */
export const pageForSize = (page: number, oldSize: number, newSize: number): number => Math.floor(((page - 1) * oldSize) / newSize) + 1

export interface PaginationOptions<M> {
	/** The current page, from 1. The caller keeps it. */
	readonly page: number
	/** Rows on a page. */
	readonly pageSize: number
	/** How many rows there are, or `null` when the server doesn't say. */
	readonly total: number | null
	/** With `total: null`: there's a page after this one. */
	readonly hasMore?: boolean | undefined
	/** What a row is, for the range: "issue" reads "1–20 of 1,284 issues". */
	readonly noun?: readonly [one: string, other: string] | undefined
	/** The page sizes to offer. Without it there's no size menu. */
	readonly pageSizes?: ReadonlyArray<number> | undefined
	/** The page asked for: store it as `page` and fetch it. */
	readonly onPage: (page: number) => M
	/** The page size asked for, with the page that keeps the first row in view. */
	readonly onPageSize?: ((pageSize: number, page: number) => M) | undefined
	/** Pages as links, for pages a search engine or a new tab should reach: `(page) => \`?page=${page}\``. */
	readonly href?: ((page: number) => string) | undefined
	/** Names the navigation landmark; "Pagination" by default. */
	readonly label?: string | undefined
	readonly disabled?: boolean | undefined
	/** StyleX styles applied after the bar's own. */
	readonly style?: Style | undefined
}

const Arrow = <M>(h: Html.H<M>, d: string) =>
	h.svg
		.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(mirrorInRtl) })
		.children(h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }))

export const Pagination = <M>(h: Html.H<M>, options: PaginationOptions<M>) => {
	const { pageSize, total } = options
	const pages = total === null ? null : Math.max(1, Math.ceil(total / pageSize))
	const page = Math.max(1, pages === null ? options.page : Math.min(options.page, pages))
	const first = total === 0 ? 0 : (page - 1) * pageSize + 1
	const last = total === null ? page * pageSize : Math.min(total, page * pageSize)
	const hasNext = pages === null ? options.hasMore === true : page < pages
	const disabled = options.disabled === true
	const noun = options.noun === undefined ? "" : ` ${total === 1 ? options.noun[0] : options.noun[1]}`
	const goTo = (target: number, attrs: Record<string, string | undefined>, off: boolean) => {
		if (options.href !== undefined && !off) {
			return h.a.attrs({ ...attrs, href: options.href(target) }).on("click", () => options.onPage(target), { preventDefault: true })
		}
		const button = h.button.attrs({ type: "button", ...attrs }).disabled(off)
		return off ? button : button.on("click", options.onPage(target))
	}
	// the span of rows is isolated, so "21–40" doesn't turn around in right-to-left text
	const span = h.span.attrs({ dir: "ltr" }).children(`${formatNumber(first)}–${formatNumber(last)}`)
	const range =
		total === 0
			? [`No${noun || " results"}`]
			: total === null
				? [span, noun]
				: [span, ` of ${formatNumber(total)}${noun}`]
	return h.nav.attrs({ "aria-label": options.label ?? t(h, "pagination.pagination"), ...sx(styles.root, options.style) }).children(
		h.div.attrs(sx(styles.bar)).children(
			h.span.attrs({ role: "status", ...sx(styles.range) }).children(...range),
			h.div.attrs(sx(styles.end)).children(
				options.pageSizes === undefined || options.onPageSize === undefined
					? null
					: h.label.attrs(sx(styles.size)).children(
							t(h, "pagination.rowsPerPage"),
							Select(h, { style: styles.select })
								.attrs({ disabled: disabled ? "" : undefined })
								.on("change", ({ value }) => {
									const size = Number(value)
									return options.onPageSize!(size, pageForSize(page, pageSize, size))
								})
								.children(options.pageSizes.map((size) => h.option.key(String(size)).attrs({ value: String(size), selected: size === pageSize ? "" : undefined }).children(String(size)))),
						),
				// nothing to page through: the range says so and no buttons sit idle
				total === 0 ? null : h.ul.attrs(sx(styles.pages)).children(
					h.li.children(
						goTo(page - 1, { "aria-label": t(h, "pagination.previousPage"), ...sx(styles.page, styles.step) }, disabled || page <= 1).children(
							Arrow(h, "M10 4L6 8l4 4"),
							h.span.attrs(sx(styles.stepLabel)).children(t(h, "pagination.previous")),
						),
					),
					...(pages === null
						? []
						: pageItems(page, pages).map((item, index) =>
								h.li.key(item === "gap" ? `gap-${index}` : String(item)).attrs(sx(styles.numbered)).children(
									item === "gap"
										? h.span.attrs({ "aria-hidden": "true", ...sx(styles.gap) }).children("…")
										: goTo(item, {
												"aria-label": t(h, "pagination.pageN", { n: formatNumber(item) }),
												"aria-current": item === page ? "page" : undefined,
												...sx(styles.page),
											}, disabled).children(formatNumber(item)),
								)
							)),
					pages === null ? null : h.li.attrs(sx(styles.compact)).children(t(h, "pagination.pageFormatnumberOfFormatnumber", { formatNumber: formatNumber(page), formatNumber2: formatNumber(pages) })),
					h.li.children(
						goTo(page + 1, { "aria-label": t(h, "pagination.nextPage"), ...sx(styles.page, styles.step) }, disabled || !hasNext).children(
							h.span.attrs(sx(styles.stepLabel)).children(t(h, "pagination.next")),
							Arrow(h, "M6 4l4 4-4 4"),
						),
					),
				),
			),
		),
	)
}
