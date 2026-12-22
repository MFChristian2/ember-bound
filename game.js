(() => {
"use strict";

/* =========================================
   EMBERBOUND — MAIN GAME ENGINE
========================================= */

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const $ = id => document.getElementById(id);

let running = true;
let lastTime = 0;
let gameTime = 0;

const TILE = 32;
const WORLD_W = 180;
const WORLD_H = 90;

let camera = { x: 0, y: 0 };

let keys = {};
let mouse = { x: 0, y: 0, down: false };

let selectedSlot = 0;
let soundOn = true;
let shakeOn = true;

const inventory = {
  wood: 0,
  stone: 0,
  dirt: 0,
  ore: 0,
  crystal: 0,
  gel: 0,
  potion: 3
};

const player = {
  x: 120,
  y: 120,
  w: 22,
  h: 30,
  vx: 0,
  vy: 0,
  speed: 3.2,
  jump: -9,
  grounded: false,
  health: 100,
  maxHealth: 100,
  defense: 0,
  damage: 12,
  facing: 1,
  invincible: 0
};

const items = [
  { name: "Sword", type: "weapon", damage: 12, icon: "⚔️" },
  { name: "Shield", type: "shield", defense: 5, icon: "🛡️" },
  { name: "Pickaxe", type: "tool", power: 1, icon: "⛏️" },
  { name: "Axe", type: "tool", power: 1, icon: "🪓" },
  { name: "Potion", type: "consumable", icon: "🧪" }
];

let world = [];

const TILE_TYPES = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  WOOD: 4,
  ORE: 5,
  CRYSTAL: 6
};

function resize() {
  canvas.width = canvas.clientWidth * devicePixelRatio;
  canvas.height = canvas.clientHeight * devicePixelRatio;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
}

window.addEventListener("resize", resize);
resize();

/* =========================================
   WORLD GENERATION
========================================= */

function generateWorld() {
  world = [];

  for (let x = 0; x < WORLD_W; x++) {
    world[x] = [];

    let surface = 25 + Math.floor(Math.sin(x * 0.08) * 3);

    for (let y = 0; y < WORLD_H; y++) {
      if (y < surface) {
        world[x][y] = TILE_TYPES.AIR;
      } else if (y === surface) {
        world[x][y] = TILE_TYPES.GRASS;
      } else if (y < surface + 7) {
        world[x][y] = TILE_TYPES.DIRT;
      } else {
        let random = Math.random();

        if (random < 0.025) {
          world[x][y] = TILE_TYPES.ORE;
        } else if (random < 0.03) {
          world[x][y] = TILE_TYPES.CRYSTAL;
        } else {
          world[x][y] = TILE_TYPES.STONE;
        }
      }
    }
  }

  // Starting clearing
  for (let x = 2; x < 12; x++) {
    for (let y = 15; y < 28; y++) {
      world[x][y] = TILE_TYPES.AIR;
    }
  }

  // Trees
  for (let x = 8; x < WORLD_W - 8; x += 9 + Math.floor(Math.random() * 7)) {
    let ground = findSurface(x);

    for (let y = ground - 5; y < ground; y++) {
      if (y >= 0) world[x][y] = TILE_TYPES.WOOD;
    }
  }
}

function findSurface(x) {
  for (let y = 0; y < WORLD_H; y++) {
    if (world[x][y] !== TILE_TYPES.AIR) return y;
  }
  return 25;
}

generateWorld();

/* =========================================
   TILE HELPERS
========================================= */

function getTile(x, y) {
  if (x < 0 || x >= WORLD_W || y < 0 || y >= WORLD_H) {
    return TILE_TYPES.STONE;
  }

  return world[x][y];
}

function setTile(x, y, type) {
  if (x >= 0 && x < WORLD_W && y >= 0 && y < WORLD_H) {
    world[x][y] = type;
  }
}

function solid(type) {
  return type !== TILE_TYPES.AIR;
}

function tileColor(type) {
  switch (type) {
    case TILE_TYPES.GRASS: return "#53a844";
    case TILE_TYPES.DIRT: return "#8b5938";
    case TILE_TYPES.STONE: return "#777b83";
    case TILE_TYPES.WOOD: return "#98602e";
    case TILE_TYPES.ORE: return "#d18a42";
    case TILE_TYPES.CRYSTAL: return "#8c72e8";
    default: return "transparent";
  }
}

/* =========================================
   INPUT
========================================= */

window.addEventListener("keydown", e => {
  keys[e.key.toLowerCase()] = true;

  if (e.key >= "1" && e.key <= "5") {
    selectSlot(Number(e.key) - 1);
  }

  if (e.key === "Escape") {
    togglePause();
  }

  if (e.key.toLowerCase() === "e") {
    toggleInventory();
  }

  if (e.key.toLowerCase() === "q") {
    usePotion();
  }
});

window.addEventListener("keyup", e => {
  keys[e.key.toLowerCase()] = false;
});

canvas.addEventListener("mousemove", e => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = e.clientX - rect.left;
  mouse.y = e.clientY - rect.top;
});

