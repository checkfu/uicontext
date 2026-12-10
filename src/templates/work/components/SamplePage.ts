import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../Sx.ts"
import { choice, color, corner, density, font, leading, space, stroke, tracking, weight } from "../../../tokens.stylex.ts"
import type { Page } from "../domain/Work.ts"

// The sample sites the agent's browser shows: a shared folder, a vendor's pricing page, a team
// channel, a ledger and a plain note, drawn from data so the preview is real text, not a picture. A
// real backend shows a live frame or a screenshot of the actual page, and this file goes away.

const narrow = "@container (max-width: 520px)"

const styles = stylex.create({
	site: { containerType: "inline-size", display: "flex", flexDirection: "column", minHeight: "100%", backgroundColor: color.panel, color: color.fg, fontSize: font.sm },
	// a site keeps its colour in both themes; its text takes the panel's, which contrasts with either
	bar: { display: "flex", alignItems: "center", gap: space.lg, minHeight: `calc(${density.header} - 8px)`, paddingInline: space.lg, color: color.panel, fontWeight: weight.semibold },
	gray: { backgroundColor: choice.gray },
	red: { backgroundColor: choice.red },
	orange: { backgroundColor: choice.orange },
	yellow: { backgroundColor: choice.yellow },
	green: { backgroundColor: choice.green },
	blue: { backgroundColor: choice.blue },
	indigo: { backgroundColor: choice.indigo },
	purple: { backgroundColor: choice.purple },
	fake: { flexGrow: 1, maxWidth: 240, height: 26, borderRadius: corner.control, backgroundColor: "rgb(255 255 255 / 0.2)" },
	body: { display: "flex", flexDirection: "column", gap: space.lg, padding: space.xl, minWidth: 0 },
	h1: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: tracking.title, lineHeight: leading.title },
	muted: { color: color.muted },
	table: { width: "100%", borderCollapse: "collapse" },
	th: { paddingBlock: space.sm, paddingInline: space.md, textAlign: "start", color: color.faint, fontSize: font.xs, fontWeight: weight.medium, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	td: { paddingBlock: space.md, paddingInline: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, whiteSpace: "nowrap" },
	hideNarrow: { display: { default: "table-cell", [narrow]: "none" } },
	open: { backgroundColor: `color-mix(in srgb, ${choice.blue} 10%, transparent)`, boxShadow: `inset 3px 0 0 ${choice.blue}` },
	hero: { display: "flex", flexDirection: "column", gap: space.sm, paddingBlock: 28, paddingInline: space.xl, color: color.panel },
	heroTitle: { margin: 0, fontSize: 26, fontWeight: weight.semibold, letterSpacing: tracking.display, lineHeight: leading.title },
	plans: { display: "grid", gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [narrow]: "minmax(0, 1fr)" }, gap: space.md, padding: space.xl },
	plan: { position: "relative", display: "flex", flexDirection: "column", gap: space.sm, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	popular: { borderColor: color.fg, borderWidth: 2 },
	// eslint-disable-next-line no-restricted-syntax -- the line is the chip's height, so the text sits centered
	badge: { position: "absolute", top: -10, insetInlineEnd: space.md, paddingInline: space.md, borderRadius: corner.pill, backgroundColor: color.fg, color: color.panel, fontSize: font.xs, fontWeight: weight.semibold, lineHeight: "20px" },
	price: { fontSize: font.xxl, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	features: { margin: 0, paddingInlineStart: space.xl, color: color.muted, lineHeight: leading.prose },
	messages: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	message: { display: "flex", gap: space.md, paddingBlock: space.md, paddingInline: space.xl },
	lit: { backgroundColor: `color-mix(in srgb, ${choice.yellow} 16%, transparent)`, boxShadow: `inset 3px 0 0 ${choice.yellow}` },
	avatar: { display: "grid", placeItems: "center", flexShrink: 0, width: 32, height: 32, borderRadius: corner.control, backgroundColor: color.selected, fontWeight: weight.semibold, fontSize: font.xs },
	who: { display: "flex", gap: space.sm, alignItems: "baseline" },
	text: { margin: 0, lineHeight: leading.body },
	row: { display: "flex", justifyContent: "space-between", gap: space.lg, paddingBlock: space.md, paddingInline: space.md, marginInline: `calc(-1 * ${space.md})`,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, fontVariantNumeric: "tabular-nums" },
	p: { margin: 0, lineHeight: leading.prose, maxWidth: "65ch" },
})

const initials = (name: string) => name.split(/\s+/u).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase()

export const SamplePage = <M>(h: Html.H<M>, page: Page) => {
	switch (page._tag) {
		case "Folder":
			return h.div.attrs(sx(styles.site)).children(
				h.div.attrs(sx(styles.bar, styles.blue)).children("Files", h.span.attrs({ "aria-hidden": "true", ...sx(styles.fake) })),
				h.div.attrs(sx(styles.body)).children(
					h.h1.attrs(sx(styles.h1)).children(page.path),
					h.table.attrs(sx(styles.table)).children(
						h.thead.children(h.tr.children(h.th.attrs(sx(styles.th)).children("Name"), h.th.attrs(sx(styles.th, styles.hideNarrow)).children("Modified"), h.th.attrs(sx(styles.th, styles.hideNarrow)).children("By"))),
						h.tbody.children(page.files.map((f) => h.tr.key(f.name).attrs(sx(f.open && styles.open)).children(
							h.td.attrs(sx(styles.td)).children(f.name),
							h.td.attrs(sx(styles.td, styles.muted, styles.hideNarrow)).children(f.modified),
							h.td.attrs(sx(styles.td, styles.muted, styles.hideNarrow)).children(f.by),
						))),
					),
				),
			)
		case "Pricing":
			return h.div.attrs(sx(styles.site)).children(
				h.div.attrs(sx(styles.hero, styles[page.tone])).children(
					h.span.children(page.vendor),
					h.p.attrs(sx(styles.heroTitle)).children(page.tagline),
					h.span.children("Simple pricing, billed monthly or yearly."),
				),
				h.div.attrs(sx(styles.plans)).children(page.plans.map((plan) => h.div.key(plan.name).attrs(sx(styles.plan, plan.popular && styles.popular)).children(
					plan.popular && h.span.attrs(sx(styles.badge)).children("Popular"),
					h.strong.children(plan.name),
					h.span.children(h.span.attrs(sx(styles.price)).children(plan.price), h.span.attrs(sx(styles.muted)).children(plan.unit)),
					h.ul.attrs(sx(styles.features)).children(plan.features.map((f) => h.li.key(f).children(f))),
				))),
			)
		case "Channel":
			return h.div.attrs(sx(styles.site)).children(
				h.div.attrs(sx(styles.bar, styles.purple)).children(`# ${page.channel}`),
				h.ul.attrs(sx(styles.messages)).children(page.messages.map((m) => h.li.key(m.id).attrs(sx(styles.message, m.lit && styles.lit)).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.avatar) }).children(initials(m.who)),
					h.div.children(
						h.div.attrs(sx(styles.who)).children(h.strong.children(m.who), h.span.attrs(sx(styles.muted)).children(m.at)),
						h.p.attrs(sx(styles.text)).children(m.text),
					),
				))),
			)
		case "Ledger":
			return h.div.attrs(sx(styles.site)).children(
				h.div.attrs(sx(styles.bar, styles.orange)).children("Accounting", h.span.attrs({ "aria-hidden": "true", ...sx(styles.fake) })),
				h.div.attrs(sx(styles.body)).children(
					h.h1.attrs(sx(styles.h1)).children(page.title),
					h.div.children(page.rows.map((row) => h.div.key(row.id).attrs(sx(styles.row, row.lit && styles.lit)).children(
						h.span.children(h.span.attrs(sx(styles.muted)).children(`${row.date}  `), row.text),
						h.span.children(row.amount),
					))),
				),
			)
		case "Note":
			return h.div.attrs(sx(styles.site)).children(
				h.div.attrs(sx(styles.bar, styles.gray)).children(page.title),
				h.div.attrs(sx(styles.body)).children(page.lines.map((line, i) => h.p.key(`l${i}`).attrs(sx(styles.p)).children(line))),
			)
	}
}
