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

Open the app, log in, and paste the token in the **ऑनलाइन जोड़ें · Connect** box. It stays on that device only. To change it later: **Stock → इस डिवाइस का कनेक्शन बदलें**.

Keep the token private, like a password. It can only touch `billing-data`. If a phone is lost, delete the token on GitHub and make a new one.

**Moving old data online:** a device that used the earlier offline version is asked once whether to send its old stock and bills online. This only works while the online data is still empty, so nobody's data gets overwritten.

## Logins

Set in `js/config.js` → `USERS`. Each login's name is printed on the bills it makes (बिल बनाया · Billed by).
This is only a screen lock: anyone who reads the code can see the passwords. The real protection for the data is the token.

Shop name, address, contacts and units are in the same file.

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
