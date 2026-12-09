import type { MapperData, MapperField, StepPanelProps } from "../../StepPanel.core.ts"
import type { StepPickerApp } from "../../domain/StepCatalog.ts"
import { formatRun, parseClock, upcomingRuns } from "../../domain/Schedule.ts"
import { formatTime } from "../../domain/Time.ts"
import { accountChoices, appOf, apps, type Connection, eventOf, fieldShown, kindOf, operators, scheduleOf } from "./domain/Apps.ts"
import { handlesErrors, ROOT } from "../../domain/Flow.ts"
import {
	earlierSteps, editSequence, editStep, emptyConditions, ERROR_OUTPUT, errorSample, findPath, findStep, flatten, handlerOf, outputOf, outputsOf, type Path, placeOf, type Step, type StepTest, titleOf,
} from "./domain/Workflow.ts"
import { aiFieldError, modelLabel } from "./domain/AiSteps.ts"
import { emailFieldError, emailSampleOf, emailTaken } from "./domain/EmailIn.ts"
import { askChoices, toolChoices } from "./agentTools.ts"
import { turnsProblem } from "../../domain/AgentTools.ts"
import type { CaseResult } from "../../domain/AiStepQuality.ts"

// One step's setup as the kit's Step Panel reads it, for the browser's editor and the phone's step
// screen alike: its app and event, account, fields with the data earlier steps give, and its test.

/** The catalog as the step picker reads it. */
export const pickerApps: ReadonlyArray<StepPickerApp> = apps.map((a) => ({
	id: a.id,
	name: a.name,
	category: a.category,
	description: a.description,
	...(a.builtIn === undefined ? {} : { builtIn: true }),
	...(a.disabled === undefined ? {} : { disabled: a.disabled }),
	events: a.events.map((e) => ({ id: e.id, label: e.label, kind: e.kind, description: e.description })),
}))

/** What the setup shows of the work in flight: steps testing, the step connecting, apps used lately. */
export interface SetupState {
	readonly testing: ReadonlyArray<string>
	readonly connecting: string | null
	readonly recent: ReadonlyArray<string>
	/** now, for a schedule's next runs */
	readonly now?: string
	/** the workspace's workflows, for a Call a workflow step's choice */
	readonly workflows?: ReadonlyArray<{ readonly id: string; readonly title: string; readonly callable?: boolean | undefined }>
	/** the email parser's mailboxes, for a New parsed email trigger's choice */
	readonly mailboxes?: ReadonlyArray<{ readonly id: string; readonly name: string; readonly templates: ReadonlyArray<unknown> }>
}

/**
 * A schedule trigger's time field, read: why the time isn't one, or when it runs next in its time
 * zone ("Next: Mon, Dec 14, 9:00 AM, then Dec 21 and Dec 28").
 */
export const clockReading = (step: Step, now: string | undefined): { readonly error: string } | { readonly hint: string } | undefined => {
	const schedule = scheduleOf(step)
	if (schedule === undefined || schedule.time.trim() === "") return undefined
	const time = parseClock(schedule.time)
	if (time === undefined) return { error: "Use a time like 09:00 or 5:30 pm." }
	if (now === undefined) return undefined
	const zone = step.fields["zone"] || "UTC"
	const [first, ...rest] = upcomingRuns({ ...schedule, time }, now, zone)
	if (first === undefined) return undefined
	const day = (iso: string) => formatTime(iso, { locale: "en-US", timeZone: zone }, { month: "short", day: "numeric" })
	const then = rest.length === 0 ? "" : `, then ${rest.map(day).join(" and ")}`
	return { hint: `Next: ${formatRun(first, zone)}${then}${zone === "UTC" ? " (UTC)" : ""}.` }
}

