import type { Arrangement } from "../../../domain/Arrangement.ts"
import type { CheckRun } from "../../../domain/Checks.ts"
import { changeCount, type ReviewComment } from "../../../domain/Diff.ts"
import type { TerminalEntry } from "../../../domain/Terminal.ts"
import type { ToolCall } from "../../../domain/ToolCall.ts"
import { samplePages } from "./pages.ts"
import type { SampleTime } from "../../shared/sample.ts"
import { AI_REVIEWER, type HostRepo, me, type TrackerIssue, type Preview, type Repo, type Turn, type Workspace, type WorkspaceFile } from "../domain/Workspace.ts"
import type { StudioSettings } from "../domain/Settings.ts"
import type { Routine } from "../domain/Routine.ts"

// The sample repositories and workspaces the in-memory runner starts with, and the code its pretend
// agent writes. Delete this file once your runner reports real workspaces.

export const repos: ReadonlyArray<Repo> = [
	{ id: "fieldwork/web", name: "fieldwork/web", base: "main", branches: ["main", "release/2026-12", "rohan/onboarding-copy"], setup: ["git worktree add", "bun install", "cp .env.example .env.local", "bun run dev --port 5173"] },
	{ id: "fieldwork/api", name: "fieldwork/api", base: "main", branches: ["main", "staging"], setup: ["git worktree add", "bun install", "docker compose up -d db", "bun run db:migrate"] },
]

/** The code host's repositories: the two connected, more that could be, one archived. */
export const hostRepos: ReadonlyArray<Omit<HostRepo, "connected">> = [
	{ name: "fieldwork/web", description: "The customer app", private: true },
	{ name: "fieldwork/api", description: "Invoices, payments and webhooks", private: true },
	{ name: "fieldwork/mobile", description: "The phone app", private: true },
	{ name: "fieldwork/docs", description: "Help center and API reference" },
	{ name: "fieldwork/infra", description: "Deploys, databases and queues", private: true },
	{ name: "fieldwork/design-tokens", description: "Colors, type and spacing shared by web and mobile" },
	{ name: "fieldwork/billing-reconciliation-nightly-worker-and-ledger-exports", description: "Matches payouts to invoices every night and exports the ledger for the accountants", private: true },
	{ name: "fieldwork/legacy-admin", description: "The old back office", private: true, archived: true },
]

/** The sample studio's settings: each repository's worktree and spend, three saved prompts, a few apps. */
/** Rohan's own sidebar: the migration that needs him pinned, a section for this week's release, and a question he parked. */
export const sampleArrangement: Arrangement = {
	sections: [{ id: "release", name: "December release" }],
	pinned: ["audit-export"],
	filed: { "invoices-paging": "release", "webhook-retries": "release" },
	chosen: { "reminders-twice": "backlog" },
}

export const sampleSettings = (list: ReadonlyArray<Repo>): StudioSettings => ({
	repos: list.map((r, i) => ({
		repo: r.id,
		setup: [...r.setup],
		run: i === 0 ? "bun run dev --port 5173" : "bun run start",
		env: i === 0
			? [{ key: "PUBLIC_API_URL", value: "http://localhost:8787" }, { key: "PAYMENTS_SECRET_KEY", value: "test_key_sample_0000", secret: true }]
			: [{ key: "DATABASE_URL", value: "postgres://localhost:5432/fieldwork", secret: true }],
		budget: i === 0 ? 250 : null,
		turnCap: 5,
		actions: i === 0
			? [{ name: "dev", command: "bun run dev --port 5173", port: 5173 }, { name: "test", command: "bun test" }, { name: "lint", command: "bun run lint" }, { name: "typecheck", command: "bun run typecheck" }]
			: [{ name: "start", command: "bun run start", port: 8787 }, { name: "test", command: "bun test" }],
		defaultAction: i === 0 ? "dev" : "start",
		// you administer the web app's repository; on the API's you're a member, who runs its actions
		admin: i === 0,
		// tests, git and CI logs run alone; a forced push never does
		permission: "accept_edits" as const,
		rules: [
			{ kind: "command" as const, pattern: "bun", effect: "allow" as const },
			{ kind: "command" as const, pattern: "git", effect: "allow" as const },
			{ kind: "tool" as const, pattern: "fetch", effect: "allow" as const },
			{ kind: "command" as const, pattern: "git push --force", effect: "deny" as const },
		],
	})),
	prompts: [
		{ name: "review", description: "Review the changes so far", body: "Review the changes on this branch as a careful teammate would. List real problems first, then smaller ones. $ARGUMENTS" },
		{ name: "tests", description: "Add tests for the change", body: "Add tests for what changed on this branch, beside the code they cover, and run them. Focus on: $ARGUMENTS" },
		{ name: "summarize", description: "Summarize what changed and why", body: "Summarize what changed on this branch and why, in a few plain sentences for the pull request." },
	],
	connections: [
		{ id: "issues", name: "Issue tracker", kind: "app", description: "Read and update the issues a task comes from", status: "connected", account: "Fieldwork", scopes: ["Read issues", "Write issues", "Comment"] },
		{ id: "errors", name: "Error monitoring", kind: "app", description: "Read the errors and stack traces behind a bug", status: "available", scopes: ["Read errors", "Read releases"] },
		{
			id: "docs", name: "Docs server", kind: "server", description: "Look up the team’s internal docs while working", status: "failed", account: "docs.fieldwork.internal",
			scopes: ["Search docs", "Read pages"], ...(list[0] === undefined ? {} : { repos: [list[0].id] }), error: "It stopped answering on Nov 29. Reconnect to try again.",
		},
		{ id: "designs", name: "Design files", kind: "app", description: "Open the designs a change is built from", status: "expired", account: "Rohan Mehta", scopes: ["Read files", "Export images"], error: "Its sign-in expired on Nov 27. Reconnect to sign in again." },
	],
	grants: [
		{ id: "grant-laptop", name: "Editor on my laptop", scope: "drive", repo: "fieldwork/web", expiresAt: "2026-12-28T12:00:00.000Z", status: "active", lastUsedAt: "2026-11-30T08:10:00.000Z" },
		{ id: "grant-notes", name: "Release notes script", scope: "read", repo: "*", expiresAt: "2026-11-15T12:00:00.000Z", status: "expired", lastUsedAt: "2026-11-14T18:00:00.000Z" },
	],
	// you own the web app's repository; on the API's you're a member
	access: list.map((r, i) => ({
		repo: r.id,
		members: i === 0
			? [
				{ id: "rohan", name: "Rohan Mehta", kind: "person" as const, email: "rohan@fieldwork.dev", role: "owner" },
				{ id: "sam", name: "Sam Ortiz", kind: "person" as const, email: "sam@fieldwork.dev", role: "admin" },
				{ id: "mei", name: "Mei Tan", kind: "person" as const, email: "mei@fieldwork.dev", role: "member" },
				{ id: "lena", name: "Lena Park", kind: "person" as const, email: "lena@fieldwork.dev", role: "reader" },
			]
			: [
				{ id: "mei", name: "Mei Tan", kind: "person" as const, email: "mei@fieldwork.dev", role: "owner" },
				{ id: "rohan", name: "Rohan Mehta", kind: "person" as const, email: "rohan@fieldwork.dev", role: "member" },
				{ id: "sam", name: "Sam Ortiz", kind: "person" as const, email: "sam@fieldwork.dev", role: "member" },
			],
		invitations: i === 0 ? [{ id: "invite-priya", email: "priya@fieldwork.dev", role: "member", sent: "Sent Nov 28" }] : [],
		// agents work on their own branches and reach the base through a reviewed pull request
		rules: i === 0
			? [
				{ id: "rule-base", pattern: r.base, reviews: 1, checks: true, forcePush: false, agents: "pullRequest" as const },
				{ id: "rule-release", pattern: "release/*", reviews: 2, checks: true, forcePush: false, agents: "none" as const },
				{ id: "rule-agents", pattern: "agent/**", reviews: 0, checks: false, forcePush: true, agents: "push" as const },
			]
			: [{ id: "rule-base", pattern: r.base, reviews: 2, checks: true, forcePush: false, agents: "pullRequest" as const }],
	})),
	// the API's admins start its workspaces on the deeper model; you have no default of your own yet
	defaults: list[1] === undefined ? [] : [{ scope: "repo" as const, repo: list[1].id, harness: "terminal", model: "quill-4-deep", effort: "high" as const, fast: false }],
})

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

