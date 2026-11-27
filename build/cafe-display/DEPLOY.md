# Putting the Café Display on a server

This folder is everything the café display needs: the server, the kitchen screens, the self-order kiosk, the menu editor, fonts, photos, the menu and the manager PIN. Orders start empty.

## What the server needs

- **Node.js 18 or newer.** Nothing else is installed. There are no packages and no `npm install`.
- **One open port** (8080 by default).
- **Write access to the `data` folder.** Orders, the menu and the PIN are saved there.

## Windows server or PC

1. Copy this folder onto the machine, for example to `C:\CafeDisplay`.
2. Install Node.js (LTS) from https://nodejs.org if it isn't already installed.
3. Double-click **Start Kitchen Display.bat**. Keep that window open.
4. When Windows asks, allow Node.js on **Private networks**.

**To start it automatically when the machine turns on:**
1. Open **Task Scheduler** and choose **Create Task**.
2. Under **Triggers**, add **At startup**.
3. Under **Actions**, choose **Start a program**: `node`, with arguments `server.js` and "Start in" set to the folder.
4. Tick **Run whether user is logged on or not**.

## Linux server

```bash
# upload cafe-display.zip, then:
unzip cafe-display.zip -d /opt/cafe-display
cd /opt/cafe-display
node server.js            # or: PORT=80 node server.js
```

To keep it running and start it on boot, save this as `/etc/systemd/system/cafe-display.service`:

```ini
[Unit]
Description=Cafe Display
After=network.target

[Service]
WorkingDirectory=/opt/cafe-display
ExecStart=/usr/bin/node server.js
Environment=PORT=8080
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

Then run:

```bash
sudo chown -R www-data /opt/cafe-display/data
sudo systemctl enable --now cafe-display
```

Check it with `systemctl status cafe-display`.

## Addresses

Replace `SERVER` with the server's address:

| Screen | Address |
|---|---|
| Kitchen screens (BOH, FOH, Food run, Drinks run) | `http://SERVER:8080/` |
| Self-order kiosk | `http://SERVER:8080/order` |
| Menu editor (managers) | `http://SERVER:8080/manage` |

To use a different port, set `PORT` before starting, for example `PORT=9000 node server.js` (Linux) or `set PORT=9000` then `node server.js` (Windows).

## Manager PIN

The PIN is the one set before this folder was built. It's stored scrambled in `data/manager-pin.json`. To reset it, delete that file and restart, and the next manager to open Setup or the menu editor sets a new one.

## Backups

Everything that changes lives in the `data` folder. Copy it somewhere safe regularly:
- `orders`: the current service
- `archive`: past services and previous menus
- `menu.json`: the menu as edited by managers
- `out.json`: what's out of stock
- `manager-pin.json`: the PIN
- `order-number.json`: the last order number

## Security: please read

This system is built for a **private café network**:
- **Anyone who can reach the address** can see orders and bump, recall or add them. Only manager actions need the PIN: the menu, Setup, Out of stock and Clear service.
- It uses plain `http`, not `https`.

**Do not put it straight on the public internet.** If the server is reachable from outside the café, restrict it first:
- Only allow the café's network through the firewall, or reach it over a VPN.
- If it must go online, put it behind a web server that adds `https` and a login (for example nginx or IIS with access control).
- Check with Tesco IT before running it on store or company equipment or networks.
