// Independent reference. Written from the instruction list, shares no code with
// the crowd, and is only ever used by the tests.
export class Emulator {
  constructor(rom) {
    this.rom = rom;
    this.a = this.x = this.pc = 0;
    this.ram = new Uint8Array(128);
    this.pix = new Uint8Array(256);
  }
  step(input) {
    const w = this.rom[this.pc], n = w & 0xff;
    let next = this.pc + 1;
    switch (w >> 8) {
      case 0x0: this.a = n; break;
      case 0x1: this.a = this.ram[n % 128]; break;
      case 0x2: this.ram[n % 128] = this.a; break;
      case 0x3: this.a = (this.a + this.ram[n % 128]) % 256; break;
      case 0x4: this.a = (this.a - this.ram[n % 128] + 256) % 256; break;
      case 0x5: this.a = (this.a + n) % 256; break;
      case 0x6: this.a = this.a & n; break;
      case 0x7: this.x = this.a; break;
      case 0x8: this.a = this.ram[(this.x | n) % 128]; break;
      case 0x9: this.ram[(this.x | n) % 128] = this.a; break;
      case 0xa: next = n; break;
      case 0xb: if (this.a === 0) next = n; break;
      case 0xc: if (this.a !== 0) next = n; break;
      case 0xd: this.a = this.pix[this.x]; break;
      case 0xe: this.pix[this.x] = n % 2; break;
      case 0xf: this.a = input; break;
    }
    this.pc = next % 256;
  }
}
