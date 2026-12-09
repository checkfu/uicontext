import type { CheckRun } from "../../../domain/Checks.ts"
import type { SampleTime } from "../../shared/sample.ts"
import { me, type Repo, type Turn, type Workspace } from "../domain/Workspace.ts"
import type { Routine, RoutineRun } from "../domain/Routine.ts"
import { repos, settingsAfter, settingsBefore } from "./seed.ts"

// The stress case and an empty studio, beside the sample in seed.ts. The worst case has very long
// titles, branches, paths and repository names, one-letter, non-Latin and emoji titles, an unbroken
// email and URL, huge token counts and costs, a failing pull request, a gate, conflicts, queued
// messages, and sixty workspaces. Delete it with seed.ts.

const longRepo: Repo = {
	id: "northwind-industries-holdings/customer-escalations-platform",
	name: "northwind-industries-holdings/customer-escalations-platform",
	base: "release/2026-12-hotfix-billing-reconciliation",
	branches: ["release/2026-12-hotfix-billing-reconciliation", "main"],
	setup: ["git worktree add", "pnpm install --frozen-lockfile", "cp .env.example .env.local", "docker compose -f docker-compose.integration-tests.yml up -d postgres redis"],
}

/** The worst case's repositories: the sample two and one with a very long name and base. */
export const worstRepos: ReadonlyArray<Repo> = [...repos, longRepo]

const longPath = "packages/billing-reconciliation/src/internal/adapters/benachrichtigungseinstellungen/NotificationPreferencesSynchronizationService.ts"
const longBranch = "aleksandra.wisniewska-kowalczyk/synchronize-benachrichtigungseinstellungen-billing-reconciliation-tenant-overrides"
const longEmail = "bartholomew.fitzgerald@northwind-industries-holdings.example.com"
const longUrl = "https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved"
const now = Date.parse("2026-11-30T14:00:00.000Z")

const failingChecks: ReadonlyArray<CheckRun> = [
	{ name: "Typecheck", status: "passed", required: true, duration: 41_000 },
	{ name: "Benachrichtigungseinstellungen-Integrationstests", status: "failed", required: true, duration: 4_620_000, description: `NotificationPreferencesSynchronizationService › keeps per-tenant overrides: expected 1,284, received 1,283. ${longUrl}`, href: "#ci" },
	{ name: "Lint", status: "pending", required: true },
	{ name: "End-to-end", status: "skipped", description: "Runs on release branches only" },
]

