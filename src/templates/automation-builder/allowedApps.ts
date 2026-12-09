import type { SettingItem } from "../../SettingList.core.ts"
import type { Outcome } from "../../domain/Outcome.ts"
import { apps } from "./domain/Apps.ts"
import type { WorkflowSummary } from "./domain/Workflow.ts"

// Which apps workflows may use, as the kit's setting list rows, for the browser's page and the
// phone's screen alike: each app with how many workflows use it.

/** The apps an admin chooses between: every outside app, plus AI and webhooks. */
export const choosableApps = apps.filter((a) => a.builtIn === undefined || a.id === "ai" || a.id === "webhook")

export const allowedAppItems = (workflows: ReadonlyArray<WorkflowSummary>, blocked: ReadonlyArray<string>, outcomes: ReadonlyArray<Outcome>, admin: boolean): ReadonlyArray<SettingItem> =>
	choosableApps.map((app) => {
		const using = workflows.filter((w) => w.apps.includes(app.name)).length
		const outcome = outcomes.find((o) => o.request === app.id)
		return {
			id: app.id,
			label: app.name,
			description: `${app.category} · ${using === 0 ? "No workflows use it" : using === 1 ? "Used in 1 workflow" : `Used in ${using} workflows`}`,
			on: app.disabled === undefined && !blocked.includes(app.id),
			...(app.disabled !== undefined ? { readOnly: app.disabled } : admin ? {} : { readOnly: "Only owners and admins choose this." }),
			...(outcome === undefined ? {} : { outcome }),
		}
	})
