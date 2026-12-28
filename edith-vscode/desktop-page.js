// Lets the VS Code panel run in Edith's own window.
const key = new URLSearchParams(location.search).get('key');
window.acquireVsCodeApi = () => ({
  postMessage: m => fetch('/send', { method: 'POST', headers: { 'x-edith-key': key }, body: JSON.stringify(m) })
    .catch(() => window.postMessage({ type: 'state', state: 'error', text: 'Edith has closed. Close this window and open her again.' }, location.origin))
});
const events = new EventSource(`/events?key=${key}`);
events.onmessage = e => window.postMessage(JSON.parse(e.data), location.origin);
