// backend/src/services/ai/aiQueue.ts
import { env } from '../../config/env.js';

export interface QueueItem<T> {
  id: string;
  enqueuedAt: number;
  task: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

export interface AIQueueOptions {
  concurrency?: number;
  maxSize?: number;
}

export interface AIQueueStats {
  pending: number;
  active: number;
  concurrency: number;
  maxSize: number;
  paused: boolean;
  totalEnqueued: number;
  totalCompleted: number;
  totalFailed: number;
}

export class AIQueueError extends Error {
  readonly statusCode: number;
  readonly errorType: string;

  constructor(message: string, statusCode = 503, errorType = 'QUEUE_OVERFLOW') {
    super(message);
    this.name = 'AIQueueError';
    this.statusCode = statusCode;
    this.errorType = errorType;
  }
}

export class AIQueue {
  private readonly queue: QueueItem<unknown>[] = [];
  private readonly concurrency: number;
  private readonly maxSize: number;
  private activeCount = 0;
  private pausedUntil = 0;
  private pauseTimer: NodeJS.Timeout | null = null;
  private totalEnqueued = 0;
  private totalCompleted = 0;
  private totalFailed = 0;
  private sequence = 0;

  constructor(options: AIQueueOptions = {}) {
    this.concurrency = Math.max(1, options.concurrency ?? env.AI_QUEUE_CONCURRENCY);
    this.maxSize = Math.max(100, options.maxSize ?? env.AI_QUEUE_MAX_SIZE);
  }

  enqueue<T>(task: () => Promise<T>, requestId?: string): Promise<T> {
    if (this.queue.length >= this.maxSize) {
      return Promise.reject(
        new AIQueueError('AI request queue is at capacity. Please retry shortly.', 503, 'QUEUE_OVERFLOW')
      );
    }

    return new Promise<T>((resolve, reject) => {
      this.sequence += 1;
      this.totalEnqueued += 1;

      const item: QueueItem<T> = {
        id: requestId ?? `q-${this.sequence}`,
        enqueuedAt: Date.now(),
        task,
        resolve,
        reject,
      };

      this.queue.push(item as QueueItem<unknown>);
      this.drain();
    });
  }

  /**
   * Temporarily pauses dispatching new queued tasks (e.g., when all models hit RPM).
   * Preserves strict FIFO order while waiting for rate-limit windows to reset.
   */
  pause(durationMs: number): void {
    if (durationMs <= 0) return;
    const targetUntil = Date.now() + durationMs;
    if (targetUntil <= this.pausedUntil) return;

    this.pausedUntil = targetUntil;
    if (this.pauseTimer) {
      clearTimeout(this.pauseTimer);
    }

    this.pauseTimer = setTimeout(() => {
      this.pauseTimer = null;
      this.pausedUntil = 0;
      this.drain();
    }, durationMs);
    this.pauseTimer.unref();
  }

  private drain(): void {
    const now = Date.now();
    if (this.pausedUntil > now) {
      return;
    }

    while (this.activeCount < this.concurrency && this.queue.length > 0) {
      if (this.pausedUntil > Date.now()) {
        break;
      }

      const item = this.queue.shift();
      if (!item) break;

      this.activeCount += 1;
      this.executeItem(item);
    }
  }

  private async executeItem(item: QueueItem<unknown>): Promise<void> {
    try {
      const result = await item.task();
      this.totalCompleted += 1;
      item.resolve(result);
    } catch (err) {
      this.totalFailed += 1;
      item.reject(err);
    } finally {
      this.activeCount -= 1;
      this.drain();
    }
  }

  getStats(): AIQueueStats {
    return {
      pending: this.queue.length,
      active: this.activeCount,
      concurrency: this.concurrency,
      maxSize: this.maxSize,
      paused: this.pausedUntil > Date.now(),
      totalEnqueued: this.totalEnqueued,
      totalCompleted: this.totalCompleted,
      totalFailed: this.totalFailed,
    };
  }
}

export const aiQueue = new AIQueue();
