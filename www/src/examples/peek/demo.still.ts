import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../../../../src/Button.ts"
import { Kbd } from "../../../../src/Kbd.ts"
import { PeekFields } from "../../../../src/kit/Peek.ts"
import { SheetPreview } from "../../../../src/Sheet.ts"
import { color, font } from "../../../../src/tokens.stylex.ts"
import { sx } from "../../../../src/Sx.ts"
import { issueFields, issues } from "../_shared/issues.ts"

// The first backlog issue as Space on its row shows it, drawn at rest under the list.

const styles = stylex.create({
	peek: { width: "100%", height: 460 },
	position: { marginInlineEnd: "auto", color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
})

export const PeekStill = <M>(h: Html.H<M>) => {
	const record = issues[0]!
	return SheetPreview(h, {
		size: "md",
		title: record.title,
		...(record.prefix === undefined ? {} : { description: record.prefix }),
		children: [PeekFields(h, { record, fields: issueFields })],
		footer: [
			h.span.key("position").attrs(sx(styles.position)).children(`1 of ${issues.length}`),
			Button(h, { size: "sm", tone: "primary" }).key("open").children("Open", Kbd(h, "mod+enter", { size: "sm" })),
		],
		style: styles.peek,
	})
}
