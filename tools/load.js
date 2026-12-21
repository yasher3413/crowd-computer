import { readFileSync } from 'node:fs';
import { assemble } from '../src/asm.js';
import { buildComputer } from '../src/computer.js';
export const snakeSource = () => readFileSync(new URL('../programs/snake.asm', import.meta.url), 'utf8');
export function load(source = snakeSource()) {
  const program = assemble(source);
  return { program, net: buildComputer(program.words, program.variables) };
}
