'use strict';
const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

module.exports = function volume(onState, debug = () => {}) {
  let child = null, retry = null, active = false;
  const valid = id => id === 'mic' || id === 'output';
  function start() {
    active = true;
    if (child || retry) return;
    const proc = spawn('/usr/bin/python3', ['-B', '-I', path.join(__dirname,'volume.py')], {
      cwd: __dirname, stdio: ['pipe', 'pipe', 'pipe']
    });
    child = proc;
    proc.stdin.on('error', () => {}); // helper may exit during a device change
    proc.on('error', err => debug('CoreAudio helper: ' + err.message));
    proc.stderr.on('data', data => debug('CoreAudio: ' + String(data).slice(0,180).trim()));
    readline.createInterface({input: proc.stdout}).on('line', line => {
      if (proc !== child || !active) return;
      try {
        const {id, level, muted, available} = JSON.parse(line);
        if (valid(id) && Number.isInteger(level) && level >= 0 && level <= 100 &&
            typeof muted === 'boolean' && typeof available === 'boolean') {
          onState(id,{level,muted,available});
        }
      } catch (e) { debug('CoreAudio update: ' + e.message); }
    });
    proc.on('close', code => {
      if (child !== proc) return;
      child = null;
      if (!active) return;
      debug('CoreAudio helper exit ' + code);
      for (const id of ['mic','output']) onState(id,{level:0,muted:false,available:false});
      retry = setTimeout(() => { retry = null; if (active) start(); }, 5000);
    });
  }
  function stop() {
    active = false;
    clearTimeout(retry);
    retry = null;
    const proc = child;
    child = null;
    if (proc) { proc.stdin.end(); proc.kill(); }
  }
  function command(id,op,ticks) {
    if (!active || !valid(id) || !child?.stdin.writable) return;
    child.stdin.write(JSON.stringify({id,op,ticks}) + '\n');
  }
  return {
    start, stop,
    rotate(id,ticks) { if (Number.isSafeInteger(ticks) && ticks) command(id,'rotate',ticks); },
    toggle(id) { command(id,'toggle'); }
  };
};
