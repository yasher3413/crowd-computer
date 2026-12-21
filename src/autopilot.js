// A player, not part of the game. It reads the same cards anyone could read and
// answers with one of the four direction presses. It must survive nonsense,
// because after enough hot dogs that is what the cards say.
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
const go = (p, d) => {
  const x = (p & 15) + DX[d], y = (p >> 4) + DY[d];
  return x < 0 || x > 15 || y < 0 || y > 15 ? -1 : y * 16 + x;
};

// body runs from tail to head. A square held by body[i] is free from step i + 1.
function search(start, goal, walls, body) {
  const freeAt = new Uint8Array(256);
  body.forEach((p, i) => { freeAt[p] = i + 1; });
  const from = new Int16Array(256).fill(-1), dist = new Int16Array(256).fill(-1);
  const queue = [start];
  dist[start] = 0;
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    if (p === goal && i) break;
    for (let d = 0; d < 4; d++) {
      const q = go(p, d);
      if (q < 0 || walls[q] || dist[q] >= 0 || freeAt[q] > dist[p] + 1) continue;
      dist[q] = dist[p] + 1; from[q] = p; queue.push(q);
    }
  }
  if (dist[goal] <= 0) return null;
  const path = [];
  for (let p = goal; p !== start; p = from[p]) path.push(p);
  return path.reverse();
}

export function chooseDirection({ head, food, dir, body, pixels }) {
  const walls = new Uint8Array(256);
  for (let p = 0; p < 256; p++) walls[p] = pixels[p] ? 1 : 0;
  for (const p of body) walls[p] = 0;
  walls[food] = 0;
  const snake = body.slice(-64);
  if (snake[snake.length - 1] !== head) snake.push(head);
  const facing = (to) => [0, 1, 2, 3].find((d) => go(head, d) === to);
  const room = (b) => search(b[b.length - 1], b[0], walls, b);

  const path = search(head, food, walls, snake);
  if (path) {
    const after = [...snake, ...path].slice(-Math.min(64, snake.length + 1));
    if (snake.length < 4 || room(after)) return facing(path[0]);
  }
  // Not safe to eat yet. Stay near the tail and take the long way round.
  let best = -1, bestScore = -1;
  for (let d = 0; d < 4; d++) {
    const q = go(head, d);
    if ((d ^ 2) === dir || q < 0 || walls[q] || snake.indexOf(q) > 0) continue;
    const b = [...snake.slice(1), q], r = room(b);
    const score = r ? 1000 + r.length : 0;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best < 0 ? dir : best;
}

// Read the player's view from memory and screen cards.
export function look(readRam, readPixel, at) {
  const lo = readRam(at.TI), hi = readRam(at.HI);
  const body = [];
  for (let i = 0, n = Math.min(64, ((hi - lo) & 255) + 1); i < n; i++) body.push(readRam(at.RING | ((lo + i) & 63)));
  return {
    head: readRam(at.HEAD), food: readRam(at.FOOD), dir: readRam(at.DIR) & 3, body,
    pixels: Uint8Array.from({ length: 256 }, (_, i) => readPixel(i)),
  };
}
