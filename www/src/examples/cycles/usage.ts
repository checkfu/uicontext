import type { Html } from "effect/ui/html"
import { type CycleEntry, CyclePanel, CycleTimeline, timelineOrder } from "../../../../src/Cycles.ts"

// add up your own records into each cycle's totals: in scope, under way, done
interface Sprint { readonly id: string; readonly number: number; readonly starts: string; readonly ends: string; readonly points: { readonly planned: number; readonly doing: number; readonly done: number } }
const toEntry = (s: Sprint): CycleEntry => ({ id: s.id, number: s.number, start: s.starts, end: s.ends, totals: { scope: s.points.planned, started: s.points.doing, completed: s.points.done } })

export const Cycles = <M>(h: Html.H<M>, sprints: ReadonlyArray<Sprint>, now: string) =>
	CycleTimeline(h, { label: "Cycles", cycles: timelineOrder(sprints.map(toEntry)), now, href: (c) => `/cycles/${c.id}` })

export const Panel = <M>(h: Html.H<M>, sprint: Sprint, now: string) => CyclePanel(h, { cycle: toEntry(sprint), now, days: [] })
