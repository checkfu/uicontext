import { EnvironmentPicker } from "../../../src/native/EnvironmentPicker.ts"
import { sampleDevices, sampleEnvironments } from "../../../www/src/examples/_shared/environments.ts"
import { padded, press } from "../demo.ts"

export default padded((h, s) => EnvironmentPicker(h, {
	environments: sampleEnvironments,
	devices: sampleDevices,
	value: s.get<string | null>("env", "web"),
	allowNone: true,
	onChange: s.set("env"),
}), press("fieldwork/web"))
