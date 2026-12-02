import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { PullRequestCard } from "../../../src/kit/PullRequest.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// K-PR: pull requests an agent opened, open with checks, merged, and refused.

const Message = UiSchema.TaggedEnum({ Reviewed: {} })

export const PullRequestSection = Html.component({
	name: "PullRequestSection",
	model: Schema.Struct({ requested: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ requested: false }),
	update: { Reviewed: ($) => $.evolve({ requested: true }) },
	view: (h, model) =>
		Section(h, {
			title: "Pull request card",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					PullRequestCard(h, {
						key: "open",
						props: {
							id: "482",
							agentId: "gallery-pr-open",
							title: "Handle leads without an email domain",
							number: "#482",
							href: "#pr-482",
							repository: "acme/leads",
							head: "agent/fix-missing-domain",
							base: "main",
							state: "open",
							diff: { additions: 42, deletions: 7, files: 3 },
							checks: [
								{ name: "test", status: "passed" },
								{ name: "lint", status: "passed" },
								{ name: "deploy preview", status: "pending", href: "#preview" },
							],
							review: model.requested ? { state: "requested", text: "Waiting for Grace" } : { state: "none" },
							attribution: "Opened by the agent as Ada Lovelace",
							owner: { label: "Session: fix the failing test", href: "#session" },
							can: ["review"],
						},
						onEmit: { RequestedReview: () => Message.Reviewed(), RequestedMerge: () => undefined, RequestedRerun: () => undefined },
					}),
					PullRequestCard(h, {
						key: "merged",
						props: {
							id: "479",
							agentId: "gallery-pr-merged",
							title: "Add the company size to new contacts",
							number: "#479",
							href: "#pr-479",
							repository: "acme/leads",
							head: "agent/company-size",
							base: "main",
							state: "merged",
							diff: { additions: 118, deletions: 12, files: 6 },
							checks: [
								{ name: "test", status: "passed" },
								{ name: "lint", status: "passed" },
							],
							review: { state: "approved", text: "Grace approved" },
							attribution: "Opened by the agent as Ada Lovelace",
							can: [],
						},
						onEmit: { RequestedReview: () => Message.Reviewed(), RequestedMerge: () => undefined, RequestedRerun: () => undefined },
					}),
					PullRequestCard(h, {
						key: "refused",
						props: {
							id: "x",
							agentId: "gallery-pr-refused",
							title: "Bump the payment SDK",
							repository: "acme/payments",
							state: "refused",
							reason: "This repository isn't granted to the agent. An admin can grant it in Settings.",
							can: [],
						},
						onEmit: { RequestedReview: () => Message.Reviewed(), RequestedMerge: () => undefined, RequestedRerun: () => undefined },
					}),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
