import { Context, Effect, Layer, Ref } from "effect"
import { toMarkdown } from "../../../Blocks.ts"
import type { Item } from "../../../domain/Record.ts"
import { stateOf } from "../../../domain/Workflow.ts"
import { sampleClock } from "../../shared/clock.ts"
import { read, roundTrip, type Unreachable } from "../../shared/sample.ts"
import { type AskChange, type AskChat, type AskQuestion, type AskScope, type AskSource, type AskTurn, answerOver, chatTitle, questionProblem } from "../domain/Ask.ts"
import { IssueRefused, me } from "../domain/Issue.ts"
import { cycleName, healthLabel, personName, type Workspace } from "../domain/Workspace.ts"
import { IssueTrackerRoute, issueHref } from "../routes.ts"
import { Credits, CreditsLive } from "./Credits.ts"
import { Issues, IssuesLive } from "./Issues.ts"

// Ask's chats and the sample that answers them (../domain/Ask.ts). A question reads only what its
// chat is about; a change it proposes waits for the asker's Confirm, then goes through `Issues`, the
// same write a click makes. Chats belong to the person who asked.
//
// To use your model, implement `Ask` over your backend and point `AskLive` at it.

export class Ask extends Context.Service<Ask, {
	/** the reader's chats, newest first */
	readonly chats: Effect.Effect<ReadonlyArray<AskChat>, Unreachable>
	/** answers a question; the chat's id comes back (a new one when `chat` is null) */
	readonly ask: (question: AskQuestion) => Effect.Effect<string, IssueRefused>
	/** confirm or decline a proposed change, rate an answer, delete a chat */
	readonly change: (change: AskChange) => Effect.Effect<void, IssueRefused>
}>()("issue-tracker/Ask") {
	static readonly sample = Layer.effect(Ask, Effect.gen(function* () {
		const issues = yield* Issues
		const credits = yield* Credits
		const store = yield* Ref.make<{ readonly chats: ReadonlyArray<AskChat>; readonly n: number }>({ chats: [], n: 0 })
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())

		/** What a chat about `scope` reads, and what to call it. */
		const sourcesOf = (scope: AskScope) => Effect.gen(function* () {
			const workspace = yield* issues.workspace.pipe(Effect.orElseSucceed((): Workspace | null => null))
			const all = yield* issues.list.pipe(Effect.orElseSucceed((): ReadonlyArray<Item> => []))
			const states = workspace?.states ?? []
			const issueSource = (i: Item, text = ""): AskSource => {
				const state = stateOf(states, i.values["status"])
				const assignee = typeof i.values["assignee"] === "string" ? i.values["assignee"] : null
				return {
					id: i.id, kind: "issue", title: `${i.prefix ?? i.id} ${i.title}`, text, href: issueHref(i.id),
					where: [state?.name, assignee === null ? undefined : personName(assignee)].filter((w) => w !== undefined).join(", "),
					issue: { id: i.id, state: state?.id ?? "", category: state?.category ?? "", priority: typeof i.values["priority"] === "string" ? i.values["priority"] : null, assignee },
				}
			}
			switch (scope.kind) {
				case "issue": {
					const detail = yield* issues.get(scope.ref).pipe(Effect.mapError(() => new IssueRefused({ reason: "That issue is gone." })))
					const comments = detail.threads.flatMap((t) => t.comments).map((c): AskSource => ({
						id: `comment:${c.id}`, kind: "comment", title: `${c.actor.name} on ${detail.issue.id}`, text: c.body, href: issueHref(detail.issue.id), where: "Comment",
					}))
					return { about: `${detail.issue.prefix ?? detail.issue.id} ${detail.issue.title}`, states, sources: [issueSource(detail.issue, toMarkdown(detail.description).trim()), ...comments] }
				}
				case "cycle": {
					const cycle = workspace?.cycles.find((c) => c.id === scope.ref)
					if (cycle === undefined) return yield* new IssueRefused({ reason: "That cycle is gone." })
					return { about: cycleName(cycle), states, sources: all.filter((i) => i.values["cycle"] === cycle.id).map((i) => issueSource(i)) }
				}
				case "project": {
					const project = workspace?.projects.find((p) => p.id === scope.ref)
					if (project === undefined) return yield* new IssueRefused({ reason: "That project is gone." })
					const href = IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id: project.id } }))
					const updates = project.updates.map((u): AskSource => ({ id: `update:${u.id}`, kind: "update", title: `Update by ${personName(u.author)}`, text: u.body, href, where: healthLabel[u.health] }))
					return { about: project.name, states, sources: [...all.filter((i) => i.values["project"] === project.id).map((i) => issueSource(i)), ...updates] }
				}
				case "workspace":
					return { about: "the workspace", states, sources: all.map((i) => issueSource(i)) }
			}
		})

		const find = (id: string) => Effect.flatMap(Ref.get(store), (s) => {
			const chat = s.chats.find((c) => c.id === id)
			return chat === undefined ? Effect.fail(new IssueRefused({ reason: "That chat was deleted." })) : Effect.succeed(chat)
		})
		const put = (chat: AskChat) => Ref.update(store, (s) => ({ ...s, chats: [chat, ...s.chats.filter((c) => c.id !== chat.id)] }))
		const turnOf = (chat: AskChat, id: string) => {
			const turn = chat.turns.find((t) => t.id === id)
			return turn === undefined ? Effect.fail(new IssueRefused({ reason: "That answer is gone." })) : Effect.succeed(turn)
		}
		const withTurn = (chat: AskChat, turn: AskTurn): AskChat => ({ ...chat, turns: chat.turns.map((t) => (t.id === turn.id ? turn : t)) })

		return {
			chats: read(Effect.map(Ref.get(store), (s) => s.chats)),
			ask: (q) => roundTrip(Effect.gen(function* () {
				const problem = questionProblem(q.question)
				if (problem !== null) return yield* new IssueRefused({ reason: problem })
				const existing = q.chat === null ? null : yield* find(q.chat)
				// a chat stays about what it started about
				const scope = existing?.scope ?? q.scope
				const { about, sources, states } = yield* sourcesOf(scope)
				yield* credits.spend({ feature: "ask", person: me.id })
				const at = yield* now
				const s = yield* Ref.updateAndGet(store, (s) => ({ ...s, n: s.n + 1 }))
				const answered = answerOver(q.question, about, sources, states, me.id)
				const turn: AskTurn = { id: `turn-${s.n}`, question: q.question.trim(), at, files: q.files, answer: answered.answer, citations: answered.citations, write: answered.write, rating: null }
				const chat: AskChat = existing === null
					? { id: `chat-${s.n}`, title: chatTitle(q.question), scope, about, turns: [turn], at }
					: { ...existing, turns: [...existing.turns, turn], at }
				yield* put(chat)
				return chat.id
			})),
			change: (change) => roundTrip(Effect.gen(function* () {
				switch (change._tag) {
					case "Delete": {
						yield* find(change.chat)
						return yield* Ref.update(store, (s) => ({ ...s, chats: s.chats.filter((c) => c.id !== change.chat) }))
					}
					case "Rate": {
						const chat = yield* find(change.chat)
						const turn = yield* turnOf(chat, change.turn)
						return yield* Ref.update(store, (s) => ({ ...s, chats: s.chats.map((c) => (c.id === chat.id ? withTurn(chat, { ...turn, rating: change.rating }) : c)) }))
					}
					case "Answer": {
						const chat = yield* find(change.chat)
						const turn = yield* turnOf(chat, change.turn)
						const write = turn.write
						if (write === null || write.status !== "waiting") return yield* new IssueRefused({ reason: "This change was already answered." })
						const at = yield* now
						if (!change.confirm) return yield* put(withTurn(chat, { ...turn, write: { ...write, status: "declined", note: "Nothing changed.", answeredAt: at } }))
						// the asker's own writes, one issue at a time: the first refusal stops it and says why
						const done: Array<string> = []
						const failed = yield* Effect.forEach(write.issues, (id) => issues.update({ id, key: write.key, value: write.value }).pipe(Effect.tap(() => Effect.sync(() => done.push(id))))).pipe(
							Effect.as(null),
							Effect.catch((e) => Effect.succeed(e._tag === "IssueRefused" ? e.reason : "That issue is gone.")),
						)
						const note = failed === null ? `Done: ${write.label.charAt(0).toLowerCase()}${write.label.slice(1)}.` : `Stopped after ${done.length} of ${write.issues.length}: ${failed}`
						return yield* put(withTurn(chat, { ...turn, write: { ...write, status: failed === null ? "done" : "failed", note, answeredAt: at } }))
					}
				}
			})),
		}
	}))
}

export const AskLive = Ask.sample.pipe(Layer.provide(Layer.mergeAll(IssuesLive, CreditsLive)))
