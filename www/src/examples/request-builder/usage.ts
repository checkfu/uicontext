import type { Html } from "effect/ui/html"
import { type HttpRequest, type HttpResponse, RequestBuilder } from "../../../../src/RequestBuilder.ts"

export const ApiConsole = <M>(h: Html.H<M>, request: HttpRequest, response: HttpResponse | null, sending: boolean, on: { edit: (request: HttpRequest) => M; send: (request: HttpRequest) => M }) =>
	RequestBuilder(h, {
		props: { label: "Try it", value: request, response, sending, variables: { baseUrl: "https://api.example.com/v1" } },
		onEmit: { RequestedChange: ({ value }) => on.edit(value), RequestedSend: ({ value }) => on.send(value) },
	})
