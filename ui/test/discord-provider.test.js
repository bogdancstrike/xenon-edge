// Discord provider against a fake Discord client on a Unix socket: handshake,
// stored login, voice state, speaking latency, the voice-settings lock
// (AC-5.8.5) and reconnecting after the client restarts (AC-5.8.4).
'use strict';
const assert = require('assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'el-discord-'));
process.env.XDG_RUNTIME_DIR = tmp;
const { DiscordProvider } = require('../providers/discord');

const safe = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(`enc:${s}`),
  decryptString: (b) => String(b).replace(/^enc:/, ''),
};

function frame(op, o) {
  const j = Buffer.from(JSON.stringify(o));
  const h = Buffer.alloc(8);
  h.writeInt32LE(op, 0); h.writeInt32LE(j.length, 4);
  return Buffer.concat([h, j]);
}

// A tiny Discord: answers the commands the provider uses.
function fakeDiscord({ lockVoice = false } = {}) {
  const file = path.join(tmp, 'discord-ipc-0');
  fs.rmSync(file, { force: true });
  const clients = new Set();
  const settings = { mute: false, deaf: false, input: { volume: 80, device_id: 'a', available_devices: [{ id: 'a', name: 'Mic' }] }, output: { volume: 100, device_id: 'b', available_devices: [{ id: 'b', name: 'Phones' }] } };
  const me = { id: '100', username: 'me', global_name: 'Me', avatar: null };
  const voiceChannel = { id: '500', name: 'Lounge', guild_id: '900', voice_states: [
    { nick: null, mute: false, volume: 100, user: me, voice_state: { self_mute: false } },
    { nick: 'Pal', mute: false, volume: 100, user: { id: '101', username: 'pal', avatar: 'abc123' }, voice_state: { self_mute: false } },
  ] };
  const server = net.createServer((s) => {
    clients.add(s);
    let buf = Buffer.alloc(0);
    s.on('close', () => clients.delete(s));
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8) {
        const op = buf.readInt32LE(0); const len = buf.readInt32LE(4);
        if (buf.length < 8 + len) break;
        const m = JSON.parse(buf.subarray(8, 8 + len)); buf = buf.subarray(8 + len);
        if (op === 0) { s.write(frame(1, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1, user: me } })); continue; }
        const reply = (data, evt = null) => s.write(frame(1, { cmd: m.cmd, evt, nonce: m.nonce, data }));
        switch (m.cmd) {
          case 'AUTHENTICATE': reply({ scopes: ['rpc', 'rpc.voice.read', 'rpc.voice.write', 'guilds'], user: me }); break;
          case 'SUBSCRIBE': reply({ evt: m.evt }); break;
          case 'GET_GUILDS': reply({ guilds: [{ id: '900', name: 'Home', icon_url: 'https://cdn.discordapp.com/icons/900/hash1.png' }] }); break;
          case 'GET_VOICE_SETTINGS': reply(settings); break;
          case 'SET_VOICE_SETTINGS':
            if (lockVoice) { reply({ code: 4006, message: 'Already controlled by another application' }, 'ERROR'); break; }
            Object.assign(settings, m.args);
            reply(settings);
            break;
          case 'GET_SELECTED_VOICE_CHANNEL': reply(voiceChannel); break;
          default: reply({});
        }
      }
    });
  });
  return new Promise((resolve) => server.listen(file, () => resolve({
    server, clients,
    dispatch: (evt, data) => { for (const c of clients) c.write(frame(1, { cmd: 'DISPATCH', evt, data })); },
    close: () => new Promise((r) => { for (const c of clients) c.destroy(); server.close(r); }),
  })));
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 5000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (fn()) return Date.now() - t; await wait(10); }
  throw new Error('timed out');
}

