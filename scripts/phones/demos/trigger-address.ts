import { TriggerAddress } from "../../../src/native/TriggerAddress.ts"
import { padded } from "../demo.ts"

export default padded((h) => TriggerAddress(h, {
	props: { kind: "webhook", address: "https://hooks.relay.example/w/store-orders", waiting: true, rotatable: true },
}))
