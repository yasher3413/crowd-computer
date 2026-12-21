// Twelve-bit instructions: a four-bit opcode and an eight-bit argument.
export const OPS = [
  'LDI',  // A = n
  'LDA',  // A = ram[n]
  'STA',  // ram[n] = A
  'ADD',  // A = A + ram[n]
  'SUB',  // A = A - ram[n]
  'ADI',  // A = A + n
  'ANI',  // A = A & n
  'TAX',  // X = A
  'LDAX', // A = ram[X | n]
  'STAX', // ram[X | n] = A
  'JMP',  // PC = n
  'JZ',   // PC = n if A is 0
  'JNZ',  // PC = n if A is not 0
  'PIX',  // A = pixel[X]
  'PSET', // pixel[X] = bit 0 of n
  'INP',  // A = direction lines
];
export const OP = Object.fromEntries(OPS.map((name, i) => [name, i]));
export const TAKES_ARG = new Set(['LDI', 'LDA', 'STA', 'ADD', 'SUB', 'ADI', 'ANI', 'LDAX', 'STAX', 'JMP', 'JZ', 'JNZ', 'PSET']);
export const RAM_SIZE = 128;
export const ROM_SIZE = 256;
