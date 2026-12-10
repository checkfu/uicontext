import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CountBadge } from "../../../../src/CountBadge.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	nav: { inlineSize: "min(100%, 16rem)" },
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
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	current: { backgroundColor: color.selected, fontWeight: 500 },
	name: { flexGrow: 1 },
})

const items = [
	{ id: "inbox", name: "Inbox", count: 3, noun: "unread conversation", tone: "accent" as const },
	{ id: "mentions", name: "Mentions", count: 128, noun: "mention", tone: "accent" as const },
	{ id: "assigned", name: "Assigned to me", count: 12, noun: "open ticket", tone: "quiet" as const },
	{ id: "breached", name: "SLA breached", count: 2, noun: "ticket", tone: "danger" as const },
	{ id: "drafts", name: "Drafts", count: 0, noun: "draft", tone: "quiet" as const },
]

// a help desk's sidebar: unread in the accent, a plain tally quiet, breaches in red, nothing at 0
export const HelpdeskNav = <M>(h: Html.H<M>) =>
	h.nav.attrs({ "aria-label": "Views", ...sx(styles.nav) }).children(
		h.ul.attrs(sx(styles.list)).children(
			items.map((item, i) =>
				h.li.key(item.id).children(
					h.a.attrs({ href: `#${item.id}`, ...(i === 0 ? { "aria-current": "page" } : {}), ...sx(styles.link, i === 0 && styles.current) }).children(
						h.span.attrs(sx(styles.name)).children(item.name),
						CountBadge(h, { count: item.count, noun: item.noun, tone: item.tone }),
					),
				)),
		),
	)

export const example = { title: "A sidebar's counts" }
