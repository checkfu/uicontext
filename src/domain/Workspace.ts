import { Schema } from "effect"

// Where an agent's workspace stands, with no host.

export const WorkspaceStatus = Schema.Literals(["setup", "running", "waiting", "checks", "failed", "conflicts", "ready", "merged", "idle", "stopped"])
export type WorkspaceStatus = typeof WorkspaceStatus.Type
