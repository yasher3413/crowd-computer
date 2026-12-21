// Static timing: how early and how late can each person react to a drum beat?
// This looks at the wiring only, so it holds for every program and every input.
import { EXTERNALS, NET } from './netlist.js';

// Earliest and latest reaction times after a clock change, following paths
// from the chosen sources. Storage outputs end a path.
function arrivals(net, sources) {
  const lo = new Float64Array(net.n).fill(Infinity), hi = new Float64Array(net.n).fill(-Infinity);
  const done = new Uint8Array(net.n);
  for (let i = 0; i < EXTERNALS; i++) done[i] = 1;
  for (const [q, qn] of net.latches) done[q] = done[qn] = 1;
  for (const [g, min, max] of sources) { lo[g] = min; hi[g] = max; done[g] = 1; }
  const visit = (g) => {
    if (done[g] === 1) return;
    if (done[g] === 2) throw new Error(`loop outside storage at ${net.job[g]}`);
    done[g] = 2;
    const x = net.a[g], y = net.b[g];
    visit(x); visit(y);
    lo[g] = 1 + Math.min(lo[x], lo[y]);
    hi[g] = 1 + Math.max(hi[x], hi[y]);
    done[g] = 1;
  };
  return { lo, hi, visit };
}

export function analyse(net) {
  const { nets } = net;
  const chain = arrivals(net, [[NET.CLK, 0, 0]]);
  chain.visit(nets.regClock);
  const beat = chain.hi[nets.regClock];

  // Flip-flop outputs move two or three ticks after their own beat.
  const flops = [...nets.a, ...nets.x, ...nets.pc];
  const pair = new Map(net.latches);
  const launch = flops.flatMap((q) => [[q, beat + 2, beat + 3], [pair.get(q), beat + 2, beat + 3]]);

  const strobe = arrivals(net, [[NET.CLK, 0, 0]]);
  const data = arrivals(net, launch);
  const all = arrivals(net, [[NET.CLK, 0, 0], ...launch]);

  // Every write strobe must be shut before its address or data can move.
  let closes = 0, moves = Infinity, slack = Infinity;
  for (const [s, en] of [...nets.ramLatches.flat(), ...nets.pixelLatches]) {
    const d = net.a[s] === en ? net.b[s] : net.a[s];
    for (const g of [en, d]) { strobe.visit(g); data.visit(g); }
    const shut = strobe.hi[en], move = Math.min(data.lo[en], data.lo[d]);
    closes = Math.max(closes, shut);
    moves = Math.min(moves, move);
    slack = Math.min(slack, move - shut);
  }

  // Longest possible chain of reactions from a beat to any register input.
  // The extra two ticks are the flip-flop's own front gates getting ready.
  let longest = 0;
  for (const d of nets.next) { all.visit(d); longest = Math.max(longest, all.hi[d] + 2); }

  // Input and reset move as the drum goes quiet. Longest reaction to those.
  const outside = arrivals(net, [NET.RESET, NET.IN0, NET.IN1].map((g) => [g, 0, 0]));
  let longestInput = 0;
  for (const d of nets.next) { outside.visit(d); longestInput = Math.max(longestInput, outside.hi[d] + 2); }
  return { registerBeat: beat, strobeShutBy: closes, inputsMoveFrom: moves, slack, longestPath: longest, longestInputPath: longestInput };
}
