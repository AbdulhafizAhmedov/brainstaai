/**
 * Ma'lumotlar bazasi (Neon Serverless PostgreSQL) sovuq start yoki vaqtinchalik uzilish holatlarida
 * so'rovni avtomatik takrorlash (retry) yordamchi funksiyasi.
 */
export async function withDbRetry<T>(fn: () => Promise<T>, maxRetries = 3, delayMs = 1500): Promise<T> {
  let lastError: any;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const isConnectionError =
        err?.message?.includes("Can't reach database server") ||
        err?.message?.includes("P1001") ||
        err?.message?.includes("ETIMEDOUT") ||
        err?.message?.includes("ECONNREFUSED") ||
        err?.message?.includes("connection closed") ||
        err?.message?.includes("connection terminated") ||
        err?.code === 'P1001' ||
        err?.code === 'P1002' ||
        err?.code === 'P1017';

      if (isConnectionError && attempt < maxRetries) {
        console.warn(`[Database Retry] Neon DB qayta ulanmoqda (Urinish ${attempt}/${maxRetries}). ${delayMs}ms kutilmoqda...`);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}
