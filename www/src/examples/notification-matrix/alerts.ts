import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { NotificationMatrix } from "../../../../src/NotificationMatrix.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 40rem)" } })

// a team's alert routing: which alerts page whom, by severity
export const AlertRouting = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		NotificationMatrix(h, {
			key: "alerts",
			props: {
				id: "alerts",
				label: "Payments team alerts",
				channels: [
					{ id: "page", name: "Page on-call" },
					{ id: "room", name: "Team room" },
					{ id: "email", name: "Email" },
				],
				groups: [
					{
						name: "Critical",
						events: [
							{ id: "down", label: "Checkout is down", locked: { page: "Critical alerts always page" } },
							{ id: "errors", label: "Error rate over 5%", locked: { page: "Critical alerts always page" } },
						],
					},
					{
						name: "Warning",
						events: [
							{ id: "latency", label: "Slow responses", hint: "p95 over 800 ms for 10 minutes" },
							{ id: "queue", label: "Refund queue backing up" },
						],
					},
					{ name: "Info", events: [{ id: "deploy", label: "Deploys" }, { id: "dependency", label: "A dependency changed" }] },
				],
				value: { down: ["page", "room"], errors: ["page", "room"], latency: ["room"], queue: ["room", "email"], deploy: ["room"], dependency: [] },
			},
			onEmit: { RequestedChange: () => undefined },
		}),
	)

export const example = { title: "Alert routing", description: "The same grid for a team: alerts by severity, sent to whoever is on call, a room, or email. No channel has cadences, so there's no How often row.", order: 1 }
