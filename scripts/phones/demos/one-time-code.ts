import { Redacted } from "effect"
import { OneTimeCode } from "../../../src/native/OneTimeCode.ts"
import { screen } from "../demo.ts"

export default screen((h, s) => OneTimeCode(h, { label: "Verification code", value: s.get("code", Redacted.make("4821")), hint: "We sent it to your phone", onChange: s.set("code") }))
