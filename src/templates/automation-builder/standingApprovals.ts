import type { SettingItem } from "../../SettingList.core.ts"
import type { Outcome } from "../../domain/Outcome.ts"
import { formatTime } from "../../domain/Time.ts"
import { formatNumber } from "../../domain/Format.ts"
import { digestOf, grant, isActive, isRevoked, type StandingApproval, standingKey } from "../../domain/StandingApproval.ts"
import { timeZone } from "../shared/clock.ts"
import { appOf, type Connection, eventOf } from "./domain/Apps.ts"
import { findStep, flatten, type Step, titleOf } from "./domain/Workflow.ts"

// Standing approvals in the workflow builder (the rules are the kit's, domain/StandingApproval.ts):
// a step that changes something through an account runs only under its owner's yes for that exact
// version. Publishing or testing gives your yes to the steps on your own accounts; the Connections
// page lists the yeses you gave, each a switch to take back or give again.

/** The steps' fingerprint, without their tests: what a yes is given to. */
export const definitionDigest = (steps: ReadonlyArray<Step>) => digestOf(stripped(steps))
const stripped = (steps: ReadonlyArray<Step>): ReadonlyArray<unknown> =>
	steps.map((s) => ({ ...s, test: null, paths: s.paths.map((p) => ({ ...p, steps: stripped(p.steps) })) }))

/** A step that changes something through a signed-in account: it needs its owner's yes. */
export const needsYes = (step: Step) =>
	step.kind === "action" && !step.disabled && step.account !== null && appOf(step.app)?.auth === true && eventOf(step.app, step.event)?.kind === "action"

/** The key a step's calls run under, in `workflow` at the version `digest` names. */
export const keyOf = (workflow: string, digest: string, step: Step) => standingKey(workflow, digest, step.account ?? "", step.event)

/** Every yes `by` gives by publishing or testing these steps: one per step on an account they own. */
export const yesesFrom = (options: {
	readonly standings: ReadonlyArray<StandingApproval>
	readonly workflow: string
	readonly steps: ReadonlyArray<Step>
	readonly connections: ReadonlyArray<Connection>
	/** whose runs make the calls */
	readonly grantee: string
	/** who's publishing or testing; only their own accounts get a yes */
	readonly by: string
	readonly at: string
}): ReadonlyArray<StandingApproval> => {
	const digest = definitionDigest(options.steps)
	return flatten(options.steps).filter(needsYes).reduce((all, step) => {
		const owner = options.connections.find((c) => c.id === step.account)?.owner
		if (owner !== options.by) return all
		const key = keyOf(options.workflow, digest, step)
		if (all.some((s) => s.key === key && isActive(s, options.at))) return all
		return grant(all, { key, automation: options.workflow, digest, connection: step.account ?? "", tool: step.event, grantee: options.grantee, grantedBy: owner, at: options.at })
	}, options.standings)
}

/** The yeses `me` gave, as switch rows: on while in force; turning one off takes it back. */
export const standingItems = (options: {
	readonly standings: ReadonlyArray<StandingApproval>
	readonly connections: ReadonlyArray<Connection>
	/** workflow titles by id */
	readonly titles: ReadonlyMap<string, string>
	/** member names by id */
	readonly names: ReadonlyMap<string, string>
	readonly outcomes: ReadonlyArray<Outcome>
	/** who's looking: their own runs read "your runs" */
	readonly me: string
	readonly now: string
	readonly locale?: string | undefined
}): ReadonlyArray<SettingItem> =>
	options.standings.flatMap((s) => {
		const account = options.connections.find((c) => c.id === s.connection)
		const title = options.titles.get(s.automation)
		if (account === undefined || title === undefined) return []
		const tool = eventOf(account.app, s.tool)?.label ?? s.tool
		const who = s.grantee === options.me ? "your runs" : `runs as ${options.names.get(s.grantee) ?? "its owner"}`
		const day = (iso: string) => formatTime(iso, { ...(options.locale === undefined ? {} : { locale: options.locale }), timeZone }, { month: "short", day: "numeric" })
		const active = isActive(s, options.now)
		const outcome = options.outcomes.find((o) => o.request === s.key)
		return [{
			id: s.key,
			label: `${title}: ${tool}`,
			description: `${appOf(account.app)?.name ?? account.app} · ${account.label} · ${who} · ${standingWhen(s, active, day)}`,
			on: active,
			...(outcome === undefined ? {} : { outcome }),
		}]
	})

