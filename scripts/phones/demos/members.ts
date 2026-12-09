import type { MembersProps } from "../../../src/Members.core.ts"
import { Members } from "../../../src/native/Members.ts"
import { padded } from "../demo.ts"

const members: MembersProps = {
	people: [
		{ id: "u1", name: "Ana Lima", kind: "person", email: "ana@example.com", role: "owner" },
		{ id: "u2", name: "Bo Chen", kind: "person", email: "bo@example.com", role: "member" },
		{ id: "u3", name: "Cy Park", kind: "person", email: "cy@example.com", role: "admin", suspended: true },
	],
	roles: [{ value: "owner", label: "Owner" }, { value: "admin", label: "Admin" }, { value: "member", label: "Member" }],
	me: "u1",
	editable: ["u2", "u3"],
	removable: ["u2", "u3"],
	suspendable: ["u2", "u3"],
	invitations: [{ id: "i1", email: "di@example.com", role: "member", sent: "Sent Nov 28" }],
	invite: { roles: ["member", "admin"] },
}

export default padded((h) => Members(h, { props: members }))
