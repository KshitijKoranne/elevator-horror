// anonymous heartbeat: a random id per tab, nothing personal
const sid = Math.random().toString(36).slice(2, 12);
const ping = e => fetch(`/api/ping?sid=${sid}${e ? '&e=' + e : ''}`, { keepalive: true }).catch(() => {});
let first = false;
try { first = !localStorage.getItem('lfd-seen'); localStorage.setItem('lfd-seen', '1'); } catch {}
ping(first ? 'new' : '');
setInterval(() => { if (!document.hidden) ping(); }, 30000);
export const played = () => ping('play');
