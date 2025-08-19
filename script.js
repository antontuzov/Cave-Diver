// Game constants
const TILE_SIZE = 16;
const WORLD_WIDTH = 60;
const WORLD_HEIGHT = 300;
const VIEWPORT_WIDTH = 50;
const VIEWPORT_HEIGHT = 37;
const PLAYER_SPEED = 4;
const JUMP_FORCE = -12;
const OXYGEN_DEPLETION_RATE = 0.05;
const ENEMY_SPEED = 1.5;
const GRAVITY = 0.5;

// Game state
let canvas, ctx;
let player = {
    x: VIEWPORT_WIDTH * TILE_SIZE / 2,
    y: 50,
    width: TILE_SIZE,
    height: TILE_SIZE * 1.5,
    velocityY: 0,
    velocityX: 0,
    onGround: false,
    facingRight: true
};
let world = [];
let camera = { x: 0, y: 0 };
let oxygen = 100;
let depth = 0;
let minerals = 0;
let health = 100;
let gameOver = false;
let levelComplete = false;
let currentLevel = 1;
let maxLevel = 5;
let keys = {};
let enemies = [];
let mineralBlocks = [];
let oxygenTanks = [];
let exitPortal = null;
let lastTimestamp = 0;
let waterOffset = 0;
let bubbles = [];
let particles = [];

// DOM elements
let oxygenElement, depthElement, mineralsElement, levelElement, healthElement;
let gameOverElement, levelCompleteElement, gameOverMessage, levelCompleteMessage;

// Initialize game
window.onload = function () {
    canvas = document.getElementById('gameCanvas');
    ctx = canvas.getContext('2d');
    oxygenElement = document.getElementById('oxygen-value');
    depthElement = document.getElementById('depth-value');
    mineralsElement = document.getElementById('minerals-value');
    levelElement = document.getElementById('level-value');
    healthElement = document.getElementById('health-value');
    gameOverElement = document.getElementById('game-over');
    levelCompleteElement = document.getElementById('level-complete');
    gameOverMessage = document.getElementById('game-over-message');
    levelCompleteMessage = document.getElementById('level-complete-message');

    document.getElementById('restart-btn').addEventListener('click', restartGame);
    document.getElementById('next-level-btn').addEventListener('click', nextLevel);

    generateLevel(currentLevel);

    window.addEventListener('keydown', (e) => {
        keys[e.key] = true;
        // Jump only when pressing space, not holding
        if (e.key === ' ' || e.key === 'Spacebar' || e.key === 'ArrowUp' || e.key === 'w') {
            if (player.onGround) {
                player.velocityY = JUMP_FORCE;
                player.onGround = false;
            }
            e.preventDefault(); // Prevent space from scrolling page
        }
    });
    window.addEventListener('keyup', (e) => keys[e.key] = false);

    requestAnimationFrame(gameLoop);
};

function gameLoop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const deltaTime = timestamp - lastTimestamp;
    lastTimestamp = timestamp;

    if (!gameOver && !levelComplete) {
        update(deltaTime);
    }
    render();

    requestAnimationFrame(gameLoop);
}

function update(deltaTime) {
    // Handle player input
    player.velocityX = 0;
    if (keys['ArrowLeft'] || keys['a']) {
        player.velocityX = -PLAYER_SPEED;
        player.facingRight = false;
    }
    if (keys['ArrowRight'] || keys['d']) {
        player.velocityX = PLAYER_SPEED;
        player.facingRight = true;
    }

    // Apply gravity
    player.velocityY += GRAVITY;

    // Update player position
    player.x += player.velocityX;
    player.y += player.velocityY;

    // Collision detection with blocks
    handleCollisions();

    // Update camera to follow player
    updateCamera();

    // Update depth and oxygen
    depth = Math.max(0, Math.floor((player.y - 50) / TILE_SIZE));
    depthElement.textContent = depth;

    oxygen -= OXYGEN_DEPLETION_RATE * (currentLevel * 0.2) * (deltaTime / 16);
    oxygen = Math.max(0, oxygen);
    oxygenElement.textContent = Math.floor(oxygen);

    // Oxygen warning
    if (oxygen < 20) {
        oxygenElement.classList.add('low');
    } else {
        oxygenElement.classList.remove('low');
    }

    // Check game over condition
    if (oxygen <= 0) {
        health -= 0.5 * (deltaTime / 16);
        health = Math.max(0, health);
        healthElement.textContent = Math.floor(health);

        if (health <= 0) {
            gameOver = true;
            gameOverMessage.textContent = "You couldn't survive the pressure!";
            gameOverElement.classList.remove('hidden');
        }
    } else {
        // Regenerate health when not suffocating
        health = Math.min(100, health + 0.1 * (deltaTime / 16));
        healthElement.textContent = Math.floor(health);
    }

    // Update enemies
    updateEnemies();

    // Update bubbles
    updateBubbles();

    // Update particles
    updateParticles();

    // Animate water effect
    waterOffset = (waterOffset + 0.05) % (2 * Math.PI);

    // Check level completion
    if (exitPortal && isColliding(player, exitPortal)) {
        levelComplete = true;
        levelCompleteMessage.textContent = `Level ${currentLevel} Complete!`;
        levelCompleteElement.classList.remove('hidden');
    }
}

