import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../Sx.ts"
import { color } from "../../tokens.stylex.ts"
import { FeatureGrid, FeatureTabs } from "./Features.ts"
import { FooterLarge } from "./Footer.ts"
import { Hero, type HeroOptions } from "./Hero.ts"
import { SiteNav, type SiteNavProps } from "./Nav.ts"
import { Stats, Testimonials } from "./Proof.ts"
import { CtaBanner, Faq } from "./Sections.ts"

// A whole landing page from the sections, in the order a visitor's questions come: what is it (the
// hero), what does it look like (a tour of the real screens), what does it do (the features), does
// it work for people like me (numbers and customers' words), what does it cost (pricing), what
// about… (questions), and what now (the last call to action). Leave out what you don't need.
//
// The header stays at the top as the page scrolls, and its links jump to the sections by their ids:
// #tour, #features, #customers, #pricing and #faq.

const styles = stylex.create({
	page: { backgroundColor: color.panel, color: color.fg, minInlineSize: 0 },
	anchor: { scrollMarginBlockStart: 72 },
})

export interface LandingPageOptions<M, R = never> {
	readonly nav: SiteNavProps
	readonly hero: HeroOptions<M>
	readonly tour?: Parameters<typeof FeatureTabs<M>>[1]
	readonly features?: Parameters<typeof FeatureGrid<M>>[1]
	readonly stats?: Parameters<typeof Stats<M>>[1]
	readonly testimonials?: Parameters<typeof Testimonials<M>>[1]
	/** the Pricing block, with `headingLevel: 2`; a component that needs services (a router to open checkout) fits */
	readonly pricing?: View.Content<M, R>
	readonly faq?: Parameters<typeof Faq<M>>[1]
	readonly cta?: Parameters<typeof CtaBanner<M>>[1]
	readonly footer: Parameters<typeof FooterLarge<M>>[1]
}

const at = <M, R>(h: Html.H<M>, id: string, content: View.Content<M, R>) => h.div.key(id).attrs({ id, ...sx(styles.anchor) }).children(content)

export const LandingPage = <M, R = never>(h: Html.H<M>, options: LandingPageOptions<M, R>) =>
	h.div.attrs(sx(styles.page)).children(
		SiteNav(h, { key: "site-nav", props: { sticky: true, ...options.nav } }),
		h.main.children(
			Hero(h, options.hero),
			options.tour !== undefined && at(h, "tour", FeatureTabs(h, { muted: true, ...options.tour })),
			options.features !== undefined && at(h, "features", FeatureGrid(h, options.features)),
			options.stats !== undefined && at(h, "numbers", Stats(h, { muted: true, ...options.stats })),
			options.testimonials !== undefined && at(h, "customers", Testimonials(h, options.testimonials)),
			options.pricing !== undefined && at(h, "pricing", options.pricing),
			options.faq !== undefined && at(h, "faq", Faq(h, options.faq)),
			options.cta !== undefined && CtaBanner(h, options.cta),
		),
		FooterLarge(h, options.footer),
	)
