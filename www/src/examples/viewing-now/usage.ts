import type { Html } from "effect/ui/html"
import { type Viewer, ViewingNow } from "../../../../src/ViewingNow.ts"

export const RecordViewers = <M>(h: Html.H<M>, viewers: ReadonlyArray<Viewer>, me: string) =>
	ViewingNow(h, { viewers: viewers.filter((v) => v.id !== me) })
