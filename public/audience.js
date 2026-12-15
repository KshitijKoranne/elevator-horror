// Count a visit even if WebGL fails. Never send a browser identifier.
if (location.hostname === 'last-floor-down.vercel.app' && !navigator.webdriver) {
  const shared = new URLSearchParams(location.search).has('r');
  const seen = new Set();
  async function count(event) {
    const key = 'lfd-count-' + event;
    let first = !seen.has(event);
    try { first &&= !localStorage.getItem(key); } catch {}
    const response = await fetch('/api/ping', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, shared, first })
    });
    if (response.ok) {
      seen.add(event);
      try { localStorage.setItem(key, '1'); } catch {}
    }
  }
  function send(event) {
    const task = () => count(event);
    return (navigator.locks ? navigator.locks.request('lfd-count', task) : task()).catch(() => {});
  }
  send('visit');
  addEventListener('shift-start', () => send('play'));
}