const tokensBefore = `:root {
  --bg: #ffffff;
  --fg: #18181b;
  --muted: #71717a;
  --line: #e4e4e7;
}
`
const tokensAfter = `:root {
  color-scheme: light dark;
  --bg: light-dark(#ffffff, #0b0b0d);
  --fg: light-dark(#18181b, #fafafa);
  --muted: light-dark(#71717a, #a1a1aa);
  --line: light-dark(#e4e4e7, #27272a);
}

:root[data-theme="light"] { color-scheme: light; }
:root[data-theme="dark"] { color-scheme: dark; }
`
export const settingsBefore = `import { Section, Toggle } from "../ui"
import { usePreferences } from "./preferences"

export function SettingsPage() {
  const prefs = usePreferences()
  return (
    <main className="settings">
      <h1>Settings</h1>
      <Section title="Notifications">
        <Toggle label="Email me a weekly digest" checked={prefs.digest} onChange={prefs.setDigest} />
      </Section>
    </main>
  )
}
`
export const settingsAfter = `import { Section, Segmented, Toggle } from "../ui"
import { usePreferences } from "./preferences"

const themes = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const

export function SettingsPage() {
  const prefs = usePreferences()
  return (
    <main className="settings">
      <h1>Settings</h1>
      <Section title="Appearance">
        <Segmented label="Theme" options={themes} value={prefs.theme} onChange={prefs.setTheme} />
      </Section>
      <Section title="Notifications">
        <Toggle label="Email me a weekly digest" checked={prefs.digest} onChange={prefs.setDigest} />
      </Section>
    </main>
  )
}
`
export const prefsText = `export function usePreferences() {
  const [digest, setDigest] = useStored("digest", true)
  return { digest, setDigest }
}
`
export const prefsAfter = `export type Theme = "system" | "light" | "dark"

export function usePreferences() {
  const [digest, setDigest] = useStored("digest", true)
  const [theme, setTheme] = useStored<Theme>("theme", "system")
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  return { digest, setDigest, theme, setTheme }
}
`
export const segmentedText = `export function Segmented<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="segmented">
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  )
}
`

const configBefore = `export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://localhost/fieldwork",
}
`
const configWithExport = `export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://localhost/fieldwork",
  auditExportLimit: Number(process.env.AUDIT_EXPORT_LIMIT ?? 50_000),
}
`
const configWithRetry = `export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://localhost/fieldwork",
  webhookAttempts: Number(process.env.WEBHOOK_ATTEMPTS ?? 5),
}
`
/** The base's config once the webhook branch merges: what a branch that changed it conflicts with. */
export const configMerged = configWithRetry
/** The audit branch's config, rebased on the merged base. */
export const configResolved = `export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://localhost/fieldwork",
  webhookAttempts: Number(process.env.WEBHOOK_ATTEMPTS ?? 5),
  auditExportLimit: Number(process.env.AUDIT_EXPORT_LIMIT ?? 50_000),
}
`
const adminBefore = `router.get("/admin/audit", requireAdmin, listAudit)
router.get("/admin/members", requireAdmin, listMembers)
`
const adminAfter = `router.get("/admin/audit", requireAdmin, listAudit)
router.get("/admin/audit.csv", requireAdmin, downloadAudit)
router.get("/admin/members", requireAdmin, listMembers)
`
const exportAfter = `import { config } from "../config"
import { toCsv } from "../csv"
import { auditEvents } from "./query"

/** GET /admin/audit.csv?from&to: the audit log for a date range, as a CSV file. */
export async function downloadAudit(request: Request) {
  const url = new URL(request.url)
  const from = new Date(url.searchParams.get("from") ?? 0)
  const to = new Date(url.searchParams.get("to") ?? Date.now())
  const rows = await auditEvents({ from, to, limit: config.auditExportLimit })
  const csv = toCsv(["time", "actor", "action", "target"], rows.map((e) => [e.at, e.actor, e.verb, e.target]))
  return new Response(csv, { headers: { "content-type": "text/csv", "content-disposition": "attachment; filename=audit.csv" } })
}
`
const migration = `create index concurrently audit_events_workspace_at
  on audit_events (workspace_id, at desc);
`

const tableBefore = `export function InvoicesTable({ invoices }: Props) {
  const [sort, setSort] = useState<Sort>({ key: "due", dir: "asc" })
  const rows = sortBy(invoices, sort)
  return <Table rows={rows} sort={sort} onSort={setSort} />
}
`
const tableAfter = `const PAGE = 25

export function InvoicesTable({ invoices }: Props) {
  const [sort, setSort] = useState<Sort>({ key: "due", dir: "asc" })
  const [page, setPage] = useState(1)
  const rows = sortBy(invoices, sort)
  const shown = rows.slice((page - 1) * PAGE, page * PAGE)
  const changeSort = (next: Sort) => {
    setSort(next)
    setPage(1)
  }
  return (
    <>
      <Table rows={shown} sort={sort} onSort={changeSort} />
      <Pagination page={page} pages={Math.ceil(rows.length / PAGE)} onPage={setPage} />
    </>
  )
}
`
/** The fix for the failing check: sorting keeps the page the person is on. */
export const tableFixed = tableAfter.replace(`  const changeSort = (next: Sort) => {
    setSort(next)
    setPage(1)
  }
`, `  const changeSort = (next: Sort) => setSort(next)
`)
const tableTestBefore = `it("sorts by due date", () => {
  render(<InvoicesTable invoices={sample(3)} />)
  expect(rows()[0]).toHaveTextContent("INV-001")
})
`
const tableTestAfter = `${tableTestBefore}
it("pages 25 invoices at a time", () => {
  render(<InvoicesTable invoices={sample(60)} />)
  expect(rows()).toHaveLength(25)
  click(button("Next page"))
  expect(rows()[0]).toHaveTextContent("INV-026")
})

it("keeps the page after sorting", () => {
  render(<InvoicesTable invoices={sample(60)} />)
  click(button("Next page"))
  click(header("Amount"))
  expect(currentPage()).toBe(2)
})
`

