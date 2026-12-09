import { Schema } from "effect"
import { MapColumn, type MapItem, type MapKind, MapLink } from "../../domain/WorkspaceMap.ts"
import { listOf, parseConnectedToolId } from "../../domain/AgentTools.ts"
import { accountChoices, appOf, type Connection } from "./domain/Apps.ts"
import { WorkflowRoute } from "./routes.ts"
import { flatten, statusLabel, type Workflow } from "./domain/Workflow.ts"

// The workspace map's parts, read from each workflow's steps, so it can't disagree with what runs:
// the forms that start workflows on the left, the workflows in the middle, and the sheets and apps
// they read and write on the right (an app whose event starts a workflow draws its line back in).
// AI steps draw a line to the knowledge files they read and to the apps an agent's tools use; a
// workflow that calls another draws a line to it.
// Turned-off steps make no line. Shared by the browser's Map page and the phone's screen.

export const WorkspaceMapData = /* @__PURE__ */ Schema.Struct({ columns: Schema.Array(MapColumn), links: Schema.Array(MapLink) })
export type WorkspaceMapData = typeof WorkspaceMapData.Type

export const mapKinds: ReadonlyArray<MapKind> = [
	{ id: "form", label: "Form", tone: "info" },
	{ id: "workflow", label: "Workflow", tone: "neutral" },
	{ id: "sheet", label: "Sheet", tone: "success" },
	{ id: "app", label: "App", tone: "agent" },
	{ id: "knowledge", label: "Knowledge", tone: "warning" },
]

const passive = { starts: "started by", writes: "written by", reads: "read by", uses: "used by", calls: "called by" } as const
const link = (from: string, to: string, label: keyof typeof passive): MapLink => ({ from, to, label, passive: passive[label] })

/** What an item opens: its workflow, or where its kind is managed. */
export type MapTarget = { readonly _tag: "Workflow"; readonly id: string } | { readonly _tag: "Triggers" } | { readonly _tag: "Connections" } | { readonly _tag: "Knowledge" }
export const mapTarget = (id: string): MapTarget => {
	const [kind = "", ref = ""] = id.split(/:(.*)/su)
	return kind === "workflow" ? { _tag: "Workflow", id: ref } : kind === "form" ? { _tag: "Triggers" } : kind === "knowledge" ? { _tag: "Knowledge" } : { _tag: "Connections" }
}

/** The page a map item opens, for both hosts. */
export const mapRoute = (id: string) => {
	const target = mapTarget(id)
	return target._tag === "Workflow" ? WorkflowRoute.Workflow({ params: { id: target.id } })
		: target._tag === "Triggers" ? WorkflowRoute.Triggers()
		: target._tag === "Knowledge" ? WorkflowRoute.Knowledge()
		: WorkflowRoute.Connections()
}

const KNOWLEDGE = "knowledge:files"

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The workspace map; `connections` name the apps an agent's tools belong to. */
export const workspaceMap = (workflows: ReadonlyArray<Workflow>, connections: ReadonlyArray<Connection> = []): WorkspaceMapData => {
	const forms = new Map<string, MapItem>()
	const outer = new Map<string, MapItem>()
	const links: Array<MapLink> = []
	const formName = (value: string) => appOf("forms")?.events[0]?.fields?.find((f) => f.id === "form")?.options?.find((o) => o.value === value)?.label ?? value
	const sheetName = (value: string) => accountChoices["sheets.sheet"]?.find((o) => o.value === value)?.label ?? value
	for (const w of workflows) {
		const me = `workflow:${w.id}`
		for (const step of flatten(w.steps)) {
			if (step.disabled || step.app === "") continue
			// a workflow that calls another: a line between the two, in the middle column
			if (step.app === "subflow") {
				const callee = step.fields["workflow"] ?? ""
				if (step.event === "call" && callee !== "" && workflows.some((x) => x.id === callee)) links.push(link(me, `workflow:${callee}`, "calls"))
				continue
			}
			if (step.app === "ai") {
				if ((step.fields["knowledge"] ?? "none") !== "none") {
					if (!outer.has(KNOWLEDGE)) outer.set(KNOWLEDGE, { id: KNOWLEDGE, kind: "knowledge", label: "Knowledge files" })
					links.push(link(me, KNOWLEDGE, "reads"))
				}
				// an agent's tools, named on the step: each app once
				const used = new Set(listOf(step.fields["tools"]).flatMap((t) => {
					const conn = connections.find((c) => c.id === parseConnectedToolId(t)?.connection)
					return conn === undefined ? [] : [conn.app]
				}))
				for (const app of used) {
					const id = `app:${app}`
					if (!outer.has(id)) outer.set(id, { id, kind: "app", label: appOf(app)?.name ?? app })
					links.push(link(me, id, "uses"))
				}
				continue
			}
			const app = appOf(step.app)
			if (app === undefined || app.builtIn !== undefined) continue
			const trigger = step.kind === "trigger"
			const verb = trigger ? "starts" : step.kind === "search" ? "reads" : "writes"
			if (step.app === "forms") {
				const form = step.fields["form"] ?? ""
				if (form === "") continue
				const id = `form:${form}`
				if (!forms.has(id)) forms.set(id, { id, kind: "form", label: formName(form) })
				links.push(link(id, me, "starts"))
				continue
			}
			const sheet = step.app === "sheets" ? (step.fields["sheet"] ?? "") : ""
			const id = sheet !== "" ? `sheet:${sheet}` : `app:${step.app}`
			if (!outer.has(id)) outer.set(id, sheet !== "" ? { id, kind: "sheet", label: sheetName(sheet) } : { id, kind: "app", label: app.name })
			links.push(trigger ? link(id, me, verb) : link(me, id, verb))
		}
	}
	// "Form · 2 workflows": how many workflows each one touches
	const withCount = (item: MapItem, noun: string): MapItem => ({ ...item, detail: `${noun} · ${count(new Set(links.flatMap((l) => (l.from === item.id ? [l.to] : l.to === item.id ? [l.from] : []))).size, "workflow", "workflows")}` })
	return {
		columns: [
			{ label: "Forms", items: [...forms.values()].map((f) => withCount(f, "Form")) },
			{
				label: "Workflows",
				items: workflows.toSorted((a, b) => a.title.localeCompare(b.title)).map((w): MapItem => ({
					id: `workflow:${w.id}`, kind: "workflow", label: w.title,
					detail: `${statusLabel[w.status]} · ${count(flatten(w.steps).length, "step", "steps")}`,
					...(w.status === "on" ? {} : { muted: true }),
				})),
			},
			{ label: "Sheets and apps", items: [...outer.values()].map((i) => withCount(i, i.kind === "sheet" ? "Sheet" : i.kind === "knowledge" ? "Knowledge" : "App")) },
		],
		links,
	}
}
