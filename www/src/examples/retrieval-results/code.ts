import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { RetrievalResults, type RetrievedChunk } from "../../../../src/RetrievalResults.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 48rem)" } })

const chunks: ReadonlyArray<RetrievedChunk> = [
	{ id: "r1", source: "src/jobs/export.ts", location: "lines 40–58", score: 0.91, used: true, text: "export const runExport = (job: ExportJob) =>\n  query(job).pipe(\n    Effect.timeout(\"30 seconds\"),\n    Effect.retry({ times: 2, schedule: backoff }),\n  )" },
	{ id: "r2", source: "src/jobs/export.ts", location: "lines 12–20", score: 0.77, used: true, text: "// a timeout here means the table is missing an index, not that the database is down" },
	{ id: "r3", source: "src/jobs/export.ts", location: "lines 90–96", score: 0.58, text: "const backoff = Schedule.exponential(\"1 second\")" },
]

const Message = UiSchema.TaggedEnum({ Excluded: { ids: Schema.Array(Schema.String) } })

// a coding agent's search over its repository, from one source, no cutoff
export const RepoSearch = Html.component({
	name: "RepoSearch",
	model: Schema.Struct({ excluded: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ excluded: [] }),
	update: { Excluded: ($, { ids }) => $.evolve({ excluded: ids }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			RetrievalResults(h, {
				key: "repo",
				props: { id: "repo", label: "Code the agent read", query: "where are export jobs retried after a timeout", chunks, value: model.excluded },
				onEmit: { RequestedChange: ({ value }) => Message.Excluded({ ids: value }) },
			}),
		),
})

export const example = { title: "One source, no cutoff", description: "With a single source there's no filter; without `cutoff` every passage reads as sent.", order: 1 }
