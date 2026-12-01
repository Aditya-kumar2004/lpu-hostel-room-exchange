// Simulates network latency and occasional failures so loading/error states are exercised.
export function mockApi(data, { delay = 600, failRate = 0 } = {}) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (Math.random() < failRate) reject({ detail: ["Network error. Please try again."] });
      else resolve(structuredClone(data));
    }, delay);
  });
}
