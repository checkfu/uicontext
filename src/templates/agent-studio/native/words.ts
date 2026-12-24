import { formatMoney, formatNumber } from "../../../domain/Format.ts"
import type { WorkspaceStatus } from "../../../domain/Workspace.ts"
import type { Tone } from "../../../variants.ts"

// How the phone's screens say a workspace's state: its status in words and tone, what it's doing,
// its age and its cost.

export const statusWords: Record<WorkspaceStatus, string> = {
	setup: "Setting up",
	running: "Working",
	waiting: "Needs you",
	checks: "Checks running",
	failed: "Checks failed",
	conflicts: "Conflicts",
	ready: "Ready to merge",
	merged: "Merged",
	idle: "Idle",
	stopped: "Stopped",
}

export const statusTone = (status: WorkspaceStatus): Tone =>
	status === "waiting" || status === "conflicts" ? "warning"
		: status === "failed" ? "danger"
			: status === "ready" ? "success"
				: status === "running" || status === "setup" || status === "checks" ? "info"
					: "neutral"

/** "$4.20", "<$0.01". */
export const cost = (dollars: number) => {
	if (!Number.isFinite(dollars) || dollars < 0) return "—"
	if (dollars > 0 && dollars < 0.01) return "<$0.01"
	return formatMoney(dollars, "USD", { maximumFractionDigits: dollars < 100 ? 2 : 0, minimumFractionDigits: dollars < 100 ? 2 : 0 })
}

/** "12.4k" tokens. */
export const tokens = (n: number) => formatNumber(n, undefined, { notation: "compact", maximumFractionDigits: 1 })
