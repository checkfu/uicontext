import { CitedText, SourceList } from "../../../src/native/Cite.ts"
import { noop, screen } from "../demo.ts"

const sources = [
	{ id: "c1", label: "1", title: "Q3 forecast", source: "Drive", snippet: "Revenue: $4.1M, up 12% on Q2." },
	{ id: "c2", label: "2", title: "Annual plans launch", href: "https://acme.app/blog/annual", snippet: "Annual plans now make up a third of new revenue." },
]

export default screen(
	(h) => CitedText(h, { text: "Revenue grew 12% in Q3 [1], mostly from the new annual plans [2].", citations: sources, onOpen: () => noop }),
	(h) => SourceList(h, { citations: sources, onOpen: () => noop }),
)
