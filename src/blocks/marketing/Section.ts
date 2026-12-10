import { Mount, type View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import { buttonStyle } from "../../Button.ts"
import { type Style, sx, visuallyHidden } from "../../Sx.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, tracking, typography, weight, family } from "../../tokens.stylex.ts"
import { PathIcon, arrowRightIcon } from "../saas/Icons.ts"
import { Brand, brandLetter } from "../Brand.ts"
import { rhythm, type } from "./marketing.stylex.ts"

// What the marketing sections share: the section frame (a container, so every section lays itself
// out by its own width), a header with an optional eyebrow, links drawn as buttons, the product's
// mark, and the frame that shows a real screen of the product, scaled down.

/** A link a section offers: "Start free" to /signup. */
export const Action = /* @__PURE__ */ Schema.Struct({ label: Schema.String, href: Schema.String })
export type Action = typeof Action.Type

export { Brand } from "../Brand.ts"
/** @deprecated Use `Brand`. */
export const SiteBrand = Brand
/** @deprecated Use `Brand`. */
export type SiteBrand = Brand

export const sectionStyles = stylex.create({
	root: {
		containerType: "inline-size",
		boxSizing: "border-box",
		inlineSize: "100%",
		color: color.fg,
		fontFamily: family.sans,
		backgroundColor: color.panel,
	},
	muted: { backgroundColor: color.app },
	inner: {
		boxSizing: "border-box",
		display: "grid",
		gap: rhythm.header,
		maxInlineSize: `calc(${rhythm.page} + 2 * ${rhythm.gutter})`,
		marginInline: "auto",
		paddingInline: rhythm.gutter,
		paddingBlock: rhythm.section,
	},
	header: { display: "grid", gap: space.lg, justifyItems: "start", maxInlineSize: "44rem" },
	headerCenter: { justifyItems: "center", textAlign: "center", marginInline: "auto" },
	eyebrow: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.brand, letterSpacing: tracking.label },
	// headlines take the theme's display face and weight, so a design language carries its own voice
	title: {
		margin: 0,
		fontFamily: typography.displayFamily,
		fontSize: type.title,
		lineHeight: leading.title,
		fontWeight: typography.displayWeight,
		letterSpacing: type.tight,
		textWrap: "balance",
	},
	display: {
		margin: 0,
		fontFamily: typography.displayFamily,
		fontSize: type.display,
		lineHeight: leading.title,
		fontWeight: typography.displayWeight,
		letterSpacing: tracking.display,
		textWrap: "balance",
	},
	lede: {
		margin: 0,
		maxInlineSize: "38rem",
		fontSize: type.lede,
		lineHeight: leading.body,
		color: color.muted,
		textWrap: "pretty",
	},
	heading: { margin: 0, fontSize: type.heading, lineHeight: leading.label, fontWeight: weight.semibold, letterSpacing: tracking.title, textWrap: "balance" },
	body: { margin: 0, fontSize: font.base, lineHeight: leading.prose, color: color.muted, textWrap: "pretty" },
	actions: { display: "flex", flexWrap: "wrap", gap: space.lg, alignItems: "center" },
	actionsCenter: { justifyContent: "center" },
	// marketing buttons sit a step above the app's largest, and stretch to the width on a phone
	action: {
		height: `calc(${density.control} + 12px)`,
		paddingInline: 20,
		fontSize: font.prose,
		textDecoration: "none",
		flexGrow: { default: 1, "@container (min-width: 560px)": 0 },
	},
	list: { margin: 0, padding: 0, listStyle: "none" },
	focus: { outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap, borderRadius: corner.tag },
	textLink: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: { default: null, "@media (pointer: coarse)": density.control },
		fontSize: font.base,
		fontWeight: `calc(${weight.medium} + 50)`,
		color: color.brand,
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		textUnderlineOffset: 4,
		textDecorationThickness: 1,
	},
	arrow: {
		display: "inline-flex",
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: {
			default: null,
			":is(:hover > *)": { default: null, "@media (hover: hover) and (pointer: fine)": `translateX(${motion.shift})` },
		},
	},
	arrowFlip: { display: "inline-flex", transform: { default: null, ":dir(rtl)": "scaleX(-1)" } },
	brand: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.md,
		minBlockSize: 40,
		color: color.fg,
		textDecoration: "none",
		fontSize: font.lg,
		fontWeight: `calc(${weight.semibold} + 50)`,
		letterSpacing: tracking.display,
		whiteSpace: "nowrap",
	},
	mark: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: 28,
		blockSize: 28,
		borderRadius: corner.control,
		backgroundColor: color.fg,
		color: color.panel,
		fontSize: font.base,
		fontWeight: weight.bold,
		letterSpacing: 0,
	},
})