(async () => {
  let n = 0;
  const dataDir = path.join(tmp, 'data');
  const p = new DiscordProvider({ dataDir, safeStorage: safe });
  p.setConfig({ clientId: '1580646380891017238', clientSecret: 'not-a-real-secret' });
  assert.ok(!fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8').includes('not-a-real-secret'), 'secret stored encrypted only');
  p.saveToken({ access_token: 'tok', refresh_token: 'r', expiresAt: Date.now() + 86400000 });
  let last = null;
  p.on('state', (s) => { last = s; });

  // 1. connect, stored login, voice room
  let d = await fakeDiscord();
  p.start();
  await until(() => last && last.authenticated && last.voice.channel);
  assert.strictEqual(last.voice.channel.name, 'Lounge');
  assert.strictEqual(last.voice.members.length, 2);
  assert.strictEqual(last.voice.members.find((m) => m.id === '101').name, 'Pal');
  assert.ok(last.voice.members.find((m) => m.id === '101').avatar.startsWith('edgeline-plugin://kit/discord/avatars/101/'));
  assert.strictEqual(last.guilds[0].icon, 'edgeline-plugin://kit/discord/icons/900/hash1');
  assert.strictEqual(last.voice.settings.inputDevice, 'Mic');
  n++;

  // 2. speaking reaches the state within the 300 ms budget (AC-5.8.1)
  const t0 = Date.now();
  d.dispatch('SPEAKING_START', { channel_id: '500', user_id: '101' });
  await until(() => last.speaking.includes('101'));
  const lat = Date.now() - t0;
  assert.ok(lat < 300, `speaking latency ${lat} ms`);
  assert.ok(last.voice.members.find((m) => m.id === '101').speaking);
  d.dispatch('SPEAKING_STOP', { channel_id: '500', user_id: '101' });
  await until(() => !last.speaking.includes('101'));
  n++;

  // 3. mute from the panel, and a change made in Discord shows up (AC-5.8.2)
  await p.act('discord.mute');
  await until(() => last.voice.settings.mute === true);
  d.dispatch('VOICE_SETTINGS_UPDATE', { mute: false, deaf: false });
  await until(() => last.voice.settings.mute === false);
  n++;

  // 4. voice state updates and someone leaving
  d.dispatch('VOICE_STATE_UPDATE', { nick: 'Pal', mute: false, volume: 150, user: { id: '101', username: 'pal' }, voice_state: { self_mute: true } });
  await until(() => last.voice.members.find((m) => m.id === '101').mute === true);
  assert.strictEqual(last.voice.members.find((m) => m.id === '101').volume, 150);
  d.dispatch('VOICE_STATE_DELETE', { user: { id: '101' } });
  await until(() => last.voice.members.length === 1);
  n++;

  // 5. notifications count as unread until read
  d.dispatch('NOTIFICATION_CREATE', { channel_id: '700', title: 'Pal (#general)', body: 'hi', message: { id: 'm1', author: { id: '101', username: 'pal' } } });
  await until(() => last.notifications.unread === 1);
  await p.act('discord.notifications.read');
  await until(() => last.notifications.unread === 0);
  assert.strictEqual(last.notifications.items.length, 1);
  n++;

  // 6. the client restarts: "reconnecting", then live again well within 10 s (AC-5.8.4)
  await d.close();
  await until(() => last.running === false && last.authenticated === false);
  d = await fakeDiscord();
  const back = await until(() => last.authenticated && last.voice.channel, 10000);
  assert.ok(back < 10000, `reconnected in ${back} ms`);
  n++;

  // 7. another app holds voice settings: say so (AC-5.8.5)
  await d.close();
  await until(() => !last.running);
  d = await fakeDiscord({ lockVoice: true });
  await until(() => last.authenticated, 10000);
  let err = null;
  try { await p.act('discord.mute'); } catch (e) { err = e; }
  assert.ok(err && /another app/i.test(err.message), 'lock reported');
  await until(() => last.voice.locked === true);
  n++;

  // 8. unknown actions and bad image requests are refused
  await assert.rejects(p.act('discord.nope'));
  assert.strictEqual(await p.image('avatars', '../x', 'y'), null);
  n++;

  p.stop();
  await d.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`discord-provider: ${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
