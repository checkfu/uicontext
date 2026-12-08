import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { only } from "../../../../src/Emit.ts"
import { PublicLink } from "../../../../src/PublicLink.ts"

const Message = UiSchema.TaggedEnum({ SharedPage: {}, UnsharedPage: {} })

export const SharePage = (h: Html.H<typeof Message.Type>, url: string | null) =>
	PublicLink(h, {
		props: { id: "weekly-sales", url, can: ["share"] },
		// make or revoke the link on the server, then pass the new `url` back
		onEmit: only({ RequestedLink: () => Message.SharedPage(), RequestedStop: () => Message.UnsharedPage() }),
	})
