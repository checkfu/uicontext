import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Mark } from "../../Glyph.ts"
import { type Style, sx } from "../../Sx.ts"
import { color, corner, elevation, font, leading, motion, space, stroke, density, tracking, weight, family } from "../../tokens.stylex.ts"
import { PathIcon, alertIcon, checkIcon, infoIcon, type IconPaths } from "./Icons.ts"
import { type Brand, brandLetter } from "../Brand.ts"

// The frame every sign-in screen shares: the product's mark above a card, and the legal line under
// it. With an `aside` it splits: the form on one side, a customer's words or a product picture on
// the other, which folds away on narrow screens so the form always comes first.

export { Brand } from "../Brand.ts"

/** A customer's words beside a split screen. */
export const Testimonial = /* @__PURE__ */ Schema.Struct({
	quote: Schema.String,
	name: Schema.String,
	/** their role and company: "Head of Operations, Northwind Freight" */
	role: Schema.String,
})
export type Testimonial = typeof Testimonial.Type

/** The legal line under the card, with its two links. */
export const LegalLinks = /* @__PURE__ */ Schema.Struct({ terms: Schema.String, privacy: Schema.String })
export type LegalLinks = typeof LegalLinks.Type

export const authStyles = stylex.create({
	screen: {
		containerType: "inline-size",
		boxSizing: "border-box",
		display: "flex",
		flexDirection: "column",
		minHeight: "100%",
		inlineSize: "100%",
		color: color.fg,
		fontFamily: family.sans,
	},
	// a container can't query itself, so the grid is the screen's child
	layout: { display: "grid", flexGrow: 1, minHeight: "100%" },
	split: {
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 880px)": "minmax(0, 1fr) minmax(0, 1fr)" },
	},
	column: {
		boxSizing: "border-box",
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xxl,
		minWidth: 0,
		paddingInline: space.xl,
		paddingBlock: { default: 40, "@container (min-width: 560px)": 64 },
	},
	brand: {
		display: "inline-flex",
		alignItems: "center",
		minHeight: 40,
		gap: space.md,
		color: color.fg,
		fontSize: font.lg,
		fontWeight: weight.semibold,
		letterSpacing: tracking.title,
		textDecoration: "none",
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	card: {
		boxSizing: "border-box",
		display: "flex",
		flexDirection: "column",
		gap: space.xl,
		inlineSize: "100%",
		maxInlineSize: 400,
		padding: { default: space.xl, "@container (min-width: 440px)": 32 },
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
	},
	// on a phone the card's frame would only take width: the form sits on the page
	cardBare: {
		borderColor: { default: "transparent", "@container (min-width: 440px)": color.line },
		backgroundColor: { default: "transparent", "@container (min-width: 440px)": color.panel },
		boxShadow: { default: "none", "@container (min-width: 440px)": elevation.card },
		paddingInline: { default: 0, "@container (min-width: 440px)": 32 },
	},
	wide: { maxInlineSize: 480 },
	head: { display: "flex", flexDirection: "column", gap: space.sm, textAlign: "center", alignItems: "center" },
	headStart: { textAlign: "start", alignItems: "flex-start" },
	badge: {
		display: "grid",
		placeItems: "center",
		width: 44,
		height: 44,
		marginBottom: space.xs,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
		color: color.fg,
	},
	title: { margin: 0, fontSize: font.xl, lineHeight: leading.title, fontWeight: weight.semibold, letterSpacing: tracking.display, textWrap: "balance" },
	lede: { margin: 0, maxWidth: "40ch", fontSize: font.base, lineHeight: leading.body, color: color.muted, textWrap: "pretty", overflowWrap: "anywhere" },
	strong: { color: color.fg, fontWeight: weight.medium },
	form: { display: "flex", flexDirection: "column", gap: space.xl, margin: 0 },
	stack: { display: "flex", flexDirection: "column", gap: space.md },
	labelRow: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
	or: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		fontSize: font.sm,
		color: color.muted,
		"::before": { content: '""', flexGrow: 1, height: 1, backgroundColor: color.line },
		"::after": { content: '""', flexGrow: 1, height: 1, backgroundColor: color.line },
	},
	full: { inlineSize: "100%" },
	foot: { margin: 0, textAlign: "center", fontSize: font.sm, color: color.muted },
	legal: { margin: 0, maxWidth: 320, textAlign: "center", fontSize: font.xs, lineHeight: leading.prose, color: color.muted, textWrap: "balance" },
	link: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: "inherit",
		fontWeight: weight.medium,
		textDecoration: "underline",
		textDecorationColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		textUnderlineOffset: 3,
		cursor: "pointer",
		borderRadius: `calc(${corner.tag} - 4px)`,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transitionProperty: "text-decoration-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	quietLink: { color: color.muted, fontWeight: weight.regular },
	// a link or text button on its own line: a finger gets a 40px target
	tap: { display: { default: null, "@media (pointer: coarse)": "inline-flex" }, alignItems: "center", minHeight: { default: null, "@media (pointer: coarse)": density.control } },
	alert: {
		display: "flex",
		gap: space.md,
		alignItems: "flex-start",
		margin: 0,
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderRadius: `calc(${corner.card} - 4px)`,
		fontSize: font.sm,
		lineHeight: leading.body,
		overflowWrap: "anywhere",
	},
	alertDanger: { color: color.danger, backgroundColor: `color-mix(in srgb, ${color.danger} 8%, ${color.panel})` },
	alertInfo: { color: color.fg, backgroundColor: color.raised },
	alertSuccess: { color: color.success, backgroundColor: `color-mix(in srgb, ${color.success} 9%, ${color.panel})` },
	alertIcon: { marginTop: 1 },
	aside: {
		display: { default: "none", "@container (min-width: 880px)": "flex" },
		flexDirection: "column",
		justifyContent: "space-between",
		gap: space.xxl,
		minWidth: 0,
		padding: 48,
		margin: space.md,
		borderRadius: `calc(${corner.card} + 4px)`,
		// dark in both themes, with a faint grid and a glow, so the words sit on something: a stage, as media sits on
		backgroundColor: color.mediaStage,
		backgroundImage: "radial-gradient(60% 50% at 85% 10%, rgb(255 255 255 / 0.10), transparent 70%), linear-gradient(rgb(255 255 255 / 0.04) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.04) 1px, transparent 1px)",
		backgroundSize: "auto, 32px 32px, 32px 32px",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: "rgb(255 255 255 / 0.08)",
		color: color.onMedia,
		overflow: "hidden",
		position: "relative",
	},
	asideTile: {
		display: "grid",
		placeItems: "center",
		width: 28,
		height: 28,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.onMedia,
		color: color.mediaStage,
		fontSize: font.base,
		fontWeight: weight.bold,
	},
	asideMark: { display: "inline-flex", alignItems: "center", gap: space.md, fontSize: font.lg, fontWeight: weight.semibold },
	asidePicture: { flexGrow: 1, display: "grid", alignContent: "center" },
	quote: { margin: 0, display: "flex", flexDirection: "column", gap: space.xl },
	quoteText: { margin: 0, fontSize: 22, lineHeight: leading.body, fontWeight: weight.medium, letterSpacing: tracking.title, textWrap: "pretty", maxWidth: "34ch" },
	quoteWho: { display: "flex", flexDirection: "column", gap: space.xxs, fontSize: font.sm, fontStyle: "normal" },
	quoteName: { fontWeight: weight.semibold },
	quoteRole: { opacity: 0.7 },
})

