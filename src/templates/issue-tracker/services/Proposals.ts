import { Context, Effect, Layer, Ref } from "effect"
import { roundTrip } from "../../shared/sample.ts"
import { IssueRefused, me } from "../domain/Issue.ts"
import type { Thumb } from "../../../domain/Thumb.ts"
import { type Proposal, type ProposalAsk, proposeSample } from "../domain/Proposals.ts"
import { Credits, CreditsLive } from "./Credits.ts"

// Create with AI: reads what a person handed over and proposes issues. It only proposes; the person
// creates the ones they keep, through `Issues.create`, the same write the New issue form makes.
//
// To use your model, implement `Proposals` over your backend and point `ProposalsLive` at it.

export class Proposals extends Context.Service<Proposals, {
	/** the issues the AI would file from these words and files; refused when there's nothing to read */
	readonly propose: (ask: ProposalAsk) => Effect.Effect<ReadonlyArray<Proposal>, IssueRefused>
	/** the person's thumb on a proposal, or null to take it back; it never changes what was proposed */
	readonly rate: (proposal: string, rating: Thumb | null) => Effect.Effect<void, IssueRefused>
}>()("issue-tracker/Proposals") {
	static readonly sample = Layer.effect(Proposals, Effect.gen(function* () {
		const credits = yield* Credits
		const counter = yield* Ref.make(0)
		const ratings = yield* Ref.make<Readonly<Record<string, Thumb>>>({})
		return {
			propose: (ask) => roundTrip(Effect.gen(function* () {
				if (ask.text.trim() === "" && ask.inputs.length === 0) return yield* new IssueRefused({ reason: "Write something or attach a file for the AI to read." })
				// each proposal run is paid for like any AI writing: admitted first, or refused with why
				yield* credits.spend({ feature: "writer", person: me.id })
				const drafts = proposeSample(ask)
				if (drafts.length === 0) return yield* new IssueRefused({ reason: "The AI found nothing to file in that. Say a little more." })
				const start = yield* Ref.getAndUpdate(counter, (n) => n + drafts.length)
				return drafts.map((d, i): Proposal => ({ ...d, id: `proposal-${start + i + 1}` }))
			})),
			rate: (proposal, rating) => roundTrip(Ref.update(ratings, (all) => {
				const rest = Object.fromEntries(Object.entries(all).filter(([id]) => id !== proposal))
				return rating === null ? rest : { ...rest, [proposal]: rating }
			})),
		}
	}))
}

export const ProposalsLive = Proposals.sample.pipe(Layer.provide(CreditsLive))