const sendBefore = `export async function deliver(hook: Webhook, event: Event) {
  const response = await fetch(hook.url, { method: "POST", body: JSON.stringify(event) })
  if (!response.ok) throw new DeliveryFailed(hook.id, response.status)
}
`
const sendAfter = `import { config } from "../config"
import { sleep } from "../time"

/** Tries again on a 5xx or a network error, waiting 1s, 2s, 4s… between attempts. */
export async function deliver(hook: Webhook, event: Event) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(hook.url, { method: "POST", body: JSON.stringify(event) })
      if (response.ok) return
      if (response.status < 500 || attempt >= config.webhookAttempts) throw new DeliveryFailed(hook.id, response.status)
    } catch (error) {
      if (error instanceof DeliveryFailed || attempt >= config.webhookAttempts) throw error
    }
    await sleep(1000 * 2 ** (attempt - 1))
  }
}
`
const sendTest = `it("retries a 503, then delivers", async () => {
  const hook = flaky([503, 503, 200])
  await deliver(hook, event)
  expect(hook.calls).toBe(3)
})

it("gives up on a 404 at once", async () => {
  const hook = flaky([404])
  await expect(deliver(hook, event)).rejects.toThrow(DeliveryFailed)
  expect(hook.calls).toBe(1)
})
`

const filtersBefore = `export function InvoiceFilters({ onChange }: Props) {
  const [status, setStatus] = useState<Status>("all")
`
const filtersAfter = `export function InvoiceFilters({ onChange }: Props) {
  // the filter lives in the link, so a shared or reloaded page keeps it
  const [status, setStatus] = useSearchParam<Status>("status", "all")
`

const pickerBefore = `export const toDay = (iso: string) => new Date(iso).toISOString().slice(0, 10)
`
const pickerAfter = `/** The calendar day an instant falls on, in the reader's time zone. */
export const toDay = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso))
`

// ---------------------------------------------------------------------------
// Pages the dev server shows, for the browser pane
// ---------------------------------------------------------------------------

