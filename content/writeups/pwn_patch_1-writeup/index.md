+++
date = '2026-05-25'
draft = false
title = 'Dreamhack pwn_patch_1 Writeup'
ShowToc = true
tags = ["Dreamhack", "pwn"]
+++


## Challenge overview
    
이 문제는 주어진 바이너리에 존재하는 취약점을 패치하는 문제입니다.
바이너리를 패치한 후 base64 인코딩하여 서버에 제출하세요.
서버의 바이너리에 대한 모든 검증을 통과하면 flag가 출력됩니다.
flag 파일의 내용을 워게임 사이트에 인증하면 점수를 획득할 수 있습니다.
플래그의 형식은 DH{...} 입니다.

바이너리의 사이즈는 원본 바이너리와 동일해야 합니다.
패치된 바이너리는 원본 바이너리와 입출력 값이 동일해야 합니다.
할당, 해제, 보기만으로 비초기화 메모리가 누수되는 취약점은 검증 대상에 포함되지 않습니다.
취약점은 한 개가 아닐 수 있습니다.
    
   - Ubuntu 18.04 LTS
   - Arch: amd64-64-little
   - RELRO: Partial RELRO
   - Stack: No canary found
   - NX: NX enabled
   - PIE: No PIE (0x400000)


---

This was a very interesting challenge! It introduced me to actually patching a binary for the first time with IDA. Here is what I [read](https://medium.com/@k_kisanak/binary-patching-with-ida-pro-part-1-c806d0f20d22) to get started with this concept.

I actually heard of this before, when I was trying to get started with game hacking a couple years ago, but I didn't really understand assembly worked back then, so this time things went a lot more smoothly. Well, kind of.

## Identifying the vulnerabilities

This time we actually have to *identify the vulnerabilities*. There is a classic heap double free vulnerability, (glibc 2.27), and an OOB for both the delete and show functions (the index should be no greater than 9). So how do we get started with this patching thing? 

Well, the idea is that we create a code cave somewhere with executable permissions; I chose the `.eh_frame` area (it was before `0x401000`, so it was fine).

What a code cave means is that we write our assembly code in, say, `0x400B50`, label the location something like `loc_400B50`, and then replace an instruction in `delete` with `jmp loc_400B50`. (The instruction we delete, we have to add back in our code cave to keep the execution flow normal).

IDA has some patching functions available through the *Edit ➡️ Patch Program ➡️ Assemble* menu. But that's not fully functional and at least for me, most instructions I tried to write returned *Invalid Operand*. However, luckily, you can use the *Change byte* option instead of *Assemble*.

To get it to work, I first had to click on *Assemble* and write a *nop* instruction inside a memory address, before it let me modify the bytes. And some instructions didn't render inside IDA, but after patching, and analyzing the modified binary in the debugger, they were fine.

You can get the bytes for instructions through pwntools. 

What we needed to do was update the `ptr` table after each action; before free, check if that specific index is null, and after free, null it. Same with `show`, check if the `ptr + index` is null before printing anything, and also enforcing an index check; It should be between 0 and 9. 

This was my code cave for `delete`; the first instruction is the one I replaced with `jmp 0x400B50`.

```python
first_cave = '''
cmp rax, 9
ja 0x400948
mov rdi, qword ptr [rax*8 + 0x6010A0]
cmp qword ptr [rax*8 + 0x6010A0], 0
je 0x400948
mov r15, rax
call 0x400640
mov qword ptr [r15*8 + 0x6010A0], 0
jmp 0x400948
'''
...
encoded = asm(first_cave, vma=0x400B50)
print(encoded.hex(b' '))
```

I checked `rax` (representing the index) against 9 with `ja` (signed comparison, negative values wouldn't pass), and before doing anything I checked the value inside `[rax*8 + 0x6010A0]` (`ptr + index`) against 0 (I could've just done `cmp rdi, 0` here, in retrospective) and if it was null (invalid), I jumped back to the `add rsp, 18h` before the return in `delete`.

If it passed the check, I called `free`, but I saved the value of `rax` (index) in `r15` before that, since `free` will return something that will clobber `rax`. After calling `free`, I updated the `ptr` table to null.

Now, for the second code cave:

```python
second_cave = '''
cmp rax, 9
ja 0x40099a
mov rdx, qword ptr [rax*8 + 0x6010A0]
cmp qword ptr [rax*8 + 0x6010A0], 0
je 0x40099a
jmp 0x400986
'''
...
print("now the second cave")
encoded = asm(second_cave, vma=0x400B9C)
print(encoded.hex(b' '))
```

Esentially, the same thing, checking the index and jumping our early if the value of `ptr + index` is null.

Now, after applying the patches, we can go in *Edit ➡️ Patch Program ➡️ Apply patches to input file*. 

The server wants us to b64 encode the binary before we send it. At first, I tried just copy-pasting it b64 encoded but that would fail, so I ended up scripting it (we're doing a pwn challenge here, after all...)

Then, I got the flag!

![challenge-screenshot](flag.png#center)

## The exploit

```python
from pwn import *
import base64

context.arch = 'amd64'
cyberedu = 'host8.dreamhack.games:10149'

ip, port = cyberedu.split(':')
port = int(port)


if args.REMOTE:
    p = remote(ip, port)
else:
    p = elf.process()
    

#add size -1 = x250 size shcnk
#la free, adauga un check de cv
#si la show, adauga check 
# &ptr + v0[0] = 0;
#se scrie in 0x6010A0 (ptr)

#double free, oob(?)ce oob lol

#am uitat, da null la rdi
#ah si bounds - check if 0 <= rax <= 9
#very cool ja verifica unsigned si valorile negative ies din problema
#rax gets clobbered by free so save it smwhere
first_cave = '''
cmp rax, 9
ja 0x400948
mov rdi, qword ptr [rax*8 + 0x6010A0]
cmp qword ptr [rax*8 + 0x6010A0], 0
je 0x400948
mov r15, rax
call 0x400640
mov qword ptr [r15*8 + 0x6010A0], 0
jmp 0x400948
'''

second_cave = '''
cmp rax, 9
ja 0x40099a
mov rdx, qword ptr [rax*8 + 0x6010A0]
cmp qword ptr [rax*8 + 0x6010A0], 0
je 0x40099a
jmp 0x400986
'''

#pick addr in IDA -> click edit->patch->assemble on a random x section
#then give it name loc_addr 
#edit->patch->assemble on intruction to jmp loc_addr
#edit->patch->edit bytes->paste instruction bytes. (16 at a time)
# our caves
encoded = asm(first_cave, vma=0x400B50)
print(encoded.hex(b' '))
print("now the second cave")
encoded = asm(second_cave, vma=0x400B9C)
print(encoded.hex(b' '))

#now , just must find the oob...
#in show/free, idx is not checked to be anything
#it must be < 10 or sth
#The patched binary must have the same I/O values as the original binary.
#when we re asked to show a bad value, do we print Data: (emprty)? currently js nothing
#wc -c  shows file

with open('./originality', 'rb') as f:
    enc = base64.b64encode(f.read())
    
p.recvuntil(b'\n')
p.send(enc)

p.interactive()
```

---

As always, the full code can be found on my GitHub 
**[here](https://github.com/irinasusca/ctf-writeups/blob/main/dreamhack/pwn_patch_1.py)**.