// a shot in a narrow frame (a phone's) shows the screen's first 520 by 420px, so its text stays legible
const roomy = "@container (min-width: 560px)"
const cropWidth = 520
const cropHeight = 420

const shotStyles = stylex.create({
	frame: {
		position: "relative",
		containerType: "inline-size",
		overflow: "hidden",
		inlineSize: "100%",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		borderRadius: { default: corner.card, "@container (min-width: 768px)": `calc(${corner.card} + 4px)` },
		backgroundColor: color.app,
		boxShadow: elevation.menu,
		// the screen's own type, whatever the section sets
		fontSize: font.base,
		lineHeight: "normal",
		textAlign: "start",
	},
	bare: { boxShadow: "none", borderRadius: corner.card },
	// a tall screen is cut at the size's height; a short one keeps its own
	clip: { overflow: "hidden" },
	clipDesktop: { maxBlockSize: { default: `calc(100cqi * ${cropHeight} / ${cropWidth})`, [roomy]: "calc(100cqi * 800 / 1280)" } },
	clipLaptop: { maxBlockSize: { default: `calc(100cqi * ${cropHeight} / ${cropWidth})`, [roomy]: "calc(100cqi * 720 / 1024)" } },
	clipTablet: { maxBlockSize: { default: `calc(100cqi * ${cropHeight} / ${cropWidth})`, [roomy]: "calc(100cqi * 680 / 820)" } },
	// the screen laid out at the width it was designed for, then zoomed to the frame: 100cqi over
	// that width. Zoom, unlike a transform, shrinks its box too, so the frame fits the screen. In a
	// frame narrower than 560px the whole screen would shrink past reading, so the frame shows its
	// start instead, at a scale that keeps its text legible. Not every engine divides lengths this way
	// (Safari 26 drops it), so FitScreen measures the frame and sets the zoom the same way.
	screen: { pointerEvents: "none", userSelect: "none" },
	screenDesktop: { inlineSize: 1280, zoom: { default: `tan(atan2(100cqi, ${cropWidth}px))`, [roomy]: "tan(atan2(100cqi, 1280px))" } },
	screenLaptop: { inlineSize: 1024, zoom: { default: `tan(atan2(100cqi, ${cropWidth}px))`, [roomy]: "tan(atan2(100cqi, 1024px))" } },
	screenTablet: { inlineSize: 820, zoom: { default: `tan(atan2(100cqi, ${cropWidth}px))`, [roomy]: "tan(atan2(100cqi, 820px))" } },
})

export type ShotSize = "desktop" | "laptop" | "tablet"

const designWidth = { desktop: 1280, laptop: 1024, tablet: 820 } as const

