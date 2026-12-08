+++
date = '2026-06-22'
draft = true
title = 'pwndbg scripting'
ShowToc = true
tags = ["Materials"]
+++


## Why

I discovered something very cool and really useful, python scripting in pwndbg!

This started because I stumbled upon having to manually calculate the offsets from libc for about 300 values, and doing it manually would have taken forever.

Luckily we can do this (and much more) in pwndbg using python!

## modules

To actually read memory and attach to a process we need to import the `gdb` module.

AND, we can even import `pwntools`, for cleaner struct unpacking!



