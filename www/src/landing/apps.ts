import { starters, type TemplateManifest } from "../../../scripts/starters.ts"
import { templateThemes } from "../../../tokens/source.ts"
import { componentHref, componentOf } from "../components.ts"
import { PreviewTheme, previewThemes } from "../Themes.ts"
import { flagshipList } from "./flagships.ts"
import type { AppIconName } from "./icons.ts"

// The apps the landing page shows: the flagships (flagships.ts) in the hero's tabs, then every other
// template in the grid.

const icons: Readonly<Record<string, AppIconName>> = {
	analytics: "chart",
	email: "mail",
	scheduling: "calendar",
	helpdesk: "help",
	storefront: "bag",
	tables: "grid",
	"team-assistant": "assistant",
}

export interface LandingApp {
	readonly slug: string
	readonly name: string
	readonly icon: AppIconName
	/** one line about the app, short enough for the stage's title bar */
	readonly tagline: string
	readonly template: TemplateManifest
}

const appOf = (slug: string, name: string, icon: AppIconName, tagline?: string): LandingApp => {
	const template = starters[slug]
	if (template === undefined) throw new Error(`The landing page names a template that doesn't exist: ${slug}.`)
	return { slug, name, icon, tagline: tagline ?? template.description, template }
}

export const flagships: ReadonlyArray<LandingApp> = flagshipList.map(([slug, name, icon, tagline]) => appOf(slug, name, icon, tagline))

/** What the home page calls a template: a flagship's short name, or the template's own title. */
export const appName = (slug: string): string =>
	flagshipList.find(([flagship]) => flagship === slug)?.[1] ?? starters[slug]?.title ?? slug

/**
 * Stills the page loads once it has loaded, from `stillHref`: the "More templates" cards, well below
 * the first screen. Their frames hold their size, so nothing moves when they arrive.
 */
export const deferredStill = (slug: string) => moreApps.some((app) => app.slug === slug)

/** Where a deferred still is served. */
export const stillPath = (slug: string) => `/stills/${slug}`
export const stillHref = (slug: string) => `${stillPath(slug)}.html`

/** The apps whose cards show a still. */
export const stillSlugs = (): ReadonlyArray<string> => moreApps.map(({ slug }) => slug)

/** Every other template, in the catalog's order. */
export const moreApps: ReadonlyArray<LandingApp> = Object.values(starters)
	.filter(({ slug }) => !flagships.some((app) => app.slug === slug))
	.map(({ slug, title }) => appOf(slug, title, icons[slug] ?? "grid"))

export const previewHref = (slug: string) => `/blocks/${slug}/preview`

/** The props the template's preview starts it with. */
export const previewProps = (template: TemplateManifest): Readonly<Record<string, unknown>> => template.preview?.props ?? {}

/**
 * The theme an app is shown in: its manifest's `theme` when it names one the site knows, otherwise the
 * design language the template starts in, otherwise the default, which follows the page's appearance.
 */
export const themeOf = (template: TemplateManifest): PreviewTheme => {
	const named = (template as { readonly theme?: unknown }).theme
	return typeof named === "string" && Object.hasOwn(previewThemes, named) ? named as PreviewTheme : templateThemes[template.slug] ?? "default"
}
export const themeStyles = (template: TemplateManifest) => previewThemes[themeOf(template)]

// Each template's catalog pieces, read from its imports at build time (www/templates.plugin.ts).
const piecesByFile = import.meta.glob<ReadonlyArray<string>>("../../../src/templates/*/template.ts", { query: "?pieces", import: "default", eager: true })

export interface Piece { readonly slug: string; readonly title: string; readonly href: string }

/** The registry pieces a template is built from, by their names, each with its docs page. */
export const piecesOf = (template: TemplateManifest): ReadonlyArray<Piece> =>
	(piecesByFile[`../../../src/templates/${template.dir}/template.ts`] ?? []).flatMap((slug) => {
		const item = componentOf(slug)
		return item === undefined ? [] : [{ slug, title: item.title, href: componentHref(slug) }]
	})
