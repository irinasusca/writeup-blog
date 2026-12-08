+++
date = '2026-06-25'
draft = true
title = 'Windows Malware Analysis'
ShowToc = true
tags = ["Materials"]
+++


## Why

## The Registry

Here is a nice [article](https://specterops.io/blog/2022/10/31/the-defenders-guide-to-the-windows-registry/?source=rss----f05f8696e3cc---4#underlying-technology).

Also [here](https://rioasmara.com/2025/05/30/registry-shenanigans-how-malware-hides-in-plain-sight/).

>     A central hierarchical database used in Windows 98, Windows CE, Windows NT, and Windows 2000 used to store information that is necessary to configure the system for one or more users, applications, and hardware devices.
>
>   The Registry contains information that Windows continually references during operation, such as profiles for each user, the applications installed on the computer and the types of documents that each can create, property sheet settings for folders and application icons, what hardware exists on the system, and the ports that are being used.

It's actually just a lot of files that hold data on the disk.

With Credential Access in mind, the **LSASS** is also important.

**LSASS** = Local Security Authority Subsystem Service (lsass.exe)

- core windows process responsible for authentication and the security policy on the devices

- verifies your password when you log in

- handles password changes

- holds the credentials in memory!!!

The LSASS stores its list of Security Packages in the registry.

Anyways, the registry is often attacked because of all the opportunities it provides for malicious guys.


### Diving into internals

The one that loads the files that form the registry is the **Congfiguration Manager** (a subsystem in charge of editing and organizing the registry).

This is why a lot of kernel level registry calls have the CM prefix (for example, *CmCreateKey*).

---

The structure of the registry is that of a tree; each node is considered a *key*, which can have its own *subkeys* and entries called *values*.

There are 5 main *root keys* at the top of the database:

- HKEY_CLASSES_ROOT (HKCR)

    - stores file associations 
        
    - decides what program will open a file type (icon, description, command to run) through keys
    
    - stores **COM** (Component Object Model) object registrations 
    
        - that means reusable software components that programs share
        
    - not a standalone hive, merges *HKLM\Software\Classes* and *\HKCU\Software\Classes* 

- HKEY_LOCAL_MACHINE (HKLM)

- HKEY_USERS

- HKEY_CURRENT_USER (HKU)

- HKEY_CURRENT_CONFIG

A **hive** is the biggest organizational unit for the registry; so each one of these root branches is called a hive officially by Microslop:

- HKEY_CURRENT_CONFIG

- HKCU

- HKLM\SAM

- HKLM\Security

- HKLM\Software

- HKLM\System

- HKEY_USERS\DEFAULT

### Interacting with the Registry

These are what I thought were the most notable:

- Graphical Registry Editors, **RegEdit.exe**

- Command Line Registry Editors (powershell, CMD.exe, reg.exe)

- .REG File interaction

- Windows API Interaction

    - RegCreateKey
    
    - RegSetValue
    
    - RegEnumValue
    
    - RegQueryValue
    
    - RegConnectRegistry
    
While we're here, what confused me analyzing API calls was the **WOW64** when looking through API calls. It stands for *Windows 32-bit on 64-bit* and is the 64 bit -> 32 bit compatability layer. 

So 64 bit programs will use *C:\Windows\System32* while 32 bit ones will get redirected to *C:\Windows\WOW64*. So... backwards...

And interestingly, when a 32 bit program tries to write to *HKLM\Software*, it will get redirected to *HKLM\Software\WOW6432Node*. 

And [here](https://malapi.io/) is an amazing resource for diagnosing these API calls. 
