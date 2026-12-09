import { describe, expect, it } from "vitest"
import { likeness, mostAlike, settledText, stem, stemsOf } from "../src/domain/Similarity.ts"

const issues = [
	{ id: "a", title: "Retry webhooks with exponential backoff" },
	{ id: "b", title: "Crash when opening a deleted record" },
	{ id: "c", title: "Images look blurry on the tablet app" },
	{ id: "d", title: "Dark mode follows the system" },
]

describe("similarity", () => {
	it("stems words so their forms meet, and drops words with no topic", () => {
		expect(["crashes", "crashed", "crashing"].map(stem)).toEqual(["crash", "crash", "crash"])
		expect(stemsOf("The app crashes when I open it")).toEqual(["app", "crash", "open"])
	})

	it("ranks by meaning shared in words, best first, and leaves out noise", () => {
		expect(mostAlike("App crashes when I open a record", "", issues).map((a) => a.id)).toEqual(["b"])
		expect(mostAlike("webhook retry storm", "", issues)[0]?.id).toBe("a")
		expect(mostAlike("blurry images", "", issues).map((a) => a.id)).toEqual(["c"])
		expect(likeness("Dark mode follows the system", "Dark mode follows the system")).toBeCloseTo(1)
	})

	it("finds nothing for a text too short to say anything", () => {
		expect(mostAlike("crash", "", issues)).toEqual([])
		expect(mostAlike("", "", issues)).toEqual([])
	})

	it("waits for the word being typed", () => {
		expect(settledText("Webhook ret")).toBe("Webhook ")
		expect(settledText("Webhook retry ")).toBe("Webhook retry ")
	})
})
