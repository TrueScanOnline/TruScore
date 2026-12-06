import { buildReceiverCaption } from '../../../../features/sharing/receiverCaption';

describe('receiver caption', () => {
  test('SH-14 compact caption: note, product·context, curiosity line, one URL', () => {
    const caption = buildReceiverCaption({
      note: 'Worth a look',
      productName: 'Tomatoes Mexican Style',
      section: 'Nutrition',
      summary: 'Per 100 g\nEnergy 22 kcal\nBody 11/25',
      url: 'https://truscoreapi.vercel.app/barcode/9400547009879?ctx=nutrition&src=native&ref=sh_x',
    });
    expect(caption).toBe(
      [
        'Worth a look',
        '',
        'Tomatoes Mexican Style · Nutrition',
        'See what Rveel shows for this product.',
        '',
        'https://truscoreapi.vercel.app/barcode/9400547009879?ctx=nutrition&src=native&ref=sh_x',
      ].join('\n')
    );
    expect(caption).not.toContain('Open in Rveel');
    expect(caption).not.toContain('Body 11/25');
    expect(caption.match(/truscoreapi\.vercel\.app/g)).toHaveLength(1);
  });

  test('omits score and packet lists even when a summary is supplied', () => {
    const caption = buildReceiverCaption({
      productName: "Barker’s THREE BERRY jam",
      section: 'Packet Claims',
      summary: 'No added preservatives\nClaims 15/25',
      url: 'https://truscoreapi.vercel.app/barcode/9414732208565?ctx=packetClaims',
      includeSummary: true,
    });
    expect(caption).toContain("Barker’s THREE BERRY jam · Packet Claims");
    expect(caption).not.toContain('No added preservatives');
    expect(caption).not.toContain('15/25');
  });
});