/** Zooms the screen to its frame: the frame's width over the width the screen was designed at. */
const FitScreen = /* @__PURE__ */ Mount.makeStream("ProductShot.FitScreen", { args: { width: Schema.Number } }, (node: HTMLElement, args) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const frame = node.parentElement
				if (frame === null) return () => undefined
				// only a change in width rezooms: the zoom changes the frame's height, which would call this again
				let width = -1
				const sized = new ResizeObserver(([entry]) => {
					if (entry === undefined || entry.contentRect.width === width) return
					width = entry.contentRect.width
					// as the styles above: under 560px the frame shows the screen's start, 520px of it
					node.style.zoom = String(width / (width < 560 ? cropWidth : args.width))
				})
				sized.observe(frame)
				return () => sized.disconnect()
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

const screenSize = { desktop: shotStyles.screenDesktop, laptop: shotStyles.screenLaptop, tablet: shotStyles.screenTablet }
const clipSize = { desktop: shotStyles.clipDesktop, laptop: shotStyles.clipLaptop, tablet: shotStyles.clipTablet }

export interface ProductShotOptions<M, C extends View.Input<M>> {
	/** What the picture shows, read in place of the screen: "The issue list, with a filter applied". */
	readonly label: string
	/**
	 * The width the screen is laid out at before it's scaled to fit, and the most of its height that
	 * shows: `desktop` 1280 by 800 (by default), `laptop` 1024 by 720, `tablet` 820 by 680. Its
	 * layout is the one people see at that size.
	 */
	readonly size?: ShotSize
	/** No shadow, for a shot inside a card. */
	readonly bare?: boolean
	/** The screen: a live component, or an image with its width and height. */
	readonly children: C
	readonly style?: Style
}

/**
 * A screen of the product at the size it was designed for, scaled down to the frame's width, so a
 * hero or a feature shows the real thing at any width. The screen can't be focused or clicked, and
 * is read as one picture by its label.
 */
export const ProductShot = <M, C extends View.Input<M>>(h: Html.H<M>, options: ProductShotOptions<M, C>) => {
	const size = options.size ?? "desktop"
	return h.div.attrs({ role: "img", "aria-label": options.label, ...sx(shotStyles.frame, options.bare && shotStyles.bare, options.style) }).children(
		h.div.attrs(sx(shotStyles.clip, clipSize[size])).children(
			h.div.attrs({ inert: "", "aria-hidden": "true", ...sx(shotStyles.screen, screenSize[size]) }).onMount(FitScreen({ width: designWidth[size] })).children(options.children),
		),
	)
}

export interface SectionOptions<M, C extends View.Input<M>> {
	/** The id of the heading that names the section. */
	readonly labelledBy?: string
	/** The section's name, when it has no heading of its own. */
	readonly label?: string
	/** The page's background in place of the panel's, to set one section apart from the next. */
	readonly muted?: boolean
	readonly id?: string
	readonly children: C
	/** StyleX styles for the section. */
	readonly style?: Style
	/** StyleX styles for the column inside it. */
	readonly innerStyle?: Style
}

/** A page section: a container with the page's gutters and the space above and below. */
export const Section = <M, C extends View.Input<M>>(h: Html.H<M>, options: SectionOptions<M, C>) =>
	h.section
		.attrs({
			id: options.id,
			"aria-labelledby": options.labelledBy,
			"aria-label": options.labelledBy === undefined ? options.label : undefined,
			...sx(sectionStyles.root, options.muted && sectionStyles.muted, options.style),
		})
		.children(h.div.attrs(sx(sectionStyles.inner, options.innerStyle)).children(options.children))

export interface SectionHeaderOptions<M> {
	/** The heading's id, which the section points at. */
	readonly id: string
	/** A short line above the headline that says what part of the product this is: "Automations". */
	readonly eyebrow?: string
	readonly title: string
	readonly lede?: string
	/** Centered, or at the start; at the start by default. */
	readonly align?: "start" | "center"
	/** 1 for the page's headline (a hero), 2 by default. */
	readonly headingLevel?: 1 | 2
	/** @deprecated Use `headingLevel`. */
	readonly level?: 1 | 2
	/** Links under the lede. */
	readonly actions?: View.Content<M> | null
	readonly style?: Style
}

export const SectionHeader = <M>(h: Html.H<M>, options: SectionHeaderOptions<M>) => {
	const center = options.align === "center"
	const level = options.headingLevel ?? options.level ?? 2
	const heading = level === 1 ? h.h1 : h.h2
	return h.header.attrs(sx(sectionStyles.header, center && sectionStyles.headerCenter, options.style)).children(
		options.eyebrow !== undefined && h.p.attrs(sx(sectionStyles.eyebrow)).children(options.eyebrow),
		heading.attrs({ id: options.id, ...sx(level === 1 ? sectionStyles.display : sectionStyles.title) }).children(options.title),
		options.lede !== undefined && h.p.attrs(sx(sectionStyles.lede)).children(options.lede),
		options.actions,
	)
}

/** A link drawn as a large button: the section's call to action. */
export const ActionLink = <M>(h: Html.H<M>, action: Action, options: { readonly primary?: boolean; readonly style?: Style } = {}) =>
	h.a
		.attrs({
			href: action.href,
			...sx(...buttonStyle({ size: "lg", tone: options.primary === true ? "primary" : "neutral" }), sectionStyles.action, options.style),
		})
		.children(action.label)

/** One or two links as buttons, the main one first. */
export const Actions = <M>(h: Html.H<M>, options: { readonly primary?: Action | undefined; readonly secondary?: Action | undefined; readonly center?: boolean; readonly style?: Style }) =>
	options.primary === undefined && options.secondary === undefined
		? null
		: h.div.attrs(sx(sectionStyles.actions, options.center && sectionStyles.actionsCenter, options.style)).children(
				options.primary !== undefined && ActionLink(h, options.primary, { primary: true }),
				options.secondary !== undefined && ActionLink(h, options.secondary),
			)

/** "Read the changelog →": a link in a sentence's place. */
export const ArrowLink = <M>(h: Html.H<M>, action: Action, style?: Style) =>
	h.a.attrs({ href: action.href, ...sx(sectionStyles.textLink, sectionStyles.focus, style) }).children(
		action.label,
		h.span.attrs(sx(sectionStyles.arrow)).children(h.span.attrs(sx(sectionStyles.arrowFlip)).children(PathIcon(h, arrowRightIcon, 16))),
	)

/** The product's mark and name, linking home. */
export const BrandLink = <M>(h: Html.H<M>, brand: Brand, style?: Style) =>
	h.a.attrs({ href: brand.href ?? "/", ...sx(sectionStyles.brand, sectionStyles.focus, style) }).children(
		h.span.attrs({ "aria-hidden": "true", ...sx(sectionStyles.mark) }).children(brandLetter(brand)),
		brand.name,
	)
