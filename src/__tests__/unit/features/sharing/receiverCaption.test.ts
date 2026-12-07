import { buildReceiverCaption } from '../../../../features/sharing/receiverCaption';

describe('receiver caption (SH-16)', () => {
  test('minimal link caption: product · Rveel + one URL', () => {
    const caption = buildReceiverCaption({
      productName: 'Fresh Basil Pesto',
      section: 'Rveel Score',
      summary: 'Rveel Score 60/100\nBody 11/25',
      url: 'https://truscoreapi.vercel.app/barcode/9417606000470?ctx=truScore&ref=sh_x_abc',
    });
    expect(caption).toBe(
      ['Fresh Basil Pesto · Rveel', '', 'https://truscoreapi.vercel.app/barcode/9417606000470?ctx=truScore&ref=sh_x_abc'].join(
        '\n'
      )
    );
    expect(caption).not.toContain('See what Rveel');
    expect(caption).not.toContain('Open in Rveel');
    expect(caption).not.toContain('60/100');
    expect(caption.match(/https:\/\//g)).toHaveLength(1);
  });

  test('optional note sits above the product line', () => {
    const caption = buildReceiverCaption({
      note: 'Worth a look',
      productName: "Barker's THREE BERRY jam",
      section: 'Packet Claims',
      url: 'https://truscoreapi.vercel.app/barcode/9414732208565?ctx=packetClaims&ref=sh_y',
    });
    expect(caption).toBe(
      [
        'Worth a look',
        '',
        "Barker's THREE BERRY jam · Rveel",
        '',
        'https://truscoreapi.vercel.app/barcode/9414732208565?ctx=packetClaims&ref=sh_y',
      ].join('\n')
    );
  });
});
