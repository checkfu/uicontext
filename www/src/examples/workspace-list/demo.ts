import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { arrangeWorkspaces, defaultWorkspaceDisplay, dueToArchive, statusGroupName, WorkspaceDisplay, WorkspaceDisplayMenu, WorkspaceList } from "../../../../src/WorkspaceList.ts"
import { sampleNow, sampleWorkspaces } from "../_shared/workspaces.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, weight } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Parallel agents",
	description: "Two repositories, one workspace in each state. Pick one, or press Alt+Down and Alt+Up from anywhere. Hover a row to mark it done or archive it; Undo brings it back. Select picks several to archive at once. Display groups them by repository or status, folds the working agents, and archives finished ones after a while.",
}

const Message = UiSchema.TaggedEnum({
	RequestedOpenList: { workspace: Schema.String },
	RequestedArchiveList: { workspace: Schema.String },
	RequestedDoneList: { workspace: Schema.String },
	ChangedDisplay: { display: WorkspaceDisplay },
	RequestedNewList: { group: Schema.String },
	RequestedToggleGroupList: { group: Schema.String, collapsed: Schema.Boolean },
	ClickedUndo: {},
	ClickedSelect: {},
	RequestedPickList: { workspace: Schema.String, picked: Schema.Boolean },
	ClickedArchivePicked: {},
})

// the rows are links: an app's router opens them; here a click on one is followed instead
const FollowRowLinks = Subscription.make("example-workspace-links", null, () =>
	Stream.callback<typeof Message.Type>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const clicked = (event: MouseEvent) => {
					const anchor = event.composedPath().find((t): t is HTMLAnchorElement => t instanceof HTMLAnchorElement)
					const href = anchor?.getAttribute("href") ?? ""
					if (href.startsWith("#workspace-")) Queue.offerUnsafe(queue, Message.RequestedOpenList({ workspace: href.slice("#workspace-".length) }))
				}
				document.addEventListener("click", clicked)
				return clicked
			}),
			(clicked) => Effect.sync(() => document.removeEventListener("click", clicked)),
		)))

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 18rem)" },
	bar: { display: "flex", alignItems: "center", justifyContent: "space-between", paddingInlineStart: space.md, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	side: { padding: space.sm, borderRadius: corner.card, backgroundColor: color.raised, borderWidth: 1, borderStyle: "solid", borderColor: color.line },
	status: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, margin: 0, minBlockSize: 28, fontSize: font.sm, color: color.muted },
	tools: { display: "flex", alignItems: "center", gap: space.xs },
	// 44px tall for a finger
	undo: { minBlockSize: { default: null, "@media (pointer: coarse)": 44 }, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: font.sm, fontWeight: 600, cursor: "pointer", textDecoration: "underline" },
})

