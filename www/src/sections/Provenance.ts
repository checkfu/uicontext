import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AiMark, Attribution } from "../../../src/kit/Attribution.ts"
import { CiteChip, CitedProse, CiteList } from "../../../src/kit/Cite.ts"
import { sx } from "../../../src/Sx.ts"
import { color, font, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

// Where things came from: citation chips and attribution lines.

const styles = stylex.create({
	stack: { display: "grid", gap: space.xl, inlineSize: "100%", maxWidth: 720 },
	group: { display: "grid", gap: space.md, justifyItems: "start" },
	heading: { margin: 0, color: color.faint, fontSize: font.xs, fontWeight: 500 },
})

const citations = [
	{
		id: "s1",
		label: "1",
		title: "Q3 forecast.xlsx",
		source: "Drive",
		href: "#q3",
		kind: "file",
		snippet: "Revenue: $4.2M",
	},
	{ id: "s2", label: "2", title: "Ana's email of 3 May", source: "Mail", href: "#mail", kind: "email" },
	{ id: "s3", label: "3", title: "Old planning notes", source: "Docs", kind: "page", unavailable: true },
]

const agent = { id: "a1", name: "Scout", kind: "agent" as const }
const ana = { id: "u1", name: "Ana Ruiz", kind: "person" as const }
const ben = { id: "u2", name: "Ben Ito", kind: "person" as const }

export const ProvenanceSection = Html.component({
	name: "ProvenanceSection",
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		Section(h, {
			title: "Citations and attribution",
			children: [
				h.div.attrs(sx(styles.stack)).children(
					h.div.attrs({ role: "group", "aria-label": "Citations", ...sx(styles.group) }).children(
						h.p.attrs({ "aria-hidden": "true", ...sx(styles.heading) }).children("Citations"),
						CitedProse(
							h,
							"Revenue grew **12%** to $4.2M [1], ahead of the plan Ana sent [2]. Last year's notes [3] are gone.",
							citations,
						),
						h.div
							.attrs(sx(gallery.row))
							.children(...citations.map((c) => CiteChip(h, { ...c, label: c.title }, { variant: "chip" }))),
						CiteList(h, { citations }),
					),
					h.div.attrs({ role: "group", "aria-label": "Attribution", ...sx(styles.group) }).children(
						h.p.attrs({ "aria-hidden": "true", ...sx(styles.heading) }).children("Attribution"),
						Attribution(h, {
							action: "Sent",
							actor: agent,
							onBehalfOf: ana,
							approvedBy: ben,
							at: "2026-11-29T10:00:00Z",
							href: "#thread",
							hrefLabel: "Asked in #support",
						}),
						Attribution(h, { actor: ana, via: "the API" }),
						Attribution(h, {
							action: "Posted",
							actor: { id: "r1", name: "Monday incidents", kind: "routine" },
							avatar: true,
						}),
						h.div
							.attrs(sx(gallery.row))
							.children(
								h.span.attrs(sx(gallery.label)).children("Compact"),
								Attribution(h, { actor: agent, onBehalfOf: ana, compact: true }),
								Attribution(h, { actor: ana, compact: true }),
								AiMark(h),
							),
					),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
