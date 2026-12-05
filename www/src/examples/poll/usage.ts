import type { Html } from "effect/ui/html"
import { Poll, type PollSpec } from "../../../../src/Poll.ts"

export const ChannelPoll = <M>(
	h: Html.H<M>,
	poll: PollSpec,
	counts: Readonly<Record<string, number>>,
	voters: number,
	mine: ReadonlyArray<string>,
	vote: (choices: ReadonlyArray<string>) => M,
	retract: () => M,
	close: () => M,
) =>
	Poll(h, {
		props: { poll, counts, voters, mine },
		onEmit: { RequestedVote: ({ choices }) => vote(choices), RequestedRetract: () => retract(), RequestedClose: () => close() },
	})