/** The data earlier steps give a step, with samples from their tests. */
export const dataFor = (steps: ReadonlyArray<Step>, id: string, numbers: ReadonlyMap<string, string>): ReadonlyArray<MapperData> =>
	(earlierSteps(steps, id) ?? []).flatMap((s) => {
		const event = eventOf(s.app, s.event)
		const app = appOf(s.app)
		// inside its error handler, the step that failed gives its error, not its outputs
		if (flatten(handlerOf(s)?.steps ?? []).some((x) => x.id === id)) {
			return [{ step: s.id, label: `${numbers.get(s.id) ?? ""}. ${titleOf(s, steps)}`, app: app?.name, fields: [{ path: ERROR_OUTPUT, label: "Error", type: "text" as const, sample: s.test?.error ?? errorSample }] }]
		}
		const outputs = outputsOf(s)
		if (event === undefined || outputs.length === 0) return []
		const output = outputOf(s)
		return [{
			step: s.id, label: `${numbers.get(s.id) ?? ""}. ${titleOf(s, steps)}`, app: app?.name,
			fields: outputs.map((o) => ({ path: o.path, label: o.label, type: o.type, sample: output[o.path] ?? o.sample })),
		}]
	})

/** The step setup's props for one step. */
export const setupOf = (step: Step, steps: ReadonlyArray<Step>, numbers: ReadonlyMap<string, string>, connections: ReadonlyArray<Connection>, state: SetupState, workflowId: string): StepPanelProps => {
	const app = appOf(step.app)
	const event = eventOf(step.app, step.event)
	const accounts = connections.filter((c) => c.app === step.app)
	const account = accounts.find((c) => c.id === step.account)
	const agent = step.app === "ai" && step.event === "agent"
	const asks = agent ? askChoices(step.fields, connections) : []
	const fields: ReadonlyArray<MapperField> = (event?.fields ?? []).filter((f) => fieldShown(f, step.fields) && !(agent && f.id === "approve" && asks.length === 0)).map((f) => {
		const fromAccount = f.fromAccount === true
		const options = agent && f.id === "tools" ? toolChoices(connections) : agent && f.id === "approve" ? asks
			: step.app === "email-in" && f.id === "mailbox" ? (state.mailboxes ?? []).map((b) => ({ value: b.id, label: b.name, ...(b.templates.length === 0 ? { note: "no templates yet" } : {}) }))
			: step.app === "subflow" && f.id === "workflow" ? (state.workflows ?? []).filter((w) => w.callable === true && w.id !== workflowId).map((w) => ({ value: w.id, label: w.title }))
			: fromAccount ? (account === undefined ? [] : (accountChoices[`${step.app}.${f.id}`] ?? [])) : (f.options ?? [])
		return {
			id: f.id, label: f.label, kind: f.kind, value: step.fields[f.id] ?? f.initial ?? (f.kind === "boolean" ? "false" : f.kind === "conditions" ? emptyConditions : ""),
			...(f.required === true ? { required: true } : {}),
			...(f.type === undefined ? {} : { type: f.type }),
			...(f.placeholder === undefined ? {} : { placeholder: f.placeholder }),
			...(f.mappable === true ? { mappable: true } : {}),
			...(f.plain === true ? { plain: true } : {}),
			...(f.kind === "select" || f.kind === "choices" ? { options } : {}),
			...(f.kind === "conditions" ? { operators } : {}),
			...(fromAccount && account === undefined ? { hint: "Choose an account to see its choices." } : f.hint === undefined ? {} : { hint: f.hint }),
			...(f.id === "time" ? clockReading(step, state.now) : {}),
			...(aiFieldError(step, f.id) === undefined ? {} : { error: aiFieldError(step, f.id)! }),
			...(emailFieldError(step, f.id) === undefined ? {} : { error: emailFieldError(step, f.id)! }),
			...(emailSampleOf(step, f.id) === undefined ? {} : { email: emailSampleOf(step, f.id)! }),
			...(agent && f.id === "maxTurns" && turnsProblem(step.fields["maxTurns"]) !== undefined ? { error: turnsProblem(step.fields["maxTurns"])! } : {}),
		}
	})
	const testing = state.testing.includes(step.id)
	const isTrigger = event?.kind === "trigger"
	return {
		id: step.id,
		agentId: `step:${workflowId}:${step.id}`,
		title: `${numbers.get(step.id) ?? ""}. ${titleOf(step, steps)}`,
		app: { value: step.app === "" ? null : step.app, options: [] },
		event: { value: step.event === "" ? null : step.event, options: [] },
		catalog: { apps: pickerApps, for: step.kind === "trigger" ? "trigger" : "action", recent: state.recent },
		...(app?.auth === true && event !== undefined ? {
			account: {
				label: `${app.name} account`,
				value: account?.id ?? null,
				placeholder: accounts.length === 0 ? `No ${app.name} account yet. Connect one to use this step.` : "Choose an account…",
				options: accounts.map((c) => ({ value: c.id, label: c.label, ...(c.status === "expired" ? { note: "Sign-in expired" } : {}) })),
				connectLabel: state.connecting === step.id ? "Connecting…" : accounts.length === 0 ? `Connect ${app.name}` : `Connect another ${app.name} account`,
				...(account?.status === "expired" ? { reconnect: `This ${app.name} account can’t be used: ${account.reason ?? "its sign-in expired."}` } : {}),
			},
		} : {}),
		fields,
		data: dataFor(steps, step.id, numbers),
		...(event === undefined ? {} : {
			test: {
				...(testing ? { status: "running" as const } : step.test === null ? {} : { status: step.test.status }),
				note: event.testNote ?? (isTrigger ? "Finds recent records to use as sample data for later steps." : "Runs with the sample data shown in the fields."),
				...(step.test?.stale === true ? { stale: true } : {}),
				...(step.test?.error === undefined ? {} : { error: step.test.error }),
				// a trigger finds records to choose from; until its first test there are none to show
				...(isTrigger && event.samples !== undefined
					? { samples: { value: step.sample, options: step.test === null ? [] : event.samples.filter((r) => emailTaken(step, r.values)).map((r) => ({ id: r.id, label: r.label, detail: r.detail })) } }
					: {}),
				// the chosen record, as data later steps map from
				...(isTrigger && step.test?.status === "succeeded" && event.outputs.length > 0
					? { fields: event.outputs.map((o) => ({ label: o.label, value: outputOf(step)[o.path] ?? o.sample })) }
					: {}),
				...(!isTrigger && step.test?.status === "succeeded"
					? {
							fields: [
								...outputsOf(step).map((o) => ({ label: o.label, value: step.test?.output[o.path] ?? o.sample })),
								...((step.test.retried ?? 0) > 0 ? [{ label: "Asked again", value: step.test.retried === 1 ? "Once, after a bad reply" : `${step.test.retried} times, after bad replies` }] : []),
							],
							output: JSON.stringify(step.test.output, null, 2),
						}
					: {}),
				...(step.test?.cases === undefined || step.test.cases.length === 0 ? {} : { checks: { label: "Test cases", items: caseChecks(step.test.cases) } }),
			},
		}),
		can: ["test", "connect", "rename", "change"],
		// a step just added opens on the catalog, ready to type
		...(step.app === "" ? { autoFocus: true } : {}),
		outcome: state.connecting === step.id ? { _tag: "Pending", request: "connect" } : null,
	}
}

