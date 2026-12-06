import type { Html } from "effect/ui/html"
import { Cart, type CartLine } from "../../../../src/Cart.ts"

export const Bag = <M>(h: Html.H<M>, lines: ReadonlyArray<CartLine>, quantity: (id: string, quantity: number) => M, remove: (id: string) => M, checkout: () => M) =>
	Cart(h, {
		props: { lines, currency: "USD", shipping: 595, freeShippingAt: 7500 },
		onEmit: {
			RequestedQuantity: ({ id, quantity: q }) => quantity(id, q),
			RequestedRemove: ({ id }) => remove(id),
			RequestedRestore: () => undefined,
			RequestedPromo: () => undefined,
			RequestedRemovePromo: () => undefined,
			RequestedCheckout: () => checkout(),
		},
	})
