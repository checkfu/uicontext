import type { Html } from "effect/ui/html"
import { type BackgroundTask, BackgroundTasks } from "../../../../src/BackgroundTasks.ts"

export const TurnTasks = <M>(h: Html.H<M>, workspace: string, tasks: ReadonlyArray<BackgroundTask>, now: string, open: (task: string) => M, stop: () => M) =>
	BackgroundTasks(h, {
		key: workspace,
		props: { id: workspace, tasks, now, can: ["stop"] },
		onEmit: { RequestedOpen: ({ task }) => open(task), RequestedStop: () => stop() },
	})
