import { ViewingNow } from "../../../src/native/ViewingNow.ts"
import { screen } from "../demo.ts"

export default screen(
	(h) => ViewingNow(h, { viewers: [{ id: "ana", name: "Ana Lima" }, { id: "bo", name: "Bo Chen" }] }),
	(h) => ViewingNow(h, { viewers: [{ id: "ana", name: "Ana Lima" }, { id: "bo", name: "Bo Chen", doing: "replying" }] }),
	(h) => ViewingNow(h, { viewers: ["Ana Lima", "Bo Chen", "Cy Park", "Di Okafor", "Eli Ross", "Scout"].map((name, i) => ({ id: `v${i}`, name, ...(name === "Scout" ? { kind: "agent" as const, doing: "editing" as const } : {}) })) }),
)
