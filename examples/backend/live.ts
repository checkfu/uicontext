import { Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import { Dashboard } from "../../src/templates/saas-dashboard/services/Dashboard.ts"
import { DashboardClient, httpDashboard } from "./client.ts"

// The end of the template's services/Dashboard.ts once the API is connected.

/** The API's members over the sample's: what the API doesn't serve yet stays in memory. */
export const DashboardHttp = Layer.effect(Dashboard, Effect.gen(function* () {
	const sample = yield* Dashboard
	return Dashboard.of({ ...sample, ...(yield* httpDashboard) })
})).pipe(Layer.provide([Dashboard.sample, DashboardClient.layer]))

/** The Layer every query and Command uses. */
export const DashboardLive = DashboardHttp.pipe(Layer.provide(FetchHttpClient.layer))
