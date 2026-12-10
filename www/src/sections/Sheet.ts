import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Badge } from "../../../src/Badge.ts"
import { Button, buttonStyle } from "../../../src/Button.ts"
import { Checkbox } from "../../../src/Checkbox.ts"
import { FormField, Input } from "../../../src/FormControls.ts"
import { Sheet, SheetPreview } from "../../../src/Sheet.ts"
import { sx } from "../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

const styles = stylex.create({
	stack: { display: "flex", flexDirection: "column", gap: space.lg },
	group: { display: "flex", flexDirection: "column", gap: space.xxs },
	legend: { margin: 0, marginBlockEnd: space.xs, fontSize: font.sm, fontWeight: 500, color: color.fg },
	props: { display: "grid", gridTemplateColumns: "96px minmax(0, 1fr)", rowGap: space.md, margin: 0, fontSize: font.sm },
	term: { color: color.muted },
	value: { margin: 0, color: color.fg },
	menu: { display: "flex", flexDirection: "column", gap: space.xxs },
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

const Which = Schema.Literals(["filters", "details", "menu"])
type Which = typeof Which.Type
const Message = UiSchema.TaggedEnum({
	RequestedOpen: { which: Which },
	RequestedClose: { which: Which },
	ToggledLabel: { label: Schema.String, checked: Schema.Boolean },
})

const labels = ["Bug", "Feature", "Design", "Performance"]

// the filters sheet's fields; `prefix` keeps the ids of the drawing apart from the real sheet's
const FiltersBody = <M>(h: Html.H<M>, checked: ReadonlyArray<string>, prefix: string, onToggle: (label: string, checked: boolean) => M) =>
	h.div.attrs(sx(styles.stack)).children(
		FormField(h, { id: h.id(`${prefix}assignee`), label: "Assignee" }, (attrs) => Input(h).attrs({ ...attrs, placeholder: "Anyone" })),
		h.div.attrs({ role: "group", "aria-labelledby": h.id(`${prefix}labels`), ...sx(styles.group) }).children(
			h.p.attrs({ id: h.id(`${prefix}labels`), ...sx(styles.legend) }).children("Labels"),
			...labels.map((label) =>
				Checkbox(h, {
					key: `${prefix}${label}`,
					checked: checked.includes(label),
					label,
					onToggle: (on) => onToggle(label, on),
				}),
			),
		),
	)

export const SheetSection = Html.component({
	name: "SheetSection",
	model: Schema.Struct({ open: Schema.NullOr(Which), labels: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ open: null, labels: ["Bug"] }),
	update: {
		RequestedOpen: ($, { which }) => $.evolve({ open: which }),
		RequestedClose: ($, { which }) => ($.model.open === which ? $.evolve({ open: null }) : $.model),
		ToggledLabel: ($, { label, checked }) =>
			$.evolve({ labels: (list) => (checked ? [...list, label] : list.filter((l) => l !== label)) }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Sheet",
			children: [
				h.div.attrs(sx(gallery.row)).children(
					Sheet(h, {
						key: "filters",
						open: model.open === "filters",
						title: "Filters",
						description: "Narrow the issues on this board.",
						onOpenChange: (open) => (open ? Message.RequestedOpen({ which: "filters" }) : Message.RequestedClose({ which: "filters" })),
						trigger: (sheet) => sheet.trigger(h.button).attrs(sx(...buttonStyle())).children("Filters"),
						children: [FiltersBody(h, model.labels, "", (label, checked) => Message.ToggledLabel({ label, checked }))],
						footer: [
							Button(h, { emphasis: "ghost" }).on("click", Message.RequestedClose({ which: "filters" })).children("Cancel"),
							Button(h, { tone: "primary" }).on("click", Message.RequestedClose({ which: "filters" })).children("Apply filters"),
						],
					}),
					Sheet(h, {
						key: "details",
						open: model.open === "details",
						side: "bottom",
						title: "ENG-142 · Invoices fail for annual plans",
						onOpenChange: (open) => (open ? Message.RequestedOpen({ which: "details" }) : Message.RequestedClose({ which: "details" })),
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
					Sheet(h, {
						key: "menu",
						open: model.open === "menu",
						side: "start",
						size: "sm",
						title: "Acme",
						onOpenChange: (open) => (open ? Message.RequestedOpen({ which: "menu" }) : Message.RequestedClose({ which: "menu" })),
						trigger: (sheet) => sheet.trigger(h.button).attrs(sx(...buttonStyle({ emphasis: "ghost" }))).children("Start sheet"),
						children: [
							h.nav.attrs({ "aria-label": "Workspace", ...sx(styles.menu) }).children(
								...["Inbox", "My issues", "Projects", "Views", "Settings"].map((item) =>
									h.a.key(item).attrs({ href: "#", ...sx(styles.link) }).children(item),
								),
							),
						],
					}),
				),
				// the filters sheet as it looks open; the buttons above open the real sheets
				SheetPreview(h, {
					title: "Filters",
					description: "Narrow the issues on this board.",
					children: [FiltersBody(h, model.labels, "preview-", (label, checked) => Message.ToggledLabel({ label, checked }))],
					footer: [
						Button(h, { emphasis: "ghost" }).children("Cancel"),
						Button(h, { tone: "primary" }).children("Apply filters"),
					],
				}),
			],
		}),
})
