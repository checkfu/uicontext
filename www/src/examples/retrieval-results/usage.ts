import type { Html } from "effect/ui/html"
import { RetrievalResults, type RetrievedChunk } from "../../../../src/RetrievalResults.ts"

export const Sources = <M>(h: Html.H<M>, query: string, chunks: ReadonlyArray<RetrievedChunk>, excluded: ReadonlyArray<string>, onExclude: (ids: ReadonlyArray<string>) => M) =>
	RetrievalResults(h, {
		props: { label: "Sources for this answer", query, chunks, cutoff: 0.7, value: excluded },
		onEmit: { RequestedChange: ({ value }) => onExclude(value) },
	})
