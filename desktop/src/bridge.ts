const bridge = (window as any).chrome.webview;
const pending = new Map<number, { resolve: (x: any) => void; reject: (x: Error) => void }>();
let next = 0;
export const check = location.search.startsWith('?verify');
export const cache = (name?: string) =>
  name ? 'https://media.reedit.invalid/' + encodeURIComponent(name) : undefined;
export type Progress = { stage: string; done: number; total: number };
let progress = (p: Progress) => {};
export function watch(fn: typeof progress) {
  progress = fn;
}
bridge.addEventListener('message', ({ data }: any) => {
  if (data.event === 'progress') {
    progress(data);
    return;
  }
  const job = pending.get(data.id);
  pending.delete(data.id);
  if (data.error) job?.reject(new Error(data.error));
  else job?.resolve(data.result);
});
export function api(cmd: string, args: Record<string, any> = {}, files?: File[]): Promise<any> {
  const id = ++next;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    if (files) bridge.postMessageWithAdditionalObjects({ id, cmd, ...args }, files);
    else bridge.postMessage({ id, cmd, ...args });
  });
}
export const pick = (type: string) => api('pick', { type });
export const uid = () => crypto.randomUUID();
export const nameOf = (p: string) => p.split(/[\\/]/).pop() || '';