function handleCollisions() {
    // Calculate player grid position
    const playerLeft = Math.floor(player.x / TILE_SIZE);
    const playerRight = Math.floor((player.x + player.width) / TILE_SIZE);
    const playerTop = Math.floor(player.y / TILE_SIZE);
    const playerBottom = Math.floor((player.y + player.height) / TILE_SIZE);

    player.onGround = false;

    // Horizontal collision
    if (player.velocityX > 0) { // Moving right
        if (playerRight < WORLD_WIDTH &&
            (world[playerTop][playerRight] === 1 || world[playerBottom][playerRight] === 1)) {
            player.x = playerRight * TILE_SIZE - player.width;
        }
    } else if (player.velocityX < 0) { // Moving left
        if (playerLeft >= 0 &&
            (world[playerTop][playerLeft] === 1 || world[playerBottom][playerLeft] === 1)) {
            player.x = (playerLeft + 1) * TILE_SIZE;
        }
    }

    // Vertical collision
    if (player.velocityY > 0) { // Falling
        if (playerBottom < WORLD_HEIGHT &&
            (world[playerBottom][playerLeft] === 1 || world[playerBottom][playerRight] === 1)) {
            player.y = playerBottom * TILE_SIZE - player.height;
            player.velocityY = 0;
            player.onGround = true;
        }
    } else if (player.velocityY < 0) { // Jumping
        if (playerTop >= 0 &&
            (world[playerTop][playerLeft] === 1 || world[playerTop][playerRight] === 1)) {
            player.y = (playerTop + 1) * TILE_SIZE;
            player.velocityY = 0;
        }
    }

    // Collect minerals
    for (let i = mineralBlocks.length - 1; i >= 0; i--) {
        const mineral = mineralBlocks[i];
        if (isColliding(player, mineral)) {
            minerals += 5;
            mineralsElement.textContent = minerals;
            createParticles(mineral.x + TILE_SIZE / 2, mineral.y + TILE_SIZE / 2, '#FFD700', 10);
            mineralBlocks.splice(i, 1);
        }
    }

    // Collect oxygen tanks
    for (let i = oxygenTanks.length - 1; i >= 0; i--) {
        const tank = oxygenTanks[i];
        if (isColliding(player, tank)) {
            oxygen = Math.min(100, oxygen + 30);
            oxygenElement.textContent = Math.floor(oxygen);
            createParticles(tank.x + TILE_SIZE / 2, tank.y + TILE_SIZE / 2, '#00a8ff', 15);
            oxygenTanks.splice(i, 1);
        }
    }

    // Enemy collision
    for (const enemy of enemies) {
        if (isColliding(player, enemy)) {
            // Take damage
            health -= 0.5;
            healthElement.textContent = Math.floor(health);

            // Knockback player
            player.velocityY = -8;
            if (player.x < enemy.x) {
                player.velocityX = -5;
            } else {
                player.velocityX = 5;
            }

            // Create hit particles
            createParticles(
                (player.x + player.width / 2 + enemy.x + enemy.width / 2) / 2,
                (player.y + player.height / 2 + enemy.y + enemy.height / 2) / 2,
                '#ff5252',
                8
            );
        }
    }
}

function isColliding(rect1, rect2) {
    return rect1.x < rect2.x + rect2.width &&
        rect1.x + rect1.width > rect2.x &&
        rect1.y < rect2.y + rect2.height &&
        rect1.y + rect1.height > rect2.y;
}

