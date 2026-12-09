import { ReviewSummary } from "../../../src/native/ReviewSummary.ts"
import { screen } from "../demo.ts"

export default screen(
	(h, s) => ReviewSummary(h, {
		reviews: [
			{ id: "r1", author: "Maya R.", rating: 5, title: "Warm and light", body: "Wore it all week on the trail. Packs small.", date: "2026-11-30", verified: true, notes: ["Bought M"] },
			{ id: "r2", author: "Tom K.", rating: 4, title: "Runs a little large", body: "Great coat. Size down if you're between sizes.", date: "2026-11-22", verified: true },
			{ id: "r3", author: "Ines", rating: 5, body: "Second one I've bought.", date: "2026-11-12" },
			{ id: "r4", author: "Dev P.", rating: 2, title: "Zip stuck", body: "The zip caught twice in the first week.", date: "2026-10-28" },
		],
		counts: [1, 2, 4, 12, 31],
		stars: s.get<number | null>("stars", null),
		onStarsChange: s.set("stars"),
		shown: s.get("shown", 2),
		onMore: s.to("shown", s.get("shown", 2) + 2),
	}),
)
