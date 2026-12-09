import { WorkspaceMap } from "../../../src/native/WorkspaceMap.ts"
import { scene } from "../demo.ts"

export default scene((h) => h.scroll.children(h.view.style({ paddingVertical: 12 }).children(WorkspaceMap(h, {
	props: {
		label: "Workspace map",
		kinds: [{ id: "form", label: "Form", tone: "info" }, { id: "workflow", label: "Workflow", tone: "neutral" }, { id: "app", label: "App", tone: "agent" }],
		columns: [
			{ label: "Forms", items: [{ id: "form:demo", kind: "form", label: "Demo requests", detail: "Form · 214 answers" }] },
			{ label: "Workflows", items: [{ id: "flow:intake", kind: "workflow", label: "Route demo requests", detail: "On · 5 steps" }, { id: "flow:digest", kind: "workflow", label: "Weekly pipeline digest", detail: "Draft · 4 steps", muted: true }] },
			{ label: "Apps", items: [{ id: "app:crm", kind: "app", label: "Sales CRM" }, { id: "app:chat", kind: "app", label: "Team chat" }] },
		],
		links: [
			{ from: "form:demo", to: "flow:intake", label: "starts", passive: "started by" },
			{ from: "flow:intake", to: "app:crm", label: "writes", passive: "written by" },
			{ from: "flow:intake", to: "app:chat", label: "writes", passive: "written by" },
			{ from: "flow:digest", to: "app:crm", label: "reads", passive: "read by" },
		],
	},
}))))
