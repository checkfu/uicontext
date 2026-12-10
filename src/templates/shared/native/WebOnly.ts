import { Link } from "@effect/ui-native/kit/Link"
import type * as Native from "@effect/ui-native/Native"
import { themed, themeOf } from "../../../native/Theme.ts"

// A screen a phone leaves to the browser: it says so and links to the same page on the web, rather
// than showing something else in its place.

/** Where the templates' web pages live. Point it at your own site. */
export const webOrigin = "https://uicontext.com"

/** The web address of `path` in the template at `slug`: its preview on the docs site. */
export const webUrl = (slug: string, path: string) => `${webOrigin}/blocks/${slug}/preview${path === "/" ? "" : path}`

const styles = themed((t) => ({
	root: { flex: 1, alignItems: "center", justifyContent: "center", gap: t.space.sm, paddingHorizontal: t.space.xxl },
	title: { ...t.type.section, fontSize: t.font.lg, color: t.color.fg, textAlign: "center" },
	hint: { ...t.type.body, color: t.color.muted, textAlign: "center" },
	link: { marginTop: t.space.md, minHeight: 44, justifyContent: "center", paddingHorizontal: t.space.xl, borderRadius: t.corner.control, borderCurve: "continuous", backgroundColor: t.color.accent },
	linkText: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.accentFg },
} as const))

/** `title` is on the web only, with a link to `href`; `why` says what keeps it there. */
export const WebOnly = <M>(h: Native.H<M>, { title, href, why }: { readonly title: string; readonly href: string; readonly why?: string }) => {
	const s = styles(themeOf(h))
	return h.view.style(s.root).prop("testID", "web-only").children(
		h.text.style(s.title).prop("role", "heading").children(title),
		h.text.style(s.hint).children(why ?? "This page is on the web only."),
		Link(h, { href }).style(s.link).prop("role", "link").prop("accessibilityLabel", `Open ${title} on the web`).children(
			h.text.style(s.linkText).children("Open on the web"),
		),
	)
}
