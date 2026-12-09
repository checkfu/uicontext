import { Appearance } from "../../../src/native/Appearance.ts"
import { defaultPersonal, type WorkspaceAppearance } from "../../../src/domain/Appearance.ts"
import { padded } from "../demo.ts"

const lookSample: WorkspaceAppearance = { theme: "paper", scheme: "system", density: "comfortable" }

export default padded((h, s) => Appearance(h, {
	props: { workspace: s.get("workspace", lookSample), personal: s.get("personal", defaultPersonal), themes: ["default", "paper", "slate", "midnight"] },
	onEmit: { RequestedWorkspace: ({ appearance }) => s.to("workspace", appearance), RequestedPersonal: ({ personal }) => s.to("personal", personal) },
}))
