import * as fs from 'fs';
import * as path from 'path';

const source = fs.readFileSync(path.join(__dirname, '../../../../app/onboarding.tsx'), 'utf8');

function styleBlock(name: string): string {
  const match = source.match(new RegExp(`\\n  ${name}: \\{([\\s\\S]*?)\\n  \\},`));
  if (!match) throw new Error(`style ${name} not found`);
  return match[1];
}

describe('Onboarding Skip Intro sits inside the top safe area', () => {
  it('renders Skip in normal flow inside the top-edge SafeAreaView', () => {
    const safeArea = source.indexOf("edges={['top']}");
    const skipRow = source.indexOf('<View style={styles.skipRow}>');
    const slides = source.indexOf('{/* Slides */}');
    expect(safeArea).toBeGreaterThan(-1);
    expect(skipRow).toBeGreaterThan(safeArea);
    expect(slides).toBeGreaterThan(skipRow);
  });

  it('does not absolutely position Skip (absolute children ignore the inset)', () => {
    expect(styleBlock('skipRow')).not.toMatch(/position:\s*'absolute'/);
    expect(styleBlock('skipButton')).not.toMatch(/position:\s*'absolute'/);
  });

  it('gives Skip at least a 48pt touch target and an accessible button role', () => {
    expect(source).toMatch(/const SKIP_ROW_HEIGHT = 48;/);
    expect(styleBlock('skipButton')).toMatch(/minHeight: SKIP_ROW_HEIGHT/);
    expect(styleBlock('skipButton')).toMatch(/minWidth: SKIP_ROW_HEIGHT/);
    expect(source).toMatch(/onPress=\{handleSkip\}[\s\S]{0,200}accessibilityRole="button"/);
  });

  it('still completes onboarding and lands on Scan when skipped', () => {
    expect(source).toMatch(/const handleSkip = [\s\S]{0,200}handleComplete\(/);
    expect(source).toMatch(/screen: 'Scan', params: \{ screen: 'ScanHome' \}/);
  });
});
