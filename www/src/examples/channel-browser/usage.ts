import type { Html } from "effect/ui/html"
import { type BrowsedChannel, ChannelBrowser } from "../../../../src/ChannelBrowser.ts"
import type { Outcome } from "../../../../src/domain/Outcome.ts"

export const BrowseChannels = <M>(h: Html.H<M>, channels: ReadonlyArray<BrowsedChannel>, outcome: Outcome | null, on: {
	readonly join: (request: string, channel: string) => M
	readonly leave: (request: string, channel: string) => M
	readonly open: (channel: string) => M
	readonly create: (name: string) => M
}) =>
	ChannelBrowser(h, {
		props: { id: "browse-channels", channels, can: ["join", "leave", "create"], outcome },
		onEmit: {
			RequestedJoin: ({ request, channel }) => on.join(request, channel),
			RequestedLeave: ({ request, channel }) => on.leave(request, channel),
			RequestedOpen: ({ channel }) => on.open(channel),
			RequestedCreate: ({ name }) => on.create(name),
		},
	})
