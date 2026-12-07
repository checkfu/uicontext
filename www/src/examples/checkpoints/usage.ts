import type { Html } from "effect/ui/html"
import { type Checkpoint, Checkpoints } from "../../../../src/Checkpoints.ts"

export const WorkspaceCheckpoints = <M>(h: Html.H<M>, workspace: string, checkpoints: ReadonlyArray<Checkpoint>, restore: (checkpoint: string) => M, fork: (checkpoint: string) => M) =>
	Checkpoints(h, {
		props: { id: workspace, checkpoints, current: checkpoints.at(-1)?.id ?? null, can: ["restore", "fork"] },
		onEmit: { RequestedRestore: ({ checkpoint }) => restore(checkpoint), RequestedFork: ({ checkpoint }) => fork(checkpoint) },
	})
