import * as Animation from "@effect/ui-native/kit/Animation"
import type * as Native from "@effect/ui-native/Native"
import { Schema } from "effect"
import { type Theme, themed, themeOf } from "./Theme.ts"

// A first screen's large title that scrolls away with its list, as iOS lists do: the screen draws
// it at the top of what it scrolls, and the bar's small title fades in as it passes under the bar.
// The app names the screen's page from its stack entry and gives the same page to AppFrame as
// `page`; elsewhere, and on Android, the title stays in the bar.
//
//   const page = pageOf(entry, "Workflows")                    // in the app's `screen`
//   h.scroll.pipe(pageScroll(h, page)).children(LargeTitle(h, page), ...rows)   // in the screen
//   AppFrame(h, { ..., title: "Workflows", page })               // the app's frame
//
// A screen that heads itself, such as a document with its icon and title, draws no large title: its
// page names where its own title has scrolled under the bar (`headedPage`), and the bar's title
// fades in there, on a first screen or a pushed one, on Android too.

/** A first screen's title, and the name its scroll goes by for the bar to follow. */
export interface Page {
	readonly title: string
	readonly scroll: string
	/** `grouped` for a screen of inset groups (GroupedList.ts): the bar and title take its gray ground */
	readonly ground?: "grouped" | undefined
	/** for a screen that heads itself: how far it scrolls before its own title is under the bar */
	readonly past?: number | undefined
}

/** The page of a stack entry: unique while the entry is in the stack. */
export const pageOf = (entry: { readonly id: number }, title: string, ground?: "grouped"): Page =>
	ground === undefined ? { title, scroll: `page:${entry.id}` } : { title, scroll: `page:${entry.id}`, ground }

/** A page for a screen that draws its own title, `past` points down what it scrolls. */
export const headedPage = (entry: { readonly id: number }, title: string, past: number): Page => ({ title, scroll: `page:${entry.id}`, past })

/**
 * How far a record screen scrolls before its own title, in the page-title type, is under the bar:
 * `above` is what sits over the title, its padding included. For `headedPage`.
 */
export const pastPageTitle = (t: Theme, above: number): number => above + t.type.pageTitle.lineHeight

/** How far the list scrolls before the bar's title shows: the large title's height. */
export const LARGE_TITLE = 49

// titles grow with the reader's text size up to here, as the bar's do
const TEXT_MAX = 1.6

const styles = themed((t) => ({
	title: {
		fontSize: 34,
		// eslint-disable-next-line no-restricted-syntax -- the platform's bar title, as the system draws it
		lineHeight: 41,
		fontWeight: t.weight.bold,
		// eslint-disable-next-line no-restricted-syntax -- the platform's bar title, as the system draws it
		letterSpacing: 0.4,
		color: t.color.fg,
		paddingHorizontal: t.space.xl,
		paddingBottom: t.space.md,
		// the bar's color, so the two read as one surface until the list scrolls under
		backgroundColor: t.color.panel,
	},
	grouped: { backgroundColor: t.color.grouped },
} as const))

/** Whether the screen draws the large title itself: on iOS, for a page. */
export const drawsLargeTitle = (h: object, page: Page | undefined): page is Page => page !== undefined && themeOf(h).os === "ios"

/** The large title, first in what the screen scrolls; nothing off iOS or without a page. */
export const LargeTitle = <M>(h: Native.H<M>, page: Page | undefined) =>
	drawsLargeTitle(h, page)
		? h.text.key("large-title").style({ ...styles(themeOf(h)).title, ...(page.ground === "grouped" ? styles(themeOf(h)).grouped : {}) }).prop("role", "heading").prop("numberOfLines", 1).prop("maxFontSizeMultiplier", TEXT_MAX).children(page.title)
		: null

/**
 * Whether the bar follows the screen's scroll: on iOS for any page; on Android for a screen that
 * heads itself (`past`), so its title isn't in the bar and on the page at once.
 */
export const barFollows = (h: object, page: Page | undefined): page is Page => page !== undefined && (themeOf(h).os === "ios" || page.past !== undefined)

/** Names the screen's scroll for the bar to follow; leaves it alone without a page. */
export const pageScroll =
	(h: object, page: Page | undefined) =>
	<B extends Native.ViewElement<any, any, any, "scroll", any>>(self: B): B =>
		barFollows(h, page) ? Animation.source(self.prop("scrollEventThrottle", 16) as B, page.scroll) : self

/**
 * The bar's title, and the line under the bar, as the large title scrolls under it: hidden at rest,
 * shown once it has passed. For AppFrame.
 */
export const fadeInPast = <B extends Native.ViewElement<any, any, any, any, any>>(self: B, page: Page): B =>
	self.pipe(Animation.style({ opacity: Animation.interpolate(Animation.scroll(page.scroll, "y"), [(page.past ?? LARGE_TITLE) - 16, page.past ?? LARGE_TITLE], [0, 1], "clamp") }))

/** A page as a screen's prop: `props: Schema.Struct({ ..., page: Schema.optional(PageProp) })`. */
export const PageProp = Schema.Struct({ title: Schema.String, scroll: Schema.String, ground: Schema.optional(Schema.Literal("grouped")), past: Schema.optional(Schema.Number) })

/** The page among a screen's props, or nothing: `props: { id, ...withPage(page) }`. */
export const withPage = (page: Page | undefined): { readonly page?: Page } => (page === undefined ? {} : { page })
