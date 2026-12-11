// Sample data: shown in the editor's preview until Discord is connected, and
// whenever "Sample data" is switched on. Names and faces are made up.
'use strict';
(function () {
  const now = Date.now();
  const ago = (m) => new Date(now - m * 60000).toISOString();
  const face = (seed, a, b) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><circle cx="32" cy="26" r="11" fill="rgba(255,255,255,.88)"/><path d="M12 60a20 18 0 0 1 40 0z" fill="rgba(255,255,255,.88)"/><text x="32" y="31" font-family="sans-serif" font-size="12" font-weight="700" text-anchor="middle" fill="${b}">${seed}</text></svg>`)}`;
  const guildIcon = (t, a, b) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><text x="32" y="41" font-family="sans-serif" font-size="26" font-weight="800" text-anchor="middle" fill="#fff">${t}</text></svg>`)}`;
  const people = [
    { id: '1', name: 'Nova', avatar: face('N', '#ff8a5b', '#c2185b'), isMe: true },
    { id: '2', name: 'Kestrel', avatar: face('K', '#5bc0ff', '#3949ab') },
    { id: '3', name: 'Pixelmoth', avatar: face('P', '#b388ff', '#6a1b9a'), mute: true },
    { id: '4', name: 'Juniper', avatar: face('J', '#69f0ae', '#00796b'), video: true },
    { id: '5', name: 'Atlas', avatar: face('A', '#ffd54f', '#e65100'), stream: true },
    { id: '6', name: 'Quill', avatar: face('Q', '#90a4ae', '#37474f'), deaf: true, mute: true },
  ].map((p) => ({ username: p.name.toLowerCase(), bot: false, mute: false, deaf: false, localMute: false, volume: 100, video: false, stream: false, isMe: false, ...p }));
  const guilds = [
    { id: 'g1', name: 'Night Shift', icon: guildIcon('NS', '#7c4dff', '#311b92') },
    { id: 'g2', name: 'Rocket Garage', icon: guildIcon('RG', '#ff7043', '#bf360c') },
    { id: 'g3', name: 'Lo-fi Library', icon: guildIcon('LL', '#26a69a', '#004d40') },
    { id: 'g4', name: 'Pixel Forge', icon: guildIcon('PF', '#42a5f5', '#0d47a1') },
  ];
  const msgs = [
    ['2', 'Kestrel', 'anyone up for a couple of rounds after dinner?', 52],
    ['4', 'Juniper', 'yes! queue me in, **bring snacks**', 47],
    ['5', 'Atlas', 'streaming the build at 9, link in #announcements', 31],
    ['3', 'Pixelmoth', 'the new map is wild, `spawn B` is brutal', 18],
    ['1', 'Nova', 'warming up now', 6],
    ['2', 'Kestrel', '@Nova lobby is open, jump in when ready', 1],
  ].map(([id, author, content, m], i) => ({ id: `m${i}`, authorId: id, author, avatar: people.find((p) => p.id === id).avatar, content, time: ago(m), color: '', attachments: 0, embeds: 0 }));
  window.DEMO = {
    running: true, authenticated: true, configured: true, authorizing: false, error: '', demo: true,
    user: people[0], scopes: ['rpc', 'messages.read'], guilds,
    voice: {
      channel: { id: 'v1', name: 'Late Night Lounge', guildId: 'g1', guildName: 'Night Shift', guildIcon: guilds[0].icon },
      members: people, joinedAt: now - (47 * 60 + 12) * 1000, locked: false,
      settings: { mute: false, deaf: false, inputVolume: 82, outputVolume: 100, inputDevice: 'USB Microphone', outputDevice: 'Headphones',
        inputDevices: [{ id: 'a', name: 'USB Microphone' }, { id: 'b', name: 'Webcam microphone' }],
        outputDevices: [{ id: 'c', name: 'Headphones' }, { id: 'd', name: 'Speakers' }], noiseSuppression: true },
      connection: { state: 'VOICE_CONNECTED', ping: 23 },
    },
    notifications: { unread: 3, items: [
      { id: 'n1', channelId: 't1', title: 'Kestrel (#general)', body: '@Nova lobby is open, jump in when ready', author: 'Kestrel', avatar: people[1].avatar, time: ago(1) },
      { id: 'n2', channelId: 'd1', title: 'Juniper', body: 'sent you a clip, it is hilarious', author: 'Juniper', avatar: people[3].avatar, time: ago(9) },
      { id: 'n3', channelId: 't2', title: 'Atlas (#announcements)', body: 'Build stream starts at 9 tonight', author: 'Atlas', avatar: people[4].avatar, time: ago(33) },
    ] },
    text: { channel: { id: 't1', name: 'general', guildName: 'Night Shift' }, messages: msgs, available: true, reason: '' },
    speaking: ['2', '4'],
  };
  window.DEMO_CHANNELS = {
    g1: [
      { id: 't1', name: 'general', kind: 'text' }, { id: 't2', name: 'announcements', kind: 'text' }, { id: 't3', name: 'clips-and-screens', kind: 'text' },
      { id: 'v1', name: 'Late Night Lounge', kind: 'voice', members: people },
      { id: 'v2', name: 'Ranked Grind', kind: 'voice', members: [] },
      { id: 'v3', name: 'AFK', kind: 'voice', members: [] },
    ],
    g2: [{ id: 't4', name: 'builds', kind: 'text' }, { id: 'v4', name: 'Workshop', kind: 'voice', members: people.slice(3, 5) }],
    g3: [{ id: 't5', name: 'now-playing', kind: 'text' }, { id: 'v5', name: 'Study Room', kind: 'voice', members: [] }],
    g4: [{ id: 't6', name: 'pixel-art', kind: 'text' }, { id: 'v6', name: 'Jam', kind: 'voice', members: people.slice(1, 2) }],
  };
}());
