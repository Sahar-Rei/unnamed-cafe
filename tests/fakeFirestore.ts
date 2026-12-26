/**
 * Minimal in-memory Firestore for unit tests: optimistic transactions that retry on
 * conflicting reads and reject reads after writes, like the real service.
 * It does NOT evaluate security rules or indexes; tests/emulator covers those.
 */
import type { Firestore } from "firebase-admin/firestore";

type Data = Record<string, any>;

export function fakeFirestore(seed: Record<string, Data> = {}) {
  const store = new Map<string, Data>();
  const versions = new Map<string, number>();
  const bump = (path: string) => versions.set(path, (versions.get(path) ?? 0) + 1);
  const write = (path: string, data: Data) => { store.set(path, structuredClone(data)); bump(path); };
  for (const [p, d] of Object.entries(seed)) write(p, d);
  let auto = 0;

  const snap = (path: string) => {
    const data = store.get(path);
    return { id: path.split("/")[1], exists: data !== undefined, data: () => (data ? structuredClone(data) : undefined) };
  };
  const ref = (path: string) => ({
    path, id: path.split("/")[1],
    get: async () => snap(path),
    set: async (d: Data) => write(path, d),
    update: async (d: Data) => write(path, { ...store.get(path), ...d }),
  });
  const query = (name: string, filters: [string, unknown][] = []) => ({
    where: (field: string, _op: "==", value: unknown) => query(name, [...filters, [field, value]]),
    get: async () => ({
      docs: [...store.keys()]
        .filter((p) => p.startsWith(`${name}/`) && filters.every(([f, v]) => store.get(p)![f] === v))
        .map(snap),
    }),
    doc: (id?: string) => ref(`${name}/${id ?? `auto${++auto}`}`),
  });

  const db = {
    collection: (name: string) => query(name),
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      for (let attempt = 0; attempt < 30; attempt++) {
        const reads = new Map<string, number>();
        const writes: { kind: "set" | "update" | "create"; path: string; data: Data }[] = [];
        const result = await fn({
          get: async (target: any) => {
            if (writes.length) throw new Error("Firestore transactions require all reads before writes");
            await new Promise((r) => setTimeout(r, 0)); // let concurrent transactions interleave
            if (target.path) { reads.set(target.path, versions.get(target.path) ?? 0); return snap(target.path); }
            const res = await target.get();
            for (const d of res.docs) for (const p of store.keys()) if (p.endsWith(`/${d.id}`)) reads.set(p, versions.get(p) ?? 0);
            return res;
          },
          set: (r: any, data: Data) => writes.push({ kind: "set", path: r.path, data }),
          update: (r: any, data: Data) => writes.push({ kind: "update", path: r.path, data }),
          create: (r: any, data: Data) => writes.push({ kind: "create", path: r.path, data }),
        });
        if ([...reads].some(([p, v]) => (versions.get(p) ?? 0) !== v)) continue;
        const clash = writes.find((w) => w.kind === "create" && store.has(w.path));
        if (clash) throw new Error(`Document already exists: ${clash.path}`);
        for (const w of writes) write(w.path, w.kind === "update" ? { ...store.get(w.path), ...w.data } : w.data);
        return result;
      }
      throw new Error("Transaction contention");
    },
  };

  const all = (name: string) => [...store].filter(([p]) => p.startsWith(`${name}/`)).map(([, d]) => d);
  return { db: db as unknown as Firestore, store, all };
}
