import { AccessRequest } from "../../../src/native/AccessRequest.ts"
import { padded } from "../demo.ts"

export default padded((h) => AccessRequest(h, {
	props: { roles: [{ value: "view", label: "Can view" }, { value: "comment", label: "Can comment" }, { value: "edit", label: "Can edit" }], defaultRole: "edit", status: "none" },
}))
