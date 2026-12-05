import type { Html } from "effect/ui/html"
import { NotificationMatrix, type NotifyChannel, type NotifyGroup, type NotifyValue } from "../../../../src/NotificationMatrix.ts"

export const Notifications = <M>(
	h: Html.H<M>,
	channels: ReadonlyArray<NotifyChannel>,
	groups: ReadonlyArray<NotifyGroup>,
	value: NotifyValue,
	saved: (value: NotifyValue, cadence: Readonly<Record<string, string>>) => M,
) =>
	NotificationMatrix(h, {
		props: { label: "Notifications", channels, groups, value },
		onEmit: { RequestedChange: ({ value, cadence }) => saved(value, cadence) },
	})
