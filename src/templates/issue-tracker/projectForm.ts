import { Schema } from "effect"
import { type Label } from "../../domain/Labels.ts"
import { draftPreview, type DraftCard } from "../../domain/Drafts.ts"
import type { OutlineSection } from "../../PageOutline.core.ts"
import { type KeptProjectDraft, type Project, type ProjectDraft, ProjectStatus, type ProjectStatusDef, projectStatusLabel, projectStatusName, withStatus } from "./domain/Workspace.ts"

// What the project form does beside its fields, on both hosts: a status from the workspace's, and a
// new status or label made in place, picked as soon as it exists.

/** The status menu's last entry: name a new status. */
export const NEW_STATUS = "new-status"

/** A status or a label being named in the form; a status also takes its kind. */
export const Adding = /* @__PURE__ */ Schema.NullOr(Schema.Struct({ kind: Schema.Literals(["status", "label"]), name: Schema.String, category: ProjectStatus }))
export type Adding = typeof Adding.Type

export const kindOptions = ProjectStatus.literals.map((v) => ({ value: v, label: projectStatusLabel[v] }))

/** The draft after the status menu changes, or what to name: NEW_STATUS opens the naming row in the draft's kind. */
export const pickStatus = (draft: ProjectDraft, statuses: ReadonlyArray<ProjectStatusDef>, value: string): { readonly draft: ProjectDraft; readonly adding: Adding } =>
	value === NEW_STATUS ? { draft, adding: { kind: "status", name: "", category: draft.status } } : { draft: withStatus(draft, statuses, value), adding: null }

/** A list of ids with one on or off: on adds it at the end once. */
export const toggleIn = (ids: ReadonlyArray<string>, id: string, on: boolean): ReadonlyArray<string> =>
	on ? [...ids.filter((x) => x !== id), id] : ids.filter((x) => x !== id)

/** The draft with a label on or off. */
export const toggleLabel = (draft: ProjectDraft, label: string, on: boolean): ProjectDraft =>
	({ ...draft, labels: on ? [...(draft.labels ?? []).filter((l) => l !== label), label] : (draft.labels ?? []).filter((l) => l !== label) })

/** The draft once a new status exists: in it. */
export const addedStatus = (draft: ProjectDraft, status: ProjectStatusDef): ProjectDraft => ({ ...draft, statusId: status.id, status: status.category })

/** The draft once a new label exists: carrying it. */
export const addedLabel = (draft: ProjectDraft, label: Label): ProjectDraft => toggleLabel(draft, label.id, true)

/** A kept project's card in Drafts: its name, then its status and first words. */
export const projectDraftCard = ({ id, draft }: KeptProjectDraft, statuses: ReadonlyArray<ProjectStatusDef>, meta: string): DraftCard => {
	const name = draft.name.trim()
	// a title keeps the body's first line in the preview
	const words = draftPreview({ title: name === "" ? "Untitled" : name, body: [draft.summary, draft.description ?? ""].join("\n") })
	return { id, heading: name === "" ? null : name, meta, preview: [projectStatusName(draft, statuses), words].filter((x) => x !== "").join(" · ") }
}

/**
 * A project page's sections for its outline, in the page's order: the browser lists its issues
 * before the activity, the phone after it. Milestones and Progress only once there's something in them.
 */
export const projectSections = (project: Project, issues: ReadonlyArray<{ readonly values: Readonly<Record<string, unknown>> }>, issuesLast = false): ReadonlyArray<OutlineSection> => {
	const has = issues.some((i) => i.values["project"] === project.id)
	const issuesSection = { id: "project-issues", label: "Issues" }
	return [
		{ id: "project-overview", label: "Overview" },
		{ id: "project-update", label: "Updates" },
		{ id: "project-resources", label: "Resources" },
		...(project.milestones.length > 0 ? [{ id: "project-milestones", label: "Milestones" }] : []),
		...(has ? [{ id: "project-progress", label: "Progress" }] : []),
		...(issuesLast ? [] : [issuesSection]),
		{ id: "project-activity", label: "Activity" },
		...(issuesLast ? [issuesSection] : []),
	]
}
