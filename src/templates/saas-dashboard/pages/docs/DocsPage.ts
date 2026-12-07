import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Kbd } from "../../../../Kbd.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame } from "../../../../AppFrame.ts"

// `/docs`: short help for the team, each article folded until it's opened. Replace them with links
// to your own help center.

export const articles: ReadonlyArray<{ readonly id: string; readonly title: string; readonly body: ReadonlyArray<string> }> = [
	{ id: "health", title: "How health is scored", body: [
		"Health runs from 0 to 100. Half of it is usage: how many seats signed in this month. A quarter is support: open tickets pull it down. The last quarter is payments: a failed charge costs 20 points until it goes through.",
		"Below 50, an account counts as at risk and shows on the Overview.",
	] },
	{ id: "mrr", title: "What counts as monthly recurring revenue", body: [
		"MRR is what every paying account is charged a month, after discounts. Yearly plans count a twelfth of their price. Trials count nothing until their first charge.",
		"New revenue is new accounts and added seats; lost revenue is cancelled accounts and removed seats.",
	] },
	{ id: "failed", title: "When a payment fails", body: [
		"A declined card is retried after 3, 5 and 7 days. Retry from the Overview to charge it now. An expired card can’t be retried: ask the account to update it.",
		"After the last retry the account moves to past due, and its owner is notified.",
	] },
	{ id: "tabs", title: "Working with tabs and panels", body: [
		"Every screen and account opens in a tab over the page. Drag a tab to reorder it, or use Alt+Shift+Left and Right; Delete closes the focused one.",
		"The side panel shows the account you picked last. ⌘. shows or hides it, ⌘B the sidebar, and F6 moves between the regions of the window.",
	] },
	{ id: "notes", title: "Writing notes about an account", body: [
		"Notes are for the team: what the customer said, what you promised, who to talk to. Everyone who can see the account can read them.",
		"⌘Enter saves a note from the field.",
	] },
]

const styles = stylex.create({
	body: { display: "grid", gap: space.md, alignContent: "start", width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, "@container (max-width: 640px)": space.lg } },
	intro: { display: "grid", gap: space.xs, marginBlockEnd: space.md },
	article: { borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	summary: { display: "flex", alignItems: "center", minHeight: 48, paddingInline: space.xl, fontWeight: weight.semibold, cursor: "pointer", borderRadius: corner.card,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	text: { display: "grid", gap: space.md, paddingInline: space.xl, paddingBlockEnd: space.xl, color: color.muted, fontSize: font.sm, lineHeight: 1.6 },
	para: { margin: 0 },
	keys: { display: "flex", flexWrap: "wrap", gap: space.md, alignItems: "center", color: color.muted, fontSize: font.sm },
})

export const DocsPage = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(frame.page)).children(
		h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.div.attrs(sx(styles.intro)).children(
				h.h1.attrs(sx(frame.title)).children("Help"),
				h.p.attrs(sx(styles.keys)).children("Press", Kbd(h, "mod+/", { size: "sm" }), "anywhere for every keyboard shortcut."),
			),
			...articles.map((a, i) => h.details.key(a.id).attrs({ id: a.id, open: i === 0 ? "" : undefined, ...sx(styles.article) }).children(
				h.summary.attrs(sx(styles.summary)).children(a.title),
				h.div.attrs(sx(styles.text)).children(a.body.map((p, j) => h.p.key(String(j)).attrs(sx(styles.para)).children(p))),
			)),
		)),
	)
