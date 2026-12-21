; Snake, for a computer made of people.
;
; The screen is 16 by 16. Pixel address = row * 16 + column.
; The snake is a ring buffer of 64 pixel addresses. HI and TI are free-running
; counters. LDAX and STAX OR the ring base into X and memory has 7 address
; bits, so the counters wrap around the ring by themselves.

HEAD  = 0          ; pixel address of the head
FOOD  = 1          ; pixel address of the food
DIR   = 2          ; 0 up, 1 right, 2 down, 3 left
HI    = 3          ; ring counter of the head
TI    = 4          ; ring counter of the tail
RAND  = 5          ; random number, never initialised: it starts as whatever
                   ; the crowd happened to be doing at power on
WAIT  = 6          ; delay counter
T     = 7          ; scratch
DELTA = 8          ; four bytes: what each direction adds to a pixel address
RING  = 64         ; 64 bytes
PACE  = 65         ; delay loops per step, odd so RAND visits every value

boot:   LDI 0
clear:  TAX                 ; wipe all 256 pixels
        PSET 0
        ADI 1
        JNZ clear

        LDI 16              ; top and bottom walls
walls:  TAX
        PSET 1
        ADI 240
        TAX
        PSET 1
        ADI 15              ; 240 + 15 = 255, so this is minus one
        JNZ walls
sides:  TAX                 ; left and right walls, A is already 0
        PSET 1
        ADI 15
        TAX
        PSET 1
        ADI 1
        JNZ sides

        LDI -16             ; direction table
        STA DELTA
        LDI 1
        STA DELTA+1
        STA DIR             ; start by going right
        LDI 16
        STA DELTA+2
        LDI -1
        STA DELTA+3

        LDI 0x84            ; three squares of snake on row 8
        STA RING
        TAX
        PSET 1
        ADI 1
        STA RING+1
        TAX
        PSET 1
        ADI 1
        STA RING+2
        STA HEAD
        TAX
        PSET 1
        LDI 0
        STA TI
        LDI 2
        STA HI

; Put food on a dark pixel. RAND visits all 256 values, so this always ends.
food:   LDA RAND            ; r = 5r + 77
        ADD RAND
        STA T
        ADD T
        ADD RAND
        ADI 77
        STA RAND
        TAX
        PIX
        JNZ food
        PSET 1              ; X still holds the new address
        LDA RAND
        STA FOOD

; Wait, stirring the random number all the while.
delay:  LDI PACE
        STA WAIT
stir:   LDA RAND            ; r = 5r + 77
        ADD RAND
        STA T
        ADD T
        ADD RAND
        ADI 77
        STA RAND
        LDA WAIT
        ADI -1
        STA WAIT
        JNZ stir

; One step. Turning straight back is ignored.
step:   INP
        STA T
        SUB DIR
        ANI 3
        ADI -2
        JZ keep
        LDA T
        STA DIR
keep:   LDA DIR
        TAX
        LDAX DELTA
        ADD HEAD
        STA HEAD

        SUB FOOD            ; food first, because food is also a lit pixel
        JZ ate

        LDA TI              ; T = where the tail is now
        TAX
        LDAX RING
        STA T
        LDA HEAD
        TAX
        PIX
        JZ pull             ; dark, so it is safe
        LDA T
        SUB HEAD
        JNZ dead            ; lit, and not the tail square we are leaving

pull:   LDA T               ; tail first, so stepping onto it leaves it lit
        TAX
        PSET 0
        LDA TI
        ADI 1
        STA TI

push:   LDA HI              ; new head
        ADI 1
        STA HI
        TAX
        LDA HEAD
        STAX RING
        TAX
        PSET 1
        SUB FOOD
        JNZ delay
        JMP food

ate:    LDA HI              ; grow by not moving the tail
        SUB TI
        ADI -63
        JNZ push
        LDA TI              ; unless all 64 squares are in use
        TAX
        LDAX RING
        STA T
        JMP pull

; Blink the square that was hit, then start again.
dead:   LDA HEAD
        TAX
        LDI 10
        STA WAIT
blink:  PSET 0
        LDI 0
off:    ADI 1
        JNZ off
        PSET 1
on:     ADI 1
        JNZ on
        LDA WAIT
        ADI -1
        STA WAIT
        JNZ blink
        JMP boot
