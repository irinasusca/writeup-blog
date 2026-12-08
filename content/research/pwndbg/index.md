+++
date = '2026-06-22'
draft = true
title = 'pwndbg'
ShowToc = true
tags = ["Materials"]
+++


## Why



## notes

I keep discovering really cool stuff about this - for example, the stack layout:

![challenge-screenshot](stack.png#center)

It shows you each value at the offset from both `rsp` (positive) and `rbp` (negative)! 

You can also view the full stack frame with `telescope $rsp 50`.

To set a pie breakpoint just do `brva 0xoffset`.

You can quickly view the got by (guess what) writing `got`.

Something really useful for calculating offsets (for example, when building a fake _IO_FILE struct) is the command `ptype /o struct _IO_FILE`. this will show all of the fields with their offsets and sizes!



