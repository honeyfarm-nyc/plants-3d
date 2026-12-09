import { cp, mkdir } from "node:fs/promises";

const dist = new URL("../dist/", import.meta.url);
await mkdir(new URL("core/", dist), { recursive: true });
await cp(new URL("../packages/core/", import.meta.url), new URL("core/", dist), { recursive: true });
await cp(new URL("../apps/studio/", import.meta.url), dist, { recursive: true });
