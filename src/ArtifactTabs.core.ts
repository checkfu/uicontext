import { labels, type LabelOwner } from "./locale/labels.ts"
import { artifactTabsLabels } from "./locale/en/artifactTabs.ts"

const { t } = labels(artifactTabsLabels)

// Artifact Tabs' core, on any host. What a conversation made, open as tabs beside it. The first
// tab, Made here, lists everything the conversation made, newest first; opening one (from that list
// or from a card in the conversation) gives it a tab of its own, which the person closes again.
// The open tabs and the shown one are the caller's: these say what each request does to them.

/** The first tab's id: the list of what the conversation made. It never closes. */
export const MADE_HERE = "made-here"

/** Where an artifact is in its life: as Artifact's statuses. */
export type MadeStatus = "generating" | "ready" | "draft" | "failed" | "blocked" | "deleted" | "unavailable"

/** One thing the conversation made. */
export interface MadeArtifact {
	readonly id: string
	readonly title: string
	/** what it is, for its mark: document, page, report, spreadsheet, chart, image, pull-request, code… */
	readonly kind: string
	/** one short line under the title: "Version 3", "#512, open" */
	readonly detail?: string | undefined
	/** ready when left out */
	readonly status?: MadeStatus | undefined
	/** when it was made or last changed (ISO); the newest lists first */
	readonly at?: string | undefined
}

/** The open tabs, in the person's order, and the shown one: `MADE_HERE` or an open id. */
export interface ArtifactTabsState {
	readonly open: ReadonlyArray<string>
	readonly current: string
}

export const noArtifactTabs: ArtifactTabsState = { open: [], current: MADE_HERE }

/** Something still being made, or gone, has nothing to show in a tab. */
export const opens = (artifact: MadeArtifact): boolean => artifact.status === undefined || artifact.status === "ready" || artifact.status === "draft"

/** `id` shown, in a tab of its own: a new one at the end, or the one it already has. */
export const openArtifact = (state: ArtifactTabsState, id: string): ArtifactTabsState =>
	id === MADE_HERE ? { ...state, current: MADE_HERE } : { open: state.open.includes(id) ? state.open : [...state.open, id], current: id }

/** Another tab shown; one that isn't open changes nothing. */
export const showArtifact = (state: ArtifactTabsState, id: string): ArtifactTabsState =>
	id === MADE_HERE || state.open.includes(id) ? { ...state, current: id } : state

/** `id`'s tab closed. When it was shown, its neighbour after it shows, else the one before, else Made here. */
export const closeArtifact = (state: ArtifactTabsState, id: string): ArtifactTabsState => {
	const at = state.open.indexOf(id)
	if (at === -1) return state
	const open = state.open.filter((other) => other !== id)
	return { open, current: state.current !== id ? state.current : (open[at] ?? open[at - 1] ?? MADE_HERE) }
}

/** `id`'s tab moved to `index` among the open ones. */
export const moveArtifact = (state: ArtifactTabsState, id: string, index: number): ArtifactTabsState => {
	if (!state.open.includes(id)) return state
	const rest = state.open.filter((other) => other !== id)
	const to = Math.max(0, Math.min(rest.length, index))
	return { ...state, open: [...rest.slice(0, to), id, ...rest.slice(to)] }
}

/** What the conversation made, newest first; what has no time keeps its place after those that do. */
export const madeOrder = (made: ReadonlyArray<MadeArtifact>): ReadonlyArray<MadeArtifact> =>
	made
		.map((artifact, index) => ({ artifact, index }))
		.sort((a, b) => {
			const x = a.artifact.at
			const y = b.artifact.at
			if (x === undefined || y === undefined) return x === y ? a.index - b.index : x === undefined ? 1 : -1
			return x === y ? a.index - b.index : x < y ? 1 : -1
		})
		.map(({ artifact }) => artifact)

/**
 * The tabs to draw: the open ones that still exist and can show, in order, and the shown one, which
 * falls back to Made here when its artifact went away.
 */
export const tabsOf = (made: ReadonlyArray<MadeArtifact>, state: ArtifactTabsState): { readonly tabs: ReadonlyArray<MadeArtifact>; readonly current: string } => {
	const tabs = state.open.flatMap((id) => {
		const artifact = made.find((a) => a.id === id)
		return artifact !== undefined && opens(artifact) ? [artifact] : []
	})
	return { tabs, current: tabs.some((a) => a.id === state.current) ? state.current : MADE_HERE }
}

const statusWord = (from: LabelOwner, status: MadeStatus | undefined): string | null => {
	switch (status) {
		case "generating": return t(from, "artifactTabs.generating")
		case "draft": return t(from, "artifactTabs.draft")
		case "failed": return t(from, "artifactTabs.failed")
		case "blocked": return t(from, "artifactTabs.blocked")
		case "deleted": return t(from, "artifactTabs.deleted")
		case "unavailable": return t(from, "artifactTabs.unavailable")
		default: return null
	}
}

/** The line under a title in Made here: its detail, and its status when it's worth saying; "" for neither. */
export const madeDetail = (from: LabelOwner, artifact: MadeArtifact): string =>
	[artifact.detail, statusWord(from, artifact.status)].filter((x) => x !== undefined && x !== null).join(" · ")
