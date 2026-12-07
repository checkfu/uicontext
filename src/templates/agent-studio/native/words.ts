import { formatMoney, formatNumber } from "../../../domain/Format.ts"
import type { WorkspaceStatus } from "../../../domain/Workspace.ts"
import type { Tone } from "../../../variants.ts"
import { currentCall, diffSize, statusOf, type Workspace } from "../domain/Workspace.ts"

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

const doing = { read: "Reading", search: "Searching", list: "Listing", edit: "Editing", create: "Creating", delete: "Deleting", run: "Running", fetch: "Fetching", browse: "Opening", think: "Thinking", other: "Calling" } as const

/** The line under a workspace's title: what its agent does now, or what it waits on. */
export const activityOf = (w: Workspace): string => {
	const status = statusOf(w)
	const call = currentCall(w)
	const failed = w.pullRequest?.checks.find((c) => c.status === "failed")
	if (status === "running" && call !== undefined) return `${call.label ?? doing[call.kind]} ${call.target.split("/").at(-1) ?? call.target}`
	if (status === "waiting" && w.gate !== null) return w.gate.title
	if (status === "failed" && failed !== undefined) return `${failed.name} failed`
	if (status === "conflicts") return `Conflicts with ${w.base}`
	if (status === "ready" || status === "merged") return `#${w.pullRequest?.number ?? ""}`
	return w.branch
}

/** "+297 −2", or nothing for no change. */
export const sizeText = (w: Workspace) => {
	const { additions, deletions } = diffSize(w)
	return additions + deletions === 0 ? "" : `+${additions} −${deletions}`
}

/** "now", "5m", "3h", "2d". */
export const ago = (at: string, now: string) => {
	const ms = Date.parse(now) - Date.parse(at)
	if (!Number.isFinite(ms) || ms < 60_000) return "now"
	if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m`
	if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h`
	return `${Math.floor(ms / 86_400_000)}d`
}

/** "$4.20", "<$0.01". */
export const cost = (dollars: number) => {
	if (!Number.isFinite(dollars) || dollars < 0) return "—"
	if (dollars > 0 && dollars < 0.01) return "<$0.01"
	return formatMoney(dollars, "USD", { maximumFractionDigits: dollars < 100 ? 2 : 0, minimumFractionDigits: dollars < 100 ? 2 : 0 })
}

/** "12.4k" tokens. */
export const tokens = (n: number) => formatNumber(n, undefined, { notation: "compact", maximumFractionDigits: 1 })
