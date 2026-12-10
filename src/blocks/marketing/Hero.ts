import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../Sx.ts"
import { color, font, space, weight } from "../../tokens.stylex.ts"
import { rhythm } from "./marketing.stylex.ts"
import { type Logo, LogoRow } from "./Proof.ts"
import { type Action, Actions, sectionStyles } from "./Section.ts"

// The top of the page: what the product does in one line, who it's for in the next, and what to do
// now. Centered with the product underneath, or split with the product beside the words from 1024px
// (under it on smaller screens). An email form can stand in for the buttons, and a row of customers'
// logos can sit at its foot. The headline is the page's h1.

export interface HeroOptions<M> {
	/** the headline's id */
	readonly id?: string
	/** a line above the headline that places it: "For product teams" */
	readonly eyebrow?: string
	readonly title: string
	readonly lede: string
	readonly primary?: Action
	readonly secondary?: Action
	/** in place of the buttons: an EmailCapture */
	readonly form?: View.Content<M>
	/** a line under the buttons: "Free for up to 3 people. No card needed." */
	readonly note?: string
	/** the product: a ProductShot */
	readonly media?: View.Content<M>
	/** centered (the default), or the words beside the media */
	readonly layout?: "centered" | "split"
	/** customers' logos at the foot */
	readonly logos?: { readonly label: string; readonly logos: ReadonlyArray<Logo> }
}

const styles = stylex.create({
	root: { overflow: "hidden" },
	inner: { paddingBlockStart: `calc(${rhythm.section} * 0.85)` },
	split: {
		display: "grid",
		alignItems: "center",
		gap: { default: 40, "@container (min-width: 1024px)": 56 },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "minmax(0, 5fr) minmax(0, 7fr)" },
	},
	copy: { display: "grid", gap: space.xxl, justifyItems: "start" },
	// beside the product the headline has half the room, so it steps down
	splitTitle: { fontSize: "clamp(2.125rem, 1.5rem + 2.6cqi, 3.5rem)" },
	copyCenter: { justifyItems: "center", textAlign: "center", marginInline: "auto", maxInlineSize: "52rem" },
	words: { display: "grid", gap: { default: space.xl, "@container (min-width: 768px)": 20 }, justifyItems: "inherit" },
	eyebrow: {
		margin: 0,
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		fontSize: font.sm,
		fontWeight: `calc(${weight.medium} + 50)`,
		color: color.muted,
	},
	dot: { inlineSize: 6, blockSize: 6, borderRadius: "50%", backgroundColor: color.brand },
	ledeCenter: { marginInline: "auto" },
	lede: { fontSize: "clamp(1.0625rem, 1rem + 0.35cqi, 1.25rem)" },
	buttons: { display: "grid", gap: space.lg, justifyItems: "inherit", inlineSize: "100%" },
	actionsFull: { inlineSize: "100%" },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
	// the product sits on the page's tint from its middle down, so it reads as set on a stage
	stage: { position: "relative" },
	stageCenter: { marginBlockStart: { default: space.md, "@container (min-width: 768px)": space.xl } },
	// in a split hero the shot runs past the column on wide screens, as if the app goes on
	bleed: { marginInlineEnd: { default: 0, "@container (min-width: 1024px)": -96 } },
	logos: { marginBlockStart: { default: space.md, "@container (min-width: 768px)": space.xxl } },
})

export const Hero = <M>(h: Html.H<M>, options: HeroOptions<M>) => {
	const id = options.id ?? "hero-title"
	const split = options.layout === "split"
	const center = !split
	const copy = h.div.attrs(sx(styles.copy, center && styles.copyCenter)).children(
		h.div.attrs(sx(styles.words)).children(
			options.eyebrow !== undefined && h.p.attrs(sx(styles.eyebrow)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }), options.eyebrow),
			h.h1.attrs({ id, ...sx(sectionStyles.display, split && styles.splitTitle) }).children(options.title),
			h.p.attrs(sx(sectionStyles.lede, styles.lede, center && styles.ledeCenter)).children(options.lede),
		),
		h.div.attrs(sx(styles.buttons)).children(
			options.form ?? Actions(h, { primary: options.primary, secondary: options.secondary, center, style: split ? null : styles.actionsFull }),
			options.note !== undefined && h.p.attrs(sx(styles.note)).children(options.note),
		),
	)
	return h.section.attrs({ "aria-labelledby": id, ...sx(sectionStyles.root, styles.root) }).children(
		h.div.attrs(sx(sectionStyles.inner, styles.inner)).children(
			split
				? h.div.attrs(sx(styles.split)).children(copy, options.media !== undefined && h.div.attrs(sx(styles.stage, styles.bleed)).children(options.media))
				: [copy, options.media !== undefined && h.div.attrs(sx(styles.stage, styles.stageCenter)).children(options.media)],
			options.logos !== undefined && LogoRow(h, { ...options.logos, style: styles.logos }),
		),
	)
}
