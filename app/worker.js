// The search worker: network, parsing and ranking happen here, so the tape keeps
// turning smoothly while results pour in.
import { handlers } from './core/api.js';
import { isAbort } from './core/http.js';

const running = new Map();
self.onmessage = async ({ data }) => {
  const { id, op, args } = data;
  if (op === 'cancel') { running.get(args.id)?.abort(new DOMException('Cancelled', 'AbortError')); return; }
  const ctrl = new AbortController();
  running.set(id, ctrl);
  const emit = (part) => { if (!ctrl.signal.aborted) self.postMessage({ id, part }); };
  try {
    const value = await handlers[op](args || {}, emit, ctrl.signal);
    self.postMessage({ id, done: true, value });
  } catch (e) {
    self.postMessage({ id, done: true, error: { name: isAbort(e) ? 'AbortError' : e.name, message: e.message, status: e.status } });
  } finally { running.delete(id); }
};
self.postMessage({ ready: true });
