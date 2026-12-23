// Pages a phone leaves to the browser open on the web.

/** Where the templates' web pages live. Point it at your own site. */
export const webOrigin = "https://uicontext.com"

/** The web address of `path` in the template at `slug`: its preview on the docs site. */
export const webUrl = (slug: string, path: string) => `${webOrigin}/blocks/${slug}/preview${path === "/" ? "" : path}`
