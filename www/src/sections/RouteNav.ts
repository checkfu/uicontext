import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { RouteNav } from "../../../src/kit/RouteNav.ts"
import { Section } from "../Section.ts"

export const RouteNavSection = Html.component({ name: "RouteNavSection", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ({ model }) => model,
	view: (h) =>
		Section(h, {
			title: "Route navigation",
			children: [RouteNav(h, {
				label: "Settings",
				current: "members",
				items: [
					{ id: "general", label: "General", href: "#general" },
					{ id: "members", label: "Members", href: "#members" },
					{ id: "billing", label: "Billing", href: "#billing" },
					{ id: "integrations", label: "Integrations", href: "#integrations" },
					{ id: "security", label: "Security", href: "#security" },
				],
			})],
		}),
})
