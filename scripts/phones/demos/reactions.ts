import { Reactions } from "../../../src/native/Reactions.ts"
import { screen } from "../demo.ts"

export default screen((h, s) => {
	const mine = s.get<ReadonlyArray<string>>("mine", ["👍"])
	const counts: Readonly<Record<string, number>> = { "👍": 1, "🎉": 1 }
	const others: Readonly<Record<string, ReadonlyArray<string>>> = { "👍": ["Ben"], "🎉": ["Cy"] }
	const emoji = [...new Set([...Object.keys(counts), ...mine])]
	return Reactions(h, {
		reactions: emoji.flatMap((e) => {
			const count = (counts[e] ?? 0) + (mine.includes(e) ? 1 : 0)
			return count === 0 ? [] : [{ emoji: e, count, mine: mine.includes(e), names: [...(mine.includes(e) ? ["Ada"] : []), ...(others[e] ?? [])] }]
		}),
		onToggle: (e, on) => s.to("mine", on ? [...mine, e] : mine.filter((m) => m !== e)),
		picker: { id: "react", open: s.get("picker", false), onOpenChange: s.set("picker") },
	})
})
