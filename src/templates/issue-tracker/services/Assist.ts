import { Context, Effect, Layer, Ref } from "effect"
import { fromMarkdown, toMarkdown } from "../../../Blocks.ts"
import { stateOf } from "../../../domain/Workflow.ts"
import type { Item } from "../../../domain/Record.ts"
import { sampleClock } from "../../shared/clock.ts"
import { read, roundTrip, type Unreachable } from "../../shared/sample.ts"
import { type AssistAsk, type AssistDraft, type AssistEntity, type AssistSettle, destinationAllowed, draftTitle, languageName } from "../domain/Assist.ts"
import { IssueRefused, me } from "../domain/Issue.ts"
import { Credits, CreditsLive } from "./Credits.ts"
import { cycleName, type Health, healthLabel, personName, type Workspace } from "../domain/Workspace.ts"
import { Issues, IssuesLive } from "./Issues.ts"
import { formatCount, formatNumber } from "../../../domain/Format.ts"

// The AI menu's writer and its drafts. A request starts a draft that fills in as the writer goes; the
// page reads it again until it's all in, or stops it. A draft belongs to the person who asked: only
// they see it (My AI drafts) and only they settle it. Confirming makes the change through `Issues`,
// the same write a click makes, so the same rules apply; the AI itself changes nothing.
//
// To use your model, implement `Assist` over your backend and point `AssistLive` at it.

