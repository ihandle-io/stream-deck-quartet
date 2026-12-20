'use strict';
// Wave Link 3 on macOS, using the local Stream Deck plugin protocol.
// Resolve by app and mix each time: copied profiles must not hard-code device IDs.
const apps = {
  mix: 'com.elgato.wavelink.system-audio',
  slack: 'com.tinyspeck.slackmacgap',
  chrome: 'com.google.Chrome'
};
const unavailable = {level: 0, muted: false, available: false};

module.exports = function wave(onState, debug = () => {}) {
  const targets = new Map(), sent = new Map(), pending = new Map();
  let running = false, socket, reconnect, poll, refresh, guard, sequence = 0;
  let mixId, online = false, revision = 0, backoff = 1000;

  function report(id) {
    const {level, muted, available} = targets.get(id) || unavailable;
    const signature = [level, muted, available].join('/');
    if (sent.get(id) === signature) return;
    sent.set(id, signature);
    onState(id, {level, muted, available});
  }
  function clearTargets() {
    targets.clear();
    for (const id of Object.keys(apps)) report(id);
  }
  function disconnect() {
    const old = socket;
    socket = null;
    if (old) { try { old.close(); } catch {} }
    clearTimeout(guard);
    clearTimeout(refresh);
    clearTimeout(reconnect);
    clearInterval(poll);
    pending.clear();
    online = false;
    mixId = null;
    clearTargets();
    if (running) {
      reconnect = setTimeout(connect, backoff);
      backoff = Math.min(15000, backoff * 2);
    }
  }
  function request(method, params) {
    if (socket?.readyState !== 1) return false;
    const id = ++sequence;
    try {
      socket.send(JSON.stringify({jsonrpc:'2.0', id, method, params}));
      pending.set(id, {method, revision, time: Date.now()});
      return true;
    } catch { disconnect(); return false; }
  }
  function scheduleRead(ms = 80) {
    clearTimeout(refresh);
    refresh = setTimeout(() => {
      if (online) request('getMixes');
    }, ms);
  }
  function channels(list) {
    for (const [id, bundle] of Object.entries(apps)) {
      const channel = list.find(c => c.apps?.some(a => a.id === bundle));
      const route = channel?.mixes?.find(m => m.id === mixId);
      if (mixId && channel?.id && Number.isFinite(route?.level) && typeof route.isMuted === 'boolean') {
        targets.set(id, {channel: channel.id, level: Math.round(100 * route.level),
          muted: route.isMuted, available:true});
      } else targets.delete(id);
      report(id);
    }
  }
  function receive(message) {
    if (['channelChanged','channelsChanged','mixChanged','mixesChanged'].includes(message.method)) {
      scheduleRead();
      return;
    }
    const req = pending.get(message.id);
    if (!req) return;
    pending.delete(message.id);
    const result = message.result;
    if (message.error) {
      debug('Wave Link rejected ' + req.method);
      if (req.method === 'setChannel') scheduleRead();
      else disconnect();
    } else if (req.method === 'getApplicationInfo') {
      if (result?.appID !== 'EWL') return disconnect();
      online = true;
      backoff = 1000;
      clearTimeout(guard);
      request('getMixes');
    } else if (req.method === 'getMixes') {
      const next = result?.mixes?.find(m => m.name === 'Personal Mix')?.id;
      if (!next || (mixId && next !== mixId)) clearTargets();
      mixId = next;
      if (mixId) request('getChannels');
    } else if (req.method === 'getChannels') {
      // Discard a read overtaken by a local dial movement.
      if (req.revision === revision) channels(result?.channels || []);
    } else if (req.method === 'setChannel') scheduleRead();
  }
  function connect() {
    if (!running || socket) return;
    try {
      const ws = new WebSocket('ws://127.0.0.1:1884', {headers:{Origin:'streamdeck://'}});
      socket = ws;
      guard = setTimeout(disconnect, 4000);
      ws.onopen = () => { if (socket === ws) request('getApplicationInfo'); };
      ws.onmessage = event => {
        if (socket !== ws) return;
        try { receive(JSON.parse(event.data)); } catch { disconnect(); }
      };
      ws.onclose = ws.onerror = () => { if (socket === ws) disconnect(); };
      let n = 0;
      poll = setInterval(() => {
        const oldest = pending.values().next().value;
        if (oldest && Date.now() - oldest.time > 4000) return disconnect();
        if (online && ++n % 8 === 0 && !oldest) request('getMixes');
      }, 1000);
    } catch { disconnect(); }
  }
  function edit(id, ticks) {
    const target = targets.get(id);
    if (!online || !target || !mixId) return false;
    const patch = {id:mixId};
    if (ticks === null) patch.isMuted = !target.muted;
    else {
      const level = Math.max(0, Math.min(100, target.level + 3 * ticks));
      if (level === target.level) return true;
      patch.level = level / 100;
    }
    // Change only this channel's Personal Mix send, never its other mixes or master.
    revision++;
    if (!request('setChannel', {id:target.channel, mixes:[patch]})) return false;
    if (ticks === null) target.muted = patch.isMuted;
    else target.level = Math.round(patch.level * 100);
    report(id);
    return true;
  }
  return {
    start() { if (!running) { running = true; connect(); } },
    stop() { if (running) { running = false; disconnect(); sent.clear(); } },
    rotate(id, ticks) { return Number.isInteger(ticks) && !!ticks && edit(id, ticks); },
    toggle(id) { return edit(id, null); }
  };
};
