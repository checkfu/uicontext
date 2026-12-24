import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api"
import { Customer, CustomerDetail, DashboardNotFound, DashboardRefused, Note } from "../../src/templates/saas-dashboard/domain/Dashboard.ts"

// What the server answers and the client calls, in the template's own shapes. Both sides import
// this file, so it holds no server code.

export const DashboardApi = HttpApi.make("dashboard").add(
	HttpApiGroup.make("customers").add(
		HttpApiEndpoint.get("list", "/", { success: Schema.Array(Customer) }),
		HttpApiEndpoint.get("get", "/:id", {
			params: { id: Schema.String },
			success: CustomerDetail,
			error: DashboardNotFound.pipe(HttpApiSchema.status(404)),
		}),
		HttpApiEndpoint.post("addNote", "/:id/notes", {
			params: { id: Schema.String },
			payload: Schema.Struct({ body: Schema.String }),
			success: Note,
			error: DashboardRefused.pipe(HttpApiSchema.status(422)),
		}),
	).prefix("/api/customers"),
)