/** What the screen says once a yes is taken back or given again. */
export const standingNotice = (on: boolean) =>
	on ? "Gave your yes again. The step runs without asking." : "Took back your yes. The step stops until you give it again."

/** The live steps that stop for want of a yes, as a warning's title and lines: "3. Send email · Waits for …". */
export const waitingLines = (waiting: ReadonlyArray<{ readonly step: string; readonly text: string }>, steps: ReadonlyArray<Step>, numbers: ReadonlyMap<string, string>) => {
	if (waiting.length === 0) return null
	return {
		title: waiting.length === 1 ? "Runs stop at a step that waits for a yes" : `Runs stop at ${waiting.length} steps that wait for a yes`,
		lines: waiting.map((w) => {
			const step = findStep(steps, w.step)
			return step === undefined ? w.text : `${numbers.get(w.step) ?? ""}. ${titleOf(step, steps)} · ${w.text}`
		}),
	}
}

/** What a run's step says about the yes it ran under: "Tariq Hassan’s standing yes, given Nov 30". */
export const ranUnderLine = (yes: StandingApproval, owner: string, locale?: string) =>
	`${owner}’s standing yes, given ${formatTime(yes.at, { ...(locale === undefined ? {} : { locale }), timeZone }, { month: "short", day: "numeric" })}`

/** Where a yes stands, in a few words: "until Dec 30", "2 of 5 runs left", "taken back Nov 30", "since Nov 2". */
const standingWhen = (s: StandingApproval, active: boolean, day: (iso: string) => string) => {
	if (isRevoked(s)) return `taken back ${day(s.revokedAt ?? s.at)}`
	if (!active) return s.expiresAt !== undefined && s.usesLeft !== 0 ? `ran out ${day(s.expiresAt)}` : "its runs are used up"
	const limits = [
		...(s.usesLeft === undefined ? [] : [`${s.usesLeft} of ${s.usesGranted ?? s.usesLeft} runs left`]),
		...(s.expiresAt === undefined ? [] : [`until ${day(s.expiresAt)}`]),
	]
	return limits.length > 0 ? limits.join(", ") : `since ${day(s.at)}`
}

/** The answer a yes card's choice gives: a yes, a yes for so many days, or a decline. */
export const yesAnswerOf = (choice: string): { readonly choice: "approved" | "declined"; readonly days?: number } =>
	choice === "decline" ? { choice: "declined" } : choice === "approve-30" ? { choice: "approved", days: 30 } : { choice: "approved" }

/** The most runs or days a yes may be limited to. */
export const MAX_RUNS = 10_000
export const MAX_DAYS = 365

/** A limit typed in a field: empty for none, else a whole number from 1 to `max`; a problem says why not. */
export const limitOf = (text: string, max: number, unit: string): { readonly value?: number; readonly problem?: string } => {
	const t = text.trim()
	if (t === "") return {}
	const n = Number(t)
	return Number.isInteger(n) && n >= 1 && n <= max ? { value: n } : { problem: `Enter whole ${unit} from 1 to ${formatNumber(max)}, or leave it empty.` }
}

/** What the screen says once a yes is given with limits. */
export const givenNotice = (uses: number | undefined, days: number | undefined) => {
	const limits = [...(uses === undefined ? [] : [`${uses} ${uses === 1 ? "run" : "runs"}`]), ...(days === undefined ? [] : [`${days} ${days === 1 ? "day" : "days"}`])]
	return limits.length === 0 ? "Gave your yes with no limit." : `Gave your yes for ${limits.join(" or ")}${limits.length > 1 ? ", whichever ends first" : ""}.`
}
