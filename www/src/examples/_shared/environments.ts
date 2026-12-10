import type { Device, Environment } from "../../../../src/domain/Environment.ts"

// Sample environments for the Environment Picker examples: two in the cloud, one on a desk computer,
// one still setting up, and one on a laptop that's closed.
export const sampleDevices: ReadonlyArray<Device> = [
	{ id: "mini", name: "Studio Mac mini", online: true },
	{ id: "laptop", name: "Rohan’s laptop", online: false },
]

export const sampleEnvironments: ReadonlyArray<Environment> = [
	{ id: "web", name: "fieldwork/web", repo: "fieldwork/web", location: "cloud", state: "ready" },
	{ id: "api", name: "API with test data", repo: "fieldwork/api", location: "cloud", state: "ready" },
	{ id: "gpu", name: "fieldwork/models", repo: "fieldwork/models", location: "device", device: "mini", state: "ready" },
	{ id: "docs", name: "fieldwork/docs", repo: "fieldwork/docs", location: "cloud", state: "setting_up" },
	{ id: "mobile", name: "fieldwork/mobile", repo: "fieldwork/mobile", location: "device", device: "laptop", state: "ready" },
]
