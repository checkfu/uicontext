import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Detail } from "../../../../src/Detail.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, leading } from "../../../../src/tokens.stylex.ts"
import { issueFields } from "../_shared/issues.ts"
import { germanLabel, longEmail, longUrl, worstPeople } from "../_shared/worst-data.ts"
import { worstIssues } from "../_shared/worst-issues.ts"

// a long title, an estimate of 1,284 points, every label, a German compound in the trail, a banner
// and a body with links that have nowhere to break, and the record 1,284th of 10,000
const fields = issueFields.map((f) => (f.key === "assignee" ? { ...f, options: worstPeople } : f))

const styles = stylex.create({
	frame: { inlineSize: "100%" },
	body: { margin: 0, color: color.muted, lineHeight: leading.prose, overflowWrap: "anywhere" },
})

export const RecordDetailWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		Detail(h, {
			props: {
				record: worstIssues[0]!,
				fields,
				titleEditable: true,
				trail: ["Northwind Industries Holdings", germanLabel, worstIssues[0]!.prefix ?? ""],
				banner: { tone: "warning", text: `Possible duplicate of ${longUrl}`, action: { id: "merge", label: "Merge into the other issue" } },
				actions: [
					{ id: "archive", label: "Archive" },
					{ id: "delete", label: "Delete", tone: "danger", consequential: true },
				],
				position: { index: 1283, count: 10000, previous: "w5", next: "w2" },
				locale: "en-US",
			},
			slots: {
				body: h.p.attrs(sx(styles.body)).children(`Reported by ${longEmail}. Steps and logs: ${longUrl}`),
			},
		}),
	)

export const example = { title: "Worst case", stage: "fill" }
