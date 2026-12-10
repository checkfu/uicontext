import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import type { AccountWorkspace } from "../../../../src/AccountMenu.ts"
import { AppFrame, PageBar } from "../../../../src/AppFrame.ts"
import { EmptyState } from "../../../../src/States.ts"
import { sx } from "../../../../src/Sx.ts"

// The sidebar opens with the workspace menu: the workspace's mark and name, then who is signed in,
// the workspaces to switch to, the app's items in groups, and Sign out.

const styles = stylex.create({ frame: { inlineSize: "100%", blockSize: 420 } })

const workspaces: ReadonlyArray<AccountWorkspace> = [
	{ id: "harbor", name: "Harbor Labs", mark: "H", detail: "18 members" },
	{ id: "quarry", name: "Quarry Studio", mark: "Q", detail: "4 members" },
]

const Message = UiSchema.TaggedEnum({ Switched: { id: Schema.String }, Picked: { id: Schema.String }, SignedOut: {} })

export const WorkspaceMenu = Html.component({
	name: "WorkspaceMenuExample",
	model: Schema.Struct({ workspace: Schema.String, note: Schema.String }),
	message: Message,
}).make({
	init: () => ({ workspace: "harbor", note: "Open the menu at the top of the sidebar." }),
	update: {
		Switched: ($, { id }) => $.evolve({ workspace: id, note: `Switched to ${workspaces.find((w) => w.id === id)?.name ?? id}.` }),
		Picked: ($, { id }) => $.evolve({ note: `The app would open ${id}.` }),
		SignedOut: ($) => $.evolve({ note: "The app would sign you out." }),
	},
	view: (h, { workspace, note }) => {
		const current = workspaces.find((w) => w.id === workspace) ?? workspaces[0]!
		return h.div.attrs(sx(styles.frame)).children(
			AppFrame(h, {
				app: { name: current.name, mark: current.mark ?? "H", href: "#" },
				agentId: "app-frame-workspace",
				sections: [{ items: [{ id: "inbox", label: "Inbox", href: "#inbox", icon: "inbox", count: 2 }, { id: "issues", label: "My issues", href: "#issues", icon: "issues" }] }],
				current: "issues",
				account: {
					name: "Noor Haddad",
					meta: current.name,
					email: "noor@harbor.example",
					workspace: current,
					workspaces,
					items: [
						{ id: "preferences", label: "Preferences", shortcut: "G S", group: "you" },
						{ id: "workspace-settings", label: "Workspace settings", shortcut: "G K", group: "workspace" },
						{ id: "members", label: "Invite and manage members", group: "workspace" },
					],
					picked: (id) => Message.Picked({ id }),
					switched: (id) => Message.Switched({ id }),
					signOut: Message.SignedOut(),
				},
				main: [
					PageBar(h, { trail: [{ label: current.name, href: "#" }, { label: "My issues" }] }),
					EmptyState(h, { title: "Nothing assigned to you", hint: note }),
				],
			}),
		)
	},
})

export const example = { title: "Workspace menu", description: "With `account.workspace`, the sidebar's first row is the workspace menu. Items with a `group` run in groups.", stage: "fill", uses: "empty-state" }
