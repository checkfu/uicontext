import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../../../../src/Button.ts"
import { Checkbox } from "../../../../src/Checkbox.ts"
import { FormField, Input } from "../../../../src/FormControls.ts"
import { SheetPreview } from "../../../../src/Sheet.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

// The filters sheet as it looks open, drawn at rest under its button.

const styles = stylex.create({
	stack: { display: "grid", gap: space.lg },
	group: { display: "grid", gap: space.sm },
	legend: { margin: 0, fontSize: font.sm, fontWeight: 500, color: color.fg },
})

export const FilterSheetStill = <M>(h: Html.H<M>) =>
	SheetPreview(h, {
		title: "Filters",
		description: "Narrow the issues on this board.",
		children: [
			h.div.attrs(sx(styles.stack)).children(
				FormField(h, { id: h.id("still-assignee"), label: "Assignee" }, (attrs) => Input(h).attrs({ ...attrs, placeholder: "Anyone", tabindex: "-1" })),
				h.div.attrs(sx(styles.group)).children(
					h.p.attrs(sx(styles.legend)).children("Labels"),
					...["Bug", "Feature", "Design", "Performance"].map((label) =>
						Checkbox(h, { key: `still-${label}`, checked: label === "Bug", label, onToggle: () => undefined as never })),
				),
			),
		],
		footer: [
			Button(h, { emphasis: "ghost" }).attr("tabindex", "-1").children("Cancel"),
			Button(h, { tone: "primary" }).attr("tabindex", "-1").children("Apply filters"),
		],
	})
