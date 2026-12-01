import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Redacted, Schema } from "effect"
import { Member, Members } from "../../../src/kit/Members.ts"
import { Section } from "../Section.ts"

// K-MEMBERS: a workspace's people. Change Bo's role, remove someone (confirmed inline), or make an
// invitation link; the pretend server answers after a moment, and refuses to make anyone an Owner.

const Message = UiSchema.TaggedEnum({
	RequestedInvite: { email: Schema.String, role: Schema.String },
	CompletedInvite: { link: Schema.Redacted(Schema.String) },
	RequestedRole: { person: Schema.String, role: Schema.String },
	RequestedRemove: { person: Schema.String },
})

const MakeLink = Command.make("Gallery.makeInvitation", { args: { email: Schema.String } }, ({ email }) =>
	Effect.sleep("500 millis").pipe(
		Effect.as(
			Message.CompletedInvite({
				link: Redacted.make(`https://acme.example/join/inv-${email === "" ? "anyone" : "one"}?code=k7Qx2Lm9`),
			}),
		),
	),
)

const start: ReadonlyArray<Member> = [
	{ id: "u1", name: "Ana Lima", email: "ana@acme.example", role: "owner" },
	{ id: "u2", name: "Bo Chen", email: "bo@acme.example", role: "member" },
	{ id: "u3", name: "Dee Okafor", email: "dee@acme.example", role: "admin" },
	{ id: "a1", name: "Scout", role: "member", agent: true },
	{ id: "u4", name: "Cy Park", email: "cy@acme.example", role: "member", gone: "Removed" },
]

export const MembersSection = Html.component({
	name: "MembersSection",
	model: Schema.Struct({
		people: Schema.Array(Member),
		// a plain string so the section hydrates; `restore` keeps it out of history, and it is Redacted
		// in the message and the Members prop, so the message log never shows it
		invitation: Schema.NullOr(Schema.String),
		inviting: Schema.Boolean,
		error: Schema.NullOr(Schema.String),
	}),
	message: Message,
	restore: (model) => ({ ...model, invitation: null, inviting: false }),
}).make({
	init: () => ({ people: start, invitation: null, inviting: false, error: null }),
	update: {
		RequestedInvite: ($, { email }) =>
			$.evolve({ inviting: true, invitation: null, error: null }).run(MakeLink.make({ email })),
		CompletedInvite: ($, { link }) => $.evolve({ inviting: false, invitation: Redacted.value(link) }),
		RequestedRole: ($, { person, role }) =>
			role === "owner"
				? $.evolve({ error: "There's one Owner; transfer ownership from the Owner's own settings." })
				: $.evolve({ error: null, people: (all) => all.map((p) => (p.id === person ? { ...p, role } : p)) }),
		RequestedRemove: ($, { person }) =>
			$.evolve({ error: null, people: (all) => all.map((p) => (p.id === person ? { ...p, gone: "Removed" } : p)) }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Members and invitations",
			kit: "K-MEMBERS",
			note: "People and their roles. A role change is a native select; removal confirms inline (Keep is focused). An invitation is an optional email and a role; the app makes the link and it shows once, with Copy. Agents can invite, change roles and remove against the current state, and never read the link.",
			children: [
				Members(h, {
					props: {
						people: model.people,
						roles: [
							{ value: "owner", label: "Owner" },
							{ value: "admin", label: "Admin" },
							{ value: "member", label: "Member" },
						],
						me: "u1",
						editable: model.people.filter((p) => p.id !== "u1" && p.gone === undefined).map((p) => p.id),
						removable: model.people.filter((p) => p.id !== "u1").map((p) => p.id),
						removeNote: "Remove them? Their pages stay; they lose access.",
						invite: { roles: ["member", "admin"], note: "A link works once, for a week. Give an email to make it work only for that person." },
						invitation: model.invitation === null ? null : Redacted.make(model.invitation),
						inviting: model.inviting,
						error: model.error,
						agentId: "gallery-members",
					},
					onEmit: {
						RequestedInvite: ({ email, role }) => Message.RequestedInvite({ email, role }),
						RequestedRole: ({ person, role }) => Message.RequestedRole({ person, role }),
						RequestedRemove: ({ person }) => Message.RequestedRemove({ person }),
					},
				}),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