canvas.addEventListener("mousedown", e => {
  mouse.down = true;

  if (e.button === 0) {
    useSelectedItem();
  }
});

window.addEventListener("mouseup", () => {
  mouse.down = false;
});

function selectSlot(slot) {
  selectedSlot = Math.max(0, Math.min(4, slot));
  updateHotbar();
}

function updateHotbar() {
  document.querySelectorAll(".slot").forEach((el, i) => {
    el.classList.toggle("selected", i === selectedSlot);
  });
}

/* =========================================
   PLAYER MOVEMENT
========================================= */

function updatePlayer(dt) {
  const left = keys.a || keys.arrowleft;
  const right = keys.d || keys.arrowright;
  const jump = keys.w || keys.arrowup || keys[" "];

  player.vx = 0;

  if (left) {
    player.vx = -player.speed;
    player.facing = -1;
  }

  if (right) {
    player.vx = player.speed;
    player.facing = 1;
  }

  if (jump && player.grounded) {
    player.vy = player.jump;
    player.grounded = false;
  }

  player.vy += 0.45 * dt;
  player.vy = Math.min(player.vy, 12);

  movePlayer(player.vx * dt, 0);
  movePlayer(0, player.vy * dt);

  if (player.invincible > 0) {
    player.invincible -= dt;
  }

  camera.x = player.x - canvas.clientWidth / 2;
  camera.y = player.y - canvas.clientHeight / 2;

  camera.x = Math.max(0, Math.min(camera.x, WORLD_W * TILE - canvas.clientWidth));
  camera.y = Math.max(0, Math.min(camera.y, WORLD_H * TILE - canvas.clientHeight));
}

function movePlayer(dx, dy) {
  player.x += dx;
  player.y += dy;

  const left = Math.floor(player.x / TILE);
  const right = Math.floor((player.x + player.w) / TILE);
  const top = Math.floor(player.y / TILE);
  const bottom = Math.floor((player.y + player.h) / TILE);

  for (let x = left; x <= right; x++) {
    for (let y = top; y <= bottom; y++) {
      if (solid(getTile(x, y))) {
        if (dx > 0) {
          player.x = x * TILE - player.w;
        } else if (dx < 0) {
          player.x = (x + 1) * TILE;
        }

        if (dy > 0) {
          player.y = y * TILE - player.h;
          player.vy = 0;
          player.grounded = true;
        } else if (dy < 0) {
          player.y = (y + 1) * TILE;
          player.vy = 0;
        }
      }
    }
  }

  player.x = Math.max(0, Math.min(player.x, WORLD_W * TILE - player.w));
}

/* =========================================
   MINING AND BUILDING
========================================= */

function targetTile() {
  const px = player.x + player.w / 2;
  const py = player.y + player.h / 2;

  const tx = Math.floor((px + player.facing * TILE * 1.5) / TILE);
  const ty = Math.floor(py / TILE);

  return { x: tx, y: ty };
}

function mine() {
  const target = targetTile();
  const type = getTile(target.x, target.y);

  if (type === TILE_TYPES.AIR) return;

  if (type === TILE_TYPES.GRASS || type === TILE_TYPES.DIRT) {
    inventory.dirt++;
  }

  if (type === TILE_TYPES.STONE) inventory.stone++;
  if (type === TILE_TYPES.WOOD) inventory.wood++;
  if (type === TILE_TYPES.ORE) inventory.ore++;
  if (type === TILE_TYPES.CRYSTAL) inventory.crystal++;

  setTile(target.x, target.y, TILE_TYPES.AIR);
  updateInventory();
}

function placeBlock() {
  if (inventory.dirt <= 0) return;

  const target = targetTile();

  if (getTile(target.x, target.y) !== TILE_TYPES.AIR) return;

  setTile(target.x, target.y, TILE_TYPES.DIRT);
  inventory.dirt--;

  updateInventory();
}

