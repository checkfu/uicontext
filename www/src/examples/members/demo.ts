import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Redacted, Schema } from "effect"
import { Outcome, pending } from "../../../../src/domain/Outcome.ts"
import { Member, Members, PendingInvitation } from "../../../../src/Members.ts"
import { people, roles } from "../_shared/workspace.ts"

// Northwind Freight's 240 people, seen by Ben, an admin. Every change waits on a pretend server
// for half a second: a role change, a suspension, a removal, an invitation, a resend or a revoke. Admins can't
// make owners, so the owner's row is read-only, and removing the only owner isn't offered.

const start = people(240)

const Change = Schema.Union([
	Schema.TaggedStruct("Role", { person: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Remove", { person: Schema.String }),
	Schema.TaggedStruct("Suspend", { person: Schema.String, suspended: Schema.Boolean }),
	Schema.TaggedStruct("Invite", { email: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Resend", { invitation: Schema.String }),
	Schema.TaggedStruct("Revoke", { invitation: Schema.String }),
])

const Message = UiSchema.TaggedEnum({
	RequestedMembersChange: { request: Schema.String, change: Change },
	CompletedServer: { request: Schema.String, change: Change },
})

// Stands in for the server: waits, then answers.
const AskServer = Command.make("AskServer", { args: { request: Schema.String, change: Change } }, ({ request, change }) =>
	Effect.sleep("500 millis").pipe(Effect.as(Message.CompletedServer({ request, change }))),
)

const inviteCode = (n: number) => `https://northwind.example/join/${(n * 7919).toString(36)}k${(n * 104729).toString(36)}`

export const MembersDemo = Html.component({
	name: "MembersDemo",
	model: Schema.Struct({
		people: Schema.Array(Member),
		invitations: Schema.Array(PendingInvitation),
		invitation: Schema.NullOr(Schema.Redacted(Schema.String)),
		outcome: Schema.NullOr(Outcome),
		made: Schema.Number,
	}),
	message: Message,
}).make({
	init: () => ({
		people: start,
		invitations: [
			{ id: "inv-1", email: "priya.iyer@northwind.example", role: "member", sent: "Sent Nov 28 by Ben" },
			{ id: "inv-2", email: "jonas.berg@harbor.example", role: "guest", expired: true },
		],
		invitation: null,
		outcome: null,
		made: 0,
	}),
	update: {
		RequestedMembersChange: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(AskServer.make({ request, change })),
		CompletedServer: ($, { change }) => {
			switch (change._tag) {
				case "Role":
					return $.evolve({ outcome: null, people: (all) => all.map((p) => (p.id === change.person ? { ...p, role: change.role } : p)) })
				case "Suspend":
					return $.evolve({ outcome: null, people: (all) => all.map((p) => (p.id !== change.person ? p : change.suspended ? { ...p, suspended: true } : (({ suspended: _, ...rest }) => rest)(p))) })
				case "Remove":
					return $.evolve({ outcome: null, people: (all) => all.filter((p) => p.id !== change.person) })
				case "Invite": {
					const id = `inv-new-${$.model.made}`
					return $.evolve({
						outcome: null,
						made: (n) => n + 1,
						invitation: Redacted.make(inviteCode($.model.made + 3)),
						invitations: (all) => [{ id, role: change.role, sent: "Sent just now by you", ...(change.email === "" ? {} : { email: change.email }) }, ...all],
					})
				}
				case "Resend":
					return $.evolve({
						outcome: null,
						invitations: (all) => all.map((i) => (i.id === change.invitation ? { id: i.id, role: i.role, sent: "Sent again just now", ...(i.email === undefined ? {} : { email: i.email }) } : i)),
					})
				case "Revoke":
					return $.evolve({ outcome: null, invitations: (all) => all.filter((i) => i.id !== change.invitation) })
			}
		},
	},
	view: (h, model) =>
		Members(h, {
			props: {
				agentId: "members-demo",
				people: model.people,
				roles,
				me: "ben",
				// an admin changes anyone but the owner, and can't remove the owner
				editable: model.people.filter((p) => p.role !== "owner" && p.id !== "ben").map((p) => p.id),
				removable: model.people.filter((p) => p.role !== "owner").map((p) => p.id),
				suspendable: model.people.filter((p) => p.role !== "owner" && p.id !== "ben").map((p) => p.id),
				removeNote: "Their automations and connections go to you.",
				invitations: model.invitations,
				invite: { roles: ["member", "admin", "guest"], note: "An invitation link works once, for 7 days." },
				invitation: model.invitation,
				outcome: model.outcome,
			},
			onEmit: {
				RequestedRole: ({ person, role }) => Message.RequestedMembersChange({ request: person, change: { _tag: "Role", person, role } }),
				RequestedSuspend: ({ person }) => Message.RequestedMembersChange({ request: person, change: { _tag: "Suspend", person, suspended: true } }),
				RequestedRestore: ({ person }) => Message.RequestedMembersChange({ request: person, change: { _tag: "Suspend", person, suspended: false } }),
				RequestedRemove: ({ person }) => Message.RequestedMembersChange({ request: person, change: { _tag: "Remove", person } }),
				RequestedInvite: ({ email, role }) => Message.RequestedMembersChange({ request: "invite", change: { _tag: "Invite", email, role } }),
				RequestedResend: ({ invitation }) => Message.RequestedMembersChange({ request: invitation, change: { _tag: "Resend", invitation } }),
				RequestedRevoke: ({ invitation }) => Message.RequestedMembersChange({ request: invitation, change: { _tag: "Revoke", invitation } }),
			},
		}),
})

export const example = {
	title: "Members",
	description: "Search 240 people, change roles, suspend or remove someone, and invite, resend or revoke.",
	uses: "audit-log",
}
