# Use the app from your phone or on a server

The app listens on its own computer only. A private tunnel brings it to your other devices, with HTTPS, and a password keeps everyone
else out. For a phone on the same Wi-Fi there is also a quick link with a QR code, under **Settings > Phone and remote**. It is not encrypted,
so leave it off on a server.

```
Your phone  ->  Tailscale (private, HTTPS)  ->  the app on your computer  ->  the model on your computer
```

The computer or server has to be on, with the app started. A phone can neither start the app nor turn it off.

## 1. Choose where it runs

| Where | Works | Note |
| --- | --- | --- |
| Your own PC | Yes | The best choice, because it has your graphics card. It has to be on. |
| Home server with Ubuntu, Debian or Windows Server | Yes | Quick answers need a graphics card. Without one, use small models. |
| Docker on a Linux server | Yes | The agents are locked into a container. See [Docker](#docker). |
| Hostinger VPS, or another rented server with full access | Yes, slowly | See [Hostinger](#hostinger). |
| Heroku, Vercel, Netlify | No | They delete large files or stop programs after minutes. |

## 2. Install it

You need [Node.js](https://nodejs.org) 20 or newer and git.

**Windows and Windows Server**

```powershell
git clone https://github.com/1Clide1/Local-AI-Agent-Tool.git local-ai
cd local-ai
npm install
npm start
```

**Ubuntu and Debian**

Make a user for the app, so that it never has administrator rights. `bubblewrap` and `socat` close off the commands of the agents: they can
then only change the chosen folder and cannot see the app's passwords.

Ubuntu 24.04 does not let `bubblewrap` work until you add its own profile:

```bash
sudo apt install -y apparmor-profiles
sudo cp /usr/share/apparmor/extra-profiles/bwrap-userns-restrict /etc/apparmor.d/
sudo apparmor_parser -r /etc/apparmor.d/bwrap-userns-restrict
```

The app tests this when it starts and says in its messages whether commands are closed off.

```bash
sudo apt update && sudo apt install -y git libgomp1 bubblewrap socat
sudo adduser --disabled-password --gecos "" agent
sudo loginctl enable-linger agent
sudo machinectl shell agent@    # or: sudo -iu agent
git clone https://github.com/1Clide1/Local-AI-Agent-Tool.git local-ai
cd local-ai
npm install
npm start
```

The repository is private, so git asks for your GitHub login. On a server, use a
[deploy key](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys) that can only read this repository.

## 3. Set a password

On a computer with a screen: open the app, then **Settings > Phone and remote**.

On a server without a screen:

```bash
npm run password
```

Use at least 12 characters that you use nowhere else. After five wrong tries the app makes everyone wait, longer each time. You can also ask for
a code from an authenticator app.

## 4. Connect with Tailscale

1. Install [Tailscale](https://tailscale.com/download) on the computer and on your phone, and sign in to the same account on both.
2. On the computer, run:

   ```bash
   tailscale serve --bg 4317
   ```

   It shows an address such as `https://my-pc.tail1234.ts.net`. The first time, it may ask you to turn on HTTPS for your account.
3. Add that address without `https://` in **Settings > Phone and remote**, or with `npm run password`.
4. Open the address on your phone and sign in.

Use `serve`, **never `funnel`**. Funnel would show the login to the whole internet.

If you use the app's own HTTPS certificate on the computer, the command is `tailscale serve --bg https+insecure://localhost:4317`.

## 5. Put it on your home screen

- **iPhone and iPad:** in Safari, tap **Share**, then **Add to Home Screen**. Open the app from there, then turn on **Settings > Notifications**. iOS
  only offers notifications to apps on the home screen (iOS 16.4 or newer).
- **Android:** in Chrome, open the menu and tap **Install app** or **Add to home screen**.

## 6. Start it with the server

```bash
npm run service
```

Linux gets a service of your own user, and Windows a task that runs when you sign in. `npm run service -- --print` only shows what it would set up, and
`npm run service -- --remove` takes it away.

Agents that worked when the app or the server stopped go on by themselves as soon as the app runs again. Closing the browser does not stop them at all.

## Docker

You need [Docker](https://docs.docker.com/engine/install/) with Compose on a Linux server, and a Tailscale account with
[HTTPS turned on](https://tailscale.com/kb/1153/enabling-https).

```bash
git clone https://github.com/1Clide1/Local-AI-Agent-Tool.git local-ai
cd local-ai
docker compose up -d --build
docker compose logs tailscale
```

1. Open the link from the last command and sign in to Tailscale. The server then appears as `ai-agent` in your account.
2. Set the password. For the address, enter the full name of `ai-agent` from Tailscale, such as `ai-agent.tail1234.ts.net`:

   ```bash
   docker compose exec app node dist/server/access/setPassword.js
   docker compose restart app
   ```
3. Open `https://ai-agent.tail1234.ts.net` on a device with Tailscale, sign in and download a model.

Agents work in the folder `/projects`. To update, run `git pull` and `docker compose up -d --build`. Chats, models and settings stay.
With an NVIDIA card and the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html), use
`docker compose -f compose.yaml -f compose.gpu.yaml up -d --build`. That part is not tested.

**What the container prevents**

- No port of the server is open, so nobody finds the app from the internet.
- The app is not root, has no extra rights, and cannot change its own program.
- Agents only see the container. They cannot reach the server's files or your other Tailscale devices.
- There is no browser inside. The browser's security sandbox needs rights that a safe container does not give, so websites are only read as text.

**What it does not prevent:** commands of the agents can still use the internet, and inside the container they are not closed off from the app's data. The
app refuses commands that name its secrets, but keep "Run commands" on "Ask first". Never add `/var/run/docker.sock` or your home folder to the volumes.

## Hostinger

A Hostinger **VPS** works with the steps for Ubuntu. Web hosting plans do not, because they cannot run programs of your own.

What to expect: VPS plans have no graphics card. The app sees that and turns on low-spec mode below 12 GB of RAM.

- Only small models with about 2 billion parameters are quick enough. Take a plan with at least 8 GB of RAM.
- **Hostinger slows the server down** when the processor is busy for [more than 180 minutes](https://www.hostinger.com/support/6899741-what-is-the-cpu-use-limit-for-vps),
  and also when its [CPU credits](https://www.hostinger.com/support/how-cpu-credits-work-on-hostinger-vps/) are used up. A model keeps the processor fully busy while it writes, so give the agents short goals.
- The Docker Manager in Hostinger's panel takes a link to a public file. This repository is private, so clone it on the server with a deploy key and use
  the steps for [Docker](#docker).
- Ports that Docker opens can get past the firewall inside the server. This setup opens none, so do not add `ports:` to `compose.yaml`.
- The main agent works alone, without a browser, pictures or videos.
- No window for logins, because a VPS has no screen.
- Your chats and files are on a computer that belongs to someone else.

Close every port except SSH in Hostinger's firewall. The app needs none, because the tunnel goes out from the server.

## Another proxy instead of Tailscale

Caddy or nginx also work if the proxy runs on the same machine, uses HTTPS, and passes the original host name on:

```nginx
location / {
    proxy_pass http://127.0.0.1:4317;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_read_timeout 1h;
}
```

The login is then open to the internet, so also turn on the code from your phone. A private tunnel is safer.

## What protects you

| Danger | Protection |
| --- | --- |
| Strangers find the app | It only listens on its own machine. Other addresses are refused unless you added them. |
| Someone guesses the password | Longer and longer waits, and a code from your phone if you want. |
| Another website uses your login | Requests have to come from the app's own page, and the cookie is never sent for other websites. |
| A website tells the agents what to do | Text from websites is marked as information. If it looks like orders, every action asks you again. Sub-agents that read the web have no files and no commands. |
| A website attacks the browser | Pages open with the browser's security sandbox on, without your cookies. If the sandbox cannot start, no browser is used. |
| A website leads the app into your network | Addresses of the home network, of Tailscale and of the secret services of rented servers are refused, also after redirects. |
| Agents go too far | Deleting, installing, publishing and similar actions always ask. **Stop all agents** ends everything, and **Undo changes** brings the folder back. |
| Agents see passwords | The app's own secrets are blocked, and keys in the environment are not passed on. |
| You want to know what happened | **Settings > Agents > What the agents did** |

No app can recognise every trick on a website. Give the agents a folder of their own, keep nothing private in it, and leave "Run commands" on
"Ask first" when they work with websites you do not know. **On Windows, commands cannot be closed off**, so this matters even more there.
