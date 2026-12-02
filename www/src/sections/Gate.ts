import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { Gate } from "../../../src/kit/Gate.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// Plan gates: a plan, an add-on, a limit reached, and a waitlist, as a card, a banner and one line.

const Message = UiSchema.TaggedEnum({ AskedAdmin: {}, JoinedWaitlist: {} })

/** The waitlist gate: its one step goes once the person has joined. */
const waitlist = (joined: boolean) => {
	const gate = {
		agentId: "gallery-gate-waitlist",
		feature: "Live voice",
		kind: "waitlist" as const,
		status: joined ? ("waitlisted" as const) : ("locked" as const),
		layout: "banner" as const,
	}
	return joined ? gate : { ...gate, action: { label: "Join the waitlist" } }
}

export const GateSection = Html.component({
	name: "GateSection",
	model: Schema.Struct({ asked: Schema.Boolean, waitlisted: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ asked: false, waitlisted: false }),
	update: {
		AskedAdmin: ($) => $.evolve({ asked: true }),
		JoinedWaitlist: ($) => $.evolve({ waitlisted: true }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Plan gate",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					Gate(h, {
						key: "plan",
						props: {
							agentId: "gallery-gate-plan",
							feature: "Private teams",
							kind: "plan",
							needs: "the Business plan",
							detail: "Your workspace is on Free. Business adds private teams, sub-teams and SAML.",
							status: model.asked ? "requested" : "locked",
							action: { label: "Ask an admin to upgrade" },
							secondary: { label: "Compare plans", href: "#plans" },
						},
						onEmit: { RequestedAction: () => Message.AskedAdmin(), RequestedSecondary: () => undefined },
					}),
					Gate(h, {
						key: "limit",
						props: {
							agentId: "gallery-gate-limit",
							feature: "Teams",
							kind: "limit",
							limit: { used: 3, limit: 3, unit: "teams" },
							detail: "Archive a team or move to a plan with more.",
							layout: "banner",
							action: { label: "See plans", href: "#plans" },
						},
					}),
					Gate(h, {
						key: "waitlist",
						props: waitlist(model.waitlisted),
						onEmit: { RequestedAction: () => Message.JoinedWaitlist(), RequestedSecondary: () => undefined },
					}),
					h.div.children(
						Gate(h, {
							key: "inline",
							props: {
								agentId: "gallery-gate-inline",
								feature: "Auto-apply",
								kind: "addon",
								needs: "the AI add-on",
								layout: "inline",
								action: { label: "Learn more", href: "#addons" },
							},
						}),
					),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
