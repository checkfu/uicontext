import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { sx } from "../../src/Sx.ts"
import { lineTabs } from "./controls.ts"
import { PhoneStage } from "./Phone.ts"
import { example as frame } from "./stage.ts"

/** The preview of a piece only Effect UI Native has: the phone, with no browser view beside it. */
export const NativeStage = <M>(h: Html.H<M>, slug: string): View.Content<M> =>
	h.div.attrs(sx(frame.root)).children(
		h.div.attrs(sx(frame.bar)).children(
			h.div.attrs({ "data-copy-skip": "", ...sx(lineTabs.row) }).children(
				h.span.attrs({ "aria-current": "true", ...sx(lineTabs.tab, lineTabs.current) }).children("Native"),
			),
		),
		h.div.attrs({ "data-example-panel": "", ...sx(frame.panel) }).children(PhoneStage(h, slug)),
	)
