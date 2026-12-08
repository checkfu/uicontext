import type * as Native from "@effect/ui-native/Native"
import { RefreshControl } from "@effect/ui-native/kit/RefreshControl"
import { themeOf } from "./Theme.ts"

// Pull to refresh on a phone: put it first among a scroll's children. Pulling the content down from
// the top sends `onRefresh`; the spinner shows while `refreshing` is true, so set it when the
// message arrives and clear it when the reload is done.
//
//   h.scroll.children(PullToRefresh(h, { refreshing: model.syncing, onRefresh: Msg.Pulled() }), ...rows)

export interface PullToRefreshOptions<M> {
	readonly refreshing: boolean
	readonly onRefresh: M
}

export const PullToRefresh = <M>(h: Native.H<M>, options: PullToRefreshOptions<M>) => {
	const t = themeOf(h)
	return RefreshControl(h)
		.key("refresh")
		.prop("testID", "pull-to-refresh")
		.refreshing(options.refreshing)
		.style({ tintColor: t.color.muted, colors: [t.color.accent], progressBackgroundColor: t.color.panel })
		.on("refresh", options.onRefresh)
}
