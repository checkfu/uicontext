import { Schema } from "effect"
import { MapColumn, type MapItem, type MapKind, MapLink } from "../../domain/WorkspaceMap.ts"
import { accountChoices, appOf } from "./domain/Apps.ts"
import { flatten, statusLabel, type Workflow } from "./domain/Workflow.ts"

// The workspace map's parts, read from each workflow's steps, so it can't disagree with what runs:
// the forms that start workflows on the left, the workflows in the middle, and the sheets and apps
// they read and write on the right (an app whose event starts a workflow draws its line back in).
// Turned-off steps make no line. Shared by the browser's Map page and the phone's screen.

export const WorkspaceMapData = /* @__PURE__ */ Schema.Struct({ columns: Schema.Array(MapColumn), links: Schema.Array(MapLink) })
export type WorkspaceMapData = typeof WorkspaceMapData.Type

export const mapKinds: ReadonlyArray<MapKind> = [
	{ id: "form", label: "Form", tone: "info" },
	{ id: "workflow", label: "Workflow", tone: "neutral" },
	{ id: "sheet", label: "Sheet", tone: "success" },
	{ id: "app", label: "App", tone: "agent" },
]

const passive = { starts: "started by", writes: "written by", reads: "read by" } as const
const link = (from: string, to: string, label: keyof typeof passive): MapLink => ({ from, to, label, passive: passive[label] })

/** What an item opens: its workflow, or where its kind is managed. */
export type MapTarget = { readonly _tag: "Workflow"; readonly id: string } | { readonly _tag: "Triggers" } | { readonly _tag: "Connections" }
export const mapTarget = (id: string): MapTarget => {
	const [kind = "", ref = ""] = id.split(/:(.*)/su)
	return kind === "workflow" ? { _tag: "Workflow", id: ref } : kind === "form" ? { _tag: "Triggers" } : { _tag: "Connections" }
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export const workspaceMap = (workflows: ReadonlyArray<Workflow>): WorkspaceMapData => {
	const forms = new Map<string, MapItem>()
	const outer = new Map<string, MapItem>()
	const links: Array<MapLink> = []
	const formName = (value: string) => appOf("forms")?.events[0]?.fields?.find((f) => f.id === "form")?.options?.find((o) => o.value === value)?.label ?? value
	const sheetName = (value: string) => accountChoices["sheets.sheet"]?.find((o) => o.value === value)?.label ?? value
	for (const w of workflows) {
		const me = `workflow:${w.id}`
		for (const step of flatten(w.steps)) {
			if (step.disabled || step.app === "") continue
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
			{ label: "Sheets and apps", items: [...outer.values()].map((i) => withCount(i, i.kind === "sheet" ? "Sheet" : "App")) },
		],
		links,
	}
}