function updateCamera() {
    // Center camera on player with smooth follow
    const targetX = player.x - canvas.width / 2;
    const targetY = player.y - canvas.height / 2;

    camera.x += (targetX - camera.x) * 0.1;
    camera.y += (targetY - camera.y) * 0.1;

    // Keep camera within world bounds
    camera.x = Math.max(0, Math.min(camera.x, (WORLD_WIDTH - VIEWPORT_WIDTH) * TILE_SIZE));
    camera.y = Math.max(0, Math.min(camera.y, (WORLD_HEIGHT - VIEWPORT_HEIGHT) * TILE_SIZE));
}

function updateEnemies() {
    for (const enemy of enemies) {
        // Simple AI: move towards player if in range
        const dx = player.x - enemy.x;
        const dy = player.y - enemy.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance < 150) { // Only chase if close
            enemy.x += (dx / distance) * ENEMY_SPEED;
        }

        // Apply gravity to enemies
        enemy.velocityY += GRAVITY;
        enemy.y += enemy.velocityY;

        // Enemy collision with world
        const enemyLeft = Math.floor(enemy.x / TILE_SIZE);
        const enemyRight = Math.floor((enemy.x + enemy.width) / TILE_SIZE);
        const enemyBottom = Math.floor((enemy.y + enemy.height) / TILE_SIZE);

        if (enemyBottom < WORLD_HEIGHT &&
            (world[enemyBottom][enemyLeft] === 1 || world[enemyBottom][enemyRight] === 1)) {
            enemy.y = enemyBottom * TILE_SIZE - enemy.height;
            enemy.velocityY = 0;
        }

        // Create bubbles occasionally
        if (Math.random() < 0.02) {
            bubbles.push({
                x: enemy.x + enemy.width / 2,
                y: enemy.y + enemy.height,
                size: Math.random() * 3 + 1,
                speed: Math.random() * 2 + 1,
                life: 30 + Math.random() * 30
            });
        }
    }
}

function updateBubbles() {
    for (let i = bubbles.length - 1; i >= 0; i--) {
        const bubble = bubbles[i];
        bubble.y -= bubble.speed;
        bubble.life--;

        if (bubble.life <= 0) {
            bubbles.splice(i, 1);
        }
    }
}

function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life--;

        if (p.life <= 0) {
            particles.splice(i, 1);
        }
    }
}

function createParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
        particles.push({
            x: x,
            y: y,
            vx: (Math.random() - 0.5) * 4,
            vy: (Math.random() - 0.5) * 4,
            color: color,
            life: 20 + Math.random() * 20,
            size: Math.random() * 3 + 1
        });
    }
}

