import type { EngineDeps } from "./publish";

export function makeDeps(env: Env, revision?: number): EngineDeps {
  return {
    env,
    now: Date.now(),
    fetch: (url, init) => fetch(url, init),
    revision,
  };
}
