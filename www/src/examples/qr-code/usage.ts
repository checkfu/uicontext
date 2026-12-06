import type { Html } from "effect/ui/html"
import { QrCode } from "../../../../src/QrCode.ts"

export const Invite = <M>(h: Html.H<M>, link: string) => QrCode(h, { value: link, label: "Invite link" })
