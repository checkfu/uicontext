import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { HttpRequest, HttpResponse, RequestBuilder, resolveVariables } from "../../../../src/RequestBuilder.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 52rem)" } })

const variables = { baseUrl: "https://api.example.com/v1", token: "sk_test_4f9a…" }

const start: HttpRequest = {
	method: "POST",
	url: "{{baseUrl}}/customers?expand=subscription",
	headers: [
		{ key: "Authorization", value: "Bearer {{token}}", enabled: true },
		{ key: "Content-Type", value: "application/json", enabled: true },
		{ key: "Idempotency-Key", value: "c-4821-retry", enabled: false },
	],
	body: `{"name": "Harbor Street Bakery", "email": "ada@harborstreet.example", "plan": "business"}`,
}

// a pretend API: answers from the request, so the demo runs without a server
const answer = (request: HttpRequest): HttpResponse => {
	const url = resolveVariables(request.url, variables)
	if (!url.startsWith("https://api.example.com/")) {
		return { status: 404, statusText: "Not Found", timeMs: 88, sizeBytes: 64, headers: [["content-type", "application/json"]], body: `{"error":"No route for ${request.method} ${url}"}` }
	}
	if (!request.headers.some((h) => h.enabled && h.key.toLowerCase() === "authorization")) {
		return { status: 401, statusText: "Unauthorized", timeMs: 41, sizeBytes: 52, headers: [["content-type", "application/json"], ["www-authenticate", "Bearer"]], body: `{"error":"Missing API key"}` }
	}
	let body: unknown
	try {
		body = request.body.trim() === "" ? {} : JSON.parse(request.body)
	} catch {
		return { status: 400, statusText: "Bad Request", timeMs: 37, sizeBytes: 48, headers: [["content-type", "application/json"]], body: `{"error":"Body is not valid JSON"}` }
	}
	const created = { id: "cus_7Qk2", object: "customer", created: "2026-03-04T09:12:44Z", ...(typeof body === "object" && body !== null ? body : {}), subscription: url.includes("expand=subscription") ? { id: "sub_19aX", status: "trialing", trial_ends: "2026-03-18" } : "sub_19aX" }
	const text = JSON.stringify(created)
	return {
		status: request.method === "POST" ? 201 : 200,
		statusText: request.method === "POST" ? "Created" : "OK",
		timeMs: 212,
		sizeBytes: text.length,
		headers: [["content-type", "application/json; charset=utf-8"], ["request-id", "req_8d1f02"], ["ratelimit-remaining", "98"]],
		body: text,
	}
}

const Message = UiSchema.TaggedEnum({
	Edited: { request: HttpRequest },
	Sent: { request: HttpRequest },
	Answered: { response: HttpResponse },
})

const Send = Command.make("RequestDemo.Send", { args: { request: HttpRequest }, mode: "switch" }, ({ request }) =>
	Effect.sleep("450 millis").pipe(Effect.as(Message.Answered({ response: answer(request) }))))

export const CreateCustomer = Html.component({
	name: "CreateCustomer",
	model: Schema.Struct({ request: HttpRequest, response: Schema.NullOr(HttpResponse), sending: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ request: start, response: null, sending: false }),
	update: {
		Edited: ($, { request }) => $.evolve({ request }),
		Sent: ($, { request }) => $.evolve({ sending: true }).run(Send.make({ request })),
		Answered: ($, { response }) => $.evolve({ response, sending: false }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			RequestBuilder(h, {
				key: "create",
				props: { label: "Create a customer", value: model.request, variables, response: model.response, sending: model.sending },
				onEmit: {
					RequestedChange: ({ value }) => Message.Edited({ request: value }),
					RequestedSend: ({ value }) => Message.Sent({ request: value }),
				},
			}),
		),
})

export const example = { title: "Trying an API", description: "Press Send, or Ctrl+Enter. Untick Authorization to see a 401; edit the URL and the params follow." }
