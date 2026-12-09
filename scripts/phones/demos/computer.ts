import { ComputerView } from "../../../src/native/Computer.ts"
import { screenImage } from "../../../src/templates/bot-console/domain/screen.ts"
import { padded } from "../demo.ts"

export default padded((h) => ComputerView(h, {
	props: {
		id: "otto",
		label: "Otto's computer",
		source: { _tag: "Image", src: screenImage({ state: "live", control: "offered", url: "https://halden.example/account/sign-in", page: { title: "Halden Imports · Sign in", lines: ["Enter the 6-digit code we sent to ••• 0417", "Code: ______"], highlight: 1 } }) },
		state: "live",
		url: "https://halden.example/account/sign-in",
		control: "offered",
		controlNote: "Halden wants the code sent to your phone. Take over to enter it; I'll wait.",
		can: ["take", "return"],
		timeZone: "UTC",
		actions: [{ id: "reset", label: "Reset computer", confirm: { title: "Reset Otto's computer?", description: "Its browser and files go." } }],
	},
}))
