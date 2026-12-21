import { load } from './load.js';
import { SECTIONS } from '../src/computer.js';
import { EXTERNALS } from '../src/netlist.js';
const { net, program } = load();
const count = Object.fromEntries(SECTIONS.map((s) => [s, 0]));
for (let g = EXTERNALS; g < net.n; g++) count[net.section[g]]++;
console.table(count);
console.log('people', net.n - EXTERNALS, ' program', program.length, 'instructions');
