import { Query } from "effect/ui"
import { MailTag, Settings } from "../domain/Mail.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Mail } from "../services/Mail.ts"
import { Reads } from "../../shared/Reload.ts"

/** Signatures, filters and the vacation reply. */
export class GetSettings extends Query.Service<GetSettings>()("email/GetSettings", {
	success: Settings,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => () => mail.settings))
}
