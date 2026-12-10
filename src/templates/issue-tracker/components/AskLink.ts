import type { Html } from "effect/ui/html"
import { FrameIcon } from "../../../AppFrame.ts"
import { buttonStyle } from "../../../Button.ts"
import { sx } from "../../../Sx.ts"
import type { AskScope } from "../domain/Ask.ts"
import { askHref } from "../routes.ts"

/** "Ask" in an issue's, cycle's or project's bar: a chat about just that. */
export const AskLink = <M>(h: Html.H<M>, scope: AskScope) =>
	h.a.attrs({ href: askHref(scope), title: `Ask about this ${scope.kind}`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children(FrameIcon(h, "chat", 15), "Ask")
