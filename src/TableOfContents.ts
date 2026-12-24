import { Mount } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Stream } from "effect"
import { labels } from "./Locale.ts"
import { tableOfContentsLabels } from "./locale/en/tableOfContents.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"

const { t } = labels(tableOfContentsLabels)

// TableOfContents: a page's headings as links, with the one being read marked as the page scrolls.
// Each item names its heading by element id; put it beside the text and make it stick with `style`:
//
//   TableOfContents(h, { items: [{ id: "install", text: "Install", level: 2 }, ...], style: styles.sticky })
//
// Which heading is current is the page's scroll position, not the app's state, so no Model holds it: a
// mount writes `aria-current` and the rail's place, which the view never sets.

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minInlineSize: 0, fontSize: font.sm },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	list: {
		position: "relative",
		display: "grid",
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		// a one-pixel line stretched to the current link's height, so it moves and grows on the GPU
		"::before": {
			content: '""',
			position: "absolute",
			insetInlineStart: -1,
			top: 0,
			width: 1,
			height: 1,
			transformOrigin: "top",
			translate: "0 var(--rail-y, 0)",
			scale: "1 var(--rail-scale, 0)",
			backgroundColor: color.fg,
			transitionProperty: "translate, scale",
			transitionDuration: motion.move,
			transitionTimingFunction: motion.easeInOut,
		},
	},
	link: {
		display: "grid",
		alignContent: "center",
		minHeight: { default: null, "@media (pointer: coarse)": density.control },
		paddingBlock: space.xs,
		paddingInlineStart: space.lg,
		borderRadius: corner.tag,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg }, ":is([aria-current])": color.fg },
		lineHeight: leading.label,
		overflowWrap: "anywhere",
		textDecoration: "none",
		transitionProperty: "color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	sub: { paddingInlineStart: `calc(${space.lg} + ${space.lg})` },
	deep: { paddingInlineStart: `calc(${space.lg} + ${space.xxl})` },
})

/** How far under the top of the view a heading counts as reached: past a sticky header and its scroll margin, or a quarter of a short panel. */
const reachOf = (scroller: Element) => Math.min(120, scroller.clientHeight / 4)

/** The element a heading scrolls in: the nearest that scrolls, or the page. */
const scrollerOf = (heading: Element): Element | null => {
	for (let at = heading.parentElement; at !== null && at !== document.body; at = at.parentElement) {
		if (/(auto|scroll)/u.test(getComputedStyle(at).overflowY) && at.scrollHeight > at.clientHeight) return at
	}
	return document.scrollingElement
}

/** The place in the list of the last heading reached: the first before any scroll, the last of all at the end. */
const currentOf = (headings: ReadonlyArray<HTMLElement | null>): number => {
	const first = headings.find((heading) => heading !== null)
	const scroller = first == null ? null : scrollerOf(first)
	if (scroller === null || scroller.scrollTop <= 0) return 0
	// the last heading may be too near the end to reach the top
	if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) return headings.length - 1
	const top = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top
	return Math.max(0, headings.findLastIndex((heading) => heading !== null && heading.getBoundingClientRect().top - top <= reachOf(scroller)))
}

/** Marks the link of the heading being read, and moves the rail beside it. */
const MarkCurrent = /* @__PURE__ */ Mount.makeStream("TableOfContents.MarkCurrent", {}, (list: HTMLElement) =>
	Stream.callback<never>(() => Effect.acquireRelease(
		Effect.sync(() => {
			let frame = 0
			const update = () => {
				frame = 0
				const links = [...list.querySelectorAll<HTMLElement>("[data-heading]")]
				const current = currentOf(links.map((link) => document.getElementById(link.dataset["heading"] ?? "")))
				links.forEach((link, i) => (i === current ? link.setAttribute("aria-current", "location") : link.removeAttribute("aria-current")))
				list.style.setProperty("--rail-y", `${links[current]?.offsetTop ?? 0}px`)
				list.style.setProperty("--rail-scale", String(links[current]?.offsetHeight ?? 0))
			}
			const schedule = () => {
				if (frame === 0) frame = requestAnimationFrame(update)
			}
			update()
			// caught on its way down, so a panel that scrolls inside the page counts too
			document.addEventListener("scroll", schedule, { passive: true, capture: true })
			window.addEventListener("resize", schedule)
			// headings added, removed or renamed
			const changes = new MutationObserver(schedule)
			changes.observe(list, { childList: true, subtree: true, characterData: true })
			return () => {
				cancelAnimationFrame(frame)
				document.removeEventListener("scroll", schedule, { capture: true })
				window.removeEventListener("resize", schedule)
				changes.disconnect()
			}
		}),
		(stop) => Effect.sync(stop),
	)),
)

export interface TableOfContentsItem {
	/** the heading's element id */
	readonly id: string
	readonly text: string
	/** the heading's level, 2 for an `h2`: links indent from the biggest in the list */
	readonly level?: number | undefined
	/** where the link goes, when not to `#id`: an app's own route to the heading */
	readonly href?: string | undefined
}

export interface TableOfContentsOptions {
	/** The page's headings, in order. */
	readonly items: ReadonlyArray<TableOfContentsItem>
	/** The heading over the list, and the landmark's name; "On this page" by default. */
	readonly title?: string | undefined
	/** StyleX styles applied after its own: where it sits, and that it sticks. */
	readonly style?: Style | undefined
}

export const TableOfContents = <M>(h: Html.H<M>, options: TableOfContentsOptions) => {
	const title = options.title ?? t(h, "tableOfContents.title")
	const biggest = Math.min(...options.items.map((item) => item.level ?? 2))
	return h.nav.attrs({ "aria-label": title, ...sx(styles.root, options.style) }).children(
		h.h2.attrs(sx(styles.title)).children(title),
		h.ul.attrs(sx(styles.list)).onMount(MarkCurrent({})).children(
			options.items.map(({ id, text, level = 2, href = `#${id}` }) =>
				h.li.key(id).children(
					h.a.attrs({ href, "data-heading": id, ...sx(styles.link, level === biggest + 1 && styles.sub, level > biggest + 1 && styles.deep) }).children(text),
				)),
		),
	)
}
