import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TUTORIAL_EXAMPLE_LABEL, type TutorialFallback } from './tutorialSteps';

type Tone = { ink: string; muted: string; line: string; chip: string; action: string };

/**
 * Read-only teaching illustrations. They are drawn here, never routed through assessment, and
 * deliberately carry no number, no score colour and no Rated label.
 */
export default function TutorialIllustration({ kind, tone }: { kind: TutorialFallback; tone: Tone }) {
  if (kind === 'none') return null;
  return (
    <View
      style={[styles.frame, { borderColor: tone.line }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${TUTORIAL_EXAMPLE_LABEL}. ${ILLUSTRATION_A11Y[kind]}`}
      testID={`tutorial-illustration-${kind}`}
    >
      <View style={[styles.badge, { backgroundColor: tone.chip }]}>
        <Ionicons name="school-outline" size={14} color={tone.ink} />
        <Text style={[styles.badgeText, { color: tone.ink }]} maxFontSizeMultiplier={1.4}>
          {TUTORIAL_EXAMPLE_LABEL}
        </Text>
      </View>
      {kind === 'scan' ? <ScanExample tone={tone} /> : null}
      {kind === 'result_example' ? <ResultExample tone={tone} /> : null}
      {kind === 'share_example' ? <ShareExample tone={tone} /> : null}
      {kind === 'contribute_example' ? <ContributeExample tone={tone} /> : null}
    </View>
  );
}

const ILLUSTRATION_A11Y: Record<Exclude<TutorialFallback, 'none'>, string> = {
  scan: 'Scan a barcode with the camera, or type it in.',
  result_example: 'A Result shows an overall Rveel Score, four pillars and a Confidence badge.',
  share_example: 'Post a card image, or send a clickable product preview.',
  contribute_example: 'Provide information, review it, then submit.',
};

function Row({ icon, label, detail, tone }: { icon: keyof typeof Ionicons.glyphMap; label: string; detail: string; tone: Tone }) {
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={tone.action} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: tone.ink }]} maxFontSizeMultiplier={1.5}>{label}</Text>
        <Text style={[styles.rowDetail, { color: tone.muted }]} maxFontSizeMultiplier={1.5}>{detail}</Text>
      </View>
    </View>
  );
}

function ScanExample({ tone }: { tone: Tone }) {
  return (
    <>
      <Row icon="barcode-outline" label="Point at the barcode" detail="Hold it inside the frame until Rveel reads it." tone={tone} />
      <Row icon="keypad-outline" label="Or type it in" detail="Tap Enter barcode and type the 8–14 digits." tone={tone} />
    </>
  );
}

function ResultExample({ tone }: { tone: Tone }) {
  return (
    <>
      <View style={styles.scoreRow}>
        <View style={[styles.ring, { borderColor: tone.line }]}>
          <Text style={[styles.ringText, { color: tone.muted }]} maxFontSizeMultiplier={1.3}>Score</Text>
        </View>
        <Text style={[styles.rowDetail, { color: tone.muted, flex: 1 }]} maxFontSizeMultiplier={1.5}>
          The overall Rveel Score appears here when there’s enough information to publish one.
        </Text>
      </View>
      <Row icon="body-outline" label="Body" detail="Nutrition and processing" tone={tone} />
      <Row icon="leaf-outline" label="Planet" detail="Environmental impact and packaging" tone={tone} />
      <Row icon="ribbon-outline" label="Claims" detail="Claims on the pack and brand benchmarks" tone={tone} />
      <Row icon="eye-outline" label="Transparency" detail="Ingredients clarity and origins" tone={tone} />
      <Row icon="shield-checkmark-outline" label="Confidence" detail="How good the information behind the score is" tone={tone} />
      <Row icon="help-circle-outline" label="Not Rated or missing information" detail="Shown plainly, with no number, when information is missing." tone={tone} />
    </>
  );
}

function ShareExample({ tone }: { tone: Tone }) {
  return (
    <>
      <Row icon="image-outline" label="Post a card image" detail="Share the full Rveel image. The image itself is not clickable." tone={tone} />
      <Row icon="link-outline" label="Send a clickable product preview" detail="Send a product link with a Rveel card preview where supported." tone={tone} />
      <Text style={[styles.flow, { color: tone.ink }]} maxFontSizeMultiplier={1.5}>Prepare → Review → Choose app & share</Text>
    </>
  );
}

function ContributeExample({ tone }: { tone: Tone }) {
  return (
    <>
      <Row icon="create-outline" label="Add or correct information" detail="Offered only when Rveel can use the missing information." tone={tone} />
      <Text style={[styles.flow, { color: tone.ink }]} maxFontSizeMultiplier={1.5}>Provide information → Review → Submit</Text>
    </>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 14, padding: 12, gap: 10, marginTop: 4 },
  badge: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rowLabel: { fontSize: 14, fontWeight: '700' },
  rowDetail: { fontSize: 13, lineHeight: 18 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ring: { width: 56, height: 56, borderRadius: 28, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  ringText: { fontSize: 12, fontWeight: '700' },
  flow: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
});
