(() => {
"use strict";

/* ==========================================
   EMBERBOUND — IMPROVED GAME ENGINE
========================================== */

document.addEventListener("DOMContentLoaded", () => {

const $ = id => document.getElementById(id);

const canvas = $("game");
if (!canvas) {
    console.error("EMBERBOUND: Canvas with id 'game' was not found.");
    return;
}

const ctx = canvas.getContext("2d");

const TILE = 32;
const WORLD_W = 180;
const WORLD_H = 90;

let running = true;
let paused = false;
let gameStarted = false;
let lastTime = 0;
let gameTime = 0;

let camera = { x: 0, y: 0 };
let keys = {};
let mouse = { x: 0, y: 0, down: false };

let selectedSlot = 0;
let actionCooldown = 0;

const inventory = {
    wood: 0,
    dirt: 0,
    stone: 0,
    ore: 0,
    crystal: 0,
    gel: 0,
    potion: 5
};

/* ==========================================
   STARTING EQUIPMENT
========================================== */

const hotbar = [
    { name: "Sword", icon: "⚔️", type: "weapon", damage: 20 },
    { name: "Shield", icon: "🛡️", type: "shield", defense: 8 },
    { name: "Pickaxe", icon: "⛏️", type: "pickaxe", power: 1 },
    { name: "Axe", icon: "🪓", type: "axe", power: 1 },
    { name: "Potion", icon: "🧪", type: "potion" },
    { name: "Torch", icon: "🔥", type: "torch" },
    { name: "Dirt", icon: "🟫", type: "block" },
    { name: "Empty", icon: "➕", type: "empty" }
];

const player = {
    x: 160,
    y: 200,
    w: 22,
    h: 30,
    vx: 0,
    vy: 0,
    speed: 3.4,
    jump: -10,
    grounded: false,
    health: 100,
    maxHealth: 100,
    defense: 0,
    facing: 1,
    invincible: 0,
    attackCooldown: 0
};

const TILE_TYPES = {
    AIR: 0,
    GRASS: 1,
    DIRT: 2,
    STONE: 3,
    WOOD: 4,
    ORE: 5,
    CRYSTAL: 6
};

let world = [];
let enemies = [];

let boss = {
    active: false,
    defeated: false,
    x: 0,
    y: 0,
    health: 400,
    maxHealth: 400
};

/* ==========================================
   CANVAS SIZE
========================================== */

function resize() {
    const rect = canvas.getBoundingClientRect();

    canvas.width = Math.max(1, rect.width * devicePixelRatio);
    canvas.height = Math.max(1, rect.height * devicePixelRatio);

    ctx.setTransform(
        devicePixelRatio, 0,
        0, devicePixelRatio,
        0, 0
    );
}

window.addEventListener("resize", resize);
resize();

/* ==========================================
   WORLD GENERATION
========================================== */

function generateWorld() {
    world = [];

    for (let x = 0; x < WORLD_W; x++) {
        world[x] = [];

        const surface =
            25 + Math.floor(Math.sin(x * 0.08) * 3);

        for (let y = 0; y < WORLD_H; y++) {
            if (y < surface) {
                world[x][y] = TILE_TYPES.AIR;
            } else if (y === surface) {
                world[x][y] = TILE_TYPES.GRASS;
            } else if (y < surface + 8) {
                world[x][y] = TILE_TYPES.DIRT;
            } else {
                const random = Math.random();

                if (random < 0.025) {
                    world[x][y] = TILE_TYPES.ORE;
                } else if (random < 0.035) {
                    world[x][y] = TILE_TYPES.CRYSTAL;
                } else {
                    world[x][y] = TILE_TYPES.STONE;
                }
            }
        }
    }

    // Clear starting area
    for (let x = 2; x < 14; x++) {
        for (let y = 15; y < 30; y++) {
            world[x][y] = TILE_TYPES.AIR;
        }
    }

    // Generate trees
    for (let x = 10; x < WORLD_W - 10; x += 12) {
        const ground = findSurface(x);

        for (let y = ground - 5; y < ground; y++) {
            if (y >= 0) {
                world[x][y] = TILE_TYPES.WOOD;
            }
        }
    }
}

function findSurface(x) {
    for (let y = 0; y < WORLD_H; y++) {
        if (world[x] && world[x][y] !== TILE_TYPES.AIR) {
            return y;
        }
    }
    return 25;
}

function getTile(x, y) {
    if (
        x < 0 || x >= WORLD_W ||
        y < 0 || y >= WORLD_H
    ) {
        return TILE_TYPES.STONE;
    }

    return world[x][y];
}

function setTile(x, y, type) {
    if (
        x >= 0 && x < WORLD_W &&
        y >= 0 && y < WORLD_H
    ) {
        world[x][y] = type;
    }
}

function isSolid(type) {
    return type !== TILE_TYPES.AIR;
}

function tileColor(type) {
    const colors = {
        [TILE_TYPES.GRASS]: "#53a844",
        [TILE_TYPES.DIRT]: "#8b5938",
        [TILE_TYPES.STONE]: "#777b83",
        [TILE_TYPES.WOOD]: "#98602e",
        [TILE_TYPES.ORE]: "#d18a42",
        [TILE_TYPES.CRYSTAL]: "#9275ee"
    };

    return colors[type] || "transparent";
}

/* ==========================================
   PLAYER MOVEMENT
========================================== */

function movePlayer(dx, dy) {
    player.x += dx;

    let left = Math.floor(player.x / TILE);
    let right = Math.floor((player.x + player.w) / TILE);
    let top = Math.floor(player.y / TILE);
    let bottom = Math.floor((player.y + player.h) / TILE);

    for (let x = left; x <= right; x++) {
        for (let y = top; y <= bottom; y++) {
            if (!isSolid(getTile(x, y))) continue;

            if (dx > 0) player.x = x * TILE - player.w;
            if (dx < 0) player.x = (x + 1) * TILE;
        }
    }

    player.y += dy;
    player.grounded = false;

    left = Math.floor(player.x / TILE);
    right = Math.floor((player.x + player.w) / TILE);
    top = Math.floor(player.y / TILE);
    bottom = Math.floor((player.y + player.h) / TILE);

    for (let x = left; x <= right; x++) {
        for (let y = top; y <= bottom; y++) {
            if (!isSolid(getTile(x, y))) continue;

            if (dy > 0) {
                player.y = y * TILE - player.h;
                player.vy = 0;
                player.grounded = true;
            }

            if (dy < 0) {
                player.y = (y + 1) * TILE;
                player.vy = 0;
            }
        }
    }

    player.x = Math.max(
        0,
        Math.min(player.x, WORLD_W * TILE - player.w)
    );
}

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

    if (player.attackCooldown > 0) {
        player.attackCooldown -= dt;
    }

    camera.x = player.x - canvas.clientWidth / 2;
    camera.y = player.y - canvas.clientHeight / 2;

    camera.x = Math.max(
        0,
        Math.min(camera.x, WORLD_W * TILE - canvas.clientWidth)
    );

    camera.y = Math.max(
        0,
        Math.min(camera.y, WORLD_H * TILE - canvas.clientHeight)
    );
}

/* ==========================================
   MINING
========================================== */

function getTargetTile() {
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2;

    return {
        x: Math.floor((px + player.facing * TILE * 1.5) / TILE),
        y: Math.floor(py / TILE)
    };
}

function mineBlock() {
    const tool = hotbar[selectedSlot];

    if (tool.type !== "pickaxe" && tool.type !== "axe") {
        notify("Equip your pickaxe or axe first!");
        return;
    }

    const target = getTargetTile();
    const type = getTile(target.x, target.y);

    if (type === TILE_TYPES.AIR) return;

    if (type === TILE_TYPES.WOOD && tool.type !== "axe") {
        notify("Use your axe to chop wood!");
        return;
    }

    if (type !== TILE_TYPES.WOOD && tool.type !== "pickaxe") {
        notify("Use your pickaxe to mine this!");
        return;
    }

    if (type === TILE_TYPES.GRASS || type === TILE_TYPES.DIRT) {
        inventory.dirt++;
    }

    if (type === TILE_TYPES.STONE) inventory.stone++;
    if (type === TILE_TYPES.WOOD) inventory.wood++;
    if (type === TILE_TYPES.ORE) inventory.ore++;
    if (type === TILE_TYPES.CRYSTAL) inventory.crystal++;

    setTile(target.x, target.y, TILE_TYPES.AIR);

    updateInventory();
    notify("Block mined!");
}

function placeBlock() {
    const target = getTargetTile();

    if (inventory.dirt <= 0) {
        notify("You don't have any dirt!");
        return;
    }

    if (getTile(target.x, target.y) !== TILE_TYPES.AIR) {
        notify("There is already a block there!");
        return;
    }

    setTile(target.x, target.y, TILE_TYPES.DIRT);
    inventory.dirt--;

    updateInventory();
}

/* ==========================================
   COMBAT
========================================== */

function spawnEnemy() {
    const x = Math.floor(Math.random() * (WORLD_W - 20)) + 10;

    enemies.push({
        x: x * TILE,
        y: findSurface(x) * TILE - 25,
        w: 26,
        h: 25,
        health: 40,
        speed: 1.1,
        damage: 10
    });
}

function updateEnemies(dt) {
    for (const enemy of enemies) {
        const distance = player.x - enemy.x;

        if (Math.abs(distance) < 450) {
            enemy.x += Math.sign(distance) * enemy.speed * dt;
        }

        if (
            Math.abs(player.x - enemy.x) < 25 &&
            Math.abs(player.y - enemy.y) < 35
        ) {
            damagePlayer(enemy.damage * 0.025 * dt);
        }
    }

    enemies = enemies.filter(enemy => enemy.health > 0);
}

function attack() {
    if (player.attackCooldown > 0) return;

    const weapon = hotbar[selectedSlot];

    if (weapon.type !== "weapon") {
        notify("Equip your sword to attack!");
        return;
    }

    player.attackCooldown = 18;

    let hit = false;

    for (const enemy of enemies) {
        const distance = enemy.x - player.x;

        if (
            Math.abs(distance) < 85 &&
            Math.abs(enemy.y - player.y) < 55 &&
            Math.sign(distance || player.facing) === player.facing
        ) {
            enemy.health -= weapon.damage;
            hit = true;
        }
    }

    if (boss.active && Math.abs(boss.x - player.x) < 95) {
        boss.health -= weapon.damage;
        hit = true;
    }

    if (hit) notify("Hit!");
}

function damagePlayer(amount) {
    if (player.invincible > 0) return;

    const actualDamage = Math.max(1, amount - player.defense);

    player.health -= actualDamage;
    player.invincible = 30;

    if (player.health <= 0) {
        player.health = 0;
        player.health = player.maxHealth;
        player.x = 160;
        player.y = 200;
        player.vy = 0;
        notify("You were defeated! You respawned.");
    }

    updateHealth();
}

/* ==========================================
   BOSS
========================================== */

function summonBoss() {
    if (boss.active) {
        notify("The boss is already here!");
        return;
    }

    if (boss.defeated) {
        notify("You already defeated the boss!");
        return;
    }

    boss.active = true;
    boss.health = boss.maxHealth;
    boss.x = player.x + 350;
    boss.y = player.y;

    const bar = $("boss-bar");
    if (bar) bar.classList.add("show");

    notify("THE SLIME KING HAS ARRIVED!");
}

function updateBoss(dt) {
    if (!boss.active) return;

    boss.x += Math.sign(player.x - boss.x) * 1.1 * dt;

    if (
        Math.abs(player.x - boss.x) < 65 &&
        Math.abs(player.y - boss.y) < 60
    ) {
        damagePlayer(0.3 * dt);
    }

    const healthBar = $("boss-health");

    if (healthBar) {
        healthBar.style.width =
            `${Math.max(0, boss.health / boss.maxHealth * 100)}%`;
    }

    if (boss.health <= 0) {
        boss.active = false;
        boss.defeated = true;

        inventory.crystal += 10;
        inventory.ore += 15;

        updateInventory();

        const bar = $("boss-bar");
        if (bar) bar.classList.remove("show");

        notify("BOSS DEFEATED! You earned 10 crystals and 15 ore!");
    }
}

/* ==========================================
   HOTBAR AND EQUIPMENT
========================================== */

function selectSlot(index) {
    if (index < 0 || index >= hotbar.length) return;

    selectedSlot = index;

    updateHotbar();

    const item = hotbar[selectedSlot];
    notify("Equipped: " + item.name);
}

function updateHotbar() {
    const slots = document.querySelectorAll(
        ".slot, .hotbar-slot, [data-slot]"
    );

    slots.forEach((element, index) => {
        element.classList.toggle("selected", index === selectedSlot);
    });
}

function useSelectedItem() {
    const item = hotbar[selectedSlot];

    switch (item.type) {
        case "weapon":
            attack();
            break;

        case "shield":
            player.defense = item.defense;
            notify("Shield equipped! Defense increased.");
            break;

        case "pickaxe":
        case "axe":
            mineBlock();
            break;

        case "potion":
            usePotion();
            break;

        case "torch":
            notify("Torch equipped!");
            break;

        case "block":
            placeBlock();
            break;

        default:
            notify("Nothing equipped!");
    }
}

/* ==========================================
   POTIONS
========================================== */

function usePotion() {
    if (inventory.potion <= 0) {
        notify("You are out of potions!");
        return;
    }

    if (player.health >= player.maxHealth) {
        notify("Your health is already full!");
        return;
    }

    inventory.potion--;

    player.health = Math.min(
        player.maxHealth,
        player.health + 40
    );

    updateHealth();
    updateInventory();

    notify("Potion used! Health restored.");
}

/* ==========================================
   INVENTORY AND CRAFTING
========================================== */

function updateInventory() {
    for (const key of Object.keys(inventory)) {
        const element = $(key);

        if (element) {
            element.textContent = inventory[key];
        }
    }

    const woodDisplay = $("wood-count");
    if (woodDisplay) woodDisplay.textContent = inventory.wood;

    const stoneDisplay = $("stone-count");
    if (stoneDisplay) stoneDisplay.textContent = inventory.stone;

    const dirtDisplay = $("dirt-count");
    if (dirtDisplay) dirtDisplay.textContent = inventory.dirt;
}

function toggleInventory() {
    const panel =
        $("inventory-panel") ||
        $("inventory");

    if (panel) {
        panel.classList.toggle("show");
        panel.classList.toggle("open");
    } else {
        notify("Inventory panel was not found in your HTML.");
    }
}

function craftItem(item) {
    if (item === "potion") {
        if (inventory.gel < 3 || inventory.crystal < 1) {
            notify("Need 3 gel and 1 crystal!");
            return;
        }

        inventory.gel -= 3;
        inventory.crystal -= 1;
        inventory.potion++;

        notify("Potion crafted!");
    }

    if (item === "torch") {
        if (inventory.wood < 1 || inventory.gel < 1) {
            notify("Need 1 wood and 1 gel!");
            return;
        }

        inventory.wood--;
        inventory.gel--;

        notify("Torch crafted!");
    }

    updateInventory();
}

/* ==========================================
   HEALTH UI
========================================== */

function updateHealth() {
    const percent = Math.max(
        0,
        player.health / player.maxHealth * 100
    );

    const bar =
        $("health-fill") ||
        $("health-bar");

    if (bar) {
        bar.style.width = percent + "%";
    }

    const text = $("health-text");

    if (text) {
        text.textContent =
            `${Math.ceil(player.health)} / ${player.maxHealth}`;
    }
}

/* ==========================================
   MENUS AND NOTIFICATIONS
========================================== */

function showPanel(id) {
    const panel = $(id);
    if (panel) panel.classList.add("show");
}

function hidePanel(id) {
    const panel = $(id);
    if (panel) {
        panel.classList.remove("show");
        panel.classList.remove("open");
    }
}

function togglePause() {
    paused = !paused;
    running = !paused;

    const panel = $("pause-screen");

    if (panel) {
        panel.classList.toggle("show", paused);
    }
}

function notify(message) {
    let box = $("game-notification");

    if (!box) {
        box = document.createElement("div");
        box.id = "game-notification";

        Object.assign(box.style, {
            position: "absolute",
            top: "15%",
            left: "50%",
            transform: "translateX(-50%)",
            background: "#17243a",
            color: "white",
            padding: "12px 20px",
            borderRadius: "10px",
            border: "1px solid #7186a8",
            zIndex: "9999",
            pointerEvents: "none",
            fontFamily: "sans-serif",
            opacity: "0",
            transition: "opacity .2s"
        });

        const parent = canvas.parentElement;
        parent.style.position = "relative";
        parent.appendChild(box);
    }

    box.textContent = message;
    box.style.opacity = "1";

    clearTimeout(box.timer);

    box.timer = setTimeout(() => {
        box.style.opacity = "0";
    }, 1800);
}

/* ==========================================
   SAVE AND LOAD
========================================== */

function saveGame() {
    const save = {
        player: {
            x: player.x,
            y: player.y,
            health: player.health
        },
        inventory,
        world,
        boss
    };

    try {
        localStorage.setItem(
            "emberbound-save",
            JSON.stringify(save)
        );

        notify("Game saved!");
    } catch (error) {
        notify("Could not save the game.");
        console.error(error);
    }
}

function loadGame() {
    try {
        const raw = localStorage.getItem("emberbound-save");

        if (!raw) {
            notify("No saved game found.");
            return;
        }

        const save = JSON.parse(raw);

        if (save.player) {
            player.x = save.player.x ?? player.x;
            player.y = save.player.y ?? player.y;
            player.health = save.player.health ?? player.health;
        }

        if (save.inventory) {
            Object.assign(inventory, save.inventory);
        }

        if (save.world) world = save.world;
        if (save.boss) Object.assign(boss, save.boss);

        updateHealth();
        updateInventory();

        notify("Saved game loaded!");
    } catch (error) {
        notify("Your save could not be loaded.");
        console.error(error);
    }
}

/* ==========================================
   BUTTON CONNECTIONS
========================================== */

// This connects buttons using IDs, data-action attributes,
// and common button names.

function connectButton(ids, callback) {
    for (const id of ids) {
        const element = $(id);

        if (element) {
            element.addEventListener("click", event => {
                event.preventDefault();
                callback();
            });
        }
    }
}

connectButton(
    ["start-button", "play-button", "start-game"],
    () => {
        gameStarted = true;
        paused = false;
        running = true;

        hidePanel("title-screen");
        hidePanel("start-screen");

        notify("Welcome to EMBERBOUND!");
    }
);

connectButton(
    ["pause-button", "pause-btn"],
    togglePause
);

connectButton(
    ["resume-button", "resume-btn"],
    togglePause
);

connectButton(
    ["inventory-button", "inventory-btn"],
    toggleInventory
);

connectButton(
    ["save-button", "save-btn"],
    saveGame
);

connectButton(
    ["load-button", "load-btn"],
    loadGame
);

connectButton(
    ["boss-button", "summon-boss"],
    summonBoss
);

connectButton(
    ["potion-button", "use-potion"],
    usePotion
);

connectButton(
    ["close-inventory", "inventory-close"],
    () => {
        hidePanel("inventory-panel");
        hidePanel("inventory");
    }
);

// Buttons with data-action="..."
document.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    const action = button.dataset.action;

    const actions = {
        start: () => {
            gameStarted = true;
            running = true;
            paused = false;
            hidePanel("title-screen");
            hidePanel("start-screen");
        },
        pause: togglePause,
        resume: togglePause,
        inventory: toggleInventory,
        save: saveGame,
        load: loadGame,
        boss: summonBoss,
        potion: usePotion,
        attack: attack,
        mine: mineBlock,
        place: placeBlock,
        craftPotion: () => craftItem("potion"),
        craftTorch: () => craftItem("torch"),
        close: () => {
            document.querySelectorAll(".show, .open").forEach(panel => {
                panel.classList.remove("show", "open");
            });
        }
    };

    if (actions[action]) {
        event.preventDefault();
        actions[action]();
    }
});

// Buttons matched by their visible text
document.querySelectorAll("button").forEach(button => {
    if (button.dataset.action) return;

    const label = button.textContent.trim().toLowerCase();

    if (label === "play" || label === "start game") {
        button.addEventListener("click", () => {
            gameStarted = true;
            running = true;
            paused = false;
            hidePanel("title-screen");
            hidePanel("start-screen");
        });
    }

    if (label === "save") {
        button.addEventListener("click", saveGame);
    }

    if (label === "load") {
        button.addEventListener("click", loadGame);
    }

    if (label === "resume") {
        button.addEventListener("click", togglePause);
    }

    if (label === "inventory") {
        button.addEventListener("click", toggleInventory);
    }

    if (label === "summon boss") {
        button.addEventListener("click", summonBoss);
    }
});

/* ==========================================
   HOTBAR CLICKING
========================================== */

document.querySelectorAll(
    ".slot, .hotbar-slot, [data-slot]"
).forEach((slot, index) => {
    slot.addEventListener("click", event => {
        event.preventDefault();

        const number = Number(slot.dataset.slot);

        selectSlot(
            Number.isInteger(number) && slot.dataset.slot !== ""
                ? number
                : index
        );
    });
});

/* ==========================================
   KEYBOARD CONTROLS
========================================== */

window.addEventListener("keydown", event => {
    const key = event.key.toLowerCase();

    keys[key] = true;

    if (
        ["arrowup", "arrowdown", "arrowleft", "arrowright", " "]
        .includes(key)
    ) {
        event.preventDefault();
    }

    if (key >= "1" && key <= "8") {
        selectSlot(Number(key) - 1);
    }

    if (key === "escape") {
        togglePause();
    }

    if (key === "e") {
        toggleInventory();
    }

    if (key === "q") {
        usePotion();
    }

    if (key === "f") {
        useSelectedItem();
    }

    if (key === "k") {
        saveGame();
    }
});

window.addEventListener("keyup", event => {
    keys[event.key.toLowerCase()] = false;
});

/* ==========================================
   MOUSE CONTROLS
========================================== */

canvas.addEventListener("mousemove", event => {
    const rect = canvas.getBoundingClientRect();

    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
});

canvas.addEventListener("mousedown", event => {
    if (!running) return;

    mouse.down = true;

    if (event.button === 0) {
        useSelectedItem();
    }

    if (event.button === 2) {
        placeBlock();
    }
});

canvas.addEventListener("contextmenu", event => {
    event.preventDefault();
});

window.addEventListener("mouseup", () => {
    mouse.down = false;
});

/* ==========================================
   MOBILE CONTROLS
========================================== */

function connectMobileButton(id, key) {
    const button = $(id);
    if (!button) return;

    button.addEventListener("pointerdown", event => {
        event.preventDefault();
        keys[key] = true;
        button.setPointerCapture(event.pointerId);
    });

    const release = event => {
        event.preventDefault();
        keys[key] = false;
    };

    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", () => {
        keys[key] = false;
    });
}

