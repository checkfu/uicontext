import { Component, Mount } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Queue, Schema, Stream } from "effect"
import { markedSection, PageOutlineLogic, PageOutlineMessage, SectionScroll, sectionAt } from "./PageOutline.core.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"

// A long page's outline in the browser: a short mark per section at the page's start edge, the one
// being read in full color. A pointer over the marks, or focus in them, opens the sections' names;
// one jumps there. It follows whatever scrolls the page. Place it first inside the page's scroll, and
// leave the page's start gutter at least `space.xxl` + `space.md` wide for the marks; on a container
// narrower than a tablet it steps aside. The logic is ./PageOutline.core.ts.
//
//   h.div.attrs(sx(frame.scroll)).children(
//     PageOutline(h, { props: { label: "Sections", sections: [{ id: "updates", label: "Updates" }, { id: "issues", label: "Issues" }] } }),
//     body)

export { OutlineSection, PageOutlineEvents, PageOutlineMessage, type PageOutlineProps, sectionAt } from "./PageOutline.core.ts"

const narrow = "@container (max-width: 639px)"
const fine = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	// takes no room: it rides the top of the scroll and hangs its marks into the start gutter
	root: { display: { default: "block", [narrow]: "none" }, position: "sticky", insetBlockStart: 0, blockSize: 0, zIndex: 2 },
	rail: {
		position: "absolute", insetBlockStart: space.xxl, insetInlineStart: space.md, display: "grid", gap: space.sm, paddingBlock: space.sm, paddingInlineEnd: space.md,
		opacity: { default: 1, [stylex.when.ancestor(":hover")]: { default: null, [fine]: 0 }, [stylex.when.ancestor(":focus-within")]: 0 },
		transitionProperty: "opacity", transitionDuration: motion.base,
	},
	mark: { display: "block", inlineSize: 12, blockSize: 2, borderRadius: corner.pill, backgroundColor: color.lineStrong },
	sub: { inlineSize: 8, marginInlineStart: 4 },
	markOn: { backgroundColor: color.fg },
	// the names open over the marks: at once under a pointer, fading out as it leaves
	panel: {
		position: "absolute", insetBlockStart: `calc(${space.xxl} - ${space.xs})`, insetInlineStart: space.xs, margin: 0, padding: space.xs, listStyle: "none",
		display: "grid", minInlineSize: 180, maxInlineSize: 260, boxSizing: "border-box",
		backgroundColor: color.overlay, borderRadius: corner.popover, boxShadow: elevation.menu,
		opacity: { default: 0, [stylex.when.ancestor(":hover")]: { default: null, [fine]: 1 }, [stylex.when.ancestor(":focus-within")]: 1 },
		// closed, it lets the pointer through to the page; its names stay in the Tab order and open it
		pointerEvents: { default: "none", [stylex.when.ancestor(":hover")]: { default: null, [fine]: "auto" }, [stylex.when.ancestor(":focus-within")]: "auto" },
		transitionProperty: "opacity",
		transitionDuration: { default: motion.base, [stylex.when.ancestor(":hover")]: "0s", [stylex.when.ancestor(":focus-within")]: "0s" },
	},
	item: {
		display: "block", inlineSize: "100%", minBlockSize: density.navRow, paddingInline: space.md, boxSizing: "border-box", textAlign: "start", font: "inherit", fontSize: font.sm,
		color: color.muted, backgroundColor: { default: "transparent", ":hover": { default: null, [fine]: color.hover } }, borderWidth: 0, borderRadius: corner.control, cursor: "pointer",
		overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focus})`,
	},
	itemSub: { paddingInlineStart: space.xl },
	itemOn: { color: color.fg, fontWeight: weight.medium },
})

/** The element that scrolls `node`'s page: its nearest scrolling ancestor, or the document's. */
const scrollerOf = (node: HTMLElement): HTMLElement => {
	for (let el = node.parentElement; el !== null; el = el.parentElement) {
		const { overflowY } = getComputedStyle(el)
		if (overflowY === "auto" || overflowY === "scroll") return el
	}
	return (document.scrollingElement as HTMLElement | null) ?? document.documentElement
}

/** Follows the scroll of the page the outline sits in and says which section is being read. */
const TrackSections = /* @__PURE__ */ Mount.makeStream("PageOutline.TrackSections", { args: { ids: Schema.Array(Schema.String) } }, (node: HTMLElement, args) =>
	Stream.callback<typeof PageOutlineMessage.Type>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const scroller = scrollerOf(node)
				const page = scroller === document.scrollingElement
				let frame = 0
				let last = ""
				const pick = () => {
					frame = 0
					const top = page ? 0 : scroller.getBoundingClientRect().top
					const height = page ? window.innerHeight : scroller.clientHeight
					const tops = args.ids.flatMap((id) => {
						const el = document.getElementById(id)
						return el === null ? [] : [{ id, top: el.getBoundingClientRect().top - top }]
					})
					const atEnd = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
					const id = sectionAt(tops, Math.min(120, height / 3), atEnd ? { bottom: height } : undefined)
					if (id !== null && id !== last) {
						last = id
						Queue.offerUnsafe(queue, PageOutlineMessage.ScrolledTo({ id }))
					}
				}
				const onScroll = () => {
					if (frame === 0) frame = requestAnimationFrame(pick)
				}
				const target: EventTarget = page ? window : scroller
				target.addEventListener("scroll", onScroll, { passive: true })
				pick()
				return () => (target.removeEventListener("scroll", onScroll), cancelAnimationFrame(frame))
			}),
			(stop) => Effect.sync(stop),
		),
	),
)

/**
 * Brings a section to the top of its page's scroll, short of its scroll margin, at once when motion
 * is reduced; only that scroll moves. Focus goes there too, as after a skip link: the next Tab goes
 * on from the section, and the outline closes behind it.
 */
const scrollToSection = (id: string) => Effect.sync(() => {
	const target = document.getElementById(id)
	if (target === null) return
	const scroller = scrollerOf(target)
	const page = scroller === document.scrollingElement
	const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0
	const top = target.getBoundingClientRect().top - (page ? 0 : scroller.getBoundingClientRect().top) + scroller.scrollTop - margin
	const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
	scroller.scrollTo({ top, behavior: reduced ? "auto" : "smooth" })
	if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1")
	target.focus({ preventScroll: true })
})

export const PageOutline = /* @__PURE__ */ Html.component(PageOutlineLogic).make({
	view: (h, { current }) => {
		const marked = markedSection(h.props, current)
		const ids = h.props.sections.map((s) => s.id)
		return h.nav.key(ids.join(" ")).attrs({ "aria-label": h.props.label, ...sx(styles.root, stylex.defaultMarker()) }).onMount(TrackSections({ ids })).children(
			h.div.attrs({ "aria-hidden": "true", ...sx(styles.rail) }).children(
				...h.props.sections.map((s) => h.span.key(s.id).attrs(sx(styles.mark, s.level === 2 && styles.sub, s.id === marked && styles.markOn))),
			),
			h.ul.attrs(sx(styles.panel)).children(
				...h.props.sections.map((s) => h.li.key(s.id).children(
					h.button.attrs({ type: "button", "aria-current": s.id === marked ? "location" : undefined, ...sx(styles.item, s.level === 2 && styles.itemSub, s.id === marked && styles.itemOn) })
						.on("click", PageOutlineMessage.PickedSection({ id: s.id }))
						.children(s.label),
				)),
			),
		)
	},
}).pipe(Component.provide(Layer.succeed(SectionScroll, scrollToSection)))
