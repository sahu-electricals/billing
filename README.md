# Sahu Billing

Billing app for **Sahu Motor Rewinding Workshop & Electricals**. For shop staff.

- **बिल / Billing**: type a material code or name. A list with photos appears; pick one and the name, unit, price and photo fill in. Choose cash / UPI / credit, add a discount if any, and make the bill. Send it on WhatsApp, share the PDF, download or print it.
- **स्टॉक / Stock**: photo grid of items with material code, price, unit and stock left. Stock goes down with every bill.
- **बिक्री / Sales**: today's and each month's sales, every bill grouped by day, searchable. A cancelled bill stays in the list marked रद्द, its items go back to stock, and its number is never used again.

## Everyone sees the same data, live

Stock and bills are saved in a **private GitHub repository** (`sahu-electricals/billing-data`), not on the phone. Every login on every device sees the same stock and the same bills. Changes from others show up within about 15 seconds.

**Two people billing at the same moment** still get bill numbers one after the other (1, 2, 3 …), never the same number twice and none skipped. Each save (a bill, a cancel, a stock change) is one GitHub commit that only goes through if nobody else saved in between. If someone did, the app reads their change and does the save again on top of it. Stock is checked inside that same save, so two people can't both sell the last piece without being warned.

If someone changed or sold an item while you had its edit screen open, saving is refused instead of overwriting their change. Open it again and you'll see the new numbers.

## One-time setup

**1. Create the data repository** (once, by the owner)

github.com → **New repository** → name `billing-data`, owner `sahu-electricals`, **Private** → Create. Leave it empty; the app fills it in.

**2. Create a token** (once, by the owner)

github.com → your photo → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**

- Name: `sahu billing`
- Expiration: up to 1 year (put a reminder to renew it)
- Resource owner: `sahu-electricals`
- Repository access: **Only select repositories → `billing-data`**
- Permissions → Repository permissions → **Contents: Read and write**. Nothing else.

Copy the token (starts with `github_pat_`).

**3. Connect each phone / computer** (once per device)

Open the app, log in **with the master password**, and paste the token in the **ऑनलाइन जोड़ें · Connect** box. It stays on that device only. To change it later: **Stock → इस डिवाइस का कनेक्शन बदलें**.

Keep the token private, like a password. It can only touch `billing-data`. If a phone is lost, delete the token on GitHub and make a new one.

**Moving old data online:** a device that used the earlier offline version is asked once whether to send its old stock and bills online. This only works while the online data is still empty, so nobody's data gets overwritten.

## New devices: just log in

After the owner's first device is connected, no other device needs the token: log in with the staff (or master) password and it connects by itself.

How: `access.json` on this website holds the token **encrypted** (AES-256-GCM) with a random shop key, and that key encrypted once with the master password and once with the staff password (PBKDF2-SHA256, 600,000 rounds). The right password opens it; a wrong one opens nothing. Changing the staff password replaces its copy, so the old password stops working on new devices.

For this, the token must be able to write to **both** repositories: `billing-data` and `billing` (Contents: Read and write). It is set up automatically the next time the owner logs in with the master password on a connected device; then set the staff password once more in Settings.

Because the encrypted file is public, a strong staff password matters: at least 8 characters, mixing letters and numbers.

## Logins and passwords

Everyone logs in with **their name** (printed on the bills they make) and a password:

- **Master password**: fixed, built into the app, never shown anywhere in it. Opens the app any time, and is needed the first time a new device is connected. Only the owner has it.
- **Staff password** (secondary): the one you tell your staff. Change it in **Settings → स्टाफ का पासवर्ड**. Changing it needs the **permanent key**. When it changes, everyone logged in with the old one is logged out within about 15 seconds.
- **Permanent key**: fixed, only used to change the staff password. Keep it safe; it is never needed for daily work.

No password is stored anywhere as plain text, only as a salted PBKDF2-SHA256 hash (a one-way scramble). The master password and the key can only be replaced by a developer, by putting new hashes in `js/auth.js`.

## Login history

Every login, wrong-password try and logout is saved in the shop data (`logs/YYYY-MM.json` in `billing-data`), with the name typed, master or staff login, **where the device was**. Staff can only log in with location allowed and switched on; a refused try is recorded. The master password still works without location, so the owner is never locked out, and the device: phone or computer, model (Android Chrome tells it), system, browser, screen size and a device ID made once per browser. Passwords are never saved. A device that isn't connected or is offline keeps its records and sends them later. The owner sees the latest 100 in **Settings → लॉगिन रिकॉर्ड** (only with a master-password login).

## Settings

**Settings → बिल का डिज़ाइन** changes the bill for everyone: logo, shop name, address, the two "what we sell" lines, an extra line (GSTIN etc.), up to 6 contacts, colours, which columns to show (code, unit, amount in words) and the small texts. A preview shows the bill while you type. **Save** stores it online; every device uses it from the next bill.

A new logo shows in the app, the PDF and prints. The page customers open from WhatsApp shows the shop details and colours from Settings but the logo built into the website.

## Use it on a phone like an app

Open the website in Chrome, then **⋮ → Add to Home screen / Install app**. It opens full screen.

## Quick keys on a computer

- **Enter** moves to the next box: code → quantity → next line.
- **↑ ↓** move through the suggestions, **Enter** picks one.
- **Ctrl + Enter** makes the bill.

## Put it online (GitHub Pages)

In this repository: **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**.

## For developers

    node --test                       # calculations + the GitHub save logic against a fake GitHub
    node tools/mock-github.mjs 4610   # fake GitHub for trying the app without a real token

To use the fake GitHub in the browser: in the console run `localStorage.setItem("sahu.apiBase", "http://127.0.0.1:4610")`, reload, and connect with the token `test-token`.
