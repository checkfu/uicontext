import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { RunSummary, type RunReceipt } from "../../../../src/RunSummary.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, leading, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "A finished run",
	description: "One line until you want the detail: open it for each step in the past tense, and the actions it took inside each page.",
	order: 1,
}

const receipts: ReadonlyArray<RunReceipt> = [
	{ id: "1", kind: "file", text: "Opened the data room", detail: "5 files", actions: ["Navigate to URL"] },
	{ id: "2", kind: "sheet", text: "Read Halden-usage-Q4.xlsx", detail: "9,100 workflows in November" },
	{ id: "3", kind: "connector", text: "Read #acct-halden", detail: "12 messages", actions: ["Scroll", "Take screenshot"] },
	{ id: "4", kind: "connector", text: "Skipped: check the CRM", problem: "CRM isn't connected" },
	{ id: "5", kind: "slides", text: "Added slide 8 to Halden-Account-Plan.pptx", detail: "in the deck's style" },
]

const Message = UiSchema.TaggedEnum({ ToggledRun: { open: Schema.Boolean } })

const styles = stylex.create({
	frame: { display: "flex", flexDirection: "column", gap: space.md, width: "min(100%, 36rem)" },
	reply: { margin: 0, fontSize: font.base, lineHeight: leading.prose, color: color.fg },
})

export const FinishedRun = Html.component({
	name: "RunSummaryExample",
	model: Schema.Struct({ open: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ open: false }),
	update: { ToggledRun: ($, { open }) => $.evolve({ open }) },
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(
		RunSummary(h, { seconds: 150, running: false, receipts, open: model.open, onOpenChange: (open) => Message.ToggledRun({ open }) }),
		h.p.attrs(sx(styles.reply)).children("Done — I added an executive-ready forecast slide as slide 8, in the deck's own style."),
	),
})
