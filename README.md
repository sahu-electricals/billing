# Sahu Billing

Billing app for **Sahu Motor Rewinding Workshop & Electricals**. For shop staff.

- **बिल / Billing**: type an item number and quantity; name, price and photo fill in. Makes a PDF on the shop's own bill form and sends it on WhatsApp.
- **स्टॉक / Stock**: item photo, code, price and quantity. Stock goes down with every bill.
- **बिक्री / Sales log**: who bought what, searchable.

## Put it online (GitHub Pages)

1. Create a new repository on GitHub.
2. Upload everything in this folder to it (`index.html` must be at the top level).
3. In the repository: **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**.
4. After a minute the app is at `https://<your-username>.github.io/<repository-name>/`.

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
