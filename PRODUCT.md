# Product

<!-- impeccable:product-schema 1 -->

<!-- Written from README.md and the code, not from an interview. Lines marked (inferred) are open to correction. -->

## Platform

web

## Users

(inferred) Curious people who arrive from a shared link, on a laptop or a phone, with no background in logic gates. Second: programmers and hardware people who will check whether it is real.

## Product Purpose

Show a working 8-bit computer in which every NAND gate is a spectator with a card, and let the visitor play Snake on it, slow it down, inspect any person, and break it by sending people away. It succeeds when a visitor sees that the picture on the screen stand is made of people.

## Positioning

It is not an animation. All 14,658 people are simulated gates, the page contains no Snake, and a missing person is a real stuck-at fault.

## Capabilities and Constraints

- No build step and no runtime dependencies. Any static file server works.
- Raw WebGL2 on the main thread, the crowd in a worker. The page draws less when the graphics cannot keep up.
- The sections and headcounts come from the netlist and are never typed in by hand.
- Keyboard, mouse, touch, swipe and an on-screen direction pad all have to work.

## Brand Commitments

- Name: The crowd is the computer.
- Voice: plain, short sentences about people, not about electronics.

## Evidence on Hand

`npm run census`, `npm run measure`, the test suite, `media/stadium.jpg`, `media/clip.mp4`.

## Product Principles

1. The crowd is the show. Everything else gets out of its way.
2. Snake must read at a glance from the default view.
3. What the interface says about the machine is measured, never decorative.

## Accessibility & Inclusion

Reduced motion skips the reveal and all easing. Controls work from the keyboard.