const page = (title: string, accent: string, dark: boolean, rows: ReadonlyArray<string>, host = "localhost:5173") => {
	const bg = dark ? "#0b0b0d" : "#fafafa"
	const side = dark ? "#151518" : "#f4f4f5"
	const card = dark ? "#18181b" : "#ffffff"
	const line = dark ? "#27272a" : "#e4e4e7"
	const fg = dark ? "#fafafa" : "#18181b"
	const muted = dark ? "#a1a1aa" : "#71717a"
	const items = rows.map((row, i) => `<rect x="232" y="${150 + i * 58}" width="520" height="44" rx="8" fill="${card}" stroke="${line}"/><text x="252" y="${177 + i * 58}" font-size="14" fill="${fg}">${row}</text><rect x="660" y="${162 + i * 58}" width="72" height="20" rx="10" fill="${accent}" opacity=".2"/>`).join("")
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500" font-family="Inter, system-ui, sans-serif"><rect width="800" height="500" fill="${bg}"/><rect width="200" height="500" fill="${side}"/><rect x="24" y="28" width="24" height="24" rx="6" fill="${accent}"/><text x="58" y="45" font-size="14" font-weight="600" fill="${fg}">fieldwork</text>${["Inbox", "Invoices", "Reports", "Settings"].map((label, i) => `<text x="28" y="${102 + i * 34}" font-size="13" fill="${label === title ? fg : muted}">${label}</text>`).join("")}<text x="232" y="74" font-size="22" font-weight="600" fill="${fg}">${title}</text><text x="232" y="104" font-size="13" fill="${muted}">${host}</text>${items}</svg>`
	return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export const previewOf = (title: string, dark = false): Preview => ({
	url: `http://localhost:5173/${title.toLowerCase()}`,
	title,
	image: page(title, "#6366f1", dark, title === "Settings"
		? ["Theme · System, Light, Dark", "Weekly digest · On", "Language · English", "Time zone · Automatic"]
		: ["INV-026 · Northwind · $1,240.00", "INV-027 · Acme Co · $380.50", "INV-028 · Globex · $12,900.00", "INV-029 · Initech · $75.00"]),
})

/** The page a server action serves on its port, for the browser pane: the app, or the API's index. */
export const servedPreview = (repo: string, port: number): Preview => ({
	...(repo.endsWith("/web")
		? previewOf("Invoices")
		: { title: "API", image: page("API", "#0ea5e9", false, ["GET /health · 200 · ok", "GET /invoices · 200 · 42 rows", "POST /webhooks · 202", "GET /reminders · 200 · 7 due"], `localhost:${port}`) }),
	url: `http://localhost:${port}/`,
	port,
})

// ---------------------------------------------------------------------------
// Workspaces
// ---------------------------------------------------------------------------

const call = (id: string, kind: ToolCall["kind"], target: string, duration: number, extra: Partial<ToolCall> = {}): ToolCall =>
	({ id, kind, target, status: "succeeded", duration, ...extra })

const term = (id: string, cwd: string, command: string, text: string, exitCode = 0): TerminalEntry =>
	({ id, cwd, command, exitCode, output: [{ text, ...(exitCode === 0 ? {} : { error: true }) }] })

const checks = (failing: boolean, web: boolean): ReadonlyArray<CheckRun> => [
	{ name: "Typecheck", status: "passed", required: true, duration: 41_000 },
	{ name: "Lint", status: "passed", required: true, duration: 18_000 },
	failing
		? { name: "Unit tests", status: "failed", required: true, duration: 96_000, description: "InvoicesTable › keeps the page after sorting: expected 2, received 1", href: "#ci-unit-tests" }
		: { name: "Unit tests", status: "passed", required: true, duration: 88_000 },
	web ? { name: "Preview deploy", status: "passed", duration: 63_000 } : { name: "Migrations", status: "passed", required: true, duration: 22_000 },
	{ name: "End-to-end", status: "skipped", description: "Runs on release branches only" },
]

const turn = (t: SampleTime, id: string, prompt: string, at: string, minutes: number, items: Turn["items"], usage: { readonly tokens: number; readonly cost: number }, extra: Partial<Turn> = {}): Turn => ({
	id, prompt, mode: "code", items, state: "done", model: "quill-4", startedAt: t.instant(at),
	endedAt: t.instant(new Date(Date.parse(at) + minutes * 60_000).toISOString()), ...usage, ...extra,
})

const file = (path: string, before: string | null, after: string): WorkspaceFile => ({ path, before, after })

/** The sample workspaces, each with the pages its agent made; the turn that made a page's latest version lists it. */
export const seedWorkspaces = (t: SampleTime): ReadonlyArray<Workspace> => {
	const pages = samplePages(t)
	return seedCode(t).map((w) => {
		const made = pages[w.id]
		if (made === undefined) return w
		const turns = w.turns.map((turn, i) => (i === w.turns.length - 1 ? { ...turn, artifacts: made.map((a) => ({ name: a.name, title: a.versions.at(-1)!.title, version: a.versions.at(-1)!.version })) } : turn))
		return { ...w, artifacts: made, turns }
	})
}

const seedCode = (t: SampleTime): ReadonlyArray<Workspace> => [
	{
		id: "dark-mode", repo: "fieldwork/web", title: "Dark mode for settings", branch: "rohan/settings-dark-mode", base: "main",
		createdAt: t.instant("2026-11-30T13:38:00.000Z"), updatedAt: t.instant("2026-11-30T13:44:30.000Z"), model: "quill-4", effort: "medium",
		setup: [], gate: null, comments: [], pullRequest: null, behind: 0, conflicts: [], queued: [], unread: false, archived: false,
		turns: [turn(t, "t1", "Add a theme switch to Settings: System, Light and Dark. The colors should come from the tokens, not the components.", "2026-11-30T13:38:00.000Z", 0, [
			{ _tag: "Text", id: "a1", body: "I’ll make the tokens follow `color-scheme`, then add a Theme control to the Settings page that sets it." },
			{ _tag: "Tools", id: "c1", calls: [
				call("s1", "search", "prefers-color-scheme", 900),
				call("r1", "read", "src/theme/tokens.css", 300),
				call("r2", "read", "src/settings/SettingsPage.tsx", 300),
				call("r3", "read", "src/settings/preferences.ts", 200),
				call("e1", "edit", "src/theme/tokens.css", 2100, changeCount(tokensBefore, tokensAfter)),
				{ id: "e2", kind: "edit", target: "src/settings/SettingsPage.tsx", status: "running" },
			] },
		], { tokens: 21_400, cost: 0.19 }, { state: "running", endedAt: null, todos: [
			{ text: "Make the tokens follow `color-scheme`", status: "done" },
			{ text: "Add a Theme control to Settings", status: "active" },
			{ text: "Save the choice in preferences", status: "pending" },
			{ text: "Test System, Light and Dark", status: "pending" },
		], tasks: [
			{ id: "dev", kind: "command", title: "bun run dev --port 5173", state: "running", startedAt: t.instant("2026-11-30T13:39:10.000Z"), endedAt: null,
				output: "VITE v7.1  ready in 412 ms\n➜  Local:   http://localhost:5173/\n1:43:58 PM [vite] hmr update /src/theme/tokens.css" },
			{ id: "colors", kind: "subagent", title: "Find every hard-coded color under src/settings", state: "finished",
				startedAt: t.instant("2026-11-30T13:39:20.000Z"), endedAt: t.instant("2026-11-30T13:40:02.000Z"),
				output: "Two files set colors by hand: SettingsPage.tsx (4) and preferences.ts (1). Everything else reads the tokens.",
				calls: [
					call("cs1", "search", "#[0-9a-f]{3,6}", 900),
					call("cr1", "read", "src/settings/SettingsPage.tsx", 300),
					call("cr2", "read", "src/settings/preferences.ts", 200),
				] },
		] })],
		files: [file("src/theme/tokens.css", tokensBefore, tokensAfter), file("src/settings/SettingsPage.tsx", settingsBefore, settingsBefore), file("src/settings/preferences.ts", prefsText, prefsText)],
		terminal: [term("dev", "~/fieldwork/web", "bun run dev --port 5173", "VITE v7.1  ready in 412 ms\n➜  Local:   http://localhost:5173/")],
		preview: previewOf("Settings"),
	},
	{
		id: "audit-export", repo: "fieldwork/api", title: "Export the audit log as CSV", branch: "mei/audit-export", owner: "Mei Tan", policy: "anyone", base: "main",
		createdAt: t.instant("2026-11-30T13:20:00.000Z"), updatedAt: t.instant("2026-11-30T13:31:00.000Z"), model: "quill-4", effort: "high", harness: "terminal",
		setup: [], comments: [], pullRequest: null, behind: 0, conflicts: [], queued: [], unread: true, archived: false, preview: null,
		gate: { id: "migrate", title: "Run a database migration", command: "bun run db:migrate --to 0042_audit_export_index", reason: "Adds an index on audit_events in this worktree’s database, so a year of events exports in seconds." },
		turns: [turn(t, "t1", "Let admins download the audit log for a date range as a CSV file.", "2026-11-30T13:20:00.000Z", 0, [
			{ _tag: "Text", id: "a1", body: "I’ll add a CSV route next to the audit list, cap it with a config limit, and index the table so large ranges stay fast." },
			{ _tag: "Tools", id: "c1", calls: [
				call("s1", "search", "auditEvents(", 700),
				call("r1", "read", "src/audit/query.ts", 300),
				call("r2", "read", "src/routes/admin.ts", 200),
				call("w1", "create", "src/audit/export.ts", 2600, changeCount("", exportAfter)),
				call("e1", "edit", "src/routes/admin.ts", 900, changeCount(adminBefore, adminAfter)),
				call("e2", "edit", "src/config.ts", 700, changeCount(configBefore, configWithExport)),
				call("w2", "create", "migrations/0042_audit_export_index.sql", 600, changeCount("", migration)),
				{ id: "m1", kind: "run", target: "bun run db:migrate --to 0042_audit_export_index", status: "waiting" },
			] },
			{ _tag: "Text", id: "a2", body: "The route and the index are written. Running the migration changes this worktree’s database, so I need your OK first." },
		], { tokens: 38_900, cost: 0.41 }, { state: "running", endedAt: null, model: "quill-4" })],
		files: [
			file("src/audit/export.ts", null, exportAfter), file("src/routes/admin.ts", adminBefore, adminAfter), file("src/config.ts", configBefore, configWithExport),
			file("migrations/0042_audit_export_index.sql", null, migration),
		],
		terminal: [term("setup", "~/fieldwork/api", "bun run db:migrate", "Already up to date: 0041_members_role")],
	},
	{
		id: "invoices-paging", repo: "fieldwork/web", title: "Paginate the invoices table", branch: "rohan/invoices-paging", base: "main",
		createdAt: t.instant("2026-11-30T11:02:00.000Z"), updatedAt: t.instant("2026-11-30T12:54:00.000Z"), model: "quill-4", effort: "medium",
		setup: [], gate: null, behind: 2, conflicts: [], queued: [], unread: false, archived: false,
		turns: [turn(t, "t1", "The invoices table gets slow past a few hundred rows. Page it, 25 at a time, and keep sorting working.", "2026-11-30T11:02:00.000Z", 6, [
			{ _tag: "Text", id: "a1", body: "I’ll slice the sorted rows into pages of 25 and add the Pagination control under the table." },
			{ _tag: "Tools", id: "c1", calls: [
				call("r1", "read", "src/invoices/InvoicesTable.tsx", 300), call("r2", "read", "src/ui/Pagination.tsx", 200),
				call("e1", "edit", "src/invoices/InvoicesTable.tsx", 3200, changeCount(tableBefore, tableAfter)),
				call("e2", "edit", "src/invoices/InvoicesTable.test.tsx", 1800, changeCount(tableTestBefore, tableTestAfter)),
				call("x1", "run", "bun test src/invoices", 4100),
				call("p1", "run", "git push -u origin rohan/invoices-paging", 1300),
			] },
			{ _tag: "Text", id: "a2", body: "Pages hold 25 invoices and sorting resets to page 1. The tests pass locally; I opened [#512](https://fieldwork.dev/fieldwork/web/pull/512)." },
		], { tokens: 52_300, cost: 0.58 })],
		files: [file("src/invoices/InvoicesTable.tsx", tableBefore, tableAfter), file("src/invoices/InvoicesTable.test.tsx", tableTestBefore, tableTestAfter)],
		comments: [],
		terminal: [term("t1", "~/fieldwork/web", "bun test src/invoices", "✓ sorts by due date\n✓ pages 25 invoices at a time\n✓ keeps the page after sorting\n\n3 passed · 0 failed")],
		preview: previewOf("Invoices"),
		pullRequest: { number: 512, reviewers: [{ name: "Mei Tan", state: "requested" }, { name: AI_REVIEWER, kind: "agent", state: "commented" }], title: "Paginate the invoices table", body: "## Summary\n\nThe invoices table shows 25 rows a page, with Previous and Next.\n", state: "open", commitMessage: { state: "written", text: "Paginate the invoices table (#512)\n\nShow 25 invoices a page with Previous and Next, and keep the page when the table is sorted." }, checks: checks(true, true), autoFix: false, autoMerge: false },
	},
	{
		id: "webhook-retries", repo: "fieldwork/api", title: "Retry webhook deliveries", branch: "rohan/webhook-retries", base: "main",
		createdAt: t.instant("2026-11-30T09:40:00.000Z"), updatedAt: t.instant("2026-11-30T12:12:00.000Z"), model: "quill-4-deep", effort: "high",
		setup: [], gate: null, behind: 0, conflicts: [], queued: [], unread: false, archived: false, preview: null, share: "webhook-retries-shared",
		turns: [
			turn(t, "t1", "Retry webhook deliveries that fail with a 5xx, with exponential backoff. Give up on 4xx at once.", "2026-11-30T09:40:00.000Z", 4, [
				{ _tag: "Tools", id: "c1", calls: [
					call("r1", "read", "src/webhooks/send.ts", 300), call("r2", "read", "src/config.ts", 200),
					call("e1", "edit", "src/webhooks/send.ts", 2900, changeCount(sendBefore, sendAfter)),
					call("e2", "edit", "src/config.ts", 600, changeCount(configBefore, configWithRetry)),
					call("w1", "create", "src/webhooks/send.test.ts", 1500, changeCount("", sendTest)),
					call("x1", "run", "bun test src/webhooks", 2300),
				] },
				{ _tag: "Text", id: "a1", body: "A 5xx or a network error now retries up to `webhookAttempts` times, waiting 1s, 2s, 4s between tries. A 4xx fails at once. Both cases have tests." },
			], { tokens: 31_700, cost: 1.12 }, { model: "quill-4-deep" }),
			turn(t, "t2", "Open a pull request.", "2026-11-30T11:58:00.000Z", 1, [
				{ _tag: "Tools", id: "c1", calls: [call("p1", "run", "git push -u origin rohan/webhook-retries", 1400), call("p2", "fetch", "Open pull request #509", 900)] },
				{ _tag: "Text", id: "a1", body: "Opened [#509](https://fieldwork.dev/fieldwork/api/pull/509). Every check passed; it’s ready to merge." },
			], { tokens: 4_100, cost: 0.14 }, { model: "quill-4-deep" }),
		],
		files: [file("src/webhooks/send.ts", sendBefore, sendAfter), file("src/config.ts", configBefore, configWithRetry), file("src/webhooks/send.test.ts", null, sendTest)],
		comments: [],
		terminal: [term("t1", "~/fieldwork/api", "bun test src/webhooks", "✓ retries a 503, then delivers\n✓ gives up on a 404 at once\n\n2 passed · 0 failed")],
		pullRequest: { number: 509, issue: { key: "FW-434", title: "Webhook deliveries drop on a 503", state: "open" }, reviewers: [{ name: "Sam Ortiz", state: "changes" }], title: "Retry webhook deliveries with backoff", body: "## Summary\n\nA 5xx or a network error no longer drops a delivery: it tries again after 1s, 2s and 4s, up to `config.webhookAttempts`.\n\n## Changes\n\n- `src/webhooks/send.ts`\n- `src/config.ts`\n- `src/webhooks/send.test.ts` (new)\n", state: "open", commitMessage: { state: "edited", text: "Retry webhook deliveries with backoff (#509)\n\nA 5xx or a network error tries again after 1s, 2s and 4s, up to config.webhookAttempts." }, checks: checks(false, false), autoFix: true, autoMerge: false },
	},
	{
		id: "date-picker-zone", repo: "fieldwork/web", title: "Fix the date picker’s time zone", branch: "sam/date-picker-zone", owner: "Sam Ortiz", base: "main",
		createdAt: t.instant("2026-11-29T15:10:00.000Z"), updatedAt: t.instant("2026-11-29T16:40:00.000Z"), model: "quill-4", effort: "low",
		setup: [], gate: null, behind: 0, conflicts: [], queued: [], unread: false, archived: false, preview: null,
		turns: [turn(t, "t1", "In Tokyo the date picker shows yesterday. Fix it.", "2026-11-29T15:10:00.000Z", 3, [
			{ _tag: "Tools", id: "c1", calls: [call("r1", "read", "src/dates/day.ts", 200), call("e1", "edit", "src/dates/day.ts", 1200, changeCount(pickerBefore, pickerAfter)), call("x1", "run", "TZ=Asia/Tokyo bun test src/dates", 1900)] },
			{ _tag: "Text", id: "a1", body: "`toDay` read the date in UTC. It now takes the reader’s time zone, so 9:00 in Tokyo stays on the same day." },
		], { tokens: 9_800, cost: 0.08 })],
		files: [file("src/dates/day.ts", pickerBefore, pickerAfter)],
		comments: [],
		terminal: [],
		pullRequest: { number: 505, reviewers: [{ name: me.name, state: "approved" }], title: "Read the picked day in the reader’s time zone", state: "merged", checks: checks(false, true), autoFix: false, autoMerge: true, mergedAt: t.instant("2026-11-29T16:40:00.000Z") },
	},
	{
		id: "invoice-filters-link", repo: "fieldwork/web", title: "Keep invoice filters in the link", branch: "sam/invoice-filters-link", owner: "Sam Ortiz", base: "main",
		createdAt: t.instant("2026-11-30T10:15:00.000Z"), updatedAt: t.instant("2026-11-30T13:12:00.000Z"), model: "quill-4", effort: "medium",
		setup: [], gate: null, behind: 0, conflicts: [], queued: [], unread: true, archived: false, preview: null,
		turns: [turn(t, "t1", "When I reload the invoices page the status filter resets. Keep it in the URL.", "2026-11-30T10:15:00.000Z", 4, [
			{ _tag: "Tools", id: "c1", calls: [call("r1", "read", "src/invoices/InvoiceFilters.tsx", 200), call("e1", "edit", "src/invoices/InvoiceFilters.tsx", 1400, changeCount(filtersBefore, filtersAfter)), call("p1", "fetch", "Open pull request #514", 900)] },
			{ _tag: "Text", id: "a1", body: "The status filter now reads and writes `?status=`, so a reload or a shared link keeps it. Opened [#514](https://fieldwork.dev/fieldwork/web/pull/514) and asked Rohan to review." },
		], { tokens: 11_400, cost: 0.09 })],
		files: [file("src/invoices/InvoiceFilters.tsx", filtersBefore, filtersAfter)],
		comments: [],
		terminal: [],
		pullRequest: { number: 514, reviewers: [{ name: me.name, state: "requested" }, { name: AI_REVIEWER, kind: "agent", state: "approved" }], title: "Keep the invoice status filter in the link", body: "## Summary\n\nThe status filter is a search parameter now, so reloading or sharing the page keeps it.\n", state: "open", checks: checks(false, true).map((c) => (c.name === "Unit tests" ? { name: c.name, status: "pending" as const, required: true } : c)), autoFix: false, autoMerge: false },
	},
	{
		id: "reminders-twice", repo: "fieldwork/api", title: "Why do reminders send twice?", branch: "rohan/reminders-question", base: "main",
		createdAt: t.instant("2026-11-30T13:05:00.000Z"), updatedAt: t.instant("2026-11-30T13:07:00.000Z"), model: "quill-4", effort: "medium",
		setup: [], gate: null, behind: 0, conflicts: [], queued: [], unread: true, archived: false, preview: null, files: [], comments: [], terminal: [], pullRequest: null,
		turns: [turn(t, "t1", "Why do some customers get the same reminder twice?", "2026-11-30T13:05:00.000Z", 2, [
			{ _tag: "Tools", id: "c1", calls: [call("s1", "search", "deliveryKey", 600), call("r1", "read", "src/reminders/deliver.ts", 300), call("r2", "read", "src/jobs/retry.ts", 300)] },
			{ _tag: "Text", id: "a1", body: "A retry gets a new job id, and `deliver` builds its receipt key from the job id, so the second attempt doesn’t see the first one’s receipt and sends again.\n\nKeying the receipt on the reminder id instead (`deliveryKey(job.reminderId)`) makes a retry find the receipt and stop. Switch to Code and I’ll make that change with a test." },
		], { tokens: 12_200, cost: 0.11 }, { mode: "ask" })],
	},
	{
		id: "morning-triage", repo: "fieldwork/web", title: "Morning triage", branch: "rohan/morning-triage", base: "main",
		createdAt: t.instant("2026-11-27T15:12:00.000Z"), updatedAt: t.instant("2026-11-30T09:06:12.000Z"), model: "quill-4", effort: "medium",
		routine: { id: "routine-triage", name: "Morning triage", cause: "schedule" },
		setup: [], gate: null, behind: 0, conflicts: [], queued: [], unread: false, archived: false, preview: null, files: [], comments: [], terminal: [], pullRequest: null,
		turns: [turn(t, "t1", "Read the issues opened since yesterday. Label each one, close duplicates with a link to the original, and post a short summary of what needs a person.", "2026-11-30T09:00:00.000Z", 6, [
			{ _tag: "Tools", id: "c1", calls: [call("f1", "fetch", "Issues opened since Nov 27", 900), call("f2", "fetch", "Label #431, #432, #434", 700), call("f3", "fetch", "Close #433 as a duplicate of #402", 500)] },
			{ _tag: "Text", id: "a1", body: "Four issues since Friday. I labelled three and closed #433 as a duplicate of #402.\n\nNeeds a person: #431, invoices over 10,000 rows time out on export. It reproduces, and the fix touches the export queue." },
		], { tokens: 9_400, cost: 0.08 })],
	},
]

// ---------------------------------------------------------------------------
// What the sample agent does with a new task
// ---------------------------------------------------------------------------

/** Where a task's words point in each repository: the file the agent opens, and the change it makes. */
const areas: ReadonlyArray<{ readonly words: RegExp; readonly repo: string; readonly path: string; readonly before: string; readonly after: (task: string) => string }> = [
	{ words: /paginat|pages?\b/iu, repo: "fieldwork/web", path: "src/invoices/InvoicesTable.tsx", before: tableBefore, after: () => tableAfter },
	{ words: /setting|theme|dark/iu, repo: "fieldwork/web", path: "src/settings/SettingsPage.tsx", before: settingsBefore, after: () => settingsAfter },
	{ words: /webhook|retr/iu, repo: "fieldwork/api", path: "src/webhooks/send.ts", before: sendBefore, after: () => sendAfter },
	{ words: /audit/iu, repo: "fieldwork/api", path: "src/audit/export.ts", before: "", after: () => exportAfter },
]

const filler = new Set(["a", "an", "the", "to", "of", "for", "in", "on", "and", "with", "from", "into", "it", "so", "that", "this", "please", "can", "you", "make"])
const slug = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-").split("-").filter((w) => w !== "" && !filler.has(w)).slice(0, 4).join("-") || "task"

/** The branch a new workspace gets: the person's name and a few words of the task. */
export const branchFor = (task: string, taken: ReadonlyArray<string>) => {
	const base = `${me.id}/${slug(task)}`
	let name = base
	for (let n = 2; taken.includes(name); n++) name = `${base}-${n}`
	return name
}

/** "Add a CSV export": the task's first line as a title, at most 60 characters. */
export const titleFor = (task: string) => {
	const first = (task.trim().split("\n")[0] ?? "").replace(/[.?!]+$/u, "")
	// a task typed in lower case still reads as a title
	const line = first.charAt(0).toUpperCase() + first.slice(1)
	return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line
}

/** The edit and the test a task asks for in a repository. */
export const taskEdit = (repo: string, task: string) => {
	const area = areas.find((a) => a.repo === repo && a.words.test(task))
	const web = repo === "fieldwork/web"
	if (area !== undefined) {
		const test = area.path.replace(/\.tsx?$/u, (ext) => `.test${ext}`)
		return {
			file: { path: area.path, before: area.before === "" ? null : area.before, after: area.after(task) },
			test: { path: test, before: null, after: `it(${JSON.stringify(titleFor(task))}, async () => {\n  expect(await run()).toMatchSnapshot()\n})\n` },
			read: [area.path],
			web,
		}
	}
	const path = web ? "src/app/routes.tsx" : "src/routes/index.ts"
	const before = web ? `export const routes = [\n  { path: "/", page: Home },\n  { path: "/invoices", page: Invoices },\n]\n` : `router.get("/health", health)\nrouter.use("/admin", admin)\n`
	const note = titleFor(task)
	const after = web
		? `export const routes = [\n  { path: "/", page: Home },\n  { path: "/invoices", page: Invoices },\n  // ${note}\n  { path: "/${slug(task)}", page: lazy(() => import("./${slug(task)}")) },\n]\n`
		: `router.get("/health", health)\nrouter.use("/admin", admin)\n// ${note}\nrouter.use("/${slug(task)}", ${slug(task).replaceAll("-", "_")})\n`
	return {
		file: { path, before, after },
		test: { path: web ? `src/${slug(task)}/index.test.tsx` : `test/${slug(task)}.test.ts`, before: null, after: `it(${JSON.stringify(note)}, async () => {\n  expect(await run()).toBeDefined()\n})\n` },
		read: [path, web ? "src/app/App.tsx" : "src/server.ts"],
		web,
	}
}

/** What the agent says about a question in Ask mode, in two short paragraphs. */
export const answerFor = (repo: string, question: string, files: ReadonlyArray<string>) =>
	`In ${repo}, ${titleFor(question).replace(/^(why|how|where|what)\s+/iu, "").toLowerCase() || "this"} comes down to ${files.length === 1 ? `\`${files[0]}\`` : `${files.slice(0, -1).map((f) => `\`${f}\``).join(", ")} and \`${files.at(-1)}\``}: the code there is the only path that does it, and nothing else calls it.\n\nI haven’t changed anything. Switch to Code and send it again if you want me to make a change.`

/** The checks a new pull request runs. */
export const newChecks = (web: boolean): ReadonlyArray<CheckRun> => [
	{ name: "Typecheck", status: "pending", required: true },
	{ name: "Lint", status: "pending", required: true },
	{ name: "Unit tests", status: "pending", required: true },
	web ? { name: "Preview deploy", status: "pending" } : { name: "Migrations", status: "pending", required: true },
	{ name: "End-to-end", status: "skipped", description: "Runs on release branches only" },
]

/** A comment the person left, and the agent's answer once it acted on it. */
export const replyTo = (comment: ReviewComment) => `Done: changed line ${comment.line} of ${comment.path.split("/").at(-1)} as you asked.`

// ---------------------------------------------------------------------------
// The rest of each repository: what "@" offers and the Files pane lists
// ---------------------------------------------------------------------------

/** Every path in each sample repository's base branch, beside the files the agents touch. */
const trees: Readonly<Record<string, ReadonlyArray<string>>> = {
	"fieldwork/web": [
		"package.json", "README.md", "tsconfig.json", "vite.config.ts",
		"src/app/App.tsx", "src/app/routes.tsx", "src/config.ts",
		"src/dates/day.ts", "src/invoices/InvoicesPage.tsx", "src/invoices/InvoicesTable.tsx", "src/invoices/InvoicesTable.test.tsx",
		"src/settings/SettingsPage.tsx", "src/settings/preferences.ts", "src/theme/tokens.css",
		"src/ui/Button.tsx", "src/ui/Section.tsx", "src/ui/Toggle.tsx", "src/ui/index.ts",
	],
	"fieldwork/api": [
		"package.json", "README.md", "tsconfig.json", "docker-compose.yml",
		"migrations/0041_invoices_due.sql", "src/audit/list.ts", "src/config.ts", "src/routes/admin.ts", "src/routes/index.ts", "src/server.ts",
		"src/webhooks/send.ts", "src/webhooks/queue.ts", "test/health.test.ts",
	],
}

/** The worktree's paths: the base branch's, and every file the agent added. Sorted, each once. */
export const treeOf = (w: Pick<Workspace, "repo" | "files">): ReadonlyArray<string> =>
	[...new Set([...(trees[w.repo] ?? []), ...w.files.map((f) => f.path)])].sort((a, b) => a.localeCompare(b))

/** A file's text in the worktree: the agent's version of a file it touched, or a short stand-in. */
export const textOf = (w: Pick<Workspace, "repo" | "files">, path: string): string | null => {
	const touched = w.files.find((f) => f.path === path)
	if (touched !== undefined) return touched.after
	if (!(trees[w.repo] ?? []).includes(path)) return null
	if (path === "package.json") return `{\n  "name": "${w.repo.split("/")[1]}",\n  "private": true,\n  "scripts": { "dev": "vite", "test": "bun test", "typecheck": "tsc --noEmit" }\n}\n`
	if (path.endsWith(".md")) return `# ${w.repo}\n\nRun \`bun install\`, then \`bun run dev\`.\n`
	if (path.endsWith(".sql")) return `alter table invoices add column due_at timestamptz;\n`
	if (path.endsWith(".css")) return `:root {\n  --accent: #3b5bdb;\n}\n`
	const name = path.split("/").at(-1)!.replace(/\.(test\.)?[a-z]+$/u, "")
	return `// ${path}\nexport function ${name.replace(/[^A-Za-z0-9]/gu, "")}() {\n  // …\n}\n`
}