/** The product's mark and name, linked when it has an `href`. */
export const BrandMark = <M>(h: Html.H<M>, brand: Brand) => {
	const content = [Mark(h, brandLetter(brand), 28), h.span.children(brand.name)] as const
	return brand.href === undefined
		? h.div.attrs(sx(authStyles.brand)).children(...content)
		: h.a.attrs({ href: brand.href, ...sx(authStyles.brand) }).children(...content)
}

/** The legal line: "By continuing, you agree to the Terms and Privacy Policy." */
export const LegalLine = <M>(h: Html.H<M>, legal: LegalLinks) =>
	h.p.attrs(sx(authStyles.legal)).children(
		"By continuing, you agree to the ",
		h.a.attrs({ href: legal.terms, ...sx(authStyles.link, authStyles.quietLink) }).children("Terms"),
		" and ",
		h.a.attrs({ href: legal.privacy, ...sx(authStyles.link, authStyles.quietLink) }).children("Privacy Policy"),
		".",
	)

/** The quote panel of a split screen. */
const TestimonialPanel = <M>(h: Html.H<M>, brand: Brand, testimonial: Testimonial) =>
	h.aside.attrs({ "aria-label": "What customers say", ...sx(authStyles.aside) }).children(
		h.div.attrs(sx(authStyles.asideMark)).children(h.span.attrs({ "aria-hidden": "true", ...sx(authStyles.asideTile) }).children(brandLetter(brand)), brand.name),
		h.figure.attrs(sx(authStyles.quote)).children(
			h.blockquote.attrs(sx(authStyles.quoteText)).children(`“${testimonial.quote}”`),
			h.figcaption.attrs(sx(authStyles.quoteWho)).children(
				h.span.attrs(sx(authStyles.quoteName)).children(testimonial.name),
				h.span.attrs(sx(authStyles.quoteRole)).children(testimonial.role),
			),
		),
	)

