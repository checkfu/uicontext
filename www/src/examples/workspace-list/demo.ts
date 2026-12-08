import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { WorkspaceGroup, WorkspaceList } from "../../../../src/WorkspaceList.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Parallel agents",
	description: "Two repositories, one workspace in each state. Pick one, or press Alt+Down and Alt+Up from anywhere; hover a row to archive it, and Undo brings it back.",
}

const initial: ReadonlyArray<WorkspaceGroup> = [
	{
		id: "web", name: "fieldwork/web", workspaces: [
			{ id: "dark-mode", title: "Dark mode for settings", branch: "maya/settings-dark-mode", href: "#workspace-dark-mode", status: "running", activity: "Editing SettingsPage.tsx", additions: 36, deletions: 6, age: "now" },
			{ id: "invoices", title: "Paginate the invoices table", branch: "maya/invoices-paging", href: "#workspace-invoices", status: "failed", activity: "Unit tests failed", additions: 28, deletions: 1, age: "51m" },
			{ id: "onboarding", title: "Shorter onboarding copy", branch: "maya/onboarding-copy", href: "#workspace-onboarding", status: "setup", age: "now" },
			{ id: "date-picker", title: "Fix the date picker’s time zone", branch: "maya/date-picker-zone", href: "#workspace-date-picker", status: "merged", activity: "Merged #505", additions: 3, deletions: 1, age: "21h" },
		],
	},
	{
		id: "api", name: "fieldwork/api", workspaces: [
			{ id: "audit", title: "Export the audit log as CSV", branch: "maya/audit-export", href: "#workspace-audit", status: "waiting", activity: "Needs you · Run a database migration", unread: true, additions: 17, deletions: 0, age: "14m" },
			{ id: "webhooks", title: "Retry webhook deliveries", branch: "maya/webhook-retries", href: "#workspace-webhooks", status: "ready", activity: "Ready to merge #509", additions: 26, deletions: 2, age: "1h" },
			{ id: "config", title: "Move settings into config", branch: "maya/config", href: "#workspace-config", status: "conflicts", activity: "Conflicts with main", additions: 41, deletions: 19, age: "3h" },
			{ id: "reminders", title: "Why do reminders send twice?", branch: "maya/reminders-question", href: "#workspace-reminders", status: "idle", unread: true, owner: "Sam Ortiz", age: "38m" },
		],
	},
]

const Message = UiSchema.TaggedEnum({
	RequestedOpenList: { workspace: Schema.String },
	RequestedArchiveList: { workspace: Schema.String },
	RequestedNewList: { group: Schema.String },
	RequestedToggleGroupList: { group: Schema.String, collapsed: Schema.Boolean },
	ClickedUndo: {},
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
	side: { padding: space.sm, borderRadius: corner.card, backgroundColor: color.raised, borderWidth: 1, borderStyle: "solid", borderColor: color.line },
	status: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, margin: 0, minBlockSize: 28, fontSize: font.sm, color: color.muted },
	undo: { borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: font.sm, fontWeight: 600, cursor: "pointer", textDecoration: "underline" },
})

export const ParallelAgents = Html.component({
	name: "ParallelAgents",
	model: Schema.Struct({
		groups: Schema.Array(WorkspaceGroup),
		current: Schema.String,
		archived: Schema.NullOr(Schema.Struct({ group: Schema.String, index: Schema.Number, workspace: Schema.String })),
		said: Schema.String,
	}),
	message: Message,
}).make({
	init: () => ({ groups: initial, current: "dark-mode", archived: null, said: "" }),
	subscriptions: () => [FollowRowLinks],
	update: {
		// opening a workspace reads it
		RequestedOpenList: ($, { workspace }) => $.evolve({
			current: workspace, said: "",
			groups: (gs) => gs.map((g) => ({ ...g, workspaces: g.workspaces.map((w) => (w.id === workspace ? { ...w, unread: false } : w)) })),
		}),
		RequestedArchiveList: ($, { workspace }) => {
			const group = $.model.groups.find((g) => g.workspaces.some((w) => w.id === workspace))
			if (group === undefined) return $.model
			return $.evolve({
				archived: { group: group.id, index: group.workspaces.findIndex((w) => w.id === workspace), workspace },
				said: `Archived “${group.workspaces.find((w) => w.id === workspace)?.title ?? ""}”.`,
				groups: (gs) => gs.map((g) => ({ ...g, workspaces: g.workspaces.filter((w) => w.id !== workspace) })),
			})
		},
		ClickedUndo: ($) => {
			const archived = $.model.archived
			const row = archived === null ? undefined : initial.flatMap((g) => g.workspaces).find((w) => w.id === archived.workspace)
			if (archived === null || row === undefined) return $.model
			return $.evolve({
				archived: null, said: "",
				groups: (gs) => gs.map((g) => (g.id === archived.group ? { ...g, workspaces: [...g.workspaces.slice(0, archived.index), row, ...g.workspaces.slice(archived.index)] } : g)),
			})
		},
		RequestedNewList: ($, { group }) => $.evolve({ said: `New workspace in ${$.model.groups.find((g) => g.id === group)?.name ?? group}.` }),
		RequestedToggleGroupList: ($, { group, collapsed }) => $.evolve({ groups: (gs) => gs.map((g) => (g.id === group ? { ...g, collapsed } : g)) }),
	},
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(
		h.div.attrs(sx(styles.side)).children(WorkspaceList(h, {
			props: { label: "Workspaces", groups: model.groups, current: model.current, archivable: true, newShortcut: "n", agentId: "example-workspace-list" },
			onEmit: {
				RequestedOpen: ({ workspace }) => Message.RequestedOpenList({ workspace }),
				RequestedArchive: ({ workspace }) => Message.RequestedArchiveList({ workspace }),
				RequestedNew: ({ group }) => Message.RequestedNewList({ group }),
				RequestedToggleGroup: ({ group, collapsed }) => Message.RequestedToggleGroupList({ group, collapsed }),
			},
		})),
		h.p.attrs({ role: "status", ...sx(styles.status) }).children(
			model.said,
			model.archived !== null && h.button.attrs({ type: "button", ...sx(styles.undo) }).on("click", Message.ClickedUndo()).children("Undo"),
		),
	),
})
