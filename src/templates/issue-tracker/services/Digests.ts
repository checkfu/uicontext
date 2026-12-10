import { Context, Effect, Layer, Ref } from "effect"
import type { Item } from "../../../domain/Record.ts"
import { sampleClock } from "../../shared/clock.ts"
import { read, roundTrip, type Unreachable } from "../../shared/sample.ts"
import { type Digest, writeDigest } from "../domain/Digest.ts"
import { IssueRefused, me } from "../domain/Issue.ts"
import { teamOf, type Workspace } from "../domain/Workspace.ts"
import { Credits, CreditsLive } from "./Credits.ts"
import { Issues, IssuesLive } from "./Issues.ts"

// Weekly digests (../domain/Digest.ts), kept by team and week. Writing one reads the team's issues and
// project updates and draws on AI writing credits; writing again replaces it.
//
// To use your model, implement `Digests` over your backend and point `DigestsLive` at it.

export class Digests extends Context.Service<Digests, {
	/** the digest written for a team's week, or null */
	readonly digest: (team: string, week: string) => Effect.Effect<Digest | null, Unreachable>
	/** writes the week up again; the new digest comes back */
	readonly write: (team: string, week: string) => Effect.Effect<Digest, IssueRefused>
}>()("issue-tracker/Digests") {
	static readonly sample = Layer.effect(Digests, Effect.gen(function* () {
		const issues = yield* Issues
		const credits = yield* Credits
		const store = yield* Ref.make<ReadonlyArray<Digest>>([])
		return {
			digest: (team, week) => read(Effect.map(Ref.get(store), (all) => all.find((d) => d.team === team && d.week === week) ?? null)),
			write: (team, week) => roundTrip(Effect.gen(function* () {
				if (teamOf(team) === undefined) return yield* new IssueRefused({ reason: "That team is gone." })
				const now = new Date(yield* sampleClock).toISOString()
				if (week > now.slice(0, 10)) return yield* new IssueRefused({ reason: "That week hasn't started." })
				yield* credits.spend({ feature: "writer", person: me.id })
				const workspace = yield* issues.workspace.pipe(Effect.orElseSucceed((): Workspace | null => null))
				const all = yield* issues.list.pipe(Effect.orElseSucceed((): ReadonlyArray<Item> => []))
				const digest: Digest = { team, week, at: now, text: writeDigest(team, week, now, all, workspace?.states ?? [], workspace?.projects ?? []) }
				yield* Ref.update(store, (all) => [digest, ...all.filter((d) => d.team !== team || d.week !== week)])
				return digest
			})),
		}
	}))
}

export const DigestsLive = Digests.sample.pipe(Layer.provide(Layer.mergeAll(IssuesLive, CreditsLive)))
