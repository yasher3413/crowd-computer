# The crowd is the computer

A stadium in the browser where every spectator is one NAND gate. Together, 14,658 people form a working 8-bit computer, and the computer is running Snake.

![The full stadium](media/stadium.jpg)

[Watch the 20 second clip](media/clip.mp4)

## The one rule

Every person watches two other people. If both have their cards up, theirs goes down. Otherwise theirs goes up.

The processor, the registers, the memory, the program and the screen are all built from that. Some people watch the same person with both eyes, which makes their card the opposite. Only these things come from outside the crowd: the clock (a drummer at midfield), the constant lines, reset, and the player's direction.

JavaScript simulates people, beats the drum, passes on key presses and draws. It contains no Snake. The game is in [`programs/snake.asm`](programs/snake.asm), and the picture is whatever the people in the screen stand are holding up.

## Run it

There is nothing to build and nothing to install. Node 20 or newer is needed for the server and the tests.

```bash
npm start
```

Then open http://localhost:8080. Any static file server works.

- Arrow keys or WASD steer. On a phone, swipe or use the pad.
- Drag to orbit, scroll or pinch to zoom.
- The slider goes from one reaction at a time to full speed.
- Click a person to see their job, who they watch and who watches them.
- Send someone for a hot dog. Their card stays as they left it, which is a real stuck-at fault.

## Who is in the stadium

Counted from the netlist by `npm run census`.

| Stand | People | What they do |
| --- | ---: | --- |
| Screen | 3,072 | 256 pixels of 12 people: one holds the pixel, 11 mirror it |
| Screen crew | 2,653 | The rest of each pixel latch, choosing a pixel, reading it back |
| Memory | 7,756 | 128 bytes of 4-person latches, choosing a byte, reading it back |
| Program | 627 | 140 instructions as a lookup network |
| Registers | 245 | A, X and the program counter, 6 people per bit, plus what each becomes next |
| Arithmetic | 215 | Adder, subtraction, AND, zero check, choosing the result |
| Control | 90 | Decoding, jumps, write strobes, passing the beat along |
| **Total** | **14,658** | |

The bowl has 16,012 seats. The rest are visibly empty.

## How it works

**The crowd.** Unit delay and event driven. On each tick, everyone watching someone who just changed looks up and reacts to what they saw one tick ago. State is in typed arrays, in a Web Worker.

**The machine.** Harvard, single cycle, one accumulator. Registers A, X and PC are 8 bits. Instructions are 12 bits: a 4-bit opcode and an 8-bit argument.

| | | | |
| --- | --- | --- | --- |
| `LDI n` A = n | `LDA n` A = ram[n] | `STA n` ram[n] = A | `ADD n` A += ram[n] |
| `SUB n` A -= ram[n] | `ADI n` A += n | `ANI n` A &= n | `TAX` X = A |
| `LDAX n` A = ram[X \| n] | `STAX n` ram[X \| n] = A | `JMP n` | `JZ n` jump if A is 0 |
| `JNZ n` jump if not | `PIX` A = pixel[X] | `PSET n` pixel[X] = n & 1 | `INP` A = direction |

**The flip-flop.** The textbook 6-NAND edge-triggered flip-flop has one 3-input gate, which would break the rule. An exhaustive search over every way to wire four 2-input NANDs in front of an output pair, under unit delay, found exactly one that works. That is the one used here.

**The beat.** Loud for 95 ticks, quiet for 38. Registers update when it gets loud, and logic settles. Memory and pixels are written while it is quiet. The longest settle measured was 82 ticks loud and 33 quiet, and the beat is that plus 15%. Wiring analysis independent of any program shows no chain of reactions longer than 84 ticks.

**The write strobe.** Registers hear the drum through six people in a row. Strobes hear it sooner. The analysis in [`src/timing.js`](src/timing.js) shows every strobe is shut by tick 5, and no address or data can move before tick 8.

**Power on.** Each storage pair starts in a random but opposite state, so the screen starts as noise and the program really has to clear it. The random numbers in the game are never seeded: they start from whatever the crowd was holding.

**Input.** Direction lines change only as the drum goes quiet. Changing them on the loud beat races the registers, and a test run did catch a storage pair flapping forever because of it.

**The snake.** A 64-entry ring in memory. Each step reads the input, ignores a reversal, checks for food, then looks at the pixel ahead for a wall or a body. Stepping onto the square the tail is leaving is allowed. The snake stops growing at 64.

**The autopilot.** Reads memory and pixels from people's cards and answers with direction presses, nothing else.

## Tests

```bash
npm test
```

26 tests, no dependencies, about 8 seconds. They cover:

- Lockstep: the crowd and an independent emulator are compared after every instruction, on A, X, PC, all 128 bytes, and all 3,072 people in the screen stand. 185,000 instructions: 60,000 of the shipped game with scripted keys, 80,000 of long play that reaches the 64-square maximum, and 45,000 of random programs that use every opcode.
- Parts: all 131,072 sums of the adder, the flip-flop's edge and hold behaviour, the latch, every byte of memory, every program address.
- Timing: the strobe proof, the beat against a fresh measurement, and a tick by tick watch that nothing moves at an open latch.
- Structure: every gate has exactly two inputs and exactly one seat, and every pixel is a solid 4 by 3 block.
- Rules of the game: tail square, reversal, walls, maximum length, food placement from all 256 random seeds.

```bash
npm run test:page
```

Eight checks that drive the real page in Chromium: the reveal, takeover, inspection, hot dogs, reboot, touch, resize, a lost graphics context, hidden tabs and reduced motion. This one needs Playwright, which is not included.

`npm run measure` measures settling again and rewrites the beat. `node tools/speed.js` reports the simulator's top speed.

## The picture

Raw WebGL2, no library. One low sun lights the bowl, and its shadows are drawn once into a depth texture. The same pass notes how much sun reaches each seat, so distant people are lit without looking anything up. People within a few metres are smooth and have faces, scarves and caps. Colours, lettering and the reasons for them are in [`DESIGN.md`](DESIGN.md).

The lettering is [Anybody](https://github.com/Etcetera-Type-Co/Anybody) and [Archivo](https://github.com/Omnibus-Type/Archivo), both under the SIL Open Font License, kept in `fonts/`.

## Speed

Measured in a 4-core cloud container with no graphics card.

- Simulator alone, flat out: about 18,400 instructions a second.
- In the page: held at 6,000 instructions a second, about 22 million card flips a second, so that Snake is playable. This keeps the worker about 45% busy.
- Main thread script per frame: 0.1 ms, or 0.5 ms with a 4x slower processor.
- Frames a second with software rendering: about 10 at 1440x900 and 14 on a 390x844 phone view, at one pixel per point.

If a device cannot keep up, the page lowers its resolution and detail, and the crowd runs slower. The speed label shows the real rate.

## Known limitations

- **60 frames a second is not confirmed.** It has not been measured on a real graphics card. The full view draws about 900,000 triangles or fewer.
- The clip was drawn one frame at a time and played back at 30 frames a second. The simulation in it is the real one.
- At full speed a card shows how often it was up during the last frame, so busy people hold theirs half way.
- Sending 100 people away is random. It nearly always breaks the computer, but it can miss.
- Three of the four people in each pixel's latch sit with the screen crew. Their cards would disagree with the pixel and muddy the picture.
- The screen has one colour, so food looks like a loose piece of snake.
- Needs WebGL 2.
