import type { Html } from "effect/ui/html"
import { type TransferItem, TransferList } from "../../../../src/TransferList.ts"

export const Members = <M>(h: Html.H<M>, people: ReadonlyArray<TransferItem>, team: ReadonlyArray<string>, set: (chosen: ReadonlyArray<string>) => M) =>
	TransferList(h, {
		props: { items: people, chosen: team, titles: ["People", "On the team"] },
		onEmit: { RequestedChange: ({ chosen }) => set(chosen) },
	})
