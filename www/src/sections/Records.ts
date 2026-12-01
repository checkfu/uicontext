import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { buttonStyle } from "../../../src/Button.ts"
import { Calendar, shiftMonth } from "../../../src/kit/Calendar.ts"
import { Gallery } from "../../../src/kit/Gallery.ts"
import { ValueView } from "../../../src/kit/Property.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"
import { sampleItems, sampleProperties } from "./List.ts"

// K-GALLERY and K-CALENDAR: the same records as cards and on a month, by their Due date. The month
// is the page's (an app keeps it in the URL and passes links); here two buttons move it, and an
// agent's ChoseMonth asks the page the same way.

const Message = UiSchema.TaggedEnum({
	Opened: { item: Schema.String },
	Moved: { month: Schema.String },
})

const styles = stylex.create({
	frame: {
		display: "flex",
		flexDirection: "column",
		maxHeight: 520,
		overflow: "auto",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.app,
	},
	bar: { display: "flex", alignItems: "center", gap: space.sm },
	status: { color: color.muted },
})

const items = sampleItems(12)
// the calendar shows December 2026 at first; a few records sit in January
const dated = items.map((item, i) =>
	i >= 10 ? { ...item, values: { ...item.values, due: `2027-01-0${i - 7}` } } : item,
)

export const RecordsSection = Html.component({
	name: "RecordsSection",
	props: Schema.Struct({ example: Schema.String }),
	model: Schema.Struct({ month: Schema.String, opened: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ month: "2026-12", opened: null }),
	update: {
		Opened: ($, { item }) => $.evolve({ opened: item }),
		Moved: ($, { month }) => $.evolve({ month }),
	},
	view: (h, model) => {
		const { example } = h.props
		const calendar = example === "calendar"
		if (example === "property") {
			return Section(h, {
				title: "Record fields",
				children: [
					h.dl
						.attr("class", "example-fields")
						.children(
							sampleProperties
								.slice(0, 5)
								.map((property) =>
									h.div
										.key(property.key)
										.children(
											h.dt.children(property.label),
											h.dd.children(ValueView(h, { property, value: dated[0]?.values[property.key] ?? null })),
										),
								),
						),
				],
			})
		}
		return Section(h, {
			title: calendar ? "Schedule" : "Project gallery",
			kit: "K-GALLERY · K-CALENDAR",
			note: calendar ? "Use the month controls to find scheduled records." : "Open a card to see the selected record.",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					!calendar &&
						h.div.attrs(sx(styles.frame)).children(
							Gallery(h, {
								key: "gallery",
								props: {
									label: "Issues",
									items: dated.slice(0, 8),
									properties: sampleProperties,
									fields: 3,
									agentId: "gallery-cards",
								},
								onEmit: { RequestedOpen: ({ item }) => Message.Opened({ item }) },
							}),
						),
					calendar &&
						h.div.attrs(sx(styles.bar)).children(
							h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
								.on("click", Message.Moved({ month: shiftMonth(model.month, -1) }))
								.children("← Previous month"),
							h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
								.on("click", Message.Moved({ month: shiftMonth(model.month, 1) }))
								.children("Next month →"),
							h.span
								.attrs({ role: "status", ...sx(styles.status) })
								.children(model.opened === null ? "" : `Opened ${model.opened}`),
						),
					calendar &&
						h.div.attrs(sx(styles.frame)).children(
							Calendar(h, {
								key: "calendar",
								props: {
									label: "Issues",
									items: dated.map((item, i) => (i === 3 ? { ...item, href: undefined } : item)),
									properties: sampleProperties,
									month: model.month,
									// no `today`: the prerendered page marks no day, and the calendar marks the
									// reader's own date once it hydrates, so the build date never shows
									agentId: "gallery-calendar",
								},
								onEmit: {
									RequestedOpen: ({ item }) => Message.Opened({ item }),
									RequestedMonth: ({ month }) => Message.Moved({ month }),
								},
							}),
						),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
