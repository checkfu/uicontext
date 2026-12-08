import type { Html } from "effect/ui/html"
import { Teams } from "../../../../src/Teams.ts"

// a member sees every team and who's in it, and why they can't change them
export const ReadOnlyTeams = <M>(h: Html.H<M>) =>
	Teams(h, {
		key: "read-only",
		props: {
			teams: [
				{ id: "web", name: "Web", key: "WEB", members: ["ana", "bo"] },
				{ id: "mobile", name: "Mobile", key: "MOB", members: ["cy"] },
			],
			people: [{ id: "ana", name: "Ana Lima", kind: "person" }, { id: "bo", name: "Bo Chen", kind: "person" }, { id: "cy", name: "Cy Park", kind: "person" }],
			readOnly: "Only owners and admins manage teams.",
		},
	})

export const example = { title: "As a member", description: "With `readOnly`, the list stays, with the reason in place of the buttons.", order: 2 }
