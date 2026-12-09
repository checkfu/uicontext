import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Block, makeBlock, mathMention } from "../../../../src/Blocks.ts"
import { BlocksView } from "../../../../src/EditorBlocks.ts"
import { space } from "../../../../src/tokens.stylex.ts"

// A pricing note as readers see it: two columns side by side, a table with a header row, an
// equation in a sentence and one on its own line, and a button that shows what it would do.

const styles = stylex.create({ page: { inlineSize: "min(100%, 40rem)", paddingBlock: space.md } })

const text = (value: string) => ({ text: value })
const cells = (...values: ReadonlyArray<string>) => values.map((value) => [text(value)])

const blocks: ReadonlyArray<Block> = [
	makeBlock("p1", "heading2", [text("Seat pricing")]),
	makeBlock("p2", "paragraph", [text("Margin per seat is "), { text: "\\frac{p - c}{p}", mention: mathMention("\\frac{p - c}{p}", "m1") }, text(", where p is the price and c the cost to serve.")]),
	makeBlock("p3", "callout", [text("Team: $12 a seat, billed monthly.")], { column: 0, color: "blue" }),
	makeBlock("p4", "callout", [text("Business: $20 a seat, with SSO and audit logs.")], { column: 1, color: "purple" }),
	{ id: "p5", type: "table", content: [], table: { header: true, rows: [cells("Plan", "Price", "Cost", "Margin"), cells("Team", "$12", "$4.10", "66%"), cells("Business", "$20", "$5.80", "71%")] } },
	makeBlock("p6", "embed", [], { embed: { kind: "math", id: "e1", title: "Yearly revenue", detail: "R = 12 \\sum_{i=1}^{n} s_i p_i", media: "math" } }),
	{ id: "p7", type: "button", content: [text("Add a pricing review")], button: { steps: [{ kind: "insert", markdown: "- [ ] Check costs\n- [ ] Update the table" }] } },
]

export const Pricing = <M>(h: Html.H<M>) => BlocksView(h, { blocks, label: "Seat pricing", style: styles.page })

export const example = {
	title: "Columns, tables and math",
	description: "Blocks with a column sit side by side and stack on a narrow screen; a table's first row is its header; equations are typeset with no font to load. A button shows its label but does nothing in a read-only page.",
	order: 2,
}
