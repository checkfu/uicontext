import type { Html } from "effect/ui/html"
import { BurnChart } from "../../../../src/charts/Burn.ts"
import { CycleTimeline } from "../../../../src/Cycles.ts"
import { cycles, days, now } from "./data.ts"

// The team's cycles down the timeline, newest first; the running one opens with its burn-up.
export const CyclesDemo = <M>(h: Html.H<M>) =>
	CycleTimeline(h, {
		label: "Cycles",
		cycles,
		now,
		href: (c) => `#${c.id}`,
		detail: (c, state) => state === "current" && BurnChart(h, { key: c.id, label: "Cycle 14", start: c.start, end: c.end, days, height: 160 }),
	})

export const example = { title: "A team's cycles", description: "Newest first. The running cycle opens with its burn-up; red marks a cycle planned past its capacity.", stage: "fill" }