/* =========================================
   COMBAT
========================================= */

let enemies = [];

function spawnEnemy() {
  const x = Math.floor(Math.random() * (WORLD_W - 20)) + 10;
  const y = findSurface(x) * TILE - 25;

  enemies.push({
    x: x * TILE,
    y,
    w: 26,
    h: 25,
    health: 30,
    speed: 1,
    damage: 8
  });
}

function updateEnemies(dt) {
  enemies.forEach(enemy => {
    const distance = player.x - enemy.x;

    if (Math.abs(distance) < 400) {
      enemy.x += Math.sign(distance) * enemy.speed * dt;
    }

    if (
      Math.abs(player.x - enemy.x) < 25 &&
      Math.abs(player.y - enemy.y) < 30
    ) {
      damagePlayer(enemy.damage * dt * 0.025);
    }
  });

  enemies = enemies.filter(enemy => enemy.health > 0);
}

function attack() {
  const weapon = items[selectedSlot];

  if (weapon.type === "weapon") {
    enemies.forEach(enemy => {
      if (
        Math.abs(enemy.x - player.x) < 75 &&
        Math.abs(enemy.y - player.y) < 50
      ) {
        enemy.health -= player.damage;
      }
    });
  }
}

function damagePlayer(amount) {
  if (player.invincible > 0) return;

  player.health -= amount;
  player.invincible = 30;

  if (player.health <= 0) {
    player.health = 0;
    defeatPlayer();
  }

  updateHealth();
}

function defeatPlayer() {
  running = false;

  const screen = $("death-screen");
  if (screen) screen.classList.add("show");
}

/* =========================================
   BOSSES
========================================= */

let boss = {
  active: false,
  dead: false,
  x: 0,
  y: 0,
  health: 300,
  maxHealth: 300,
  kind: "Slime King"
};

function summonBoss() {
  if (boss.active || boss.dead) return;

  boss.active = true;
  boss.health = boss.maxHealth;
  boss.x = player.x + 350;
  boss.y = player.y - 50;

  const el = $("boss-bar");
  if (el) el.classList.add("show");
}

function updateBoss(dt) {
  if (!boss.active) return;

  boss.x += Math.sign(player.x - boss.x) * 1.2 * dt;

  if (Math.abs(player.x - boss.x) < 60) {
    damagePlayer(0.3 * dt);
  }

  if (boss.health <= 0) {
    defeatBoss();
  }

  const bar = $("boss-health");
  if (bar) {
    bar.style.width = `${Math.max(0, boss.health / boss.maxHealth * 100)}%`;
  }
}

function defeatBoss() {
  boss.active = false;
  boss.dead = true;

  inventory.crystal += 10;
  updateInventory();

  const el = $("boss-bar");
  if (el) el.classList.remove("show");
}

/* =========================================
   MENUS AND INVENTORY
========================================= */

function updateHealth() {
  const bar = $("health-fill");

  if (bar) {
    bar.style.width = `${player.health / player.maxHealth * 100}%`;
  }

  const text = $("health-text");
  if (text) {
    text.textContent = `${Math.ceil(player.health)} / ${player.maxHealth}`;
  }
}

function updateInventory() {
  Object.keys(inventory).forEach(key => {
    const el = $(key);
    if (el) el.textContent = inventory[key];
  });
}

function toggleInventory() {
  const panel = $("inventory-panel");
  if (panel) panel.classList.toggle("show");
}

function togglePause() {
  running = !running;

  const panel = $("pause-screen");
  if (panel) panel.classList.toggle("show", !running);
}

function usePotion() {
  if (inventory.potion <= 0) return;

  if (player.health >= player.maxHealth) return;

  inventory.potion--;
  player.health = Math.min(player.maxHealth, player.health + 35);

  updateHealth();
  updateInventory();
}

function useSelectedItem() {
  const item = items[selectedSlot];

  if (!item) return;

  if (item.type === "weapon") {
    attack();
  } else if (item.type === "tool") {
    mine();
  } else if (item.type === "shield") {
    player.defense = item.defense;
  } else if (item.type === "consumable") {
    usePotion();
  }
}

/* =========================================
   RENDERING
========================================= */

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.clientHeight);

  gradient.addColorStop(0, "#152747");
  gradient.addColorStop(1, "#354d69");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);

  // Stars
  ctx.fillStyle = "rgba(255,255,255,0.7)";

  for (let i = 0; i < 70; i++) {
    const x = (i * 137) % canvas.clientWidth;
    const y = (i * 83) % (canvas.clientHeight * 0.6);

    ctx.fillRect(x, y, 2, 2);
  }
}

