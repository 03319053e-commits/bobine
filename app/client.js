// Talks to the search worker. Falls back to running the same code on the page.
let worker = null;
let local = null;
let seq = 0;
const calls = new Map();

function start() {
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module', name: 'bobine-search' });
    worker.onmessage = ({ data }) => {
      const c = calls.get(data.id);
      if (!c) return;
      if (data.part !== undefined) { c.onPart?.(data.part); return; }
      calls.delete(data.id);
      if (data.error) c.reject(Object.assign(new Error(data.error.message), data.error)); else c.resolve(data.value);
    };
    worker.onerror = (e) => { // a module worker that can't load
      if (local) return;
      console.warn('Search worker unavailable, using the page', e.message);
      worker = null;
      local = import('./core/api.js');
      for (const [id, c] of calls) { calls.delete(id); runLocal(c.op, c.args, c.onPart, c.signal).then(c.resolve, c.reject); }
    };
  } catch { local = import('./core/api.js'); }
}

async function runLocal(op, args, onPart, signal) {
  const { handlers } = await local;
  return handlers[op](args || {}, (p) => onPart?.(p), signal || new AbortController().signal);
}

/** call('album', {src, id}, { onPart, signal }) */
export function call(op, args, { onPart, signal } = {}) {
  if (!worker && !local) start();
  if (local && !worker) return runLocal(op, args, onPart, signal);
  const id = ++seq;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    calls.set(id, { resolve, reject, onPart, op, args, signal });
    signal?.addEventListener('abort', () => {
      if (!calls.delete(id)) return;
      worker?.postMessage({ op: 'cancel', args: { id } });
      reject(signal.reason ?? new DOMException('Cancelled', 'AbortError'));
    }, { once: true });
    worker.postMessage({ id, op, args });
  });
}