connectMobileButton("left-button", "a");
connectMobileButton("right-button", "d");
connectMobileButton("jump-button", " ");
connectMobileButton("mobile-left", "a");
connectMobileButton("mobile-right", "d");
connectMobileButton("mobile-jump", " ");

connectButton(["mobile-attack", "attack-button"], attack);
connectButton(["mobile-mine", "mine-button"], mineBlock);

/* ==========================================
   DRAWING
========================================== */

function drawBackground() {
    const gradient = ctx.createLinearGradient(
        0, 0, 0, canvas.clientHeight
    );

    gradient.addColorStop(0, "#152747");
    gradient.addColorStop(1, "#354d69");

    ctx.fillStyle = gradient;
    ctx.fillRect(
        0, 0,
        canvas.clientWidth,
        canvas.clientHeight
    );

    ctx.fillStyle = "rgba(255,255,255,.7)";

    for (let i = 0; i < 70; i++) {
        const x = (i * 137) % canvas.clientWidth;
        const y = (i * 83) % (canvas.clientHeight * 0.6);

        ctx.fillRect(x, y, 2, 2);
    }
}

function drawWorld() {
    const startX = Math.floor(camera.x / TILE);
    const endX = Math.ceil(
        (camera.x + canvas.clientWidth) / TILE
    );

    const startY = Math.floor(camera.y / TILE);
    const endY = Math.ceil(
        (camera.y + canvas.clientHeight) / TILE
    );

    for (let x = startX; x <= endX; x++) {
        for (let y = startY; y <= endY; y++) {
            const type = getTile(x, y);

            if (type === TILE_TYPES.AIR) continue;

            const sx = x * TILE - camera.x;
            const sy = y * TILE - camera.y;

            ctx.fillStyle = tileColor(type);
            ctx.fillRect(sx, sy, TILE, TILE);

            ctx.strokeStyle = "rgba(0,0,0,.12)";
            ctx.strokeRect(sx, sy, TILE, TILE);

            if (type === TILE_TYPES.GRASS) {
                ctx.fillStyle = "#79d45c";
                ctx.fillRect(sx, sy, TILE, 5);
            }

            if (type === TILE_TYPES.CRYSTAL) {
                ctx.fillStyle = "#d5c7ff";
                ctx.fillRect(sx + 12, sy + 8, 8, 15);
            }
        }
    }
}

