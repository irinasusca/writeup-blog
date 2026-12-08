+++
date = '2026-08-29'
draft = true
title = 'DLL Injectors'
ShowToc = true
tags = ["Materials"]
+++

If you don't know about WinAPI you can [check out this other post I made]().

I was curious about different techniques that injectors use to load DLLs into different processes; so I did some research and this is what I found:

## CreateRemoteThread + LoadLibrary (Usermode)

This is pretty straightforward; You have an `injector.exe` and want to inject a `test.dll` into `game.exe`. So how can you do this? 

Well, using `CreateRemoteThread` you can create threads inside another process, and you can give it as parameters a start address and an argument. So you can create a thread of `game.exe` through `injector` and inside that tread call `LoadLibraryA` (load library as ASCII string).

For this you also need to have written the "test.dll" string somewhere in the game's memory. 

- `OpenProcess`

- `VirtualAllocEx` to allocate small buf inside game

- `WriteProcessMemory` to write the path to the DLL

- `CreateRemoteThread` pointing to `LoadLibraryA` with the buf address as argument.

Obviously no use case after 2010, this is very observable.

[threathunterplaybook.com](https://threathunterplaybook.com/hunts/windows/180719-DLLProcessInjectionCreateRemoteThread/notebook.html)

[example project](https://github.com/Arvanaghi/Windows-DLL-Injector/blob/master/Source/DLL_Injector.c)

[vid](https://www.youtube.com/watch?v=eLSpda2f28c)

## Manual Mapping



## BYOVD

[bitdefender article](https://techzone.bitdefender.com/en/tech-explainers/what-is-bring-your-own-vulnerable-driver--byovd-.html)
