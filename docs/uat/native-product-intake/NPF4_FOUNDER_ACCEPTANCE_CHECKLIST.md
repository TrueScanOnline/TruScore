# NPF4 isolated UAT — founder acceptance checklist

Backend: set `EXPO_PUBLIC_BACKEND_URL` to the isolated deployment URL below.  
Metro: from `C:\Rveel-W5-NPF4-20261210` run:

```text
npx expo start -c --port 8082
```

Scan the Expo Go QR for **port 8082 only** (do not use founder Metro on the default port).

## Checklist

1. Scan a confirmed unknown product  
2. Open **Add this product**  
3. Capture photos + ingredients/nutrition  
4. Submit → durable receipt + confetti once  
5. Force-close app  
6. Founder Gate 2 approve with full findings (`NPF4_FOUNDER_REVIEWER_PROCEDURE.md`)  
7. Wait for worker/cron on isolated backend  
8. Reopen → receipt status restores; no fabricated Product Page/score  

## Staging OFF write credentials

Identity **reads** against `world.openfoodfacts.net` work with documented basic auth.  
Product **creates** returned HTTP 403 with `off`/`off`. Register a staging OFF account and set `NPF_OFF_STAGING_USER_ID` / `NPF_OFF_STAGING_PASSWORD` on `truscoreapi-npf4-uat` only.
