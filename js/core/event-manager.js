/** Minimal publish/subscribe hub that decouples game logic from presentation. */
export class EventManager {
  #listeners = new Map();

  /** @returns {() => void} function that removes this subscription */
  on(eventName, listener) {
    let set = this.#listeners.get(eventName);
    if (!set) {
      set = new Set();
      this.#listeners.set(eventName, set);
    }
    set.add(listener);
    return () => set.delete(listener);
  }

  emit(eventName, payload) {
    const set = this.#listeners.get(eventName);
    if (!set) return;
    for (const listener of set) {
      try {
        listener(payload);
      } catch (error) {
        // A faulty subscriber (a visual effect, say) must not stop the game.
        console.error(`Listener for "${eventName}" failed`, error);
      }
    }
  }

  listenerCount(eventName) {
    return this.#listeners.get(eventName)?.size ?? 0;
  }

  clear() {
    this.#listeners.clear();
  }
}
