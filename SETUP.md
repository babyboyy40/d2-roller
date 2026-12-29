# D2 Roller: setup

Everything you fill in is marked **YOU FILL IN**.

## 1. GitHub repo (one time)

1. Go to https://github.com/new
2. Repository name: `d2-roller`
3. Visibility: **Public** (free GitHub Pages only works on public repos. No secrets live in the code.)
4. Click **Create repository**. Leave it empty; Claude pushes the code.
5. After Claude pushes: repo **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, folder `/ (root)` → Save**. (Claude will try to switch this on for you.)

Your site address will be: `https://babyboyy40.github.io/d2-roller/`

## 2. Bungie app (one time)

Go to https://www.bungie.net/en/Application → **Create New App**:

| Field | Value |
|---|---|
| Application Name | anything, e.g. `D2 Roller (Colin)` |
| Website | `https://babyboyy40.github.io/d2-roller/` |
| OAuth Client Type | **Confidential** |
| Redirect URL | `https://babyboyy40.github.io/d2-roller/` |
| Scope | ✔ Read your Destiny 2 information (Vault, Inventory, and Vendors)… ✔ Move or equip Destiny gear and other items |
| Origin Header | `https://babyboyy40.github.io` |

Agree to the terms and click **Create New App**. Then note these three values from the app page (**YOU FILL IN** in step 3):

- **API Key**
- **OAuth client_id**
- **OAuth client_secret** (click to reveal). Treat this like a password.

## 3. On your phone

1. Open `https://babyboyy40.github.io/d2-roller/`
2. Tap **Setup**, paste API Key, client_id, client_secret, tap **Save and sign in**.
3. Sign in with Bungie and approve.
4. First load downloads Bungie's item database (big, about a minute). After that it opens fast with a build already rolled.
5. Optional: Share → **Add to Home Screen** for an app icon. If sign-in from the home-screen icon bounces you into the browser, do steps 2 and 3 from the home-screen app once more.

You stay signed in as long as you open it at least once every 90 days.

## What it does

**Randomizer tab:** a build rolled around one of your exotic armor pieces: subclass, aspects, fragments, abilities, 3 of your weapons and armor mods that share keywords with the exotic (Scorch, Jolt, Volatile, grenade, melee…). 🔒 keeps a slot on Reroll. **Equip** moves and equips everything; it only works in orbit or a social space.

**Solid Builds tab:** real Warlock builds that people posted, put together with your gear. Back, Next and Random go through the list, and a gun or armor slot the creator didn't post, or that you don't own the piece for, stays blank. Equip leaves blank slots alone. The **Armor set** card under Weapons shows the set the creator posted. If they posted none, or left slots open, it also shows a set the site suggests from the ones you own. That's only a suggestion: Equip doesn't put it on. To load the list on a device: open the Google Sheet on the **Warlock builds** tab, pick File, Download, Comma Separated Values (.csv), then choose that file in the app. It's stored on your device only, not on the public site.

**Vault tab:** finds duplicate weapons, keeps the copy closest to the community god roll list (same list DIM uses), and lists the rest as junk. Never junked: crafted/enhanced, adept, holofoil, 1,000+ kills. Bungie doesn't allow dismantling through the API, so you delete in game. **Lock keepers** locks everything you're keeping so you can't dismantle it by accident; **Copy DIM search** gives a search you can paste into DIM to see the junk.