export class Assist extends Context.Service<Assist, {
	/** starts a draft from a page; answers it, still writing */
	readonly ask: (ask: AssistAsk) => Effect.Effect<AssistDraft, IssueRefused>
	/** a draft as it stands: the text written so far while the writer is still going */
	readonly draft: (id: string) => Effect.Effect<AssistDraft, IssueRefused | Unreachable>
	/** the reader's drafts nobody settled yet, newest first */
	readonly drafts: Effect.Effect<ReadonlyArray<AssistDraft>, Unreachable>
	/** stops the writer: what it wrote so far is the draft */
	readonly stop: (id: string) => Effect.Effect<void, IssueRefused>
	/** puts the draft where the person picked, as they left it; answers where it went */
	readonly settle: (settle: AssistSettle) => Effect.Effect<string, IssueRefused>
	readonly discard: (id: string) => Effect.Effect<void, IssueRefused>
	/** a thumb on what the AI wrote, or none: heard by the people tuning it, changes nothing else */
	readonly rate: (id: string, rating: "up" | "down" | null) => Effect.Effect<void, IssueRefused>
}>()("issue-tracker/Assist") {
	static readonly sample = Layer.effect(Assist, Effect.gen(function* () {
		const issues = yield* Issues
		const credits = yield* Credits
		/** each draft, with the whole text the writer will write and when it began */
		const store = yield* Ref.make<ReadonlyArray<{ readonly draft: AssistDraft; readonly full: string; readonly started: number; readonly stopped: number | null }>>([])
		const counter = yield* Ref.make(0)

		/** what the writer reads from the page, as short lines */
		const factsOf = (entity: AssistEntity, ref: string, picked: ReadonlyArray<string>, named: string): Effect.Effect<{ readonly label: string; readonly facts: ReadonlyArray<string>; readonly body: string }, IssueRefused> =>
			Effect.gen(function* () {
				const workspace = yield* issues.workspace.pipe(Effect.orElseSucceed((): Workspace | null => null))
				const all = yield* issues.list.pipe(Effect.orElseSucceed((): ReadonlyArray<Item> => []))
				const status = (i: Item) => (workspace === null ? "" : (stateOf(workspace.states, i.values["status"])?.name ?? ""))
				const line = (i: Item) => `${i.prefix ?? i.id} ${i.title}${status(i) === "" ? "" : ` (${status(i)}${i.values["assignee"] == null ? "" : `, ${personName(String(i.values["assignee"]))}`})`}`
				const done = (i: Item) => workspace !== null && ["completed", "canceled"].includes(stateOf(workspace.states, i.values["status"])?.category ?? "")
				switch (entity) {
					case "issue": {
						const detail = yield* issues.get(ref).pipe(Effect.mapError(() => new IssueRefused({ reason: "That issue is gone." })))
						const comments = detail.threads.flatMap((t) => t.comments)
						return {
							label: `${detail.issue.prefix ?? ref} ${detail.issue.title}`,
							body: toMarkdown(detail.description).trim(),
							facts: [
								line(detail.issue),
								...comments.slice(-3).map((c) => `${c.actor.name}: ${c.body.split("\n")[0] ?? ""}`),
								...detail.activity.slice(-4).map((a) => `${a.actor.name} ${a.action}`),
							],
						}
					}
					case "project": {
						const project = workspace?.projects.find((p) => p.id === ref)
						if (project === undefined) return yield* new IssueRefused({ reason: "That project is gone." })
						const scope = all.filter((i) => i.values["project"] === ref)
						return {
							label: project.name,
							body: project.summary,
							facts: [`${scope.filter(done).length} of ${scope.length} issues done; target ${project.target}`, ...scope.filter((i) => !done(i)).slice(0, 5).map(line), ...project.updates.slice(-2).map((u) => `Update (${healthLabel[u.health]}): ${u.body.split("\n")[0] ?? ""}`)],
						}
					}
					case "cycle": {
						const cycle = workspace?.cycles.find((c) => c.id === ref)
						if (cycle === undefined) return yield* new IssueRefused({ reason: "That cycle is gone." })
						const scope = all.filter((i) => i.values["cycle"] === ref)
						const points = scope.reduce((n, i) => n + (typeof i.values["estimate"] === "number" ? i.values["estimate"] : 0), 0)
						return {
							label: cycleName(cycle),
							body: "",
							facts: [`${scope.length} issues, ${points} points against a capacity of ${cycle.capacity}`, `${cycle.start} to ${cycle.end}`, ...scope.filter((i) => !done(i)).slice(0, 6).map(line)],
						}
					}
					case "initiative": {
						const initiative = workspace?.initiatives.find((i) => i.id === ref)
						if (initiative === undefined) return yield* new IssueRefused({ reason: "That initiative is gone." })
						const projects = (workspace?.projects ?? []).filter((p) => initiative.projects.includes(p.id))
						return { label: initiative.name, body: initiative.summary, facts: [`Target ${initiative.target}`, ...projects.map((p) => `${p.name}: ${p.updates.at(-1) === undefined ? "no update yet" : healthLabel[p.updates.at(-1)!.health]}`)] }
					}
					case "document": {
						const doc = yield* issues.document(ref).pipe(Effect.mapError(() => new IssueRefused({ reason: "That document is gone." })))
						const text = toMarkdown(doc.blocks).trim()
						return { label: doc.title, body: text, facts: text.split("\n").filter((l) => l.trim() !== "").slice(0, 6) }
					}
					case "customer": {
						const book = yield* issues.customers.pipe(Effect.orElseSucceed(() => ({ customers: [], requests: [] })))
						const customer = book.customers.find((c) => c.id === ref)
						if (customer === undefined) return yield* new IssueRefused({ reason: "That customer is gone." })
						const asked = book.requests.filter((r) => r.customer === ref)
						return { label: customer.name, body: "", facts: asked.slice(0, 8).map((r) => `“${r.body}” (${r.issue})`) }
					}
					case "release": {
						const book = yield* issues.releases.pipe(Effect.orElseSucceed(() => ({ pipelines: [], releases: [] })))
						const release = book.releases.find((r) => r.id === ref)
						if (release === undefined) return yield* new IssueRefused({ reason: "That release is gone." })
						const scope = release.issues.flatMap((key) => all.filter((i) => i.id === key))
						const target = release.targetDate === "" ? "no target day" : `target ${release.targetDate}`
						return {
							label: release.name,
							body: release.notes.body,
							facts: [`${formatNumber(scope.filter(done).length)} of ${formatCount(scope.length, "issue")} done; ${target}`, ...scope.filter((i) => !done(i)).map((i) => `Not done: ${line(i)}`), ...scope.filter(done).map((i) => i.title)],
						}
					}
					case "inbox": {
						const inbox = yield* issues.notifications.pipe(Effect.orElseSucceed(() => []))
						const unread = inbox.filter((n) => !n.read)
						return { label: "Inbox", body: "", facts: [`${unread.length} unread`, ...unread.slice(0, 8).map((n) => `${n.issue}: ${n.text}`)] }
					}
					default: {
						// a team's issues, or the ones a view held when the person asked
						const scope = entity === "team" ? all.filter((i) => i.values["team"] === ref) : all.filter((i) => picked.includes(i.id))
						const open = scope.filter((i) => !done(i))
						const team = workspace?.teams.find((t) => t.id === ref)
						// a view by its name ("the Urgent bugs view"), never its id
						return { label: team?.name ?? (entity === "view" ? `the ${named} view` : named), body: "", facts: [`${formatNumber(open.length)} of ${formatCount(scope.length, "issue")} open`, ...open.slice(0, 6).map(line)] }
					}
				}
			})

		/** the sample writer: Markdown grounded in what it read */
		const write = (ask: AssistAsk, read: { readonly label: string; readonly facts: ReadonlyArray<string>; readonly body: string }) => {
			const facts = read.facts.length === 0 ? ["Nothing written here yet."] : read.facts
			const bullets = facts.map((f) => `- ${f}`).join("\n")
			switch (ask.action) {
				case "spec":
					return `## ${read.label}\n\n### Problem\n${read.body === "" ? `${read.label} needs a plan the team can build from.` : read.body.split("\n\n")[0]}\n\n### What we know\n${bullets}\n\n### Proposal\n- Ship the smallest change that closes it, behind a flag\n- Measure it on the path people use most\n\n### Open questions\n- Who signs off before it goes out?`
				case "next_steps":
					return `1. Agree on what done means for ${read.label}.\n2. ${facts[0]}: unblock this first.\n3. Split anything over 3 points before it starts.\n4. Post an update once the first part ships.`
				case "history":
					return `How ${read.label} got here:\n\n${facts.map((f, i) => `${i + 1}. ${f}`).join("\n")}`
				case "translate":
					return `(${languageName(ask.language) ?? ask.language})\n\n${read.label}\n\n${read.body === "" ? bullets : read.body}`
				case "risks": {
					// a release's risk is what isn't done yet; a cycle's is its scope against capacity
					if (ask.entity === "release") {
						const open = read.facts.filter((f) => f.startsWith("Not done: ")).map((f) => `- ${f.slice("Not done: ".length)}`)
						return `## Risks for ${read.label}\n\n- ${facts[0]}\n${open.length === 0 ? "- Everything in it is done. Check the notes before it goes out." : `${open.join("\n")}\n\nAnything above that isn't done by the target day moves to the next release.`}`
					}
					return `## Risks for ${read.label}\n\n${bullets}\n\n- Scope over capacity leaves no room for bugs\n- Work still unassigned near the end`
				}
				case "scope_changes":
					return `## Scope of ${read.label}\n\n${bullets}\n\nNothing was dropped this week. Anything added after the start shows above.`
				case "customer_summary": {
					// what people will notice: the done issues' titles, never keys or states
					const shipped = read.facts.slice(1).filter((f) => !f.startsWith("Not done: "))
					return `## What's new in ${read.label}\n\n${shipped.length === 0 ? "- Nothing in it is done yet." : shipped.map((f) => `- ${f}`).join("\n")}`
				}
				case "summary":
					return `## Where ${read.label} stands\n\n${bullets}\n\n### Looks stuck\n- Anything In Progress with no change in 5 days`
				case "missed":
					return `## What needs you\n\n${bullets}\n\n## The rest\n- Nothing else changed while you were away.`
				case "needs":
					return `## What ${read.label} needs\n\n${bullets}`
			}
		}

		// a first word after half a second, then about fifty words a second
		const shown = (entry: { readonly full: string; readonly started: number; readonly stopped: number | null }, now: number) => {
			const words = entry.full.split(" ")
			const count = entry.stopped ?? Math.max(0, Math.min(words.length, Math.floor((now - entry.started - 500) / 60) * 3))
			return { text: words.slice(0, count).join(" "), done: count >= words.length || entry.stopped !== null }
		}
		const current = (id: string) => Effect.gen(function* () {
			const now = yield* sampleClock
			const entry = (yield* Ref.get(store)).find((e) => e.draft.id === id)
			if (entry === undefined) return yield* new IssueRefused({ reason: "That draft is gone. Ask again." })
			if (entry.draft.status !== "writing") return entry.draft
			const { text, done } = shown(entry, now)
			const draft: AssistDraft = { ...entry.draft, text, status: done ? "draft" : "writing" }
			if (done) yield* Ref.update(store, (all) => all.map((e) => (e.draft.id === id ? { ...e, draft } : e)))
			return draft
		})
		const change = (id: string, f: (draft: AssistDraft) => AssistDraft) => Ref.update(store, (all) => all.map((e) => (e.draft.id === id ? { ...e, draft: f(e.draft) } : e)))
		const blocksOf = (text: string) => {
			let n = 0
			return fromMarkdown(text, () => `ai-${Date.now().toString(36)}-${n++}`)
		}
		const teamOf = (entity: AssistEntity, ref: string) => Effect.gen(function* () {
			if (entity === "team") return ref
			const w = yield* issues.workspace.pipe(Effect.orElseSucceed((): Workspace | null => null))
			// a release's document goes to the team of its first issue
			if (entity === "release") {
				const book = yield* issues.releases.pipe(Effect.orElseSucceed(() => ({ pipelines: [], releases: [] })))
				const key = book.releases.find((r) => r.id === ref)?.issues[0]
				const issue = (yield* issues.list.pipe(Effect.orElseSucceed((): ReadonlyArray<Item> => []))).find((i) => i.id === key)
				if (typeof issue?.values["team"] === "string") return issue.values["team"]
			}
			const project = entity === "project" ? w?.projects.find((p) => p.id === ref) : undefined
			return project?.teams[0] ?? w?.teams[0]?.id ?? ""
		})
		const saveDocument = (home: Parameters<typeof issues.createDocument>[0]["home"], title: string, text: string) => Effect.gen(function* () {
			const id = yield* issues.createDocument({ home, title })
			yield* issues.saveDocument({ id, title, icon: "", blocks: blocksOf(text) })
		})

		/** the change the person's own write makes for the place they picked */
		const apply = (draft: AssistDraft, settle: AssistSettle): Effect.Effect<string, IssueRefused> => Effect.gen(function* () {
			const health: Health = settle.health === "atRisk" || settle.health === "offTrack" ? settle.health : "onTrack"
			const refused = <E>(effect: Effect.Effect<void, E>) => effect.pipe(Effect.mapError((e) => (e instanceof IssueRefused ? e : new IssueRefused({ reason: "That didn’t go through. Try again." }))))
			switch (`${draft.entity}:${settle.destination}`) {
				case "issue:comment":
					yield* refused(Effect.asVoid(issues.comment({ issue: draft.ref, thread: null, body: settle.text })))
					return `Posted as a comment on ${draft.ref}.`
				case "issue:description":
					yield* refused(issues.describe(draft.ref, blocksOf(settle.text)))
					return `Replaced the description of ${draft.ref}.`
				case "project:update":
					yield* refused(Effect.asVoid(issues.postUpdate({ project: draft.ref, health, body: settle.text })))
					return `Posted as an update on ${draft.label}.`
				case "project:document":
					yield* refused(saveDocument({ _tag: "Project", project: draft.ref }, draftTitle(settle.text, `${draft.label}: AI draft`), settle.text))
					return `Saved as a document in ${draft.label}.`
				case "initiative:update":
					yield* refused(issues.changeInitiative(draft.ref, { _tag: "Post", health, body: settle.text }))
					return `Posted as an update on ${draft.label}.`
				case "document:comment":
					yield* refused(issues.changeDocumentComment(draft.ref, { _tag: "Post", thread: null, body: settle.text }))
					return `Posted as a comment on ${draft.label}.`
				case "document:content": {
					const doc = yield* issues.document(draft.ref).pipe(Effect.mapError(() => new IssueRefused({ reason: "That document is gone." })))
					yield* refused(issues.saveDocument({ id: draft.ref, title: doc.title, icon: doc.icon, blocks: blocksOf(settle.text) }))
					return `Replaced the content of ${draft.label}.`
				}
				case "release:notes":
					yield* refused(Effect.asVoid(issues.changeRelease({ _tag: "SaveNotes", release: draft.ref, body: settle.text })))
					return `Saved as the release notes of ${draft.label}.`
				case "customer:issue": {
					const team = yield* teamOf("customer", draft.ref)
					yield* refused(Effect.asVoid(issues.create({ title: draftTitle(settle.text, `${draft.label}: follow-up`), values: { team }, description: settle.text })))
					return `Filed as an issue for ${draft.label}.`
				}
				default: {
					if (settle.destination !== "document") return yield* new IssueRefused({ reason: "A draft from this page can’t go there." })
					const team = yield* teamOf(draft.entity, draft.ref)
					yield* refused(saveDocument({ _tag: "Team", team }, draftTitle(settle.text, `${draft.label}: AI draft`), settle.text))
					return "Saved as a document in the team’s documents."
				}
			}
		})

		return {
			ask: (ask) => roundTrip(Effect.gen(function* () {
				// each draft is a run the workspace pays for: admitted first, or refused with why
				yield* credits.spend({ feature: "writer", person: me.id })
				const read = yield* factsOf(ask.entity, ask.ref, ask.issues ?? [], ask.label)
				const n = yield* Ref.updateAndGet(counter, (c) => c + 1)
				const started = yield* sampleClock
				const draft: AssistDraft = { id: `draft-${n}`, entity: ask.entity, ref: ask.ref, label: ask.label === "" ? read.label : ask.label, action: ask.action, language: ask.language, status: "writing", text: "", at: new Date(started).toISOString() }
				yield* Ref.update(store, (all) => [...all, { draft, full: write(ask, read), started, stopped: null }])
				return draft
			})),
			draft: (id) => read(current(id)),
			drafts: read(Effect.gen(function* () {
				const ids = (yield* Ref.get(store)).map((e) => e.draft.id)
				const all = yield* Effect.forEach(ids, current)
				return all.filter((d) => d.status === "writing" || d.status === "draft").reverse()
			}).pipe(Effect.orElseSucceed((): ReadonlyArray<AssistDraft> => []))),
			stop: (id) => roundTrip(Effect.gen(function* () {
				const now = yield* sampleClock
				const entry = (yield* Ref.get(store)).find((e) => e.draft.id === id)
				if (entry === undefined || entry.draft.status !== "writing") return
				const count = shown(entry, now).text.split(" ").filter((w) => w !== "").length
				yield* Ref.update(store, (all) => all.map((e) => (e.draft.id === id ? { ...e, stopped: count } : e)))
			})),
			settle: (settle) => roundTrip(Effect.gen(function* () {
				const draft = yield* current(settle.id).pipe(Effect.mapError((e) => (e instanceof IssueRefused ? e : new IssueRefused({ reason: "That draft is gone. Ask again." }))))
				if (draft.status !== "draft") return yield* new IssueRefused({ reason: draft.status === "writing" ? "The AI is still writing this draft." : "That draft was already settled." })
				if (!destinationAllowed(draft.entity, settle.destination)) return yield* new IssueRefused({ reason: "A draft from this page can’t go there." })
				if (settle.text.trim() === "") return yield* new IssueRefused({ reason: "There’s nothing to put there. Write something or discard the draft." })
				const note = yield* apply(draft, settle)
				yield* change(settle.id, (d) => ({ ...d, status: "applied", note }))
				return note
			})),
			discard: (id) => roundTrip(change(id, (d) => (d.status === "applied" ? d : { ...d, status: "discarded" }))),
			rate: (id, rating) => roundTrip(Effect.gen(function* () {
				if ((yield* Ref.get(store)).every((e) => e.draft.id !== id)) return yield* new IssueRefused({ reason: "That draft is gone. Ask again." })
				yield* change(id, (d) => ({ ...d, rating }))
			})),
		}
	}))
}

export const AssistLive = Assist.sample.pipe(Layer.provide(Layer.mergeAll(IssuesLive, CreditsLive)))
