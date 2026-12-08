+++
date = '2026-08-29'
draft = true
title = 'WinAPI'
ShowToc = true
tags = ["Materials"]
+++

## Types

Aside from the forward `BYTE`, `WORD`, `DWORD` and `BOOL` (actually `int`) we also have:

- `HANDLE` which is an OS managed object, like a process, thread, file, event, registry key and so on. This is a reference to an OS resource. Like a cooler pointer.

- `HMODULE` is a loaded module inside a process, like an executable or a DLL. They each have a location inside the process' virtual address space. With `GetModuleHandle` you can get information about an instance. (H stands for HANDLE here)

- `HINSTANCE` is used for an instance of an executable/module so pretty much the same thing as the one above.

- `LPVOID` which stands for `LP` (long pointer) `VOID`. So `void*`.

- `LPCVOID` is the same but add constant to it (`const void*`).

- `LPSTR` is `char*`

- `LPCSTR` is `const char*`

- `LPWSTR` is `wchar_t*` (wide character equivalents, I covered them somewhere)

- `LPCWSTR` is `const wchar_t*`

- `LPARAM` and `WPARAM` are extra information about a mesaage box, they can hold about anything. Here the `W` stands for `WORD`, `D` for `DWORD`.

Basically all of them use prefixes that explain what they are.

Like `HWND` is a handle to a Window, `HDC` is a handle to a device context, 

And now something about `WINAPI`. It's a calling convention macro, like `__stdcall` and `__cdecl`. An example is this type:

```c
typedef int (WINAPI* LPFN_MBA)(DWORD);
```

And this function:

```c
BOOL WINAPI Function(
    DWORD val
);
```

It's a `WINAPI` calling convention function with a `DWORD` param and a `BOOL` return.

Anyways on x64 it doesn't make much of a difference since it's all pretty much standardized. But not on x32. 

Conventionally, `__cdecl` is the C calling type, which means the called pushes the arguments on the stack, calls the function and cleans the arguments after.

But `__stdcall` specifies the callee has to clean the arguments, not the caller. This one is the most similar to `WINAPI` (on 32 bit if it isn't obvious).

And `__fastcall` means using registers for some arguments. On x32 MSVC, they are `ECX` and `EDX`.

---

system("cls") clear the screen

GetLastError() and convert to string

## Mapping files

[official docs](https://learn.microsoft.com/en-us/windows/win32/memory/file-mapping)

Essentially maps the file's contents in the process' virtual address space so you can reach it through a HANDLE. A *file view* is the portion of virtual address space a process uses to access the file's contents.

So if a file is really big, you can just use a view, that doesn't necessarily map the whole thing at once (although it can). If it needs to process data from a different part of the file, it unmaps the current file view and creates a new one.

First step, `CreateFileA` to open an existing file or create a new one (old `Win32` api design...). Then `CreateFileMappingA`, then `MapViewOfFile` to get the actual file, and cast that as a char pointer to view contents.

## Allocating memory

For this you can use `VirtualAlloc` which is different from `malloc`. It allocates a page size. If you want something smaller use `HeapAlloc`. 

`VirtualAlloc` can specify the address in memory to allocate at. Kind of like `mmap`. To free call `VirtualFree`. 

There is also `VirtualProtect` like `mprotect`.
