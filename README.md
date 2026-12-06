# Rubik's Cube Solver

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/ululnuta72/rubiks-cube-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/ululnuta72/rubiks-cube-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

A Node 22 program that solves ten scrambled 3x3x3 cubes in one run,
entered in make.fun's Rubik's Cube solver bounty.

It uses Kociemba's two-phase method: phase 1 orients every cubie and
gathers the four slice edges into the UD slice, then phase 2 permutes
within the UD subgroup. Instead of stopping at the first solution, it
enumerates phase-1 solutions at growing depth, tries both the cube and
its inverse, and keeps the shortest total. All search limits are node
counts, never the clock, so repeated executions write identical bytes.

## Running it

```
mkdir -p out && MAKEFUN_INPUT_DIR=<input> MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed.
