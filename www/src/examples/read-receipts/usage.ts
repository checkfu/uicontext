import type { Html } from "effect/ui/html"
import { Receipt, SeenBy } from "../../../../src/ReadReceipts.ts"

// under your last message, and under the last one the others have read
export const Receipts = <M>(h: Html.H<M>, retry: M) => [
	Receipt(h, { status: "failed", onRetry: retry }),
	SeenBy(h, { people: [{ id: "maya", name: "Maya Chen" }, { id: "tom", name: "Tom Reyes" }] }),
]
