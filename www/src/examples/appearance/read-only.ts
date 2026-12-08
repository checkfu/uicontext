import type { Html } from "effect/ui/html"
import { Appearance } from "../../../../src/Appearance.ts"

// A member: the workspace's look shows, locked, with who can change it. Their own picks still work.

export const AsAMember = <M>(h: Html.H<M>) =>
	Appearance(h, {
		props: {
			workspace: { theme: "midnight", scheme: "dark", density: "compact" },
			personal: { scheme: "workspace", density: "comfortable" },
			themes: ["default", "midnight", "slate", "paper"],
			readOnly: "Only owners and admins can change this.",
		},
	})

export const example = {
	title: "As a member",
	description: "`readOnly` locks the workspace's look and says why. Their own picks still work.",
	order: 2,
}
