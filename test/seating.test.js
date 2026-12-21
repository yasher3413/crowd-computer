import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../tools/load.js';
import { SECTIONS } from '../src/computer.js';
import { EXTERNALS } from '../src/netlist.js';
import { seatPlan, seatName, SCREEN_COLS } from '../src/seating.js';

const { net } = load(), plan = seatPlan(net, SECTIONS);

test('every gate has one seat, no seat has two, and nobody overlaps', () => {
  const used = new Set();
  for (let g = EXTERNALS; g < net.n; g++) {
    const i = plan.seatOf[g];
    assert.ok(i >= 0 && !used.has(i)); used.add(i);
    assert.equal(plan.seats[i].gate, g); assert.equal(plan.seats[i].section, net.section[g]);
  }
  assert.equal(plan.seats.filter((s) => s.gate >= 0).length, net.n - EXTERNALS);
  const cells = new Map();
  for (const s of plan.seats) {
    const [a, b] = [Math.floor(s.x), Math.floor(s.z)];
    for (let x = a - 1; x <= a + 1; x++) for (let z = b - 1; z <= b + 1; z++) {
      for (const t of cells.get(`${x},${z}`) ?? []) assert.ok(Math.hypot(s.x - t.x, s.z - t.z) > 0.45, `${s.f}/${s.r}/${s.c} sits on ${t.f}/${t.r}/${t.c}`);
    }
    const k = `${a},${b}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(s);
  }
});

test('each pixel is one solid block, 4 seats wide and 3 rows deep, the right way round', () => {
  net.nets.pixelPeople.forEach((people, p) => {
    const at = people.map((g) => plan.seats[plan.seatOf[g]]);
    const cols = at.map((s) => s.c), rows = at.map((s) => s.r);
    assert.equal(people.length, 12);
    assert.equal(Math.max(...cols) - Math.min(...cols), 3); assert.equal(Math.max(...rows) - Math.min(...rows), 2);
    assert.equal(Math.min(...cols) + SCREEN_COLS / 2, (p & 15) * 4);
    assert.equal(Math.max(...rows), 47 - (p >> 4) * 3);
  });
});

test('seat names are unique', () => {
  const names = new Set();
  for (let g = EXTERNALS; g < net.n; g += 7) names.add(seatName(plan, plan.seatOf[g]));
  assert.equal(names.size, Math.ceil((net.n - EXTERNALS) / 7));
});
