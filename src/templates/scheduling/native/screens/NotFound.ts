import { Link } from "@effect/ui-native/kit/Link"
import type * as Native from "@effect/ui-native/Native"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { SchedulingRoute } from "../../routes.ts"

// An address the app doesn't have: it says so, with the way back to your calendar.

const styles = themed((t) => ({
	root: { flex: 1, alignItems: "center", justifyContent: "center", gap: t.space.sm, paddingHorizontal: t.space.xxl, backgroundColor: t.color.app },
	title: { ...t.type.section, fontSize: t.font.lg, color: t.color.fg, textAlign: "center" },
	hint: { ...t.type.body, color: t.color.muted, textAlign: "center" },
	link: { marginTop: t.space.md, minHeight: t.density.listRow, justifyContent: "center", paddingHorizontal: t.space.xl, borderRadius: t.corner.control, backgroundColor: t.color.accent },
	linkText: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.accentFg },
} as const))

export const NotFound = <M>(h: Native.H<M>) => {
	const s = styles(themeOf(h))
	return h.view.style(s.root).prop("testID", "not-found").children(
		h.text.style(s.title).prop("role", "heading").children("This page isn't here"),
		h.text.style(s.hint).children("The link may be old, or the page was moved."),
		Link(h, { href: SchedulingRoute.print(SchedulingRoute.Calendar()) }).style(s.link).children(h.text.style(s.linkText).children("Go to your calendar")),
	)
}