export interface AuthFrameOptions<M, C extends View.Input<M, unknown>> {
	readonly brand: Brand
	/** the legal line under the card */
	readonly legal?: LegalLinks | undefined
	/** splits the screen: a customer's words beside the form */
	readonly testimonial?: Testimonial | undefined
	/** a wider card, for codes and lists */
	readonly wide?: boolean
	/** what sits under the card, before the legal line: "No account? Sign up" */
	readonly footer?: View.Input<M, never>
	/** the card's content */
	readonly children: C
	readonly style?: Style
}

/** A sign-in screen: the mark, the card and the legal line, centered; split when there's a testimonial. */
export const AuthFrame = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, options: AuthFrameOptions<M, C>) => {
	const split = options.testimonial !== undefined
	return h.main.attrs(sx(authStyles.screen, options.style)).children(
		h.div.attrs(sx(authStyles.layout, split && authStyles.split)).children(
			h.div.attrs(sx(authStyles.column)).children(
				BrandMark(h, options.brand),
				h.div.attrs(sx(authStyles.card, authStyles.cardBare, options.wide && authStyles.wide)).children(options.children),
				options.footer,
				options.legal !== undefined && LegalLine(h, options.legal),
			),
			options.testimonial !== undefined && TestimonialPanel(h, options.brand, options.testimonial),
		),
	)
}

/** The card's title and a sentence under it, with an optional icon tile above. */
export const AuthHeader = <M>(
	h: Html.H<M>,
	options: {
		readonly title: string
		readonly lede?: View.Input<M, never>
		readonly icon?: IconPaths
		readonly id?: string
		readonly align?: "center" | "start"
	},
) =>
	h.header.attrs(sx(authStyles.head, options.align === "start" && authStyles.headStart)).children(
		options.icon !== undefined && h.span.attrs(sx(authStyles.badge)).children(PathIcon(h, options.icon, 22)),
		h.h1.attrs({ id: options.id, ...sx(authStyles.title) }).children(options.title),
		options.lede !== undefined && h.p.attrs(sx(authStyles.lede)).children(options.lede),
	)

/** A rule with a word in it, between two ways to do one thing. */
export const OrDivider = <M>(h: Html.H<M>, text = "or") => h.div.attrs({ role: "separator", ...sx(authStyles.or) }).children(text)

/** A message above a form: what went wrong (an alert) or what just happened (a status). */
export const FormAlert = <M>(
	h: Html.H<M>,
	options: { readonly tone: "danger" | "info" | "success"; readonly text: string; readonly id?: string },
) =>
	h.p
		.attrs({
			id: options.id,
			role: options.tone === "danger" ? "alert" : "status",
			...sx(
				authStyles.alert,
				options.tone === "danger" ? authStyles.alertDanger : options.tone === "success" ? authStyles.alertSuccess : authStyles.alertInfo,
			),
		})
		.children(
			h.span.attrs(sx(authStyles.alertIcon)).children(PathIcon(h, options.tone === "danger" ? alertIcon : options.tone === "success" ? checkIcon : infoIcon, 16)),
			h.span.children(options.text),
		)

/** A button that reads as a link: "Forgot password?", "Use a recovery code". */
export const TextButton = <M>(h: Html.H<M>, quiet = false) =>
	h.button.attrs({ type: "button", ...sx(authStyles.link, quiet && authStyles.quietLink, authStyles.tap) })

/** A link styled as the frame's links; `alone` when it isn't inside a sentence, for a bigger touch target. */
export const TextLink = <M>(h: Html.H<M>, href: string, quiet = false, alone = false, style?: Style) =>
	h.a.attrs({ href, ...sx(authStyles.link, quiet && authStyles.quietLink, alone && authStyles.tap, style) })
