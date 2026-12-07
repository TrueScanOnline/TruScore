import {
  COMBINED_IMAGE_PLUS_URL_SUPPORTED,
  handoffIncludesDeliveredUrl,
  imageOnlyShareAsyncOutcome,
} from '../../../../features/sharing/shareHandoffSemantics';

describe('shareHandoffSemantics (SH-15)', () => {
  it('does not treat image-only handoffs as delivering a URL', () => {
    expect(handoffIncludesDeliveredUrl('image')).toBe(false);
    expect(handoffIncludesDeliveredUrl('link')).toBe(true);
    expect(handoffIncludesDeliveredUrl('copy')).toBe(true);
    expect(handoffIncludesDeliveredUrl('platform')).toBe(true);
  });

  it('does not record shareAsync return as proven delivery', () => {
    expect(imageOnlyShareAsyncOutcome()).toBe('unknown');
    expect(imageOnlyShareAsyncOutcome()).not.toBe('shared');
  });

  it('does not claim combined image-plus-URL via existing Expo Go facilities', () => {
    expect(COMBINED_IMAGE_PLUS_URL_SUPPORTED).toBe(false);
  });

  it('ShareModal wires honest has_url for representation events', () => {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const source = fs.readFileSync(
      path.join(__dirname, '../../../../components/ShareModal.tsx'),
      'utf8'
    );
    expect(source).toContain('handoffIncludesDeliveredUrl(args.intent)');
    expect(source).toContain('imageOnlyShareAsyncOutcome()');
    expect(source).toContain('has_url: false');
  });
});
