import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ColorDot } from "../../../../src/ColorDot.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	list: { display: "grid", gap: space.xxs, inlineSize: "min(100%, 16rem)", margin: 0, padding: 0, listStyle: "none" },
	toggle: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		inlineSize: "100%",
		minBlockSize: density.control,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
	},
	off: { color: color.muted },
})

const calendars = [
	{ id: "work", name: "Work", color: "#2563eb" },
	{ id: "family", name: "Family", color: "#16a34a" },
	{ id: "holidays", name: "Holidays in Portugal", color: "#dc2626" },
	{ id: "gym", name: "Gym", color: "#d97706" },
]

const Message = UiSchema.TaggedEnum({ Toggled: { id: Schema.String } })

// a calendar app's list: a square in the calendar's color while it shows, an outline once hidden
export const CalendarList = Html.component({
	name: "CalendarList",
	model: Schema.Struct({ hidden: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ hidden: ["holidays"] }),
	update: { Toggled: ($, { id }) => $.evolve({ hidden: (list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]) }) },
	view: (h, model) =>
		h.ul.attrs({ "aria-label": "Calendars", ...sx(styles.list) }).children(
			calendars.map((c) => {
				const shown = !model.hidden.includes(c.id)
				return h.li.key(c.id).children(
					h.button.attrs({ type: "button", "aria-pressed": shown ? "true" : "false", ...sx(styles.toggle, !shown && styles.off) }).on("click", Message.Toggled({ id: c.id })).children(
						ColorDot(h, { color: c.color, shape: shown ? "square" : "ring", size: "md" }),
						h.span.attrs({ dir: "auto" }).children(c.name),
					),
				)
			}),
		),
})

export const example = { title: "Shown and hidden", description: "`square` for a calendar that shows, `ring` once it's hidden.", order: 1 }
