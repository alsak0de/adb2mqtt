export class HostQueue {
  constructor({ timeoutMs, onTimeout }) {
    this.timeoutMs = timeoutMs;
    this.onTimeout = onTimeout;
    this.items = [];
    this.running = false;
  }

  get length() {
    return this.items.length + (this.running ? 1 : 0);
  }

  enqueue(name, task) {
    return new Promise((resolve, reject) => {
      this.items.push({ name, task, resolve, reject });
      void this.#drain();
    });
  }

  async #drain() {
    if (this.running) return;
    this.running = true;

    while (this.items.length > 0) {
      const item = this.items.shift();
      try {
        item.resolve(await this.#withTimeout(item));
      } catch (error) {
        item.reject(error);
      }
    }

    this.running = false;
  }

  #withTimeout(item) {
    let timer;
    return new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        const error = new Error(`ADB command timed out: ${item.name}`);
        error.code = "timeout";
        this.onTimeout?.(error, item.name);
        reject(error);
      }, this.timeoutMs);

      Promise.resolve()
        .then(item.task)
        .then(resolve, reject)
        .finally(() => clearTimeout(timer));
    });
  }
}
