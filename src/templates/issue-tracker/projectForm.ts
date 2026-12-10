import { Schema } from "effect"
import { type Label } from "../../domain/Labels.ts"
import { type ProjectDraft, ProjectStatus, type ProjectStatusDef, projectStatusLabel, withStatus } from "./domain/Workspace.ts"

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

/** The draft with a label on or off. */
export const toggleLabel = (draft: ProjectDraft, label: string, on: boolean): ProjectDraft =>
	({ ...draft, labels: on ? [...(draft.labels ?? []).filter((l) => l !== label), label] : (draft.labels ?? []).filter((l) => l !== label) })

/** The draft once a new status exists: in it. */
export const addedStatus = (draft: ProjectDraft, status: ProjectStatusDef): ProjectDraft => ({ ...draft, statusId: status.id, status: status.category })

/** The draft once a new label exists: carrying it. */
export const addedLabel = (draft: ProjectDraft, label: Label): ProjectDraft => toggleLabel(draft, label.id, true)
