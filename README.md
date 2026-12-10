# Sahu Billing

Billing app for **Sahu Motor Rewinding Workshop & Electricals**. For shop staff.

- **बिल / Billing**: type an item number or name. A list with photos appears; pick one and the name, price and photo fill in. Makes a PDF on the shop's own bill form, then send it on WhatsApp, share the PDF, download or print it.
- **स्टॉक / Stock**: photo grid of items with stock left. Tap an item to change it. Stock goes down with every bill.
- **बिक्री / Sales**: today's and this month's sales, every bill grouped by day, searchable. A cancelled bill puts its items back in stock.

## Use it on a phone like an app

Open the website in Chrome, then **⋮ → Add to Home screen / Install app**. It opens full screen, and once opened it also works without internet.

## Quick keys on a computer

- **Enter** moves to the next box: item number → quantity → next line.
- **↑ ↓** move through the suggestions, **Enter** picks one.
- **Ctrl + Enter** makes the bill.

## Put it online (GitHub Pages)

In the repository: **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**.
After a minute the app is at `https://<username>.github.io/<repository>/`.

## Login

ID `sahu`, password `sahu123`. Change them in `js/config.js`.
This is only a screen lock: anyone who reads the code can see the password.

## Where the data is

Inside the browser of the phone or computer you use. It is not shared between devices.
Use **Stock → Backup** every week. **Restore** loads a backup on another device.

## Run on your computer

    python -m http.server 4500

Then open http://localhost:4500

## Check the calculations

    node --test
