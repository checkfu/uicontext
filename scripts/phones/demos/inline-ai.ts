import { InlineAi } from "../../../src/native/InlineAi.ts"
import { padded } from "../demo.ts"

export default padded((h) => h.view.style({ gap: 24 }).children(
	InlineAi(h, { key: "rewrite", props: { id: "rewrite", status: "proposed", original: "Due to the fact that the migration is taking longer than we anticipated, the billing page will ship next week.", result: "The migration is taking longer than planned, so the billing page ships next week.", keepOptions: [{ id: "replace", label: "Replace selection" }, { id: "below", label: "Insert below" }] } }),
	InlineAi(h, { key: "ask", props: { id: "ask", status: "idle", result: "", presets: [{ id: "summarize", label: "Summarize", prompt: "Summarize it", group: "Write" }, { id: "actions", label: "Find action items", prompt: "List the action items", group: "Write" }, { id: "brainstorm", label: "Brainstorm ideas", prompt: "Brainstorm ideas", group: "Write" }] } }),
	InlineAi(h, { key: "cell", props: { id: "cell", variant: "cell", status: "succeeded", result: "Churn risk: low. Renewed early twice.", label: "Summary" } }),
))
