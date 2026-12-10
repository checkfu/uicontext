import { type QueueStage, type QueueView, ReviewQueue } from "../../../src/native/ReviewQueue.ts"
import { items, now } from "../../../www/src/examples/_shared/review-queue.ts"
import { scene } from "../demo.ts"

export default scene((h, s) => {
	const folded = s.get<ReadonlyArray<QueueStage>>("folded", []) as ReadonlyArray<QueueStage>
	return h.scroll.children(ReviewQueue(h, {
		items, me: "Rosa", now, view: s.get("view", "review") as QueueView, selected: s.get("open", ""), folded,
		onView: s.set("view"), onOpen: s.set("open"),
		onFold: (stage) => s.to("folded", folded.includes(stage) ? folded.filter((x) => x !== stage) : [...folded, stage]),
	}))
})
