+++
date = '2026-07-08'
draft = false
title = 'ssh'
ShowToc = true
tags = ["Materials"]
+++


## Why

transfering files through ssh, vms.

## set up

to start ssh service on linux:

`sudo systemctl start ssh`

to have it enable automatically at boot:

`sudo systemctl enable ssh`

to check the status of it:

`sudo systemctl status ssh`

## connect

to connect from another device:

`ssh irina@ip`

this will connect to port 22, exchange cryptograhpic stuff and start an encrypted session.

## transfer (copy) files

upload a file:

`scp file.txt irina@ip:location`

download a file:

`scp irina@ip:location local_location`

for VMs, which is what I made this for, you're going to need your virtual LAN; specifically `192.168.122.1`

## details

[source](https://www.ssh.com/academy/ssh/public-key-authentication)

there are two ways in which you can use ssh:

1. password based

this is pretty self explanatory, connect, input password, there you are.

but some people think this is too bothersome.

2. public key based

you have two keys:

- private key, `id_ed25519`

- public key, `id_ed25519.pub`

the reason they're named that is after the `ed25519` cryptograhpic algorithm used; a specific elliptic curve signature scheme based on Curve25519. 

the number comes from the prime it's built on, `2^555 - 19`.

so your keys are named after the algorithm they're built on (e.g. `id_rsa`).

you can generate them with either

`ssh-keygen`

or

`ssh-keygen -f cheita`

for a specific name; both will generate a private-public key pair.

this, for safety reasons, is encrypted with a passphrase. so someone with access to your computer wouldn't be able to just copy it.

now, if you want to connect via public key (that's just like what github uses, for example), you need to share your generated public key with the server.

to exchange it, you would have to run

`ssh-copy-id irina@ip`

and log in with your password.

it will read your public key from `~/.ssh/`, and create (if needed) an `~/.ssh/authorized_keys` to add your key to.

and that's pretty much it.

a sidenote for myself:

i had to add there two lines in my `~/.zshrc`:

```bash
export SSH_ASKPASS=/usr/bin/ksshaskpass

export SSH_ASKPASS_REQUIRE=prefer
```

alright, so this is a little weird.

usually ssh prompts you for the password in the terminal. however, in some cases, when done through GUI, there isn't any available.

that's why its going to run *ksshaskpass* which is an AskPass program that will display a dialog box.

and the second line, *prefer*, means to prefer using the GUI over the terminal.

i don't think these are necessary anymore; it was related to handlnig the ssh agent, related to these lines

```bash
# ==========================================
# SSH Agent (safe single instance)
# ==========================================

if ! pgrep -u "$USER" ssh-agent >/dev/null; then
    eval "$(ssh-agent -s)" >/dev/null
fi

ssh-add -l >/dev/null 2>&1 || ssh-add ~/.ssh/id_ed25519 >/dev/null 2>&1
```

which were checking whether there is an agent up and running, and if not, setting one up. 
