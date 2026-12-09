import { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { MapColumn, MapKind, MapLink } from "../../../../src/domain/WorkspaceMap.ts"
import { WorkspaceMap } from "../../../../src/WorkspaceMap.ts"

// A small team's workspace: two forms start three workflows, which write to a table and two apps.
// Point at a part to see what it touches; narrow the window and it reads as a list.

const kinds: ReadonlyArray<MapKind> = [
	{ id: "form", label: "Form", tone: "info" },
	{ id: "workflow", label: "Workflow", tone: "neutral" },
	{ id: "table", label: "Table", tone: "success" },
	{ id: "app", label: "App", tone: "agent" },
]

const columns: ReadonlyArray<MapColumn> = [
	{ label: "Forms", items: [
		{ id: "form:demo", kind: "form", label: "Demo requests", detail: "Form · 214 answers" },
		{ id: "form:event", kind: "form", label: "Event sign-up", detail: "Form · 58 answers" },
	] },
	{ label: "Workflows", items: [
		{ id: "flow:intake", kind: "workflow", label: "Route demo requests", detail: "On · 5 steps" },
		{ id: "flow:guests", kind: "workflow", label: "Event guests to a table", detail: "On · 3 steps" },
		{ id: "flow:digest", kind: "workflow", label: "Weekly pipeline digest", detail: "Draft · 4 steps", muted: true },
	] },
	{ label: "Tables and apps", items: [
		{ id: "table:guests", kind: "table", label: "Guests", detail: "Table · 58 records" },
		{ id: "app:crm", kind: "app", label: "Sales CRM", detail: "App" },
		{ id: "app:chat", kind: "app", label: "Team chat", detail: "App" },
	] },
]

const links: ReadonlyArray<MapLink> = [
	{ from: "form:demo", to: "flow:intake", label: "starts", passive: "started by" },
	{ from: "form:event", to: "flow:guests", label: "starts", passive: "started by" },
	{ from: "flow:intake", to: "app:crm", label: "writes", passive: "written by" },
	{ from: "flow:intake", to: "app:chat", label: "writes", passive: "written by" },
	{ from: "flow:guests", to: "table:guests", label: "writes", passive: "written by" },
	{ from: "flow:digest", to: "app:crm", label: "reads", passive: "read by" },
	{ from: "flow:digest", to: "app:chat", label: "writes", passive: "written by" },
]

export const TeamWorkspace = Html.component({ name: "TeamWorkspaceMap", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => WorkspaceMap(h, { props: { label: "Workspace map", columns, links, kinds } }),
})

export const example = { title: "Team workspace" }
