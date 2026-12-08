/** Re-export parse helpers from synced app src for Vercel deploys. */
export {
  isSyntheticIntakeBarcode,
  parseIntakeNutritionText,
  parseIntakeOriginsText,
  splitIntakeLines,
} from '../truescan-src/productIntake/handoffParse';
