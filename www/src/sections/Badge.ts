import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Badge, type BadgeEmphasis } from "../../../src/Badge.ts"
import { sx } from "../../../src/Sx.ts"
import { color, font, radius, space } from "../../../src/tokens.stylex.ts"
import type { Tone } from "../../../src/variants.ts"
import { gallery, Section } from "../Section.ts"

const styles = stylex.create({
	grid: { display: "grid", gridTemplateColumns: "72px minmax(0, 1fr)", alignItems: "center", rowGap: space.md },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		maxInlineSize: 420,
		paddingInline: space.lg,
		paddingBlock: space.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.lg,
	},
	item: { display: "flex", alignItems: "center", gap: space.sm, minBlockSize: 28, fontSize: font.base, color: color.fg },
	grow: { flexGrow: 1, minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
})

const tones: ReadonlyArray<readonly [Tone, string]> = [
	["neutral", "Draft"],
	["accent", "New"],
	["info", "In review"],
	["success", "Paid"],
	["warning", "Expiring"],
	["danger", "Overdue"],
]
const emphases: ReadonlyArray<BadgeEmphasis> = ["soft", "outline", "solid"]

export const BadgeSection = Html.component({ name: "BadgeSection", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		Section(h, {
			title: "Badge",
			children: [
				h.div.attrs(sx(styles.grid)).children(
					...emphases.flatMap((emphasis) => [
						h.span.key(`${emphasis}-label`).attrs(sx(gallery.label)).children(emphasis[0]!.toUpperCase() + emphasis.slice(1)),
						h.div.key(`${emphasis}-row`).attrs(sx(styles.row)).children(
							...tones.map(([tone, label]) => Badge(h, { tone, emphasis }).key(`${emphasis}-${tone}`).children(label)),
						),
					]),
				),
				h.div.attrs(sx(gallery.row)).children(
					Badge(h, { size: "sm" }).children("Beta"),
					Badge(h, { tone: "danger", dot: true }).children("Overdue"),
					Badge(h, { tone: "success", dot: true, emphasis: "outline" }).children("Online"),
					Badge(h, { tone: "accent", emphasis: "solid", pill: true }).children("12"),
					Badge(h, { pill: true }).children("3 new"),
				),
				h.div.attrs(sx(styles.card)).children(
					h.div.attrs(sx(styles.item)).children(h.span.attrs(sx(styles.grow)).children("Migrate billing to the new provider"), Badge(h, { tone: "info" }).children("Backend")),
					h.div.attrs(sx(styles.item)).children(h.span.attrs(sx(styles.grow)).children("Onboarding checklist copy"), Badge(h).children("Docs")),
					h.div.attrs(sx(styles.item)).children(h.span.attrs(sx(styles.grow)).children("Invoices fail for annual plans"), Badge(h, { tone: "danger", dot: true }).children("Urgent")),
				),
			],
		}),
})
