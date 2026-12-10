import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { JsonViewer } from "../../../../src/JsonViewer.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, tracking } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 18rem), 1fr))", gap: space.lg, inlineSize: "100%" },
	label: { margin: 0, marginBlockEnd: space.xs, fontSize: font.xs, fontWeight: 600, color: color.muted, textTransform: "uppercase", letterSpacing: tracking.caps },
})

const input = { query: "status:open priority:high", project: "ENG", limit: 50, fields: ["id", "title", "assignee", "updated"] }

// 240 issues come back, so the array opens in ranges of a hundred
const people = ["Ada Okafor", "Tomás García", "Priya Raman", "Wei Chen", null]
const result = {
	total: 240,
	issues: Array.from({ length: 240 }, (_, i) => ({ id: `ENG-${2400 - i}`, title: `Issue ${2400 - i}`, assignee: people[i % people.length], updated: `2026-12-0${(i % 4) + 1}` })),
	truncated: false,
}

// an agent's tool call: its input open to the second level, its long result closed at the top
export const ToolCallDetail = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.grid)).children(
		h.div.children(h.p.attrs(sx(styles.label)).children("Input"), JsonViewer(h, { key: "in", props: { label: "search_issues input", value: input, depth: 2, maxHeight: 280 } })),
		h.div.children(h.p.attrs(sx(styles.label)).children("Result"), JsonViewer(h, { key: "out", props: { label: "search_issues result", value: result, depth: 1, maxHeight: 280 } })),
	)

export const example = { title: "A tool call's input and result", description: "`depth` sets how much starts open. An array over 100 items opens into ranges of 100.", order: 1 }
