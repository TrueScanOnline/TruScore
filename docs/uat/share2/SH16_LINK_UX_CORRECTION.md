# SH-16 — Final recipient-facing SHARE link UX correction

**Checkpoint:** `1e4a0cbc0a227e18436c9f3aa2709e79f876b85f`  
**Final SHA:** `e5cb9837f8c5b16e2c69b6e675f354323cb708b1`  
**Vercel:** `dpl_HXFXpnkC46BYF2GobekqgsLu9yAd` (rollback `dpl_9eRkWZocYEHvfKqtTiXxvQbGjsCc`)  
**Classification:** GREEN presentation (caption, URL query surface, OG title/description). No scoring / Claims / Evidence Authority changes.

## Changes

1. **Caption** (`receiverCaption.ts`): optional note + `{Product} · Rveel` + one HTTPS URL. No marketing paragraphs, scores, claims lists, or hashtags.
2. **Share.share payload** (`ShareModal`, platforms, `ShareService.shareNative`): message only — no `title` (was appearing as “Share product link” in Messages), no separate `url` when already in caption.
3. **URL** (`shareUrl.ts`): outbound emits `ctx` + opaque `ref` only. UTM/`src` omitted on new shares; still accepted on legacy inbound links. `createShareId` uses 8-byte entropy.
4. **OG / landing meta**: `og:title` / `twitter:title` use product-first `{name} · Rveel` (context variants keep context in title). Descriptions invite explore without publishing scores. On-page teaser headline unchanged. Branded OG PNG unchanged.

## Preserve

- Prepare → Review → Choose app & share
- Image-first default / Post a card image
- `/barcode/{barcode}` + App Links backwards compatibility
- Public teaser fail-closed (no scores on OG/web)

## Verification targets

- Fresh Basil Pesto `9417606000470`
- Barker’s Three Berry Jam `9414732208565`
- One NR product

Receive destinations: WhatsApp, Google/Apple Messages — capture screenshots when accounts available; otherwise mark **NOT TESTED**.