/** The comments an AI review leaves on a change: one on each changed file's first added line that does something. */
export const aiReviewOf = (w: Pick<Workspace, "files">): ReadonlyArray<{ readonly path: string; readonly line: number; readonly body: string }> =>
	w.files.filter((f) => f.before !== f.after).slice(0, 3).flatMap((f) => {
		const before = new Set((f.before ?? "").split("\n"))
		const lines = f.after.split("\n")
		const index = lines.findIndex((l) => l.trim().length > 8 && !before.has(l) && !/^\s*(\/\/|\/\*|\*|import |export \{)/u.test(l))
		if (index < 0) return []
		const line = lines[index]!
		const body = /\.test\./u.test(f.path)
			? "This test only checks the happy path. Add a case for the failure the change guards against."
			: /catch|retry|retries/iu.test(line) ? "What happens when every retry fails? Make sure the error reaches the caller or the logs."
				: /fetch|await/u.test(line) ? "This waits on the network with no timeout. Consider one, so a slow upstream can’t hang the request."
					: "Nothing covers this line yet. Add a test, or say why it doesn’t need one."
		return [{ path: f.path, line: index + 1, body }]
	})

/** A pull request's description from its workspace: what it does, and the files it changes. */
export const pullRequestBody = (w: Pick<Workspace, "title" | "files" | "turns">) => {
	const changed = w.files.filter((f) => f.before !== f.after)
	const ask = w.turns[0]?.prompt.split("\n")[0] ?? w.title
	return `## Summary\n\n${ask}\n\n## Changes\n\n${changed.map((f) => `- \`${f.path}\`${f.before === null ? " (new)" : ""}`).join("\n")}\n`
}

/** The squash commit message the agent writes from the change: a summary line, then what changed and why. */
export const squashMessageFor = (w: Pick<Workspace, "title" | "files" | "pullRequest">) => {
	const changed = w.files.filter((f) => f.before !== f.after)
	const summary = w.pullRequest?.title ?? w.title
	const added = changed.filter((f) => f.before === null).length
	const lines = changed.slice(0, 6).map((f) => `- ${f.before === null ? "Add" : "Change"} ${f.path}`)
	const more = changed.length > 6 ? [`- And ${changed.length - 6} more files`] : []
	return `${summary} (#${w.pullRequest?.number ?? 0})\n\n${[...lines, ...more].join("\n")}${added > 0 ? `\n\n${added === 1 ? "One new file" : `${added} new files`}.` : ""}`
}

