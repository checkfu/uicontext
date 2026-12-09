import { Duration, Effect, SubscriptionRef } from "effect"
import type { SampleTime } from "../../shared/sample.ts"
import type { Turn, Workspace, WorkspaceFile } from "../domain/Workspace.ts"
import type { ToolCall } from "../../../domain/ToolCall.ts"
import type { TerminalEntry } from "../../../domain/Terminal.ts"

// The size case: one workspace with a transcript of 2,000 tool calls, a diff of 20,000 lines across
// 300 files and a terminal of 100,000 lines, and 50 more workspaces running at once. Generated the
// same way every time, so measurements compare. Delete it with seed.ts.

const now = Date.parse("2026-11-30T14:00:00.000Z")
const dirs = ["src/billing", "src/accounts", "src/reports", "src/settings", "src/ui", "src/api", "packages/core/src", "packages/sync/src", "test/e2e", "scripts"]
const words = ["invoice", "tenant", "ledger", "override", "locale", "export", "payment", "refund", "schedule", "webhook", "session", "audit"]
const kinds: ReadonlyArray<ToolCall["kind"]> = ["read", "search", "edit", "run", "read", "list", "think", "fetch"]

const pathOf = (i: number) => `${dirs[i % dirs.length]}/${words[i % words.length]}${words[(i * 7) % words.length]!.replace(/^./, (c) => c.toUpperCase())}${i}.ts`

/** A file of `lines` lines; `changed` of them differ between before and after. */
const fileOf = (i: number, lines: number): WorkspaceFile => {
	const before: Array<string> = []
	const after: Array<string> = []
	for (let l = 0; l < lines; l++) {
		const word = words[(i + l) % words.length]!
		const line = `\tconst ${word}${l} = await load${word.replace(/^./, (c) => c.toUpperCase())}(tenant, { page: ${l}, size: ${(l * 13) % 97} })`
		before.push(line)
		// every other line changes, so a file of `lines` lines adds and removes about half each
		after.push(l % 2 === 0 ? `${line} ?? defaults.${word}` : line)
	}
	return { path: pathOf(i), before: `export async function run${i}(tenant: Tenant) {\n${before.join("\n")}\n}\n`, after: `export async function run${i}(tenant: Tenant) {\n${after.join("\n")}\n}\n` }
}

const callOf = (turn: number, i: number): ToolCall => {
	const kind = kinds[(turn + i) % kinds.length]!
	const n = turn * 50 + i
	return {
		id: `c${turn}-${i}`, kind,
		target: kind === "run" ? `pnpm vitest run ${pathOf(n)}` : kind === "search" ? `${words[n % words.length]}Override` : kind === "think" ? "Planning the next edit" : kind === "fetch" ? `https://example.com/docs/${words[n % words.length]}` : pathOf(n % 300),
		status: "succeeded", duration: 200 + ((n * 37) % 4000),
		...(kind === "edit" ? { additions: 1 + (n % 40), deletions: n % 17 } : {}),
	}
}

const terminalOf = (lines: number): ReadonlyArray<TerminalEntry> => {
	const per = 500
	return Array.from({ length: Math.ceil(lines / per) }, (_, e) => {
		const out: Array<string> = []
		for (let l = 0; l < per; l++) {
			const n = e * per + l
			out.push(n % 97 === 0 ? `\x1b[31m FAIL \x1b[0m ${pathOf(n % 300)} > keeps overrides (${n} ms)` : `\x1b[32m ✓ \x1b[0m${pathOf(n % 300)} > case ${n} \x1b[2m(${n % 90} ms)\x1b[0m`)
		}
		return { id: `huge-t${e}`, cwd: "~/fieldwork/web", command: `pnpm vitest run --shard=${e + 1}/${Math.ceil(lines / per)}`, exitCode: e % 7 === 0 ? 1 : 0, output: [{ text: out.join("\n") }] }
	})
}

