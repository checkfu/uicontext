import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { DateDivider, groupByDay } from "../../../../src/DateDivider.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	feed: { inlineSize: "min(100%, 30rem)", blockSize: 380, overflowY: "auto", overscrollBehavior: "contain", paddingInline: space.md, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	day: { margin: 0, padding: 0, listStyle: "none" },
	message: { display: "grid", gap: space.xxs, paddingBlock: space.sm },
	top: { display: "flex", gap: space.sm, alignItems: "baseline", fontSize: font.sm },
	name: { fontWeight: 600 },
	time: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	text: { margin: 0, fontSize: font.sm, lineHeight: leading.body },
})

// the instant the demo pretends it is, so the labels don't change from day to day
const now = "2026-12-04T16:30:00Z"
const timeZone = "Europe/London"
const clock = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" })

const messages = [
	{ id: "1", from: "Lena Fischer", at: "2025-12-29T10:02:00Z", text: "Happy new year in advance, everyone." },
	{ id: "2", from: "Wei Chen", at: "2026-11-20T09:15:00Z", text: "Q4 targets are in the planning doc." },
	{ id: "3", from: "Priya Raman", at: "2026-12-01T14:40:00Z", text: "Northwind signed the renewal." },
	{ id: "4", from: "Tomás García", at: "2026-12-01T15:05:00Z", text: "Nice. I'll send the onboarding plan." },
	{ id: "5", from: "Ada Okafor", at: "2026-12-03T08:50:00Z", text: "Exports are failing for a few customers; looking now." },
	{ id: "6", from: "Ada Okafor", at: "2026-12-04T09:12:00Z", text: "Fixed: a timeout on the ledger API. Exports are back." },
	{ id: "7", from: "Priya Raman", at: "2026-12-04T09:20:00Z", text: "Thank you! Telling the customers now." },
]

// a team channel: a sticky day stays on top while its messages scroll under it
export const Channel = <M>(h: Html.H<M>) =>
	h.div.attrs({ tabindex: "0", "aria-label": "#support messages", ...sx(styles.feed) }).children(
		groupByDay(messages, (m) => m.at, { now, timeZone, locale: "en-GB" }).map((day) =>
			h.section.key(day.key).children(
				DateDivider(h, { label: day.label, sticky: true }),
				h.ul.attrs(sx(styles.day)).children(
					day.items.map((m) =>
						h.li.key(m.id).attrs(sx(styles.message)).children(
							h.div.attrs(sx(styles.top)).children(h.span.attrs(sx(styles.name)).children(m.from), h.span.attrs(sx(styles.time)).children(clock.format(new Date(m.at)))),
							h.p.attrs({ dir: "auto", ...sx(styles.text) }).children(m.text),
						)),
				),
			)),
	)

export const example = { title: "A channel's days" }