/** A step whose setup changed since its test. */
export const markStale = (s: Step): Step => (s.test === null ? s : { ...s, test: { ...s.test, stale: true } })

/** A step's title without its number: "Create contact" from "2. Create contact". */
export const stripNumber = (title: string) => title.replace(/^[\w.]+\.\s+/u, "")

/**
 * The steps with `id` doing an app's event: its fields reset, the first connected account chosen,
 * and paths or a loop made for a step that branches. `fresh(0)` and `fresh(1)` name new paths.
 */
export const pickStep = (
	steps: ReadonlyArray<Step>,
	pick: { readonly id: string; readonly app: string; readonly event: string },
	connections: ReadonlyArray<Connection>,
	fresh: (n: number) => string,
): ReadonlyArray<Step> | null => {
	const app = appOf(pick.app)
	const event = eventOf(pick.app, pick.event)
	if (app === undefined || event === undefined) return null
	const kind = kindOf(pick.app, pick.event)
	const account = app.auth ? (connections.find((c) => c.app === app.id && c.status === "connected")?.id ?? null) : null
	// Paths end their sequence: the steps that followed move into the first path, so nothing
	// hangs below the branches with no way to tell which path reaches it
	const place = placeOf(steps, pick.id)
	const splitting = kind === "paths" && (findStep(steps, pick.id)?.paths.length ?? 0) < 2 && place !== undefined
	const after = splitting ? (findPath(steps, place.path)?.steps ?? (place.path === ROOT ? steps : [])).slice(place.index + 1) : []
	const trimmed = after.length === 0 ? steps : editSequence(steps, place!.path, (seq) => seq.slice(0, place!.index + 1))
	return editStep(trimmed, pick.id, (s) => ({
		...s, kind, app: app.id, event: event.id, account, title: null, test: null, sample: null,
		fields: Object.fromEntries(event.fields.flatMap((f) => (f.initial !== undefined ? [[f.id, f.initial]] : f.kind === "boolean" ? [[f.id, "false"]] : f.kind === "conditions" ? [[f.id, emptyConditions]] : []))),
		paths: kind === "paths"
			? (s.paths.length >= 2 ? s.paths : [
				{ id: fresh(0), label: "Path A", conditions: emptyConditions, steps: after },
				{ id: fresh(1), label: "Everything else", conditions: emptyConditions, steps: [] },
			])
			: kind === "loop"
				? (s.paths.length === 1 ? s.paths : [{ id: fresh(0), label: "For each item", conditions: emptyConditions, steps: s.paths.flatMap((p) => p.steps) }])
				// a new app or event keeps the step's error handler
				: handlesErrors(kind) && handlesErrors(s.kind) ? s.paths : [],
	}))
}