/** The size case's workspaces: the big one first, then 50 running. */
export const hugeWorkspaces = (t: SampleTime): ReadonlyArray<Workspace> => {
	const iso = (minutesAgo: number) => t.instant(new Date(now - minutesAgo * 60_000).toISOString())
	const base = (id: string, title: string, minutesAgo: number): Workspace => ({
		id, repo: "fieldwork/web", title, branch: `rohan/${id}`, base: "main",
		createdAt: iso(minutesAgo + 600), updatedAt: iso(minutesAgo),
		model: "quill-4", effort: "medium", setup: [], turns: [], gate: null, files: [], comments: [], terminal: [], preview: null,
		pullRequest: null, behind: 0, conflicts: [], queued: [], unread: false, archived: false,
	})
	// 40 turns of 50 tool calls, in groups of 10, with a paragraph after each group
	const turns: ReadonlyArray<Turn> = Array.from({ length: 40 }, (_, turn) => {
		const items: Array<Turn["items"][number]> = []
		for (let g = 0; g < 5; g++) {
			items.push({ _tag: "Tools", id: `g${turn}-${g}`, calls: Array.from({ length: 10 }, (_, i) => callOf(turn, g * 10 + i)) })
			items.push({ _tag: "Text", id: `x${turn}-${g}`, body: `Group ${g + 1} of turn ${turn + 1}: the overrides in \`${pathOf(turn * 5 + g)}\` now fall back to the tenant defaults. ${"The next files read the same ledger, so I checked each caller before editing it. ".repeat(1 + (g % 3))}` })
		}
		const last = turn === 39
		return {
			id: `t${turn}`, prompt: `Step ${turn + 1}: carry the tenant overrides through ${words[turn % words.length]}`, mode: "code", items,
			state: last ? "running" : "done", model: "quill-4", startedAt: iso(400 - turn * 10), endedAt: last ? null : iso(395 - turn * 10),
			tokens: 40_000 + turn * 1_000, cost: 0.4 + turn / 100,
		}
	})
	// 300 files, 20,000 changed lines: about 67 lines each
	const files = Array.from({ length: 300 }, (_, i) => fileOf(i, 66 + (i % 3)))
	const big: Workspace = { ...base("w-huge", "Carry tenant overrides through every service", 0), turns, files, terminal: terminalOf(100_000), unread: true }
	const running = Array.from({ length: 50 }, (_, i): Workspace => ({
		...base(`w-run-${i + 1}`, `${words[i % words.length]!.replace(/^./, (c) => c.toUpperCase())} fix ${i + 1}`, 1 + i),
		turns: [{ id: "t1", prompt: "Fix it", mode: "code", state: "running", model: "quill-4", startedAt: iso(2 + i), endedAt: null, tokens: 1_000 * i, cost: i / 50,
			items: [{ _tag: "Tools", id: "g1", calls: [{ id: "r1", kind: "run", target: "pnpm test", status: "running" }] }] }],
	}))
	return [big, ...running]
}

const streamed = "The tenant defaults now reach every caller, so an override set on one tenant no longer leaks into the next. I checked each service that reads the ledger before changing it, and the tests for each pass. ".split(" ")

/**
 * The big workspace's agent answers fast: about 240 words a second in 30 updates, and a tool call
 * every two seconds, until it's stopped. For measuring a transcript that streams.
 */
export const streamHuge = (ref: SubscriptionRef.SubscriptionRef<ReadonlyArray<Workspace>>) =>
	Effect.gen(function* () {
		for (let tick = 0; ; tick++) {
			yield* Effect.sleep(Duration.millis(33))
			yield* SubscriptionRef.update(ref, (all) => all.map((w) => {
				const turn = w.turns.at(-1)
				if (w.id !== "w-huge" || turn === undefined || turn.state !== "running") return w
				const items = [...turn.items]
				const last = items.at(-1)
				if (tick % 60 === 59) items.push({ _tag: "Tools", id: `live-g${tick}`, calls: [callOf(40, tick % 50)] })
				else if (last?._tag === "Text" && last.id.startsWith("live-")) items[items.length - 1] = { ...last, body: `${last.body}${streamed.slice((tick * 8) % streamed.length, (tick * 8) % streamed.length + 8).join(" ")} ` }
				else items.push({ _tag: "Text", id: `live-x${tick}`, body: "" })
				return { ...w, turns: [...w.turns.slice(0, -1), { ...turn, items, tokens: turn.tokens + 10 }] }
			}))
		}
	})
