import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Badge } from "../../../../src/Badge.ts"
import { HoverCard, hoverCardClosed, HoverCardState } from "../../../../src/HoverCard.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, leading, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	list: { margin: 0, paddingInlineStart: space.xl, display: "grid", gap: space.sm, maxInlineSize: "34rem", fontSize: font.base, lineHeight: leading.body },
	card: { display: "grid", gap: space.sm },
	top: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	title: { fontWeight: 600, overflowWrap: "anywhere" },
	meta: { fontSize: font.sm, color: color.muted },
})

const issues = {
	"ENG-142": { title: "Checkout fails when the coupon field has a trailing space", status: "In review", tone: "info", meta: "Ada Lovelace · Payments · 3 comments" },
	"ENG-139": { title: "Export invoices as CSV", status: "Done", tone: "success", meta: "Ben Okafor · Billing · shipped in 4.12" },
	"ENG-128": { title: "Tax rates for Québec are a cent off on orders over $10,000", status: "Blocked", tone: "danger", meta: "Mira Patel · Billing · waiting on finance" },
} as const

const Message = UiSchema.TaggedEnum({ ChangedPreview: { preview: HoverCardState } })

// release notes that name issues: the card shows each one's title and status without leaving the page
export const ReleaseNotes = Html.component({
	name: "ReleaseNotes",
	model: Schema.Struct({ preview: HoverCardState }),
	message: Message,
}).make({
	init: () => ({ preview: hoverCardClosed }),
	update: { ChangedPreview: ($, { preview }) => $.evolve({ preview }) },
	view: (h, model) =>
		HoverCard(h, {
			state: model.preview,
			onStateChange: (preview) => Message.ChangedPreview({ preview }),
			delay: 300,
			card: (id) => {
				const issue = issues[id as keyof typeof issues]
				return h.div.attrs(sx(styles.card)).children(
					h.div.attrs(sx(styles.top)).children(id, Badge(h, { tone: issue.tone, size: "sm", dot: true }).children(issue.status)),
					h.div.attrs(sx(styles.title)).children(issue.title),
					h.div.attrs(sx(styles.meta)).children(issue.meta),
				)
			},
			view: (link) =>
				h.ul.attrs(sx(styles.list)).children(
					h.li.children("Coupons with spaces apply again (", link(h.a.attr("href", "#issues/ENG-142"), "ENG-142").children("ENG-142"), ")"),
					h.li.children("Invoices download as CSV from Billing (", link(h.a.attr("href", "#issues/ENG-139"), "ENG-139").children("ENG-139"), ")"),
					h.li.children("Known issue: Québec tax on large orders (", link(h.a.attr("href", "#issues/ENG-128"), "ENG-128").children("ENG-128"), ")"),
				),
		}),
})

export const example = {
	title: "Issues in release notes",
	description: "A shorter `delay` suits a list of links people scan. Moving to the next link moves the open card at once.",
	order: 1,
	uses: "badge",
}