/**
 * Yours: triage on the web app every weekday morning, a fix whenever the API's checks fail, an error
 * sweep on the API at ten to each hour (the first comes five minutes after the page opens), and a first
 * review of each pull request opened on the web app. Mei's, on the API, turned off after three runs in
 * a row the budget refused.
 */
export const sampleRoutines = (list: ReadonlyArray<Repo>): Array<Routine> => {
	const [web, api] = [list[0]?.id, list[1]?.id]
	if (web === undefined || api === undefined) return []
	return [
		{
			id: "routine-triage", owner: me.id, ownerName: me.name, repo: web, name: "Morning triage",
			prompt: "Read the issues opened since yesterday. Label each one, close duplicates with a link to the original, and post a short summary of what needs a person.",
			trigger: { _tag: "Schedule", cron: "0 9 * * 1-5" }, model: "quill-4", effort: "medium", reuse: true, on: true, refusals: 0,
			runs: [
				{ id: "run-t3", cause: "schedule", at: "2026-11-30T09:00:00.000Z", state: "finished", workspace: "morning-triage", endedAt: "2026-11-30T09:06:12.000Z" },
				{ id: "run-t2", cause: "manual", at: "2026-11-27T15:12:00.000Z", state: "finished", workspace: "morning-triage", endedAt: "2026-11-27T15:17:40.000Z" },
				{ id: "run-t1", cause: "schedule", at: "2026-11-27T09:00:00.000Z", state: "failed", workspace: "morning-triage", reason: "The agent stopped: the issue tracker didn’t answer.", endedAt: "2026-11-27T09:02:03.000Z" },
			],
		},
		{
			id: "routine-checks", owner: me.id, ownerName: me.name, repo: api, name: "Fix failing checks",
			prompt: "A check failed on the default branch. Read its log, find the change that broke it, and open a pull request with the smallest fix. Say what broke in the description.",
			trigger: { _tag: "Event", on: "ci_failed", label: "" }, model: "quill-4", effort: "high", reuse: false, on: true, refusals: 0,
			runs: [
				{ id: "run-c2", cause: "event", at: "2026-11-29T18:41:00.000Z", state: "skipped", reason: "The last run was still working." },
				{ id: "run-c1", cause: "event", at: "2026-11-29T18:20:00.000Z", state: "finished", workspace: "webhook-retries", reason: "test failed on main", endedAt: "2026-11-29T18:33:19.000Z" },
			],
		},
		{
			id: "routine-errors", owner: me.id, ownerName: me.name, repo: api, name: "Error sweep",
			prompt: "Read the last hour of errors in the API logs. Group them by cause, and open a pull request for any with an obvious fix.",
			trigger: { _tag: "Schedule", cron: "50 * * * *" }, model: "quill-4", effort: "low", reuse: true, on: true, refusals: 0, runs: [],
		},
		{
			id: "routine-review", owner: me.id, ownerName: me.name, repo: web, name: "First review",
			prompt: "Read the new pull request's diff. Leave a comment on anything risky, and say in one line whether it's ready for a person.",
			trigger: { _tag: "Event", on: "pull_request_opened", label: "" }, model: "quill-4", effort: "medium", reuse: false, on: true, refusals: 0, runs: [],
		},
		{
			id: "routine-deps", owner: "mei", ownerName: "Mei Tan", repo: api, name: "Dependency updates",
			prompt: "Update the dependencies with a new minor or patch release, run the tests, and open one pull request with the changelog of each.",
			trigger: { _tag: "Schedule", cron: "0 6 * * 1" }, model: "ember-pro", effort: "low", reuse: false, on: false, offReason: "too_many_refusals", refusals: 3,
			runs: [
				{ id: "run-d3", cause: "schedule", at: "2026-11-30T06:00:00.000Z", state: "refused", reason: "This repository’s monthly budget is spent.", endedAt: "2026-11-30T06:00:00.000Z" },
				{ id: "run-d2", cause: "manual", at: "2026-11-24T11:30:00.000Z", state: "refused", reason: "This repository’s monthly budget is spent.", endedAt: "2026-11-24T11:30:00.000Z" },
				{ id: "run-d1", cause: "schedule", at: "2026-11-23T06:00:00.000Z", state: "refused", reason: "This repository’s monthly budget is spent.", endedAt: "2026-11-23T06:00:00.000Z" },
			],
		},
	]
}

/** The open issues the connected issue tracker offers to link. */
export const sampleIssues: ReadonlyArray<TrackerIssue> = [
	{ key: "FW-431", title: "Invoices over 10,000 rows time out on export", state: "open" },
	{ key: "FW-432", title: "The invoice filter resets on reload", state: "open" },
	{ key: "FW-434", title: "Webhook deliveries drop on a 503", state: "open" },
	{ key: "FW-436", title: "Invoices table is slow past a few hundred rows", state: "open" },
]
