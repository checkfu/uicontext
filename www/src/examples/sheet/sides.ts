import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Badge } from "../../../../src/Badge.ts"
import { buttonStyle } from "../../../../src/Button.ts"
import { Sheet } from "../../../../src/Sheet.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	row: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: space.md },
	props: { display: "grid", gridTemplateColumns: "96px minmax(0, 1fr)", rowGap: space.md, margin: 0, fontSize: font.sm },
	term: { color: color.muted },
	value: { margin: 0, color: color.fg },
	nav: { display: "flex", flexDirection: "column", gap: space.xxs },
	link: {
		display: "flex",
		alignItems: "center",
		height: 36,
		paddingInline: space.md,
		borderRadius: corner.control,
		color: color.fg,
		textDecoration: "none",
		fontSize: font.base,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
})

const Which = Schema.Literals(["bottom", "start"])
const Message = UiSchema.TaggedEnum({
	RequestedOpen: { which: Which },
	RequestedClose: { which: Which },
})

export const SheetSides = Html.component({
	name: "SheetSides",
	model: Schema.Struct({ open: Schema.NullOr(Which) }),
	message: Message,
}).make({
	init: () => ({ open: null }),
	update: {
		RequestedOpen: ($, { which }) => $.evolve({ open: which }),
		RequestedClose: ($, { which }) => ($.model.open === which ? $.evolve({ open: null }) : $.model),
	},
	view: (h, { open }) =>
		h.div.attrs(sx(styles.row)).children(
			// from the bottom: a quick look at one record, easy to reach with a thumb
			Sheet(h, {
				key: "bottom",
				open: open === "bottom",
				side: "bottom",
				title: "ENG-142 · Invoices fail for annual plans",
				onOpenChange: (open) => (open ? Message.RequestedOpen({ which: "bottom" }) : Message.RequestedClose({ which: "bottom" })),
				trigger: (sheet) => sheet.trigger(h.button).attrs(sx(...buttonStyle())).children("Bottom sheet"),
				children: [
					h.dl.attrs(sx(styles.props)).children(
						h.dt.attrs(sx(styles.term)).children("Status"),
						h.dd.attrs(sx(styles.value)).children(Badge(h, { tone: "info", dot: true }).children("In progress")),
						h.dt.attrs(sx(styles.term)).children("Assignee"),
						h.dd.attrs(sx(styles.value)).children("Ana Lima"),
						h.dt.attrs(sx(styles.term)).children("Priority"),
						h.dd.attrs(sx(styles.value)).children(Badge(h, { tone: "danger" }).children("Urgent")),
					),
				],
			}),
			// from the left, small: the app's navigation on a phone
			Sheet(h, {
				key: "start",
				open: open === "start",
				side: "start",
				size: "sm",
				title: "Acme Studio",
				onOpenChange: (open) => (open ? Message.RequestedOpen({ which: "start" }) : Message.RequestedClose({ which: "start" })),
				trigger: (sheet) => sheet.trigger(h.button).attrs(sx(...buttonStyle({ emphasis: "ghost" }))).children("Start sheet"),
				children: [
					h.nav.attrs({ "aria-label": "Workspace", ...sx(styles.nav) }).children(
						["Inbox", "My issues", "Projects", "Views", "Settings"].map((item) =>
							h.a.key(item).attrs({ href: "#", ...sx(styles.link) }).children(item)),
					),
				],
			}),
		),
})

export const example = {
	title: "Bottom and left",
	description: "`side` picks the edge: bottom for a quick look on a phone, start for navigation. `start` and `end` follow the reading direction. On touch, swipe it back toward its edge to close it.",
	order: 1,
	uses: "badge",
}
