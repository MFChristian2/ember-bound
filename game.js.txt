
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const mini = $('minimap');
  const mctx = mini.getContext('2d');
  const W = 960, H = 540, WORLD_W = 6200;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const rand = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  const state = {
    running: true, paused: false, sound: false, audio: null,
    lastTime: 0, camera: 0, time: 0, toastTimer: 0,
    keys: Object.create(null),
    touch: { left: false, right: false },
    selected: 'sword',
    player: {
      x: 125, y: 0, vx: 0, vy: 0, w: 27, h: 47,
      hp: 100, maxHp: 100, facing: 1, grounded: false,
      invuln: 0, swing: 0, swingCooldown: 0,
      bowCooldown: 0, anim: 0
    },
    inventory: { amber: 0, stone: 0, wood: 0, potions: 0 },
    coins: 0, xp: 0, level: 1,
    enemies: [], nodes: [], trees: [], flowers: [],
    particles: [], projectiles: [],
    collected: 0, defeated: 0, dirty: false, lastSave: 0
  };

  function terrainY(x) {
    const n =
      Math.sin(x * .0021) * 31 +
      Math.sin(x * .0064 + 1.7) * 13 +
      Math.sin(x * .00072 + .8) * 38;

    const cell = Math.floor(x / 170);
    const t = (x - cell * 170) / 170;
    const noise = lerp(
      (rand(cell + 12) - .5) * 25,
      (rand(cell + 13) - .5) * 25,
      smooth(t)
    );
    return 384 + n + noise;
  }

  function groundAt(x) {
    return terrainY(clamp(x, 0, WORLD_W));
  }

  function createWorld() {
    for (let x = 80, i = 0; x < WORLD_W - 80; x += 175, i++) {
      const treeX = x + (rand(i + 40) - .5) * 65;

      state.trees.push({
        x: treeX,
        y: groundAt(treeX),
        scale: .72 + rand(i + 60) * .72,
        kind: i % 4,
        sway: rand(i + 80) * TAU
      });

      if (i % 2 === 0) {
        state.flowers.push({
          x: x + 28 + rand(i + 91) * 75,
          y: groundAt(x + 28),
          color: i % 3
        });
      }
    }

    for (let x = 340, i = 0; x < WORLD_W - 150; x += 235, i++) {
      const nx = x + (rand(i + 110) - .5) * 105;
      const type = ['amber', 'stone', 'wood'][
        Math.floor(rand(i + 170) * 3)
      ];

      state.nodes.push({
        id: i,
        x: nx,
        y: groundAt(nx) - 12,
        type,
        alive: true,
        glow: rand(i + 200) * TAU,
        size: .75 + rand(i + 250) * .5
      });
    }

    for (let i = 0; i < 15; i++) {
      const x = 630 + i * 365 + rand(i + 800) * 130;

      state.enemies.push({
        x,
        y: groundAt(x) - 22,
        vx: 0,
        hp: 32,
        maxHp: 32,
        alive: true,
        phase: rand(i + 900) * TAU,
        alert: 0,
        hurt: 0,
        jump: 0
      });
    }

    state.player.y = groundAt(state.player.x) - state.player.h;
  }

  function playTone(frequency = 440, duration = .09, type = 'sine') {
    if (!state.sound) return;

    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;

      if (!state.audio) state.audio = new AudioCtor();
      if (state.audio.state === 'suspended') state.audio.resume();

      const oscillator = state.audio.createOscillator();
      const gain = state.audio.createGain();

      oscillator.type = type;
      oscillator.frequency.value = frequency;

      gain.gain.setValueAtTime(.0001, state.audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        .045, state.audio.currentTime + .012
      );
      gain.gain.exponentialRampToValueAtTime(
        .0001, state.audio.currentTime + duration
      );

      oscillator.connect(gain);
      gain.connect(state.audio.destination);

      oscillator.start();
      oscillator.stop(state.audio.currentTime + duration + .02);
    } catch (err) {}
  }

  function showToast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    state.toastTimer = 2.2;
  }

  function dirty() {
    state.dirty = true;
  }

  function saveGame() {
    try {
      const save = {
        x: state.player.x,
        hp: state.player.hp,
        maxHp: state.player.maxHp,
        inventory: state.inventory,
        coins: state.coins,
        xp: state.xp,
        level: state.level,
        collected: state.collected,
        defeated: state.defeated,
        selected: state.selected,
        defeatedIds: state.enemies
          .map((e, i) => e.alive ? null : i)
          .filter(v => v !== null),
        collectedIds: state.nodes
          .map((n, i) => n.alive ? null : i)
          .filter(v => v !== null)
      };

      localStorage.setItem('emberbound-save-v1', JSON.stringify(save));
      $('saveStatus').innerHTML = '<i></i> World saved';
      state.dirty = false;
      state.lastSave = state.time;
    } catch (err) {
      $('saveStatus').textContent = '● Playing';
    }
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem('emberbound-save-v1');
      if (!raw) return;

      const s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return;

      state.player.x = clamp(Number(s.x) || 125, 60, WORLD_W - 80);
      state.player.maxHp = clamp(Number(s.maxHp) || 100, 100, 500);
      state.player.hp = clamp(
        Number.isFinite(Number(s.hp)) ? Number(s.hp) : 100,
        1,
        state.player.maxHp
      );

      if (s.inventory && typeof s.inventory === 'object') {
        for (const k of Object.keys(state.inventory)) {
          state.inventory[k] = Math.max(0, Number(s.inventory[k]) || 0);
        }
      }

      state.coins = Math.max(0, Number(s.coins) || 0);
      state.xp = Math.max(0, Number(s.xp) || 0);
      state.level = clamp(Number(s.level) || 1, 1, 99);
      state.collected = Math.max(0, Number(s.collected) || 0);
      state.defeated = Math.max(0, Number(s.defeated) || 0);

      if (['sword', 'pickaxe', 'bow'].includes(s.selected)) {
        state.selected = s.selected;
      }

      (s.defeatedIds || []).forEach(i => {
        if (state.enemies[i]) state.enemies[i].alive = false;
      });

      (s.collectedIds || []).forEach(i => {
        if (state.nodes[i]) state.nodes[i].alive = false;
      });

      state.player.y = groundAt(state.player.x) - state.player.h;
    } catch (err) {
      console.warn('Save data could not be loaded.', err);
    }
  }

  function pathRoundRect(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  function ellipse(c, x, y, rx, ry, fill) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, TAU);
    if (fill) c.fillStyle = fill;
    c.fill();
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#84b9b0');
    sky.addColorStop(.53, '#bfd0ae');
    sky.addColorStop(1, '#e7c995');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const sunX = 745 - state.camera * .025;
    const sunGlow = ctx.createRadialGradient(sunX, 92, 5, sunX, 92, 100);
    sunGlow.addColorStop(0, 'rgba(255,239,190,.48)');
    sunGlow.addColorStop(1, 'rgba(255,239,190,0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(sunX - 100, -10, 200, 200);

    ellipse(ctx, sunX, 91, 27, 27, '#f5ddaa');

    drawCloud(175 - (state.camera * .08 % 1120), 100, .85);
    drawCloud(540 - (state.camera * .06 % 1100), 145, .58);
    drawCloud(990 - (state.camera * .07 % 1200), 76, .68);

    drawHillLayer('#8da99a', 296, .16, 30, .0018);
    drawHillLayer('#729887', 347, .28, 40, .0025);
    drawHillLayer('#557f72', 390, .43, 36, .0034);
  }

  function drawCloud(x, y, s) {
    x = ((x % 1160) + 1160) % 1160 - 80;
    ctx.save();
    ctx.globalAlpha = .22;
    ctx.fillStyle = '#fff5d8';
    ellipse(ctx, x, y, 36 * s, 13 * s);
    ellipse(ctx, x + 23 * s, y - 8 * s, 23 * s, 17 * s);
    ellipse(ctx, x + 47 * s, y, 34 * s, 12 * s);
    ctx.restore();
  }

  function drawHillLayer(color, base, factor, amp, freq) {
    ctx.beginPath();
    ctx.moveTo(0, H);

    for (let x = 0; x <= W + 12; x += 12) {
      const wx = x + state.camera * factor;
      const y = base +
        Math.sin(wx * freq) * amp +
        Math.sin(wx * freq * 2.2 + 2) * amp * .32;
      ctx.lineTo(x, y);
    }

    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawTerrain() {
    const gradient = ctx.createLinearGradient(0, 365, 0, H);
    gradient.addColorStop(0, '#536d50');
    gradient.addColorStop(.13, '#625843');
    gradient.addColorStop(1, '#312f32');

    ctx.beginPath();
    ctx.moveTo(0, H);

    for (let sx = -10; sx <= W + 10; sx += 8) {
      ctx.lineTo(sx, groundAt(sx + state.camera));
    }

    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.beginPath();
    for (let sx = -10; sx <= W + 10; sx += 8) {
      const y = groundAt(sx + state.camera);
      if (sx === -10) ctx.moveTo(sx, y);
      else ctx.lineTo(sx, y);
    }

    ctx.strokeStyle = '#a6bd83';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    for (let sx = -10; sx <= W + 10; sx += 8) {
      const y = groundAt(sx + state.camera);
      if (sx === -10) ctx.moveTo(sx, y + 5);
      else ctx.lineTo(sx, y + 5);
    }

    ctx.strokeStyle = 'rgba(223,213,151,.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    ctx.globalAlpha = .22;

    for (let i = 0; i < 9; i++) {
      ctx.beginPath();

      for (let sx = 0; sx <= W; sx += 18) {
        const y = groundAt(sx + state.camera) +
          52 + i * 34 +
          Math.sin((sx + state.camera) * .008 + i) * 7;

        if (!sx) ctx.moveTo(sx, y);
        else ctx.lineTo(sx, y);
      }

      ctx.strokeStyle = i % 2 ? '#b28b64' : '#78805c';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawTree(tree) {
    const x = tree.x - state.camera;
    const y = tree.y;
    const s = tree.scale;

    if (x < -100 || x > W + 100) return;

    const sway = Math.sin(state.time * 1.25 + tree.sway) * 2.2;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);

    ctx.fillStyle = 'rgba(22,43,37,.16)';
    ellipse(ctx, 0, -2, 33, 7);

    ctx.fillStyle = '#6e5541';
    pathRoundRect(ctx, -7, -78, 14, 80, 6);
    ctx.fill();

    ctx.strokeStyle = '#987858';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-2, -17);
    ctx.lineTo(1, -57);
    ctx.stroke();

    const colors = tree.kind === 1
      ? ['#587b5b', '#729667', '#91a86f']
      : tree.kind === 2
        ? ['#557c70', '#729a7c', '#a2b77e']
        : ['#527d62', '#70966b', '#96ac76'];

    const blobs = [
      [-19,-84,25], [8,-100,29], [26,-78,24],
      [-3,-67,29], [-28,-61,18]
    ];

    blobs.forEach((b, i) => {
      ellipse(
        ctx,
        b[0] + (i % 2 ? sway : -sway * .4),
        b[1],
        b[2],
        b[2] * .82,
        colors[i % colors.length]
      );
    });

    ellipse(ctx, 0, -110, 7, 5, 'rgba(226,210,140,.38)');
    ctx.restore();
  }

  function drawDecor() {
    state.trees.forEach(drawTree);

    state.flowers.forEach(f => {
      const x = f.x - state.camera;
      const y = f.y - 4;

      if (x < -15 || x > W + 15) return;

      ctx.strokeStyle = '#6e9666';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + 5);
      ctx.lineTo(x, y - 3);
      ctx.stroke();

      const c = ['#f1d18c', '#e9a99a', '#e7e0bc'][f.color];
      ellipse(ctx, x, y - 5, 3, 3, c);
      ellipse(ctx, x - 3, y - 3, 2.5, 2.5, c);
      ellipse(ctx, x + 3, y - 3, 2.5, 2.5, c);
    });

    for (let x = 25; x < W; x += 61) {
      const wx = x + Math.floor((state.camera + x) / 61) * 61;
      const sx = wx - state.camera;
      const y = groundAt(wx);

      if (sx < -10 || sx > W + 10) continue;

      ctx.strokeStyle = '#6c8f62';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';

      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(sx, y + 1);
        ctx.quadraticCurveTo(
          sx + k * 4, y - 9,
          sx + k * 9, y - 13 + Math.abs(k) * 2
        );
        ctx.stroke();
      }
    }
  }

  function drawNode(n) {
    if (!n.alive) return;

    const x = n.x - state.camera;
    const y = groundAt(n.x);

    if (x < -30 || x > W + 30) return;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(n.size, n.size);

    if (n.type === 'amber') {
      const glow = ctx.createRadialGradient(0, -20, 2, 0, -20, 29);
      glow.addColorStop(0, 'rgba(125,229,214,.42)');
      glow.addColorStop(1, 'rgba(125,229,214,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-32, -54, 64, 58);

      ctx.fillStyle = '#4e8b83';
      ctx.beginPath();
      ctx.moveTo(-13, -2);
      ctx.lineTo(-10, -23);
      ctx.lineTo(-3, -39);
      ctx.lineTo(5, -22);
      ctx.lineTo(13, -6);
      ctx.quadraticCurveTo(0, 1, -13, -2);
      ctx.fill();

      ctx.fillStyle = '#9fe4ce';
      ctx.beginPath();
      ctx.moveTo(-4, -7);
      ctx.lineTo(-2, -29);
      ctx.lineTo(3, -39);
      ctx.lineTo(7, -16);
      ctx.lineTo(3, -5);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(226,255,220,.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -32);
      ctx.lineTo(2, -13);
      ctx.stroke();

    } else if (n.type === 'stone') {
      ctx.fillStyle = '#777b78';
      ctx.beginPath();
      ctx.moveTo(-17, -2);
      ctx.quadraticCurveTo(-23, -14, -12, -22);
      ctx.quadraticCurveTo(-4, -32, 9, -23);
      ctx.quadraticCurveTo(23, -16, 17, -3);
      ctx.quadraticCurveTo(0, 5, -17, -2);
      ctx.fill();

      ctx.fillStyle = '#a4aaa0';
      ellipse(ctx, -4, -17, 5, 3);
      ctx.fillStyle = '#5a6661';
      ellipse(ctx, 8, -9, 4, 2);

    } else {
      ctx.fillStyle = '#795b3f';
      pathRoundRect(ctx, -12, -17, 24, 17, 5);
      ctx.fill();

      ctx.strokeStyle = '#bc9463';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -16, 8, 3, 0, 0, TAU);
      ctx.stroke();

      ctx.fillStyle = '#9c7951';
      ellipse(ctx, 0, -16, 3, 1.5);
    }

    ctx.restore();
  }

  function drawEnemy(e) {
    if (!e.alive) return;

    const x = e.x - state.camera;
    const y = e.y;

    if (x < -60 || x > W + 60) return;

    const squash = e.jump > 0
      ? 1 - e.jump * .22
      : 1 + Math.sin(state.time * 8 + e.phase) * .035;

    ctx.save();
    ctx.translate(x, y + 22);
    ctx.scale(1, squash);

    ellipse(ctx, 0, 0, 25, 5, 'rgba(30,48,38,.18)');

    const grad = ctx.createLinearGradient(0, -31, 0, 2);
    grad.addColorStop(0, e.hurt > 0 ? '#f4c6a2' : '#d2b67a');
    grad.addColorStop(1, e.hurt > 0 ? '#df8d80' : '#789b70');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-24, -2);
    ctx.quadraticCurveTo(-28, -17, -12, -28);
    ctx.quadraticCurveTo(0, -36, 14, -25);
    ctx.quadraticCurveTo(29, -14, 23, -2);
    ctx.quadraticCurveTo(0, 5, -24, -2);
    ctx.fill();

    ctx.fillStyle = '#f8f0d7';
    ellipse(ctx, -8, -17, 3, 4);
    ellipse(ctx, 8, -17, 3, 4);

    ctx.fillStyle = '#34463e';
    ellipse(ctx, -7, -17, 1.4, 2);
    ellipse(ctx, 9, -17, 1.4, 2);

    ctx.strokeStyle = 'rgba(52,70,60,.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, -9, 4, .2, Math.PI - .2);
    ctx.stroke();

    ctx.restore();

    if (e.hp < e.maxHp) {
      pathRoundRect(ctx, x - 17, y - 14, 34, 4, 2);
      ctx.fillStyle = 'rgba(25,33,30,.6)';
      ctx.fill();

      pathRoundRect(ctx, x - 17, y - 14, 34 * (e.hp / e.maxHp), 4, 2);
      ctx.fillStyle = '#df9c83';
      ctx.fill();
    }
  }

  function drawPlayer() {
    const p = state.player;
    const x = p.x - state.camera;
    const y = p.y;

    ctx.save();
    ctx.translate(x + p.w / 2, y + p.h);
    ctx.scale(p.facing, 1);

    if (p.invuln > 0 && Math.floor(state.time * 13) % 2 === 0) {
      ctx.globalAlpha = .55;
    }

    const walking = p.grounded && Math.abs(p.vx) > 8
      ? Math.sin(p.anim * 11) : 0;

    ellipse(ctx, 0, 2, 17, 4, 'rgba(29,43,36,.2)');

    ctx.strokeStyle = '#4b4a47';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-5, -17);
    ctx.lineTo(-6 + walking * 3, -5);
    ctx.moveTo(5, -17);
    ctx.lineTo(6 - walking * 3, -5);
    ctx.stroke();

    ctx.strokeStyle = '#9d7552';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-7 + walking * 3, -5);
    ctx.lineTo(-2 + walking * 3, -4);
    ctx.moveTo(5 - walking * 3, -5);
    ctx.lineTo(10 - walking * 3, -4);
    ctx.stroke();

    ctx.fillStyle = '#3f7069';
    ctx.beginPath();
    ctx.moveTo(-11, -39);
    ctx.quadraticCurveTo(0, -45, 11, -38);
    ctx.lineTo(13, -17);
    ctx.quadraticCurveTo(0, -12, -13, -17);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#d1a66e';
    ctx.beginPath();
    ctx.moveTo(-9, -36);
    ctx.lineTo(-3, -31);
    ctx.lineTo(5, -40);
    ctx.lineTo(10, -37);
    ctx.lineTo(2, -27);
    ctx.lineTo(-9, -31);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#d9ae82';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(8, -34);
    ctx.lineTo(13, -24);
    ctx.stroke();

    ctx.fillStyle = '#e2b88c';
    pathRoundRect(ctx, -9, -59, 19, 22, 7);
    ctx.fill();

    ctx.fillStyle = '#58483d';
    ctx.beginPath();
    ctx.moveTo(-10, -50);
    ctx.quadraticCurveTo(-13, -64, -1, -65);
    ctx.quadraticCurveTo(9, -68, 12, -56);
    ctx.lineTo(7, -56);
    ctx.lineTo(3, -60);
    ctx.lineTo(-2, -55);
    ctx.lineTo(-8, -55);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#3e5149';
    ellipse(ctx, 4, -48, 1.4, 1.6);

    if (p.swing > 0) {
      ctx.save();
      ctx.translate(12, -31);
      const amount = 1 - p.swing / .23;
      ctx.rotate(-1.8 + amount * 2.5);

      if (state.selected === 'pickaxe') {
        ctx.strokeStyle = '#8b6849';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(18, -20);
        ctx.stroke();

        ctx.strokeStyle = '#c9c6a3';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(11, -21);
        ctx.quadraticCurveTo(18, -28, 26, -20);
        ctx.stroke();

      } else if (state.selected === 'bow') {
        ctx.strokeStyle = '#c89a5e';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(8, -8, 13, -1.1, 1.1);
        ctx.stroke();

      } else {
        ctx.strokeStyle = '#d9d7c4';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(23, -23);
        ctx.stroke();

        ctx.fillStyle = '#dfc28b';
        ctx.beginPath();
        ctx.moveTo(23, -23);
        ctx.lineTo(19, -12);
        ctx.lineTo(29, -19);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }

    ctx.restore();
  }

  function drawParticles() {
    state.particles.forEach(p => {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ellipse(ctx, p.x - state.camera, p.y, p.size, p.size);
    });
    ctx.globalAlpha = 1;
  }

  function drawProjectiles() {
    state.projectiles.forEach(p => {
      ctx.save();
      ctx.translate(p.x - state.camera, p.y);
      ctx.rotate(Math.atan2(p.vy, p.vx));

      ctx.strokeStyle = '#e9d3a2';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(8, 0);
      ctx.stroke();

      ctx.fillStyle = '#b7d0bd';
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(3, -3);
      ctx.lineTo(3, 3);
      ctx.fill();

      ctx.restore();
    });
  }

  function drawMinimap() {
    const w = mini.width, h = mini.height;
    mctx.clearRect(0, 0, w, h);

    const g = mctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#7dada4');
    g.addColorStop(1, '#647f69');
    mctx.fillStyle = g;
    mctx.fillRect(0, 0, w, h);

    mctx.beginPath();
    mctx.moveTo(0, h);

    for (let x = 0; x <= w; x += 3) {
      const wx = (x / w) * WORLD_W;
      mctx.lineTo(x, 25 + (groundAt(wx) - 330) * .15);
    }

    mctx.lineTo(w, h);
    mctx.closePath();
    mctx.fillStyle = '#665d49';
    mctx.fill();

    state.nodes.forEach(n => {
      if (!n.alive) return;
      const x = n.x / WORLD_W * w;
      mctx.fillStyle = n.type === 'amber' ? '#b6eee0' : '#cfb278';
      mctx.beginPath();
      mctx.arc(x, 29, 1.5, 0, TAU);
      mctx.fill();
    });

    const px = state.player.x / WORLD_W * w;
    mctx.fillStyle = '#fff0bd';
    mctx.beginPath();
    mctx.arc(px, 26, 3.2, 0, TAU);
    mctx.fill();

    mctx.strokeStyle = 'rgba(255,240,189,.5)';
    mctx.lineWidth = 1;
    mctx.beginPath();
    mctx.arc(px, 26, 6, 0, TAU);
    mctx.stroke();
  }

  function addBurst(x, y, color, count = 9) {
    for (let i = 0; i < count; i++) {
      const a = rand(state.time * 1000 + i * 17 + x) * TAU;
      const speed = 30 + rand(i + x) * 95;

      state.particles.push({
        x, y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 20,
        life: .45 + rand(i + y) * .5,
        maxLife: .95,
        size: 1.5 + rand(i + 33) * 2.5,
        color
      });
    }
  }

  function gainXp(amount) {
    state.xp += amount;
    let needed = 60 + (state.level - 1) * 35;

    while (state.xp >= needed) {
      state.xp -= needed;
      state.level++;
      state.player.maxHp += 8;
      state.player.hp = Math.min(
        state.player.maxHp,
        state.player.hp + 30
      );
      showToast('Level up! You feel a little stronger.');
      needed = 60 + (state.level - 1) * 35;
    }

    dirty();
  }

  function nearestNode(maxDistance = 72) {
    let best = null;
    let dBest = maxDistance;

    for (const n of state.nodes) {
      if (!n.alive) continue;

      const d = Math.abs(
        n.x - (state.player.x + state.player.w / 2)
      );

      if (d < dBest) {
        best = n;
        dBest = d;
      }
    }

    return best;
  }

  function harvest() {
    const n = nearestNode(76);

    if (!n) {
      showToast('Nothing close enough to gather.');
      return;
    }

    if (state.selected !== 'pickaxe') {
      showToast('Equip your pickaxe to gather this.');
      return;
    }

    n.alive = false;

    if (n.type === 'amber') {
      playTone(660, .16, 'sine');
      state.inventory.amber += 1;
      state.coins += 2;
      state.collected++;
      addBurst(n.x, groundAt(n.x) - 19, '#b8eee0', 13);
      showToast('Amber gathered · +2 coins');

    } else if (n.type === 'stone') {
      playTone(330, .09, 'triangle');
      state.inventory.stone += 2;
      addBurst(n.x, groundAt(n.x) - 10, '#c1c5b4', 9);
      showToast('Stone gathered · +2');

    } else {
      playTone(420, .1, 'triangle');
      state.inventory.wood += 2;
      addBurst(n.x, groundAt(n.x) - 10, '#d6ad7b', 9);
      showToast('Wood gathered · +2');
    }

    gainXp(12);
    dirty();
    updateUI();
  }

  function attack() {
    const p = state.player;

    if (state.selected === 'pickaxe') {
      harvest();
      return;
    }

    if (state.selected === 'bow') {
      if (p.bowCooldown > 0) return;

      p.bowCooldown = .6;
      p.swing = .23;

      state.projectiles.push({
        x: p.x + p.w / 2 + p.facing * 19,
        y: p.y + 22,
        vx: p.facing * 460,
        vy: -18,
        life: 1.4,
        damage: 18
      });
      return;
    }

    if (p.swingCooldown > 0) return;

    p.swingCooldown = .36;
    p.swing = .23;

    let hit = false;

    for (const e of state.enemies) {
      if (!e.alive) continue;

      const dx = e.x - (p.x + p.w / 2);
      const dy = Math.abs((e.y + 10) - (p.y + 23));

      if (
        Math.abs(dx) < 78 &&
        dy < 50 &&
        Math.sign(dx || p.facing) === p.facing
      ) {
        playTone(185, .07, 'triangle');
        e.hp -= 22;
        e.hurt = .16;
        e.vx = p.facing * 160;

        addBurst(e.x, e.y + 3, '#efd29a', 6);
        hit = true;

        if (e.hp <= 0) {
          e.alive = false;
          state.coins += 5;
          state.defeated++;
          gainXp(20);
          addBurst(e.x, e.y, '#d4e1a2', 18);
          showToast('Mossling defeated · +5 coins');
          dirty();
        }
      }
    }

    if (!hit) showToast('A little swing through the air.');
  }

  function useItem() {
    if (state.selected === 'pickaxe') harvest();
    else attack();
  }

  function hurtPlayer(amount, fromX) {
    const p = state.player;
    if (p.invuln > 0 || state.paused) return;

    playTone(115, .2, 'sawtooth');

    p.hp = Math.max(0, p.hp - amount);
    p.invuln = 1.05;
    p.vx = (p.x - fromX) >= 0 ? 170 : -170;
    p.vy = -230;

    $('screenFlash').classList.add('active');

    setTimeout(() => {
      $('screenFlash').classList.remove('active');
    }, 110);

    if (p.hp <= 0) {
      $('deathOverlay').classList.remove('hidden');
      state.paused = true;
    }

    dirty();
    updateUI();
  }

  function usePotion() {
    if (!state.inventory.potions) {
      showToast('No potions in your backpack.');
      return;
    }

    if (state.player.hp >= state.player.maxHp) {
      showToast('Your vitality is already full.');
      return;
    }

    state.inventory.potions--;
    state.player.hp = Math.min(
      state.player.maxHp,
      state.player.hp + 38
    );

    showToast('A warm glow restores your vitality.');
    addBurst(
      state.player.x + 12,
      state.player.y + 18,
      '#e6a69a',
      12
    );

    dirty();
    updateUI();
  }

  function updateUI() {
    const p = state.player;
    const xpNeed = 60 + (state.level - 1) * 35;

    $('healthText').textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    $('healthFill').style.width = `${p.hp / p.maxHp * 100}%`;

    $('xpText').textContent = `${state.xp} / ${xpNeed}`;
    $('xpFill').style.width = `${state.xp / xpNeed * 100}%`;

    $('coinText').textContent = state.coins;
    $('crystalText').textContent = state.inventory.amber;
    $('depthText').textContent =
      `${Math.max(0, Math.floor((p.x - 125) / 45))}m`;

    $('amberCount').textContent = state.inventory.amber;
    $('stoneCount').textContent = state.inventory.stone;
    $('woodCount').textContent = state.inventory.wood;
    $('potionCount').textContent = state.inventory.potions;

    $('levelBadge').textContent = String(state.level).padStart(2, '0');

    $('levelText').textContent =
      `LEVEL ${state.level} · ${
        state.level < 3
          ? 'NOVICE'
          : state.level < 6
            ? 'TRAILBLAZER'
            : 'WILDSKEEPER'
      }`;

    $('equippedNote').textContent =
      state.selected === 'sword'
        ? 'A trusty blade for the wilds.'
        : state.selected === 'pickaxe'
          ? 'Gather glowing finds and stone.'
          : 'A quiet shot from a safe distance.';

    document.querySelectorAll('.tool-slot').forEach(el => {
      el.classList.toggle(
        'selected',
        el.dataset.item === state.selected
      );
    });

    const qDone = Math.min(3, state.collected);
    $('questFill').style.width = `${qDone / 3 * 100}%`;
    $('questProgress').textContent = `${qDone} / 3 gathered`;

    if (state.collected >= 3) {
      $('questTitle').textContent = 'A bright beginning';
      $('questDesc').textContent =
        'You found the meadow’s hidden amber. Keep exploring!';
    }

    $('coords').textContent =
      `X ${Math.floor(p.x)} · Y ${Math.floor(p.y)}`;

    $('depthLabel').textContent =
      `TRAIL · ${Math.max(0, Math.floor((p.x - 125) / 45))}m`;
  }

  function update(dt) {
    const p = state.player;
    if (state.paused) return;

    state.time += dt;

    const left =
      state.keys.ArrowLeft ||
      state.keys.KeyA ||
      state.touch.left;

    const right =
      state.keys.ArrowRight ||
      state.keys.KeyD ||
      state.touch.right;

    const move = (right ? 1 : 0) - (left ? 1 : 0);

    if (move) {
      p.vx += move * 1500 * dt;
      p.facing = move;
    } else {
      p.vx *= Math.pow(.0008, dt);
    }

    p.vx = clamp(p.vx, -235, 235);
    p.x = clamp(p.x + p.vx * dt, 20, WORLD_W - 60);

    p.vy += 860 * dt;
    p.y += p.vy * dt;

    const ground = groundAt(p.x + p.w / 2) - p.h;

    if (p.y >= ground) {
      p.y = ground;
      p.vy = 0;
      p.grounded = true;
    } else {
      p.grounded = false;
    }

    if (p.invuln > 0) p.invuln -= dt;
    if (p.swing > 0) p.swing -= dt;
    if (p.swingCooldown > 0) p.swingCooldown -= dt;
    if (p.bowCooldown > 0) p.bowCooldown -= dt;

    if (Math.abs(p.vx) > 5) p.anim += dt;

    for (const e of state.enemies) {
      if (!e.alive) continue;

      const dx = p.x - e.x;
      const dist = Math.abs(dx);

      e.phase += dt * 5;
      if (e.hurt > 0) e.hurt -= dt;

      if (dist < 390) {
        e.alert = Math.min(1, e.alert + dt);
        e.vx += Math.sign(dx) * 90 * dt;
      } else {
        e.alert = Math.max(0, e.alert - dt);
        e.vx *= Math.pow(.01, dt);
      }

      e.vx = clamp(e.vx, -95, 95);
      e.x += e.vx * dt;
      e.y = groundAt(e.x) - 22 + Math.sin(e.phase) * 1.5;

      if (dist < 34 && e.alert > .2) {
        e.jump += dt;

        if (e.jump > .9) {
          e.jump = 0;
          hurtPlayer(10, e.x);
        }
      } else {
        e.jump = Math.max(0, e.jump - dt * 2);
      }
    }

    for (const b of state.projectiles) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      for (const e of state.enemies) {
        if (
          e.alive &&
          Math.abs(b.x - e.x) < 23 &&
          Math.abs(b.y - (e.y - 5)) < 25
        ) {
          e.hp -= b.damage;
          e.hurt = .16;
          b.life = 0;

          addBurst(e.x, e.y, '#e7d3a1', 7);

          if (e.hp <= 0) {
            e.alive = false;
            state.coins += 5;
            state.defeated++;
            gainXp(20);
            showToast('Mossling defeated · +5 coins');
            dirty();
          }

          break;
        }
      }
    }

    state.projectiles = state.projectiles.filter(
      b => b.life > 0 && b.x > 0 && b.x < WORLD_W
    );

    for (const a of state.particles) {
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.vy += 230 * dt;
      a.life -= dt;
    }

    state.particles = state.particles.filter(a => a.life > 0);

    state.camera = lerp(
      state.camera,
      clamp(p.x - 345, 0, WORLD_W - W),
      1 - Math.pow(.0003, dt)
    );

    if (state.toastTimer > 0) {
      state.toastTimer -= dt;

      if (state.toastTimer <= 0) {
        $('toast').classList.remove('show');
      }
    }

    if (state.dirty && state.time - state.lastSave > 1.5) {
      saveGame();
    }

    updateUI();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);

    drawBackground();
    drawDecor();
    drawTerrain();

    state.nodes.forEach(drawNode);
    state.enemies.forEach(drawEnemy);

    drawProjectiles();
    drawParticles();
    drawPlayer();
    drawMinimap();
  }

  function frame(now) {
    if (!state.running) return;

    const dt = Math.min(
      .033,
      state.lastTime
        ? (now - state.lastTime) / 1000
        : .016
    );

    state.lastTime = now;

    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  function setTool(tool) {
    if (!['sword', 'pickaxe', 'bow'].includes(tool)) return;

    state.selected = tool;
    dirty();
    updateUI();
  }

  function jump() {
    if (state.player.grounded && !state.paused) {
      state.player.vy = -390;
      state.player.grounded = false;
    }
  }

  function openModal(title, eyebrow, content) {
    $('modalTitle').textContent = title;
    $('modalEyebrow').textContent = eyebrow;
    $('modalContent').innerHTML = content;
    $('modal').classList.remove('hidden');
  }

  function closeModal() {
    $('modal').classList.add('hidden');
  }

  function openInventory() {
    const items = [
      ['✧', 'Amber', state.inventory.amber],
      ['◉', 'Stone', state.inventory.stone],
      ['♣', 'Wood', state.inventory.wood],
      ['✚', 'Potions', state.inventory.potions],
      ['◈', 'Coins', state.coins],
      ['✦', 'Experience', state.xp]
    ];

    openModal(
      'Your backpack',
      'THINGS YOU HAVE FOUND',
      `<div class="modal-grid">${
        items.map(([icon, name, count]) =>
          `<div class="modal-item">
            <span>${icon}</span>
            <div><small>${name}</small><strong>${count}</strong></div>
          </div>`
        ).join('')
      }</div>
      <p class="map-info">
        A small collection can become a big adventure.
        Gather materials along the trail and make something useful.
      </p>`
    );
  }

  function openCrafting() {
    const can =
      state.inventory.amber >= 3 &&
      state.inventory.wood >= 2;

    openModal(
      'Little workshop',
      'CRAFTING',
      `<div class="recipe-card">
        <div>
          <strong>Meadow potion</strong>
          <p>Restore 38 vitality.<br>Needs: 3 amber + 2 wood.</p>
        </div>
        <button id="craftPotionBtn" type="button" ${can ? '' : 'disabled'}>
          Craft
        </button>
      </div>
      <p class="map-info">
        ${can
          ? 'You have the materials to brew one.'
          : 'Find glowing amber and gather wood stumps to make a potion.'}
      </p>`
    );

    const btn = $('craftPotionBtn');

    if (btn) {
      btn.addEventListener('click', () => {
        if (
          state.inventory.amber < 3 ||
          state.inventory.wood < 2
        ) return;

        state.inventory.amber -= 3;
        state.inventory.wood -= 2;
        state.inventory.potions++;

        dirty();
        updateUI();
        openCrafting();
        showToast('A meadow potion was crafted.');
      });
    }
  }

  function openMap() {
    const progress = Math.round(
      state.player.x / WORLD_W * 100
    );

    openModal(
      'The meadow trail',
      'A LITTLE MAP',
      `<p class="map-info">
        You are ${progress}% along the Whispering Wilds.
        The pale dots mark places where you can gather something.
        Keep wandering east to find more.
      </p>
      <div style="height:13px;border-radius:20px;background:#101d25;overflow:hidden;margin:16px 0 8px">
        <div style="height:100%;width:${progress}%;background:linear-gradient(90deg,#8baa8b,#e2c27d);border-radius:20px"></div>
      </div>
      <div class="map-legend">
        <span><i class="map-dot"></i> Your trail</span>
        <span>✧ Amber</span>
        <span>◉ Stone</span>
      </div>`
    );
  }

  function togglePause(force) {
    state.paused = typeof force === 'boolean'
      ? force
      : !state.paused;

    $('pauseOverlay').classList.toggle(
      'hidden',
      !state.paused
    );

    $('pauseBtn').textContent = state.paused ? '▶' : 'Ⅱ';

    if (!state.paused) state.lastTime = 0;
  }

  function bindHoldButton(id, key) {
    const btn = $(id);
    if (!btn) return;

    const on = (e) => {
      e.preventDefault();
      state.touch[key] = true;
      btn.classList.add('pressed');

      try {
        btn.setPointerCapture(e.pointerId);
      } catch (_) {}
    };

    const off = (e) => {
      if (e) e.preventDefault();
      state.touch[key] = false;
      btn.classList.remove('pressed');
    };

    btn.addEventListener('pointerdown', on);
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('lostpointercapture', off);
    btn.addEventListener('contextmenu', e => e.preventDefault());
  }

  function bindEvents() {
    window.addEventListener('keydown', e => {
      const code = e.code;

      if (
        ['ArrowLeft', 'ArrowRight', 'Space', 'ArrowUp'].includes(code)
      ) {
        e.preventDefault();
      }

      state.keys[code] = true;

      if (e.repeat) return;

      if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'KeyW'
      ) jump();

      if (code === 'KeyE' || code === 'KeyF') useItem();
      if (code === 'KeyI') openInventory();

      if (code === 'Escape') {
        if (!$('modal').classList.contains('hidden')) {
          closeModal();
        } else {
          togglePause();
        }
      }

      if (code === 'Digit1') setTool('sword');
      if (code === 'Digit2') setTool('pickaxe');
      if (code === 'Digit3') setTool('bow');
      if (code === 'KeyQ') usePotion();
    });

    window.addEventListener('keyup', e => {
      state.keys[e.code] = false;
    });

    window.addEventListener('blur', () => {
      state.keys = Object.create(null);
      state.touch.left = false;
      state.touch.right = false;
    });

    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
        const rect = canvas.getBoundingClientRect();
        const x =
          (e.clientX - rect.left) / rect.width * W +
          state.camera;

        state.player.facing =
          x < state.player.x + state.player.w / 2 ? -1 : 1;

        useItem();
      }
    });

    document.querySelectorAll('.tool-slot').forEach(el => {
      el.addEventListener('click', () => setTool(el.dataset.item));
    });

    $('leftBtn').addEventListener('click', () => {});
    $('rightBtn').addEventListener('click', () => {});

    bindHoldButton('leftBtn', 'left');
    bindHoldButton('rightBtn', 'right');

    $('jumpBtn').addEventListener('pointerdown', e => {
      e.preventDefault();
      jump();
    });

    $('useBtn').addEventListener('pointerdown', e => {
      e.preventDefault();
      useItem();
    });

    $('pauseBtn').addEventListener('click', () => togglePause());
    $('resumeBtn').addEventListener('click', () => togglePause(false));

    $('respawnBtn').addEventListener('click', () => {
      state.player.hp = state.player.maxHp;
      state.player.x = 125;
      state.player.y = groundAt(125) - state.player.h;
      state.player.vx = 0;
      state.player.vy = 0;

      $('deathOverlay').classList.add('hidden');

      togglePause(false);
      dirty();
      updateUI();
      showToast('Back at camp. You’ve got this.');
    });

    $('inventoryBtn').addEventListener('click', openInventory);
    $('craftBtn').addEventListener('click', openCrafting);
    $('mapBtn').addEventListener('click', openMap);

    $('closeModal').addEventListener('click', closeModal);

    $('modal').addEventListener('pointerdown', e => {
      if (e.target === $('modal')) closeModal();
    });

    $('soundBtn').addEventListener('click', () => {
      state.sound = !state.sound;

      $('soundBtn').style.color =
        state.sound ? 'var(--gold)' : '';

      if (state.sound) playTone(520, .12, 'sine');

      showToast(
        state.sound ? 'Soft sound effects on.' : 'Sound muted.'
      );
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) saveGame();
    });

    window.addEventListener('beforeunload', saveGame);
  }

  createWorld();
  loadGame();
  bindEvents();
  updateUI();

  setInterval(() => {
    if (state.dirty) saveGame();
  }, 8000);

  requestAnimationFrame(frame);
})();