/** The steps with a test's result on `step`, and a trigger's sample kept or set to its first record. */
export const withTest = (steps: ReadonlyArray<Step>, step: string, result: StepTest): ReadonlyArray<Step> => {
	const found = findStep(steps, step)
	const event = found === undefined ? undefined : eventOf(found.app, found.event)
	return editStep(steps, step, (s) => ({
		...s, test: result,
		sample: event?.samples === undefined ? s.sample : event.samples.some((r) => r.id === s.sample) ? s.sample : (event.samples[0]?.id ?? null),
	}))
}

const pathApp: StepPickerApp = { id: "path", name: "Path", category: "Built-in tools", builtIn: true, picture: { emoji: "⑂" }, events: [{ id: "rule", label: "Path rules", kind: "action" }] }
/** The setup of a path: its name and its rules. */
export const pathSetupOf = (path: Path, owner: Step, steps: ReadonlyArray<Step>, numbers: ReadonlyMap<string, string>, workflowId: string): StepPanelProps => {
	const last = owner.paths.at(-1)?.id === path.id
	return {
		id: path.id,
		agentId: `path:${workflowId}:${path.id}`,
		title: path.label,
		app: { value: "path", options: [] },
		event: { value: "rule", options: [] },
		catalog: { apps: [pathApp], for: "action" },
		fields: [{
			id: "conditions", label: "Run this path if", kind: "conditions", value: path.conditions, operators,
			...(last ? { hint: "The last path is the fallback: with no rules, it runs when no other path matches." } : { required: true }),
		}],
		data: dataFor(steps, path.id, numbers),
		can: ["rename"],
	}
}

/** An AI step's test cases as the step panel's checks: "Case 1 on Fast", with what failed. */
export const caseChecks = (results: ReadonlyArray<CaseResult>) =>
	results.map((r) => ({ label: `Case ${r.case} on ${modelLabel(r.model)}`, passed: r.passed, ...(r.problems.length === 0 ? {} : { detail: r.problems.join("; ") }) }))