function drawWorld() {
  const startX = Math.floor(camera.x / TILE);
  const endX = Math.ceil((camera.x + canvas.clientWidth) / TILE);

  const startY = Math.floor(camera.y / TILE);
  const endY = Math.ceil((camera.y + canvas.clientHeight) / TILE);

  for (let x = startX; x <= endX; x++) {
    for (let y = startY; y <= endY; y++) {
      const type = getTile(x, y);

      if (type === TILE_TYPES.AIR) continue;

      const screenX = x * TILE - camera.x;
      const screenY = y * TILE - camera.y;

      ctx.fillStyle = tileColor(type);
      ctx.fillRect(screenX, screenY, TILE, TILE);

      ctx.strokeStyle = "rgba(0,0,0,0.12)";
      ctx.strokeRect(screenX, screenY, TILE, TILE);

      if (type === TILE_TYPES.GRASS) {
        ctx.fillStyle = "#79d45c";
        ctx.fillRect(screenX, screenY, TILE, 5);
      }

      if (type === TILE_TYPES.CRYSTAL) {
        ctx.fillStyle = "#d5c7ff";
        ctx.fillRect(screenX + 12, screenY + 8, 8, 15);
      }
    }
  }
}

function drawPlayer() {
  const x = player.x - camera.x;
  const y = player.y - camera.y;

  ctx.save();

  if (player.invincible > 0 && Math.floor(gameTime / 5) % 2 === 0) {
    ctx.globalAlpha = 0.4;
  }

  ctx.fillStyle = "#e9b37c";
  ctx.fillRect(x + 5, y, 13, 12);

  ctx.fillStyle = "#3d78bd";
  ctx.fillRect(x + 2, y + 12, 18, 18);

  ctx.fillStyle = "#273b5c";
  ctx.fillRect(x + 2, y + 25, 7, 5);
  ctx.fillRect(x + 13, y + 25, 7, 5);

  ctx.restore();
}

function drawEnemies() {
  enemies.forEach(enemy => {
    ctx.fillStyle = "#64d65e";
    ctx.fillRect(
      enemy.x - camera.x,
      enemy.y - camera.y,
      enemy.w,
      enemy.h
    );

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(enemy.x - camera.x + 5, enemy.y - camera.y + 7, 5, 5);
    ctx.fillRect(enemy.x - camera.x + 16, enemy.y - camera.y + 7, 5, 5);
  });
}

function drawBoss() {
  if (!boss.active) return;

  ctx.fillStyle = "#8a52d6";

  ctx.beginPath();
  ctx.ellipse(
    boss.x - camera.x,
    boss.y - camera.y,
    40,
    35,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(boss.x - camera.x - 15, boss.y - camera.y - 5, 8, 8);
  ctx.fillRect(boss.x - camera.x + 8, boss.y - camera.y - 5, 8, 8);
}

function render() {
  drawBackground();
  drawWorld();
  drawEnemies();
  drawBoss();
  drawPlayer();
}

/* =========================================
   GAME LOOP
========================================= */

function tick(t) {
  const dt = Math.min((t - lastTime) / 16.67 || 1, 2);
  lastTime = t;

  if (running) {
    gameTime += dt;

    updatePlayer(dt);
    updateEnemies(dt);
    updateBoss(dt);

    if (Math.random() < 0.001) {
      spawnEnemy();
    }
  }

  render();

  requestAnimationFrame(tick);
}

/* =========================================
   STARTUP
========================================= */

updateHealth();
updateInventory();
updateHotbar();

const startButton = $("start-button");

if (startButton) {
  startButton.addEventListener("click", () => {
    const screen = $("title-screen");
    if (screen) screen.classList.remove("show");

    running = true;
  });
}

const bossButton = $("boss-button");

if (bossButton) {
  bossButton.addEventListener("click", summonBoss);
}

const pauseButton = $("pause-button");

if (pauseButton) {
  pauseButton.addEventListener("click", togglePause);
}

const resumeButton = $("resume-button");

if (resumeButton) {
  resumeButton.addEventListener("click", togglePause);
}

const potionButton = $("potion-button");

if (potionButton) {
  potionButton.addEventListener("click", usePotion);
}

requestAnimationFrame(tick);

})();