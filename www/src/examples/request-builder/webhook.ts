import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { only } from "../../../../src/Emit.ts"
import { HttpRequest, RequestBuilder } from "../../../../src/RequestBuilder.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 52rem)" } })

const delivery: HttpRequest = {
	method: "POST",
	url: "https://hooks.harborstreet.example/billing?source=api&attempt=3",
	headers: [
		{ key: "Content-Type", value: "application/json", enabled: true },
		{ key: "Webhook-Signature", value: "t=1772615564,v1=5f0c…", enabled: true },
	],
	body: `{"type":"invoice.paid","data":{"invoice":"INV-2041","amount":8507.2,"currency":"EUR"}}`,
}

const Message = UiSchema.TaggedEnum({ Edited: { request: HttpRequest } })

// a webhook's last delivery, failed: the request as sent and what the receiving server said
export const FailedDelivery = Html.component({
	name: "FailedDelivery",
	model: Schema.Struct({ request: HttpRequest }),
	message: Message,
}).make({
	init: () => ({ request: delivery }),
	update: { Edited: ($, { request }) => $.evolve({ request }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			RequestBuilder(h, {
				key: "hook",
				props: {
					id: "hook",
					label: "Delivery of invoice.paid",
					value: model.request,
					response: {
						status: 502,
						statusText: "Bad Gateway",
						timeMs: 30012,
						sizeBytes: 166,
						headers: [["content-type", "text/html"], ["server", "nginx"], ["retry-after", "120"]],
						body: "<html><body><h1>502 Bad Gateway</h1>The upstream server timed out after 30 seconds.</body></html>",
					},
				},
				onEmit: only({ RequestedChange: ({ value }) => Message.Edited({ request: value }) }),
			}),
		),
})

export const example = { title: "A failed webhook", description: "A response passed in from the start; a body that isn't JSON shows as it came.", order: 1 }