export const worstWorkspaces = (t: SampleTime): ReadonlyArray<Workspace> => {
	const iso = (minutesAgo: number) => t.instant(new Date(now - minutesAgo * 60_000).toISOString())
	const turn = (prompt: string, minutesAgo: number, items: Turn["items"], usage: { readonly tokens: number; readonly cost: number }, extra: Partial<Turn> = {}): Turn => ({
		id: "t1", prompt, mode: "code", items, state: "done", model: "quill-4", startedAt: iso(minutesAgo + 5), endedAt: iso(minutesAgo), ...usage, ...extra,
	})
	const base = (id: string, repo: string, title: string, branch: string, minutesAgo: number): Workspace => ({
		id, repo, title, branch, base: repo === longRepo.id ? longRepo.base : "main",
		createdAt: iso(minutesAgo + 60), updatedAt: iso(minutesAgo),
		model: "quill-4", effort: "medium", setup: [], turns: [], gate: null, files: [], comments: [], terminal: [], preview: null,
		pullRequest: null, behind: 0, conflicts: [], queued: [], unread: false, archived: false,
	})
	const featured: ReadonlyArray<Workspace> = [
		{
			...base("w-long", longRepo.id, "Synchronize Benachrichtigungseinstellungen between the billing reconciliation service and the customer escalations platform without dropping per-tenant overrides", longBranch, 1),
			effort: "high", model: "quill-4-deep", unread: true, behind: 1284, conflicts: [longPath, "pnpm-lock.yaml"],
			queued: ["Also handle tenants whose locale is ar-EG.", `Send the summary to ${longEmail}.`, "ok", `And the docs at ${longUrl}`],
			gate: { id: "force", title: "Force-push the rebased branch over 1,284 commits", command: `git push --force-with-lease origin ${longBranch}`, reason: `Rewrites a shared branch. ${longEmail} pushed to it 3 minutes ago.` },
			turns: [turn(`Read ${longUrl} and fix every place we drop overrides. Tell ${longEmail} when it’s done.`, 0, [
				{ _tag: "Tools", id: "c1", calls: [
					{ id: "s1", kind: "search", target: "Benachrichtigungseinstellungen", status: "succeeded", duration: 1_284_000 },
					{ id: "r1", kind: "read", target: longPath, status: "succeeded", duration: 300 },
					{ id: "e1", kind: "edit", target: longPath, status: "succeeded", duration: 2100, additions: 1284, deletions: 1_000_000 },
					{ id: "x1", kind: "run", target: "pnpm vitest run packages/billing-reconciliation --reporter=verbose --coverage", status: "running" },
				] },
				{ _tag: "Text", id: "a1", body: `The overrides are dropped in \`${longPath}\`. I wrote to ${longEmail} and linked ${longUrl}.` },
			], { tokens: 12_845_310, cost: 1284.57 }, { state: "running", endedAt: null, model: "quill-4-deep" })],
			files: [
				{ path: longPath, before: "export const sync = () => {}\n", after: "export const sync = (tenant: Tenant) => keep(tenant.overrides)\n" },
				{ path: "docs/Q3 Board Deck — FINAL (revised) v12 [approved by legal].md", before: null, after: "# Q3\n" },
			],
			terminal: [{ id: "t1", cwd: `~/${longRepo.id}`, command: "pnpm vitest run packages/billing-reconciliation --reporter=verbose --coverage", exitCode: 1, output: [{ text: `FAIL  ${longPath} > keeps overrides\nAssertionError: expected 1284 to be 1283\n${longUrl}`, error: true }] }],
		},
		{ ...base("w-x", "fieldwork/web", "x", "rohan/x", 3), turns: [turn("x", 3, [{ _tag: "Text", id: "a1", body: "ok" }], { tokens: 1, cost: 0 })] },
		{ ...base("w-cjk", "fieldwork/web", "修复发票模板中公司名称被截断的问题 🧾", "rohan/修复发票模板", 6), unread: true, dirty: true, turns: [turn("公司名称太长时被截断。", 6, [{ _tag: "Text", id: "a1", body: "已修复。" }], { tokens: 0, cost: 0 })] },
		{ ...base("w-rtl", "fieldwork/api", "إصلاح ترتيب الأسماء في تقرير نور الهدى عبد الرحمن", "rohan/rtl-names", 9), effort: "low" },
		{ ...base("w-emoji", "fieldwork/web", "🦊 👩🏽‍💻 Initials for emoji-first names", "rohan/emoji-initials", 12) },
		{
			...base("w-failing", "fieldwork/web", "Paramètres de confidentialité et de sécurité", "rohan/parametres-confidentialite", 20),
			files: [{ path: "src/settings/SettingsPage.tsx", before: settingsBefore, after: settingsAfter }],
			pullRequest: { number: 1_000_000, title: "Paramètres de confidentialité et de sécurité : traduire chaque libellé, y compris Benachrichtigungseinstellungen", state: "open", checks: failingChecks, autoFix: true, autoMerge: false },
			turns: [turn("Translate the settings page.", 20, [], { tokens: 1_000_000, cost: 99.99 }, { state: "failed" })],
		},
		{ ...base("w-untitled", "fieldwork/api", "Untitled", "rohan/untitled", 40), turns: [turn("   ", 40, [], { tokens: 0, cost: 0 }, { state: "stopped" })] },
	]
	const titles = ["Retry failed card payments", "Konstantin Oberhauser-Wettstein’s onboarding checklist", "Đặng Thị Ngọc Hân reports the export is empty", "J"]
	const rest = Array.from({ length: 53 }, (_, i) => ({
		...base(`w-${i + 1}`, i % 3 === 0 ? longRepo.id : i % 2 === 0 ? "fieldwork/web" : "fieldwork/api", `${titles[i % 4]} (${i + 1})`, `rohan/task-${i + 1}`, 60 + i * 97),
		archived: i % 9 === 0,
	}))
	return [...featured, ...rest]
}

/** The worst case's routines: a very long name and prompt on the long repository, a schedule cron can't put in words, and fifty runs. */
export const worstRoutines = (): Array<Routine> => {
	const runs: Array<RoutineRun> = Array.from({ length: 50 }, (_, i): RoutineRun => ({
		id: `run-w${i}`,
		cause: i % 7 === 0 ? "manual" : "schedule",
		at: new Date(now - (i + 1) * 3_600_000).toISOString(),
		state: i % 9 === 4 ? "refused" : i % 11 === 6 ? "skipped" : i % 5 === 2 ? "failed" : "finished",
		...(i % 9 === 4 ? { reason: `The repository’s monthly budget is spent. ${longUrl}` } : i % 5 === 2 ? { reason: `${longPath} failed to compile.` } : {}),
		...(i % 9 === 4 || i % 11 === 6 ? {} : { workspace: "w-long" }),
		endedAt: new Date(now - (i + 1) * 3_600_000 + 600_000).toISOString(),
	}))
	return [
		{
			id: "routine-worst", owner: me.id, ownerName: me.name, repo: longRepo.id,
			name: "Synchronize Benachrichtigungseinstellungen for every tenant override and reconcile the billing ledger",
			prompt: `Read ${longPath}. ${"Check every tenant override against the ledger, reconcile what drifted, and open one pull request per tenant. ".repeat(12)}Mail ${longEmail} when done.`,
			trigger: { _tag: "Schedule", cron: "15 3 1-7 * 1" }, model: "quill-4-deep", effort: "high", reuse: true, on: true, refusals: 2, runs,
		},
		{
			id: "routine-worst-event", owner: "aleksandra", ownerName: "Aleksandra Wiśniewska-Kowalczyk", repo: longRepo.id,
			name: "🔥", prompt: "Triage.", trigger: { _tag: "Event", on: "issue_labelled", label: "needs-triage-before-the-quarterly-billing-close" },
			model: "ember-pro", effort: "low", reuse: false, on: false, offReason: "owner_lost_access", refusals: 0, runs: [],
		},
	]
}