function drawPlayer() {
    const x = player.x - camera.x;
    const y = player.y - camera.y;

    ctx.save();

    if (
        player.invincible > 0 &&
        Math.floor(gameTime / 5) % 2 === 0
    ) {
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
    for (const enemy of enemies) {
        const x = enemy.x - camera.x;
        const y = enemy.y - camera.y;

        ctx.fillStyle = "#64d65e";
        ctx.fillRect(x, y, enemy.w, enemy.h);

        ctx.fillStyle = "white";
        ctx.fillRect(x + 5, y + 7, 5, 5);
        ctx.fillRect(x + 16, y + 7, 5, 5);
    }
}

function drawBoss() {
    if (!boss.active) return;

    const x = boss.x - camera.x;
    const y = boss.y - camera.y;

    ctx.fillStyle = "#8a52d6";

    ctx.beginPath();
    ctx.ellipse(x, y, 40, 35, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "white";
    ctx.fillRect(x - 15, y - 5, 8, 8);
    ctx.fillRect(x + 8, y - 5, 8, 8);
}

function render() {
    drawBackground();
    drawWorld();
    drawEnemies();
    drawBoss();
    drawPlayer();
}

/* ==========================================
   MAIN GAME LOOP
========================================== */

function tick(timestamp) {
    const dt = Math.min(
        (timestamp - lastTime) / 16.67 || 1,
        2
    );

    lastTime = timestamp;

    if (running && gameStarted) {
        gameTime += dt;

        updatePlayer(dt);
        updateEnemies(dt);
        updateBoss(dt);

        if (Math.random() < 0.001 * dt) {
            spawnEnemy();
        }
    }

    render();

    requestAnimationFrame(tick);
}

/* ==========================================
   INITIALIZE GAME
========================================== */

generateWorld();

updateHealth();
updateInventory();
updateHotbar();

player.x = 160;
player.y = findSurface(5) * TILE - player.h - 5;

// Spawn with all starting equipment
notify("Welcome to EMBERBOUND! Your tools are ready.");

requestAnimationFrame(tick);

console.log("EMBERBOUND loaded successfully!");
console.log("Starting equipment:", hotbar);

});
})();