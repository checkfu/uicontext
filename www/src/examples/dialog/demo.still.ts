import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../../../../src/Button.ts"
import { DialogFooter, DialogHeader } from "../../../../src/Dialog.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, radius, shadow } from "../../../../src/tokens.stylex.ts"

// The dialog the demo opens, drawn at rest under its trigger.

const styles = stylex.create({
	dialog: {
		boxSizing: "border-box",
		width: "min(100%, 400px)",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.lg,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: shadow.lg,
		fontSize: font.base,
		textAlign: "start",
	},
	body: { display: "grid", gap: 20 },
})

export const ArchiveDialogStill = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.dialog)).children(
		h.div.attrs(sx(styles.body)).children(
			DialogHeader(h, {
				title: "Archive this project?",
				description: "Its issues and run history stay available to search. You can restore it any time.",
			}),
			DialogFooter(h, [
				Button(h, { emphasis: "outline" }).attr("tabindex", "-1").children("Cancel"),
				Button(h, { tone: "danger" }).attr("tabindex", "-1").children("Archive"),
			]),
		),
	)
