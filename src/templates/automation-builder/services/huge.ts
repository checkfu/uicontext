import type { AuditEntry } from "../../../domain/Audit.ts"
import { defaultPolicy } from "../../../domain/RunPolicy.ts"
import type { RunStep, RunSummary } from "../../../domain/Run.ts"
import { builder, type Step, type Workflow } from "../domain/Workflow.ts"

// The size case, beside the sample in seed.ts: a workflow of 200 steps with branches, 10,000 runs of
// one workflow, and 5,000 entries in the audit log. Generated the same way every time, so
// measurements compare. Delete it with seed.ts.

const step = (s: Partial<Step> & Pick<Step, "id" | "kind" | "app" | "event">): Step => ({
	account: null, title: null, fields: {}, disabled: false, test: null, sample: null, paths: [], ...s,
})
const rule = (left: string, op: string, right = "") => JSON.stringify({ match: "all", rules: [{ left, op, right }] })
const actions = [
	{ app: "crm", event: "create-contact", fields: { email: "{{form.email}}", name: "{{form.name}}" } },
	{ app: "chat", event: "send-channel", fields: { channel: "#sales", message: "New lead: {{form.name}}" } },
	{ app: "mail", event: "send-email", fields: { to: "{{form.email}}", subject: "Thanks, {{form.name}}", body: "Hi {{form.name}}," } },
	{ app: "sheets", event: "add-row", fields: { values: "{{form.name}}\n{{form.company}}" } },
] as const

const actionAt = (id: string, n: number): Step => {
	const a = actions[n % actions.length]!
	return step({ id, kind: "action", app: a.app, event: a.event, title: `Step ${n}: ${a.event.replace("-", " ")}`, fields: { ...a.fields } })
}

/** 200 steps: a trigger, a run of actions, and every 20th a split into two paths of four steps each. */
const bigSteps = (): ReadonlyArray<Step> => {
	const out: Array<Step> = [step({ id: "form", kind: "trigger", app: "forms", event: "new-response", fields: { form: "inquiries" } })]
	let n = 1
	while (n < 200) {
		if (n % 20 === 10 && n + 9 < 200) {
			const at = n
			out.push(step({
				id: `split-${at}`, kind: "paths", app: "paths", event: "split", title: `Split ${at / 10}`,
				paths: [
					{ id: `big-${at}`, label: "Large company", conditions: rule("{{form.company_size}}", "gt", "200"), steps: [1, 2, 3, 4].map((k) => actionAt(`s${at}-a${k}`, at + k)) },
					{ id: `small-${at}`, label: "Everyone else", conditions: rule("", ""), steps: [5, 6, 7, 8].map((k) => actionAt(`s${at}-b${k}`, at + k)) },
				],
			}))
			n += 9
		} else {
			out.push(actionAt(`s${n}`, n))
			n += 1
		}
	}
	return out
}

export const hugeWorkflow: Workflow = {
	id: "big-flow", title: "Route every inquiry", description: "Two hundred steps, with a split every twenty.", status: "draft", live: null, changed: true,
	alerts: true, policy: { ...defaultPolicy, watch: false }, paused: null, addressVersion: 1, folder: "sales", owner: builder.name, steps: bigSteps(),
}

const triggers = ["New form response", "Schedule", "Webhook", "Test"]

/** 10,000 runs of a workflow, newest first, a minute and a half apart before `now`; one in 25 failed. */
export const hugeRuns = (workflow: string, title: string, now: number, steps: ReadonlyArray<RunStep>): { readonly runs: ReadonlyArray<RunSummary>; readonly steps: Readonly<Record<string, ReadonlyArray<RunStep>>> } => {
	const runs: Array<RunSummary> = []
	const byRun: Record<string, ReadonlyArray<RunStep>> = {}
	for (let i = 0; i < 10_000; i++) {
		const id = `run-${workflow}-h${i}`
		const failed = i % 25 === 7
		const skipped = i % 40 === 13
		runs.push({
			id, title, trigger: triggers[i % triggers.length]!, startedAt: new Date(now - i * 90_000).toISOString(), durationMs: 400 + (i * 37) % 9000,
			status: failed ? "failed" : skipped ? "skipped" : "succeeded",
			...(failed ? { reason: `Sheets couldn’t find row ${i}.` } : skipped ? { statusLabel: "Filtered", reason: "The filter’s conditions weren’t met." } : {}),
			...(i % 4 === 3 ? { test: true } : {}),
			version: `v${2 + (i % 3)}`, cost: { value: 1 + (i % 4), unit: "tasks" },
			can: failed ? ["replay", "replayFromStart", "replayFromStep", "delete"] : ["replayFromStart", "replayFromStep", "delete"],
		})
		byRun[id] = steps
	}
	return { runs, steps: byRun }
}

const verbs = ["Published", "Turned on", "Turned off", "Edited", "Replayed a run of", "Shared", "Connected an account for", "Deleted a run of"]
const who = [builder, { id: "jonah", name: "Jonah Okafor", kind: "person" as const }, { id: "priya", name: "Priya Sethi", kind: "person" as const }, { id: "dev", name: "Dev Patel", kind: "person" as const }]

/** 5,000 things people did in the workspace, newest first, ten minutes apart before `now`. */
export const hugeAudit = (now: number, workflows: ReadonlyArray<{ readonly id: string; readonly title: string }>): ReadonlyArray<AuditEntry> =>
	Array.from({ length: 5000 }, (_, i): AuditEntry => {
		const w = workflows[i % workflows.length]!
		return {
			id: `audit-h${i}`, at: new Date(now - i * 600_000).toISOString(), actor: who[i % who.length]!, action: verbs[i % verbs.length]!, kind: i % 3 === 0 ? "settings" : "workflow",
			target: { label: w.title, href: `/workflows/${w.id}` }, result: { status: i % 50 === 17 ? "failed" : "succeeded" },
		}
	})