function render() {
    // Clear canvas with water gradient
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, `rgba(10, 50, 100, ${0.7 + 0.1 * Math.sin(waterOffset)})`);
    gradient.addColorStop(1, `rgba(5, 25, 50, ${0.9 + 0.1 * Math.sin(waterOffset + Math.PI)})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw bubbles
    ctx.fillStyle = 'rgba(200, 230, 255, 0.6)';
    for (const bubble of bubbles) {
        const screenX = bubble.x - camera.x;
        const screenY = bubble.y - camera.y;
        if (screenX > -10 && screenX < canvas.width + 10 &&
            screenY > -10 && screenY < canvas.height + 10) {
            ctx.beginPath();
            ctx.arc(screenX, screenY, bubble.size, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Draw world blocks
    for (let y = 0; y < WORLD_HEIGHT; y++) {
        for (let x = 0; x < WORLD_WIDTH; x++) {
            const screenX = x * TILE_SIZE - camera.x;
            const screenY = y * TILE_SIZE - camera.y;

            // Only draw blocks within viewport
            if (screenX > -TILE_SIZE && screenX < canvas.width + TILE_SIZE &&
                screenY > -TILE_SIZE && screenY < canvas.height + TILE_SIZE) {

                if (world[y][x] === 1) { // Solid block
                    // Darker palette at greater depths
                    const depthFactor = Math.min(1, y / (WORLD_HEIGHT * 0.8));
                    const r = Math.floor(30 - depthFactor * 20);
                    const g = Math.floor(80 - depthFactor * 40);
                    const b = Math.floor(120 - depthFactor * 50);
                    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
                    ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE);

                    // Add block details
                    ctx.fillStyle = `rgb(${r - 10}, ${g - 10}, ${b - 10})`;
                    ctx.fillRect(screenX, screenY, TILE_SIZE, 2);
                }
            }
        }
    }

    // Draw mineral blocks
    for (const mineral of mineralBlocks) {
        const screenX = mineral.x - camera.x;
        const screenY = mineral.y - camera.y;
        if (screenX > -TILE_SIZE && screenX < canvas.width + TILE_SIZE &&
            screenY > -TILE_SIZE && screenY < canvas.height + TILE_SIZE) {
            ctx.fillStyle = '#FFD700';
            ctx.fillRect(screenX, screenY, mineral.width, mineral.height);

            // Mineral shine
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(screenX + 2, screenY + 2, 3, 3);
        }
    }

    // Draw oxygen tanks
    for (const tank of oxygenTanks) {
        const screenX = tank.x - camera.x;
        const screenY = tank.y - camera.y;
        if (screenX > -TILE_SIZE && screenX < canvas.width + TILE_SIZE &&
            screenY > -TILE_SIZE && screenY < canvas.height + TILE_SIZE) {

            // Tank body
            ctx.fillStyle = '#AAAAAA';
            ctx.fillRect(screenX + 4, screenY, 8, 12);

            // Tank cap
            ctx.fillStyle = '#888888';
            ctx.fillRect(screenX + 3, screenY - 3, 10, 3);

            // Oxygen label
            ctx.fillStyle = '#00a8ff';
            ctx.fillRect(screenX + 6, screenY + 2, 4, 8);
        }
    }

    // Draw exit portal
    if (exitPortal) {
        const screenX = exitPortal.x - camera.x;
        const screenY = exitPortal.y - camera.y;
        if (screenX > -TILE_SIZE && screenX < canvas.width + TILE_SIZE &&
            screenY > -TILE_SIZE && screenY < canvas.height + TILE_SIZE) {

            // Portal effect
            const pulse = Math.sin(waterOffset * 3) * 0.3 + 0.7;
            ctx.fillStyle = `rgba(0, 255, 150, ${0.5 * pulse})`;
            ctx.beginPath();
            ctx.arc(screenX + TILE_SIZE / 2, screenY + TILE_SIZE / 2, TILE_SIZE * 0.8, 0, Math.PI * 2);
            ctx.fill();

            // Portal core
            ctx.fillStyle = '#00ff99';
            ctx.beginPath();
            ctx.arc(screenX + TILE_SIZE / 2, screenY + TILE_SIZE / 2, TILE_SIZE * 0.4, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Draw enemies (jellyfish)
    for (const enemy of enemies) {
        const screenX = enemy.x - camera.x;
        const screenY = enemy.y - camera.y;
        if (screenX > -TILE_SIZE && screenX < canvas.width + TILE_SIZE &&
            screenY > -TILE_SIZE && screenY < canvas.height + TILE_SIZE) {

            // Jellyfish body
            const pulse = 0.7 + 0.3 * Math.sin(waterOffset * 2);
            ctx.fillStyle = `rgba(200, 100, 255, ${pulse})`;
            ctx.beginPath();
            ctx.arc(screenX + TILE_SIZE / 2, screenY + TILE_SIZE / 2, TILE_SIZE / 2, 0, Math.PI * 2);
            ctx.fill();

            // Jellyfish tentacles
            ctx.strokeStyle = `rgba(180, 80, 230, ${pulse})`;
            ctx.lineWidth = 2;
            for (let i = 0; i < 5; i++) {
                const angle = (i / 5) * Math.PI * 2;
                const dx = Math.cos(angle) * TILE_SIZE / 2;
                const dy = Math.sin(angle) * TILE_SIZE / 2;
                ctx.beginPath();
                ctx.moveTo(screenX + TILE_SIZE / 2, screenY + TILE_SIZE / 2);
                ctx.lineTo(
                    screenX + TILE_SIZE / 2 + dx + Math.sin(waterOffset + i) * 5,
                    screenY + TILE_SIZE / 2 + dy + Math.abs(Math.cos(waterOffset + i)) * 10
                );
                ctx.stroke();
            }

            // Enemy eyes
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(screenX + TILE_SIZE / 3, screenY + TILE_SIZE / 3, 2, 0, Math.PI * 2);
            ctx.arc(screenX + 2 * TILE_SIZE / 3, screenY + TILE_SIZE / 3, 2, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Draw particles
    for (const p of particles) {
        const screenX = p.x - camera.x;
        const screenY = p.y - camera.y;
        if (screenX > -10 && screenX < canvas.width + 10 &&
            screenY > -10 && screenY < canvas.height + 10) {
            ctx.fillStyle = p.color;
            ctx.globalAlpha = p.life / 30;
            ctx.beginPath();
            ctx.arc(screenX, screenY, p.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        }
    }

    // Draw player (diver)
    const playerScreenX = player.x - camera.x;
    const playerScreenY = player.y - camera.y;

    // Player body
    ctx.fillStyle = '#FF4136';
    ctx.fillRect(playerScreenX, playerScreenY, player.width, player.height);

    // Player helmet
    ctx.fillStyle = '#001f3f';
    ctx.fillRect(playerScreenX, playerScreenY, player.width, player.height / 3);

    // Player face direction
    ctx.fillStyle = '#FFFFFF';
    if (player.facingRight) {
        ctx.fillRect(playerScreenX + player.width - 5, playerScreenY + 5, 3, 3);
    } else {
        ctx.fillRect(playerScreenX + 2, playerScreenY + 5, 3, 3);
    }

    // Oxygen tank
    ctx.fillStyle = '#AAAAAA';
    ctx.fillRect(playerScreenX - 5, playerScreenY, 4, player.height * 0.8);

    // Oxygen tank cap
    ctx.fillStyle = '#888888';
    ctx.fillRect(playerScreenX - 6, playerScreenY - 3, 6, 3);
}

function generateLevel(level) {
    // Reset game state for new level
    player.x = VIEWPORT_WIDTH * TILE_SIZE / 2;
    player.y = 50;
    player.velocityX = 0;
    player.velocityY = 0;
    oxygen = 100;
    depth = 0;
    health = 100;
    gameOver = false;
    levelComplete = false;

    // Update UI
    oxygenElement.textContent = oxygen;
    depthElement.textContent = depth;
    mineralsElement.textContent = minerals;
    levelElement.textContent = currentLevel;
    healthElement.textContent = health;
    gameOverElement.classList.add('hidden');
    levelCompleteElement.classList.add('hidden');

    // Initialize empty world
    world = Array(WORLD_HEIGHT).fill().map(() => Array(WORLD_WIDTH).fill(0));

    // Generate cave structure with different patterns per level
    generateCaveStructure(level);

    // Ensure spawn area is clear
    for (let y = 0; y < 5; y++) {
        for (let x = Math.floor(WORLD_WIDTH / 2) - 5; x < Math.floor(WORLD_WIDTH / 2) + 5; x++) {
            world[y][x] = 0;
        }
    }

    // Generate game objects
    generateEnemies(level);
    generateMinerals(level);
    generateOxygenTanks(level);
    generateExitPortal();

    // Reset particles and bubbles
    bubbles = [];
    particles = [];
}

function generateCaveStructure(level) {
    // Fill randomly with probability based on level
    const density = 0.4 + (level * 0.05); // More solid blocks in deeper levels

    for (let y = 5; y < WORLD_HEIGHT; y++) {
        for (let x = 0; x < WORLD_WIDTH; x++) {
            // Create different layer patterns
            let layerDensity = density;

            // Surface layer is less dense
            if (y < 20) layerDensity *= 0.7;

            // Middle layers have normal density
            else if (y < WORLD_HEIGHT - 50) layerDensity = density;

            // Deep layers are more dense
            else layerDensity = Math.min(0.8, density * 1.3);

            if (Math.random() < layerDensity) {
                world[y][x] = 1;
            }
        }
    }

    // Apply cellular automata rules
    const iterations = 4 + Math.floor(level / 2);
    for (let i = 0; i < iterations; i++) {
        const newWorld = Array(WORLD_HEIGHT).fill().map(() => Array(WORLD_WIDTH).fill(0));

        for (let y = 5; y < WORLD_HEIGHT; y++) {
            for (let x = 0; x < WORLD_WIDTH; x++) {
                let wallCount = 0;

                // Count neighboring walls
                for (let ny = y - 1; ny <= y + 1; ny++) {
                    for (let nx = x - 1; nx <= x + 1; nx++) {
                        if (ny >= 0 && ny < WORLD_HEIGHT && nx >= 0 && nx < WORLD_WIDTH) {
                            if (world[ny][nx] === 1) wallCount++;
                        } else {
                            wallCount++; // Treat out of bounds as walls
                        }
                    }
                }

                // Apply cellular automata rules
                if (wallCount >= 5) {
                    newWorld[y][x] = 1;
                } else {
                    newWorld[y][x] = 0;
                }
            }
        }

        world = newWorld;
    }
}

function generateEnemies(level) {
    enemies = [];
    const enemyCount = 15 + (level * 5); // More enemies in deeper levels

    for (let i = 0; i < enemyCount; i++) {
        const x = Math.floor(Math.random() * (WORLD_WIDTH - 4) + 2) * TILE_SIZE;
        const minY = 20 + (level * 10);
        const maxY = Math.min(WORLD_HEIGHT - 20, minY + 100);
        const y = Math.floor(Math.random() * (maxY - minY) + minY) * TILE_SIZE;

        enemies.push({
            x: x,
            y: y,
            width: TILE_SIZE,
            height: TILE_SIZE,
            velocityY: 0
        });
    }
}

function generateMinerals(level) {
    mineralBlocks = [];
    const mineralCount = 30 + (level * 10); // More minerals in deeper levels

    for (let i = 0; i < mineralCount; i++) {
        const x = Math.floor(Math.random() * (WORLD_WIDTH - 4) + 2) * TILE_SIZE;
        const minY = 20 + (level * 15);
        const maxY = Math.min(WORLD_HEIGHT - 20, minY + 150);
        const y = Math.floor(Math.random() * (maxY - minY) + minY) * TILE_SIZE;

        // Only place minerals in solid blocks
        const gridX = Math.floor(x / TILE_SIZE);
        const gridY = Math.floor(y / TILE_SIZE);

        if (gridY < WORLD_HEIGHT && world[gridY][gridX] === 1) {
            mineralBlocks.push({
                x: x,
                y: y,
                width: TILE_SIZE,
                height: TILE_SIZE
            });
        }
    }
}

function generateOxygenTanks(level) {
    oxygenTanks = [];
    const tankCount = Math.max(1, 5 - level); // Fewer tanks in deeper levels

    for (let i = 0; i < tankCount; i++) {
        const x = Math.floor(Math.random() * (WORLD_WIDTH - 4) + 2) * TILE_SIZE;
        const minY = 10;
        const maxY = Math.min(WORLD_HEIGHT - 50, 50 + (level * 20));
        const y = Math.floor(Math.random() * (maxY - minY) + minY) * TILE_SIZE;

        // Only place tanks in open areas
        const gridX = Math.floor(x / TILE_SIZE);
        const gridY = Math.floor(y / TILE_SIZE);

        if (gridY < WORLD_HEIGHT && world[gridY][gridX] === 0) {
            oxygenTanks.push({
                x: x,
                y: y,
                width: TILE_SIZE,
                height: TILE_SIZE
            });
        }
    }
}

function generateExitPortal() {
    // Place exit portal at the bottom of the level
    const bottomY = WORLD_HEIGHT - 10;

    // Find an open area for the portal
    let portalX, portalY;
    let found = false;

    for (let attempts = 0; attempts < 100 && !found; attempts++) {
        portalX = Math.floor(Math.random() * (WORLD_WIDTH - 5) + 2) * TILE_SIZE;
        portalY = bottomY * TILE_SIZE;

        // Check if area is clear
        const gridX = Math.floor(portalX / TILE_SIZE);
        const gridY = Math.floor(portalY / TILE_SIZE);

        if (gridY < WORLD_HEIGHT &&
            world[gridY][gridX] === 0 &&
            world[gridY + 1][gridX] === 1) {
            found = true;
        }
    }

    if (found) {
        exitPortal = {
            x: portalX,
            y: portalY,
            width: TILE_SIZE,
            height: TILE_SIZE
        };
    } else {
        // Fallback position
        exitPortal = {
            x: (WORLD_WIDTH / 2) * TILE_SIZE,
            y: (WORLD_HEIGHT - 5) * TILE_SIZE,
            width: TILE_SIZE,
            height: TILE_SIZE
        };
    }
}

function restartGame() {
    currentLevel = 1;
    minerals = 0;
    generateLevel(currentLevel);
}

function nextLevel() {
    currentLevel++;
    if (currentLevel > maxLevel) {
        // Game completed
        currentLevel = 1;
        minerals = 0;
        gameOverMessage.textContent = "Congratulations! You've explored all depths!";
        gameOverElement.classList.remove('hidden');
        levelCompleteElement.classList.add('hidden');
    } else {
        generateLevel(currentLevel);
    }
}