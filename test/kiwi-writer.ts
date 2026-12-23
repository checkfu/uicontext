import { builtin, type Field, kinds, type Schema, type Value } from "../src/canvas/Kiwi.ts"

// Writes the Kiwi binary format src/canvas/Kiwi.ts reads, so tests can make a paste.

const writer = () => {
	const out: Array<number> = []
	const uint = (n: number) => {
		do {
			const b = n % 128
			n = Math.floor(n / 128)
			out.push(n > 0 ? b | 128 : b)
		} while (n > 0)
	}
	const int = (n: number) => uint(n < 0 ? -2 * n - 1 : 2 * n)
	const float = (x: number) => {
		const view = new DataView(new ArrayBuffer(4))
		view.setFloat32(0, x)
		let bits = view.getInt32(0)
		if ((bits & 0x7f800000) === 0 && x !== x) bits = 0
		bits = (bits >>> 23) | (bits << 9)
		if ((bits & 255) === 0) { out.push(0); return }
		out.push(bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, (bits >>> 24) & 255)
	}
	const string = (s: string) => { out.push(...new TextEncoder().encode(s), 0) }
	return { out, uint, int, float, string, byte: (b: number) => out.push(b) }
}

/** The schema as bytes. */
export const writeSchema = (schema: Schema): Uint8Array => {
	const w = writer()
	const index = new Map(schema.map((d, i) => [d.name, i]))
	w.uint(schema.length)
	for (const d of schema) {
		w.string(d.name)
		w.byte(kinds.indexOf(d.kind))
		w.uint(d.fields.length)
		for (const f of d.fields) {
			w.string(f.name)
			const b = (builtin as ReadonlyArray<string>).indexOf(f.type)
			w.int(b >= 0 ? ~b : index.get(f.type)!)
			w.byte(f.array ? 1 : 0)
			w.uint(f.value)
		}
	}
	return new Uint8Array(w.out)
}

/** A message of `root` as bytes; fields it leaves out are not written. */
export const writeMessage = (schema: Schema, root: string, value: Value): Uint8Array => {
	const defs = new Map(schema.map((d) => [d.name, d]))
	const w = writer()
	const one = (type: string, v: Value): void => {
		switch (type) {
			case "bool": w.byte(v === true ? 1 : 0); return
			case "byte": w.byte(v as number); return
			case "int": w.int(v as number); return
			case "uint": w.uint(v as number); return
			case "float": w.float(v as number); return
			case "string": w.string(v as string); return
		}
		const def = defs.get(type)!
		if (def.kind === "enum") { w.uint(def.fields.find((f) => f.name === v)!.value); return }
		const rec = v as { readonly [key: string]: Value }
		if (def.kind === "struct") { for (const f of def.fields) field(f, rec[f.name] ?? null); return }
		for (const f of def.fields) {
			if (rec[f.name] === undefined) continue
			w.uint(f.value)
			field(f, rec[f.name]!)
		}
		w.uint(0)
	}
	const field = (f: Field, v: Value) => {
		if (!f.array) return one(f.type, v)
		const items = v as ReadonlyArray<Value> | Uint8Array
		w.uint(items.length)
		if (items instanceof Uint8Array) w.out.push(...items)
		else for (const item of items) one(f.type, item)
	}
	one(root, value)
	return new Uint8Array(w.out)
}
