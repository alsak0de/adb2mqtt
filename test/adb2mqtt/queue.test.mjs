import { describe, expect, it, vi } from "vitest";
import { HostQueue } from "../../src/adb2mqtt/queue.mjs";

describe("HostQueue", () => {
  it("serializes work FIFO", async () => {
    const order = [];
    const queue = new HostQueue({ timeoutMs: 1000 });
    const first = queue.enqueue("first", async () => {
      order.push("first-start");
      await Promise.resolve();
      order.push("first-end");
    });
    const second = queue.enqueue("second", async () => {
      order.push("second");
    });
    await Promise.all([first, second]);
    expect(order).toEqual(["first-start", "first-end", "second"]);
  });

  it("times out the head and advances the queue", async () => {
    vi.useFakeTimers();
    const onTimeout = vi.fn();
    const queue = new HostQueue({ timeoutMs: 10, onTimeout });
    const first = queue.enqueue("first", () => new Promise(() => undefined));
    const firstRejection = expect(first).rejects.toMatchObject({ code: "timeout" });
    const second = queue.enqueue("second", () => "ok");

    await vi.advanceTimersByTimeAsync(11);
    await firstRejection;
    await expect(second).resolves.toBe("ok");
    expect(onTimeout).toHaveBeenCalledWith(expect.objectContaining({ code: "timeout" }), "first");
    vi.useRealTimers();
  });
});
