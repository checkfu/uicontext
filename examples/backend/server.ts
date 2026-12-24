import { Effect, Layer } from "effect"
import { HttpServer } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { Dashboard } from "../../src/templates/saas-dashboard/services/Dashboard.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { DashboardApi } from "./api.ts"

// One handler for each endpoint. The template's sample stands in for a database here: put your own
// queries in its place. A failure the API doesn't declare is a 500, with no details in the response.

const Customers = HttpApiBuilder.group(DashboardApi, "customers", Effect.fn(function* (handlers) {
	const store = yield* Dashboard
	return handlers.handleAll({
		list: () => Effect.orDie(store.customers),
		get: ({ params }) => store.customer(params.id).pipe(Effect.catchTag("Unreachable", Effect.die)),
		addNote: ({ params, payload }) => store.addNote(params.id, payload.body),
	})
})).pipe(Layer.provide(Dashboard.sample), Layer.provide(Layer.succeed(SampleLatency, 0)))

/** The API's routes, for any server Effect runs on. */
export const DashboardServer = HttpApiBuilder.layer(DashboardApi).pipe(Layer.provide([Customers, HttpServer.layerServices]))
