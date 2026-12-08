import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { TriggerAddress } from "../../../../src/TriggerAddress.ts"
import { only } from "../../../../src/Emit.ts"

const Message = UiSchema.TaggedEnum({ RenewedAddress: {} })

// the backend owns the address; a new one retires the old, so key the card by it
export const HookAddress = (h: Html.H<typeof Message.Type>, url: string, received: number) =>
	TriggerAddress(h, {
		key: url,
		props: { kind: "webhook", address: url, waiting: received === 0, rotatable: true },
		onEmit: only({ RequestedNewAddress: () => Message.RenewedAddress() }),
	})
