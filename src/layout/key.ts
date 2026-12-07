import { Component } from "effect/ui"
import { Schema } from "effect"

// How much room an app has, in three size classes by width, for every host. The browser answers it
// in CSS with container queries at the same widths (AppShell.ts, AppFrame.ts) and never reads this; a
// phone has no CSS, so the app's layout provider shares it and a frame or a sheet reads it, as it
// reads the theme.
//
//   compact   a phone held upright: one pane, a tab bar, the app's links in a drawer
//   medium    a phone on its side, a tablet upright, a split window: the links beside one pane
//   expanded  a tablet on its side, a desktop window: the links, a list and a record side by side
//
// A dual-screen device spanned across its hinge shows one pane on each screen, whatever its width.

/** The smallest width, in points or CSS pixels, of a medium window. */
export const MEDIUM = 640

/** The smallest width of an expanded window. */
export const EXPANDED = 1024

export const SizeClass = /* @__PURE__ */ Schema.Literals(["compact", "medium", "expanded"])
export type SizeClass = typeof SizeClass.Type

export const sizeClassOf = (width: number): SizeClass => (width >= EXPANDED ? "expanded" : width >= MEDIUM ? "medium" : "compact")

/** A vertical fold or gap between two screens, in points from the window's left edge. */
export const Hinge = /* @__PURE__ */ Schema.Struct({ start: Schema.Number, width: Schema.Number })
export type Hinge = typeof Hinge.Type

export const LayoutValue = /* @__PURE__ */ Schema.Struct({
	/** the app's window, in points: the screen, or its share in split screen */
	width: Schema.Number,
	height: Schema.Number,
	size: SizeClass,
	/** where the window spans two screens; null on one screen */
	hinge: Schema.NullOr(Hinge),
})
export type LayoutValue = typeof LayoutValue.Type

/** The owner identity pieces read the layout by, without importing the provider. */
export const LayoutKey = Component.sharedKey({ name: "Layout", schema: LayoutValue })

/** The `reads` entry for the nearest layout provider, if any: `reads: { layout: layoutSource }`. */
export const layoutSource = { owner: LayoutKey, optional: true } as const

/** A phone held upright: what a piece lays out for without a provider. */
export const compactLayout: LayoutValue = { width: 390, height: 844, size: "compact", hinge: null }

/** The layout of a window `width` by `height` points, spanned across `hinge` if there is one. */
export const layoutFor = (width: number, height: number, hinge: Hinge | null = null): LayoutValue => ({
	width,
	height,
	size: sizeClassOf(width),
	hinge,
})

/** The app's links sit beside the page rather than in a drawer: medium and up, on one screen. */
export const sidebarShows = (layout: LayoutValue): boolean => layout.size !== "compact" && layout.hinge === null

/**
 * The app's links sit beside the page: medium and up on one screen, or across a hinge when the page
 * has no detail to fill the second screen, so the links take the first.
 */
export const navigationBeside = (layout: LayoutValue, detail: boolean): boolean => sidebarShows(layout) || (layout.hinge !== null && !detail)

/** The page's width in points: the window's less a sidebar beside it, or across a hinge one screen's. */
export const pageWidth = (layout: LayoutValue, sidebar: number): number =>
	layout.hinge !== null ? Math.min(layout.hinge.start, layout.width - layout.hinge.start - layout.hinge.width) : layout.width - (sidebarShows(layout) ? sidebar : 0)

/** A list and the record it opened show side by side: expanded, or one on each screen. */
export const splits = (layout: LayoutValue): boolean => layout.size === "expanded" || layout.hinge !== null

/**
 * A stack of screens as a window that splits shows it: the places down to the first record a list
 * opened, and the top record beside them. Nothing splits off when no record is on top, or when
 * the stack starts at one, as a link from outside does.
 */
export const splitStack = <E extends { readonly route: R }, R>(
	stack: ReadonlyArray<E>,
	isRecord: (route: R) => boolean,
): { readonly list: ReadonlyArray<E>; readonly detail: E | undefined } => {
	const first = stack.findIndex((entry) => isRecord(entry.route))
	const top = stack[stack.length - 1]
	return first <= 0 || top === undefined || !isRecord(top.route) ? { list: stack, detail: undefined } : { list: stack.slice(0, first), detail: stack[stack.length - 1] }
}
