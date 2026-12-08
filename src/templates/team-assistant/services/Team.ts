import { Context, Duration, Effect, Layer, Ref, Stream } from "effect"
import { type ChannelMessage, toggleReaction } from "../../../Channel.core.ts"
import { read, roundTrip, SampleLatency, type Unreachable } from "../../shared/sample.ts"
import {
	type AssistantSettings, type ChannelApproval, type ChannelDetail, type ChannelInfo, ChannelNotFound, me, type Post, scout,
	TeamRefused, type ThreadDetail,
} from "../domain/Team.ts"
import { actionFor, afterDecision, replyTo, seedApprovals, seedChannels, seedMessages, seedSettings, seedThreads } from "./seed.ts"

// Every read and write the team assistant makes goes through this service: the team's channels and
// threads, Scout's replies, its approvals and its settings. Queries and Commands capture it; no page
// or component names it. To use your backend (a chat backend, a sync engine, your agent runtime for
// `ask`), implement `Team` and point `TeamLive` at your Layer.

export class Team extends Context.Service<Team, {
	readonly channels: Effect.Effect<ReadonlyArray<ChannelInfo>, Unreachable>
	readonly channel: (id: string) => Effect.Effect<ChannelDetail, ChannelNotFound | Unreachable>
	readonly thread: (channel: string, parent: string) => Effect.Effect<ThreadDetail, ChannelNotFound | Unreachable>
	readonly post: (post: Post) => Effect.Effect<void, ChannelNotFound>
	/**
	 * Asks Scout in a channel: streams its reply a piece at a time, and stores it under `id` when the
	 * stream ends, or as far as it got when someone stops it.
	 */
	readonly ask: (question: Post) => Stream.Stream<string>
	readonly reply: (reply: Post & { readonly parent: string }) => Effect.Effect<void, ChannelNotFound>
	/** Adds (`on`) or takes back the person's reaction. */
	readonly react: (reaction: { readonly message: string; readonly emoji: string; readonly on: boolean }) => Effect.Effect<void>
	/** Hides an ephemeral message for the person. */
	readonly dismiss: (message: string) => Effect.Effect<void>
	/** Answers the approval a message holds; `id` names the message Scout posts after. */
	readonly answer: (answer: { readonly message: string; readonly digest: string; readonly choice: string; readonly id: string; readonly at: string }) =>
		Effect.Effect<void, TeamRefused>
	readonly settings: Effect.Effect<AssistantSettings, Unreachable>
	readonly saveSettings: (settings: AssistantSettings) => Effect.Effect<AssistantSettings, TeamRefused>
}>()("team-assistant/Team") {
	/** An in-memory team with sample channels, a short delay on every call, and Scout's replies streamed word by word. */
	static readonly sample = Layer.effect(Team, Effect.gen(function* () {
		const messages = yield* Ref.make(seedMessages)
		const threads = yield* Ref.make(seedThreads)
		// each approval with where it lives: a thread's is answered in the thread, with what Scout says then
		const approvals = yield* Ref.make<ReadonlyArray<ChannelApproval & { readonly channel: string; readonly thread?: string; readonly done?: string; readonly declined?: string }>>(seedApprovals)
		const settings = yield* Ref.make(seedSettings)
		const dismissed = yield* Ref.make<ReadonlySet<string>>(new Set())
		const next = yield* Ref.make<Readonly<Record<string, number>>>({})
		const info = (id: string) => {
			const found = seedChannels.find((c) => c.id === id)
			return found === undefined ? Effect.fail(new ChannelNotFound({ id })) : Effect.succeed(found)
		}
		const append = (channel: string, message: ChannelMessage) => Effect.gen(function* () {
			yield* Ref.update(messages, (all) => ({ ...all, [channel]: [...(all[channel] ?? []).filter((m) => m.id !== message.id), message] }))
			yield* Ref.update(next, (all) => ({ ...all, [channel]: (all[channel] ?? 1) + 1 }))
		})
		const everywhere = (f: (message: ChannelMessage) => ChannelMessage) => Effect.all([
			Ref.update(messages, (all) => Object.fromEntries(Object.entries(all).map(([k, list]) => [k, list.map(f)]))),
			Ref.update(threads, (all) => Object.fromEntries(Object.entries(all).map(([k, list]) => [k, list.map(f)]))),
		], { discard: true })
		return Team.of({
			channels: read(Effect.succeed(seedChannels)),
			channel: (id) => read(Effect.gen(function* () {
				const channel = yield* info(id)
				const hidden = yield* Ref.get(dismissed)
				return {
					channel,
					messages: ((yield* Ref.get(messages))[id] ?? []).filter((m) => !hidden.has(m.id)),
					approvals: (yield* Ref.get(approvals)).filter((a) => a.channel === id).map(({ channel: _, thread: _thread, done: _done, declined: _declined, ...approval }): ChannelApproval => approval),
					next: (yield* Ref.get(next))[id] ?? 1,
				}
			})),
			thread: (channel, parent) => read(Effect.gen(function* () {
				yield* info(channel)
				const found = ((yield* Ref.get(messages))[channel] ?? []).find((m) => m.id === parent)
				if (found === undefined) return yield* new ChannelNotFound({ id: `${channel}/${parent}` })
				return { parent: found, replies: (yield* Ref.get(threads))[parent] ?? [] }
			})),
			post: ({ channel, id, body, at, attachments }) => roundTrip(Effect.gen(function* () {
				yield* info(channel)
				yield* append(channel, { id, actor: me, at, body, ...(attachments === undefined || attachments.length === 0 ? {} : { attachments }) })
			})),
			ask: ({ channel, id, body: text, at }) => Stream.unwrap(Effect.gen(function* () {
				const pause = yield* Effect.service(SampleLatency)
				// Scout reads the channel before it writes, as a real run would
				yield* roundTrip(pause > 0 ? Effect.sleep(Duration.millis(900)) : Effect.void)
				// a change request becomes an approval in place, or is done at once when approvals are off
				const action = actionFor(text, id)
				if (action !== undefined) {
					if ((yield* Ref.get(settings)).askBeforeChanges) {
						yield* Ref.update(approvals, (all) => [...all, { ...action.approval, channel, done: action.done, declined: action.declined }])
						yield* append(channel, { id, actor: scout, onBehalfOf: me, at, body: "" })
						return Stream.empty
					}
					yield* append(channel, { id, actor: scout, onBehalfOf: me, at, status: { status: "succeeded", label: action.approval.title }, body: action.done })
					return Stream.succeed(action.done)
				}
				const reply = replyTo(text, channel)
				const written = yield* Ref.make("")
				return Stream.fromIterable(reply.split(/(?<=\s)/u)).pipe(
					Stream.mapEffect((word) => (pause > 0 ? Effect.as(Effect.sleep(Duration.millis(30)), word) : Effect.succeed(word))),
					Stream.tap((word) => Ref.update(written, (so) => so + word)),
					Stream.ensuring(Effect.flatMap(Ref.get(written), (body) => append(channel, body === reply
						? { id, actor: scout, onBehalfOf: me, at, body, status: { status: "succeeded", label: `Read #${channel}` } }
						: { id, actor: scout, onBehalfOf: me, at, body: body === "" ? "_Stopped by Yuna._" : body, status: { status: "stopped", label: "Stopped" } }))),
				)
			})),
			reply: ({ channel, parent, id, body, at, attachments }) => roundTrip(Effect.gen(function* () {
				yield* info(channel)
				const inThread = (message: ChannelMessage) => Effect.all([
					Ref.update(threads, (all) => ({ ...all, [parent]: [...(all[parent] ?? []), message] })),
					Ref.update(messages, (all) => ({ ...all, [channel]: (all[channel] ?? []).map((m) => m.id !== parent ? m : {
						...m,
						replies: {
							count: (m.replies?.count ?? 0) + 1,
							participants: [...(m.replies?.participants ?? []).filter((a) => a.id !== message.actor.id), message.actor],
							lastAt: message.at,
						},
					}) })),
				], { discard: true })
				yield* inThread({ id, actor: me, at, body, ...(attachments === undefined || attachments.length === 0 ? {} : { attachments }) })
				// mentioned in a thread, Scout answers there: a change waits for approval, anything else gets a reply
				const current = yield* Ref.get(settings)
				if (!new RegExp(`@${current.name}\\b`, "iu").test(body)) return
				const answer = `${id}-scout`
				const action = actionFor(body, answer)
				if (action === undefined) {
					yield* inThread({ id: answer, actor: scout, onBehalfOf: me, at, body: replyTo(body, channel) })
					return
				}
				// with "Ask before changing issues" off, Scout just does it
				if (!current.askBeforeChanges) {
					yield* inThread({ id: answer, actor: scout, onBehalfOf: me, at, status: { status: "succeeded", label: action.approval.title }, body: action.done })
					return
				}
				yield* Ref.update(approvals, (all) => [...all, { ...action.approval, channel, thread: parent, done: action.done, declined: action.declined }])
				yield* inThread({ id: answer, actor: scout, onBehalfOf: me, at, body: "" })
			})),
			react: ({ message, emoji, on }) => roundTrip(everywhere((m) => m.id === message
				? { ...m, reactions: toggleReaction(m.reactions ?? [], emoji, on, me.name) } : m)),
			dismiss: (message) => roundTrip(Ref.update(dismissed, (all) => new Set([...all, message]))),
			answer: ({ message, digest, choice, id, at }) => roundTrip(Effect.gen(function* () {
				const approval = (yield* Ref.get(approvals)).find((a) => a.message === message)
				if (approval === undefined || approval.digest !== digest) {
					return yield* new TeamRefused({ reason: "This request changed. Review it again before you answer." })
				}
				if (approval.state._tag !== "Pending") return yield* new TeamRefused({ reason: "Someone already answered this request." })
				yield* Ref.update(approvals, (all) => all.map((a) => (a.message === message ? { ...a, state: { _tag: "Answered" as const, choice, actor: me, at } } : a)))
				const approved = choice === "approve"
				if (approval.done === undefined) return yield* append(approval.channel, afterDecision(approved, id, at))
				const after: ChannelMessage = approved
					? { id, actor: scout, onBehalfOf: me, at, status: { status: "succeeded", label: approval.title }, body: approval.done }
					: { id, actor: scout, at, ephemeral: true, body: approval.declined ?? "Okay, I left it." }
				// answered where it was asked: in its thread, or in the channel
				if (approval.thread === undefined) return yield* append(approval.channel, after)
				yield* Ref.update(threads, (all) => ({ ...all, [approval.thread!]: [...(all[approval.thread!] ?? []), after] }))
			})),
			settings: read(Ref.get(settings)),
			saveSettings: (changed) => roundTrip(Effect.gen(function* () {
				if (changed.name.trim() === "") return yield* new TeamRefused({ reason: "The assistant needs a name." })
				const saved = { ...changed, name: changed.name.trim() }
				yield* Ref.set(settings, saved)
				return saved
			})),
		})
	}))
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const TeamLive = Team.sample
