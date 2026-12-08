+++
date = '2026-06-22'
draft = true
title = 'tmux'
ShowToc = true
tags = ["Materials"]
+++


## Why

I'm doing this for my pwn challenge solving workflow, more specifically because I wanted to split my terminal in two while debugging with **pwndbg**.

## Setup

To do this, you first obviously need to be inside an active tmux session. 

Then, all you need to add is these `context.terminal` options:

```python
context.terminal = [
    "tmux",
    "split-window",
    "-v",
    "-p",
    "70",
]
```
This will split it into two vertical panes (`-v`), with the newer process getting a 70% procentile of the terminal window (`-p 70`).

I also set enabled mouse scrolling by adding these settings in `~/.tmux.conf`:

```bash
set -g mouse on
set -g mode-keys vi

bind-key -T copy-mode-vi Enter send-keys -X copy-pipe-and-cancel "xclip -selection clipboard -in"
```

And this also fetches what's inside tmux copy mode and brings it to the global clipboard.

## Actions

To do certain actions in tmux you are going to be using a lot of the *prefix*. After the prefix is entered, the next key will decide what action will happen.

The prefix is `CTRL+B`.

For example, `prefix z` when inside a pane will maximize it until it's executed again. When debugging this will come in handy.

Here is a cheatsheet with a lot of these actions:

```bash

prefix z = maximize/minimize pane

CTRL + D = close pane

# tabs

prefix c = new tab

prefix n = next tab

prefix p = previous tab

prefix w = list tabs

prefix , = rename tabs

prefix numer = jump to that tab

#sessions

prefix $ = rename session

prefix D = detach from session (still in background)

tmux a = attach to recent session

tmux ls = show sessions

tmux new -s pwn = create new session name pwn

tmux a -t pwn = attach to session name pwn

tmux kill-session -t pwn = kill session name pwn

```

## Copy paste...

This is a little annoying but there are two ways to do this:

1. The conventional way

- `prefix [` to enter copy mode

- arrow keys to where selection starts

- press Space to begin selection

- move cursor to end selection

- press Enter

2. The other way

Just hold Shift while selecting with mouse. 

It's annoying you have to double click to focus back on the terminal after that but it gets the job done.