export const ParallelAgents = Html.component({
	name: "ParallelAgents",
	model: Schema.Struct({
		current: Schema.String,
		display: WorkspaceDisplay,
		collapsed: Schema.Array(Schema.String),
		/** put away by hand (done or archived): the last one can come back */
		away: Schema.Array(Schema.String),
		last: Schema.NullOr(Schema.String),
		read: Schema.Array(Schema.String),
		said: Schema.String,
		/** picking several: the ids picked, or null when not picking */
		picked: Schema.NullOr(Schema.Array(Schema.String)),
	}),
	message: Message,
}).make({
	init: () => ({ current: "dark-mode", display: defaultWorkspaceDisplay, collapsed: [], away: [], last: null, read: [], said: "", picked: null }),
	subscriptions: () => [FollowRowLinks],
	update: {
		// opening a workspace reads it
		RequestedOpenList: ($, { workspace }) => $.evolve({ current: workspace, said: "", read: (r) => [...r, workspace] }),
		RequestedArchiveList: ($, { workspace }) => $.evolve({ away: (a) => [...a, workspace], last: workspace, said: `Archived “${sampleWorkspaces.find((w) => w.id === workspace)?.title ?? ""}”.` }),
		RequestedDoneList: ($, { workspace }) => $.evolve({ away: (a) => [...a, workspace], last: workspace, said: `Marked “${sampleWorkspaces.find((w) => w.id === workspace)?.title ?? ""}” done.` }),
		ClickedUndo: ($) => {
			const last = $.model.last
			return last === null ? $.model : $.evolve({ away: (a) => a.filter((id) => id !== last), last: null, said: "" })
		},
		ChangedDisplay: ($, { display }) => {
			const archived = dueToArchive(sampleWorkspaces, display.archiveAfter, sampleNow).filter((id) => !$.model.away.includes(id))
			return $.evolve({ display, said: archived.length === 0 ? "" : `Archived ${archived.length} finished.`, last: null })
		},
		RequestedNewList: ($, { group }) => $.evolve({ said: `New workspace in ${sampleWorkspaces.find((w) => w.repo === group)?.repoName ?? group}.` }),
		ClickedSelect: ($) => $.evolve({ picked: (p) => (p === null ? [] : null) }),
		RequestedPickList: ($, { workspace, picked }) => $.evolve({ picked: (p) => (p === null ? null : picked ? [...p, workspace] : p.filter((id) => id !== workspace)) }),
		ClickedArchivePicked: ($) => {
			const picked = $.model.picked ?? []
			return picked.length === 0 ? $.model : $.evolve({ away: (a) => [...a, ...picked], picked: null, last: null, said: `Archived ${picked.length === 1 ? "1 workspace" : `${picked.length} workspaces`}.` })
		},
		RequestedToggleGroupList: ($, { group, collapsed }) => $.evolve({ collapsed: (c) => (collapsed ? [...c, group] : c.filter((g) => g !== group)) }),
	},
	view: (h, model) => {
		const gone = new Set([...model.away, ...dueToArchive(sampleWorkspaces, model.display.archiveAfter, sampleNow)])
		const rows = sampleWorkspaces.filter((w) => !gone.has(w.id)).map((w) => (model.read.includes(w.id) ? { ...w, unread: false } : w))
		const groups = arrangeWorkspaces(rows, model.display, { statusName: statusGroupName, allName: "Workspaces", collapsed: new Set(model.collapsed) })
		return h.div.attrs(sx(styles.frame)).children(
			h.div.attrs(sx(styles.side)).children(
				h.div.attrs(sx(styles.bar)).children("Workspaces", h.span.attrs(sx(styles.tools)).children(
					h.button.attrs({ type: "button", "aria-pressed": `${model.picked !== null}`, ...sx(styles.undo) }).on("click", Message.ClickedSelect()).children(model.picked === null ? "Select" : "Done"),
					WorkspaceDisplayMenu(h, { key: "display", display: model.display, onChange: (display) => Message.ChangedDisplay({ display }) }),
				)),
				WorkspaceList(h, {
					props: { label: "Workspaces", groups, current: model.current, can: ["done", "archive"], display: model.display, newShortcut: "n", agentId: "example-workspace-list", ...(model.picked === null ? {} : { selected: model.picked }) },
					onEmit: {
						RequestedOpen: ({ workspace }) => Message.RequestedOpenList({ workspace }),
						RequestedArchive: ({ workspace }) => Message.RequestedArchiveList({ workspace }),
						RequestedDone: ({ workspace }) => Message.RequestedDoneList({ workspace }),
						RequestedNew: ({ group }) => Message.RequestedNewList({ group }),
						RequestedToggleGroup: ({ group, collapsed }) => Message.RequestedToggleGroupList({ group, collapsed }),
						RequestedPick: ({ workspace, picked }) => Message.RequestedPickList({ workspace, picked }),
					},
				}),
			),
			h.p.attrs({ role: "status", ...sx(styles.status) }).children(
				model.picked === null ? model.said : model.picked.length === 0 ? "Pick workspaces" : `${model.picked.length} picked`,
				model.picked !== null && model.picked.length > 0 && h.button.attrs({ type: "button", ...sx(styles.undo) }).on("click", Message.ClickedArchivePicked()).children("Archive"),
				model.last !== null && h.button.attrs({ type: "button", ...sx(styles.undo) }).on("click", Message.ClickedUndo()).children("Undo"),
			),
		)
	},
})
