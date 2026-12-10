import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type CountBadgeOptions, CountBadge } from "../../../../src/CountBadge.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, space, stroke } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle } from "../_shared/worst-data.ts"

// a narrow sidebar: counts of 1, 99, 100 and 10,000, a raised limit, a zero kept on purpose, a
// plural that isn't an s, a German compound with German digits, Chinese, Arabic and a dot alone
const styles = stylex.create({
	nav: { inlineSize: "min(100%, 220px)" },
	list: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	link: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: density.control,
		paddingInline: space.sm,
		borderRadius: corner.control,
		color: color.fg,
		fontSize: font.sm,
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	name: { flexGrow: 1, minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
})

const items: ReadonlyArray<{ readonly id: string; readonly name: string; readonly badge: CountBadgeOptions }> = [
	{ id: "long", name: longTitle, badge: { count: 1, noun: "reply", nouns: "replies" } },
	{ id: "99", name: "Mentions", badge: { count: 99, noun: "mention" } },
	{ id: "100", name: "Failed runs", badge: { count: 100, noun: "failed run", tone: "danger" } },
	{ id: "huge", name: "All issues", badge: { count: 10_000, noun: "open issue", max: 9_999, tone: "quiet" } },
	{ id: "german", name: germanLabel, badge: { count: 1_284, noun: "Nachricht", nouns: "Nachrichten", max: 9_999, locale: "de-DE" } },
	{ id: "zero", name: "Drafts", badge: { count: 0, noun: "draft", tone: "quiet", showZero: true } },
	{ id: "cjk", name: "收件箱", badge: { count: 7, noun: "unread message" } },
	{ id: "rtl", name: "الإشارات", badge: { count: 3, noun: "mention" } },
	{ id: "dot", name: "🔔 Activity", badge: { dot: true, label: "New activity" } },
]

export const CountBadgeWorstCase = <M>(h: Html.H<M>) =>
	h.nav.attrs({ "aria-label": "Views", ...sx(styles.nav) }).children(
		h.ul.attrs(sx(styles.list)).children(
			items.map((item) =>
				h.li.key(item.id).children(
					h.a.attrs({ href: `#${item.id}`, ...sx(styles.link) }).children(
						h.span.attrs(sx(styles.name)).children(item.name),
						CountBadge(h, item.badge),
					),
				)),
		),
	)

export const example = { title: "Worst case" }
