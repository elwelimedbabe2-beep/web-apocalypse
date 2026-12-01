/**
 * Safe wrapper around Web Storage. Storage can be missing, blocked (private
 * mode, sandboxed iframes) or full; the game must keep working in all cases,
 * so every value is mirrored in memory.
 */
export function createStorage(getBackend = () => globalThis.localStorage) {
  const memory = new Map();
  let backend = null;

  try {
    const candidate = getBackend();
    const probe = 'webapocalypse.probe';
    candidate.setItem(probe, '1');
    candidate.removeItem(probe);
    backend = candidate;
  } catch {
    backend = null;
  }

  return {
    get isPersistent() {
      return backend !== null;
    },

    read(key, fallback = null) {
      if (memory.has(key)) return memory.get(key);
      if (!backend) return fallback;
      try {
        const raw = backend.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch {
        return fallback;
      }
    },

    write(key, value) {
      memory.set(key, value);
      if (!backend) return false;
      try {
        backend.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },

    remove(key) {
      memory.delete(key);
      try {
        backend?.removeItem(key);
      } catch {
        /* Nothing to clean up if storage refuses access. */
      }
    },
  };
}
