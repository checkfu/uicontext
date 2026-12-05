import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { OrgChart } from "../../../../src/OrgChart.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "100%" } })

// an orchestrator and the agents it hands work to, started on the one that's stuck
export const AgentTeam = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		OrgChart(h, {
			key: "agents",
			props: {
				id: "agents",
				label: "Release agents",
				value: "tests",
				depth: 1,
				people: [
					{ id: "lead", name: "Orchestrator", title: "Plans the release", manager: null, note: "Running" },
					{ id: "code", name: "Coder", title: "Writes the changes", manager: "lead", note: "Done" },
					{ id: "review", name: "Reviewer", title: "Reads every diff", manager: "lead", note: "Waiting" },
					{ id: "qa", name: "QA", title: "Checks the build", manager: "lead", note: "Running" },
					{ id: "tests", name: "Test runner", title: "Runs the suites", manager: "qa", note: "Stuck on a flaky test" },
					{ id: "shots", name: "Screenshotter", title: "Compares pages", manager: "qa", note: "Done" },
					{ id: "notes", name: "Writer", title: "Drafts release notes", manager: "lead", note: "Queued" },
				],
			},
		}),
	)

export const example = { title: "An agent team", description: "depth: 1 would show the orchestrator alone, but value starts on an agent deeper down and opens the way to it.", order: 1 }
