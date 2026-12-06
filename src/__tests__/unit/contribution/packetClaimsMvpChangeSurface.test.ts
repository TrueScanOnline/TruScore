/**
 * PC-02 / PC-03: Packet Claims choice labels and MVP Change surface without Camera/Gallery.
 */
import fs from 'fs';
import path from 'path';
import {
  PACKET_CLAIMS_CHOICE_ADD,
  PACKET_CLAIMS_CHOICE_CHANGE,
  PACKET_CLAIMS_CHOICE_SUPPORT,
  PACKET_CLAIMS_UPDATE_ACTION,
} from '../../../contribution/consumerSurface';

const REPO = path.join(__dirname, '../../..', '..');

describe('Packet Claims MVP change surface', () => {
  it('keeps the branded choice modal labels and Update information action', () => {
    const result = fs.readFileSync(path.join(REPO, 'app/result/[barcode].tsx'), 'utf8');
    const modal = fs.readFileSync(path.join(REPO, 'src/components/PacketContributionModal.tsx'), 'utf8');
    expect(PACKET_CLAIMS_CHOICE_ADD).toBe('Add packet claims');
    expect(PACKET_CLAIMS_CHOICE_CHANGE).toBe('Change existing packet claims');
    expect(PACKET_CLAIMS_CHOICE_SUPPORT.length).toBeGreaterThan(20);
    expect(PACKET_CLAIMS_UPDATE_ACTION).toBe('Update information >');
    expect(result).toContain('PACKET_CLAIMS_CHOICE_ADD');
    expect(result).toContain('PACKET_CLAIMS_CHOICE_CHANGE');
    expect(result).toContain('PACKET_CLAIMS_CHOICE_SUPPORT');
    expect(modal).toContain('PACKET_CLAIMS_UPDATE_ACTION');
    expect(modal).toContain('packetMvpHidesPhotoCapture');
    expect(modal).toContain("intent !== 'packet_absence'");
  });

  it('hides Camera and Gallery on the MVP packet wording path while retaining absence photo capture', () => {
    const modal = fs.readFileSync(path.join(REPO, 'src/components/PacketContributionModal.tsx'), 'utf8');
    expect(modal).toContain('!hidePacketPhotos');
    expect(modal).toContain("entryIntent === 'packet_absence'");
    expect(modal).toContain('accessibilityLabel="Camera"');
    expect(modal).toContain('accessibilityLabel="Gallery"');
  });
});
