import { Handoff } from "../../../src/native/Handoff.ts"
import { notConnected, offers, repositories } from "../../../www/src/examples/handoff/sample.ts"
import { padded } from "../demo.ts"

export default padded((h) => Handoff(h, { props: { id: "ENG-42", offers, notConnected, repositories }, onEmit: {} }))
