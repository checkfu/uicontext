import type { Html } from "effect/ui/html"
import { type Goal, goalHealth, goalProgress, GoalTree, goalTree, type Health, parentProblem } from "../../../../src/GoalTree.ts"

// each record reports its own health and how much of it is done; the app looks them up
export interface Work {
	readonly health: (record: string) => Health | undefined
	readonly progress: (record: string) => { readonly done: number; readonly total: number } | undefined
}

// every goal under its parent, each a link to its page
export const Goals = <M>(h: Html.H<M>, goals: ReadonlyArray<Goal>, work: Work) =>
	GoalTree(h, {
		goals: goalTree(goals).map(({ goal, depth }) => ({
			id: goal.id, name: goal.name, depth, href: `/goals/${goal.id}`,
			rollUp: goalHealth(goal, work.health, goals),
			progress: goalProgress(goal, work.progress, goals),
		})),
	})

// before moving a goal under another: "missing", "loop", or null when it can go there
export const canMove = (goals: ReadonlyArray<Goal>, id: string, parent: string | null) => parentProblem(goals, id, parent) === null
