+++
date = '2026-07-31'
draft = false
title = 'ThreadPoolExecutor'
ShowToc = true
tags = ["Materials"]
+++


## Why

I haven't seen many people talk about this somehow.

## Preface

### GIL

Python's Global Interpretor Lock (GIL, it is like a mutex that only allows one thread to hold the control of the Python Interpretor, even in multi-threaded architecture with multiple CPU cores). It solves the problem of variable reference counts (when it reaches zero, the memory is released; this is an alternative to garbage collection), for memory management, which are susceptible to race conditions. Two threads can modify the value of references to a variable simultaneously, which is a big problem.

Adding too many locks might cause deadlocks and other performance issues. The solution is only using ONE lock, the interpretor lock, the GIL; any execution of python bytecode requires said lock. But that means any CPU bound python program has to be single-threaded.

Python exists since before threads, and the GIL solved a lot of CPython problems, the idea is it's very important.

There are two types of programs that I'm going to cover, from multi-threading point of view:

- CPU-bound - push the CPU to the limit - hard maths

- I/O-bound - spend time waiting for I/O, they take time because they all have to wait for the previous I/O connection to finish.

CPU-bound programs in python actually take less time when done single-threadedly, because the GIL won't let you use two threads simultaneously.

But there's a solution to this; there is a difference between multi-processing and multi-threading. The most popular way to go about this is to use a multi-processsing approach instead. Each process gets its own python interpretor and memory space, so GIL won't interfere. This is the example from my source:

```python
from multiprocessing import ThreadPoolExecutor

COUNT = 50000000
def countdown(n):
    while n>0:
        n -= 1
        
if __name__ == '__main__':
    pool = Pool(processes=2)
    r1 = pool.apply_async(countdown, [COUNT//2])
    r2 = pool.apply_async(countdown, [COUNT//2])
    pool.close()
    pool.join()
```

This won't be half the time but still decently better.

### What is ThreadPoolExecutor

It is a  fixed-size pool of OS threads that pulls work items off an internal queue and executes them; it lives in `concurrent.futures` with `ProcessPoolExecutor`. They both extend the `Executor` base class, with its `submit`, `map`, `shutdown` methods. Because of the GIL, this doesn't offer CPU parallellism for code, just concurrency for I/O-bound stuff. For CPU-bound stuff, you should switch to the other one.

Now let's get into how to actually use this thing.

## Using ThreadPoolExecutor

1. `.submit(fn, *args, **kwargs) -> Future`

This is the most basic function, returns immediately with a Future handle. Used like `future = executor.submit(attempt, arg1, arg2, kwarg=1)`.

2. `.map(fn, *iterables...) -> iterator` 

Runs the function over a range, gives the results back in input order. Used like `results = executor.map(requests.get, urls)`. So it doesn't return in completion order, remember that.

---

The `Future` object is a placeholder for a result that may not have been assigned yet. You can call:

- `future.result()` - returns value/raises exception - blocks the calling thread

- `future.done()` - returns if it's finished

- `future.running()`

- `future.add_done_callback(fn)` - it calls `fn(future)` when it completes

Most of the time, you use it like this:

```python

from pwn import *
from concurrent.futures import ThreadPoolExecutor

def fun():
    do_stuff()
    
with ThreadPoolExecutor(max_workers = 20) as executor:
    futures = {executor.submit(fun) for _ in range(20)}
```

## Strategies

There are multiple ways to wait on multiple futures' results:

- `.result()` is the simplest, but if one of the tasks submitted is slow, you have to wait on it, even if others finished first.

- `.as_completed(fs, timeout=None)` streams results as they finish, in order of completion.

...

- `wait(fs, timout=None, return_when = ALL_COMPLETED)`

For this one, you need to import `wait, FIRST_COMPLETED, FIRST_EXCEPTION, ALL_COMPLETED` as well. Doing `done, not_done = wait(futures, return_when=FIRST_COMPLETED)` returns two sets.

Raising an exception also counts as being 'completed', though. For it to be completed you need something like:

```python
def f():
    while True:
        pass
```

or `p.interactive()`.

---

And keep in mind, `list.append` and `dict[key] = val` are atomic thanks to GIL but not global vaiables for example.

## My favorite

Technically, for replenishing, the best solution is `wait`, with something like so:

```python
def fn():
    p = elf.process()
    if bad stuff:
        p.close()
        return "BAD"
    
    else:
        return p
  
winner = None

with ThreadPoolExecutor(max_workers = 100) as executor:
    futures = {executor.submit(fn) for _ in range(num)}

    while winner is None:
        done, futures = wait(futures, return_when = FIRST_COMPLETED)
        
        for f in done:
            result = f.result()
            
            if result == "BAD":
                futures.add(executor.submit(fn))
            else:
                winner = result
                break
                
winner.interactive()
```
    
---

[GIL](https://realpython.com/python-gil/#what-problem-did-the-gil-solve-for-python)

[Official Documentation](https://docs.python.org/3/library/concurrent.futures.html)

[Some blog](https://blog.wahab2.com/python-threadpoolexecutor-use-cases-for-parallel-processing-3d5c90fd5634)
