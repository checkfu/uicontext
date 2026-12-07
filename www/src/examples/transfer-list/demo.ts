import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { type TransferItem, TransferList } from "../../../../src/TransferList.ts"

const styles = stylex.create({
	stack: { display: "grid", gap: space.md, inlineSize: "min(100%, 44rem)" },
	note: { margin: 0, color: color.muted, fontSize: font.sm },
})

const permissions: ReadonlyArray<TransferItem> = [
	{ id: "issues.read", label: "View issues", description: "See issues and their comments" },
	{ id: "issues.write", label: "Edit issues", description: "Create, edit and close issues" },
	{ id: "issues.delete", label: "Delete issues", description: "Remove issues for good" },
	{ id: "projects.read", label: "View projects", description: "See projects and their updates" },
	{ id: "projects.write", label: "Edit projects", description: "Change a project's lead, dates and status" },
	{ id: "members.invite", label: "Invite members", description: "Send invitations to the workspace" },
	{ id: "members.remove", label: "Remove members", description: "Take people out of the workspace" },
	{ id: "billing.read", label: "View billing", description: "See invoices and the plan" },
	{ id: "billing.write", label: "Manage billing", description: "Change the plan and payment method" },
	{ id: "settings.write", label: "Workspace settings", description: "Rename the workspace, set its domain" },
	{ id: "api.keys", label: "API keys", description: "Create and revoke keys" },
	{ id: "audit.read", label: "Audit log", description: "See who did what, and when" },
]

const Message = UiSchema.TaggedEnum({ Granted: { chosen: Schema.Array(Schema.String) } })

export const RolePermissions = Html.component({
	name: "RolePermissions",
	model: Schema.Struct({ granted: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ granted: ["issues.read", "projects.read"] }),
	update: { Granted: ($, { chosen }) => $.evolve({ granted: chosen }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.stack)).children(
			TransferList(h, {
				props: { items: permissions, chosen: model.granted, titles: ["Available", "Granted to Editors"], id: "role" },
				onEmit: { RequestedChange: ({ chosen }) => Message.Granted({ chosen }) },
			}),
			h.p.attrs(sx(styles.note)).children(`Editors can do ${model.granted.length} of ${permissions.length} things.`),
		),
})

export const example = { title: "Role permissions", description: "Tick what a role may do and move it across; double-click or Enter moves one." }
