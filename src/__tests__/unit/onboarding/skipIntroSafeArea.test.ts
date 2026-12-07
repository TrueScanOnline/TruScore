import * as fs from 'fs';
import * as path from 'path';

const source = fs.readFileSync(path.join(__dirname, '../../../../app/onboarding.tsx'), 'utf8');

function styleBlock(name: string): string {
  const match = source.match(new RegExp(`\\n  ${name}: \\{([\\s\\S]*?)\\n  \\},`));
  if (!match) throw new Error(`style ${name} not found`);
  return match[1];
}

function functionBody(name: string): string {
  const start = source.indexOf(`const ${name} = `);
  if (start < 0) throw new Error(`function ${name} not found`);
  const end = source.indexOf('\n  };', start);
  return source.slice(start, end > start ? end : start + 600);
}

describe('Onboarding Skip Intro sits inside the top safe area', () => {
  it('renders Skip in normal flow inside the top-edge SafeAreaView, above the welcome', () => {
    const safeArea = source.indexOf("edges={['top', 'bottom']}");
    const skipRow = source.indexOf('<View style={styles.skipRow}>');
    const welcome = source.indexOf('{/* Welcome */}');
    expect(safeArea).toBeGreaterThan(-1);
    expect(skipRow).toBeGreaterThan(safeArea);
    expect(welcome).toBeGreaterThan(skipRow);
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
});

describe('Skip Intro cannot bypass the mandatory legal acknowledgements', () => {
  it('routes Skip through the same exit as Get started', () => {
    expect(source).toMatch(/const handleSkip = \(\) => void leaveWelcome\(\);/);
    expect(source).toMatch(/onPress=\{\(\) => void leaveWelcome\(\)\}[\s\S]{0,200}testID="onboarding-get-started"/);
  });

  it('sends users without a persisted acceptance to the legal step, not into the app', () => {
    const body = functionBody('leaveWelcome');
    const check = body.indexOf('if (!legalDisclaimersAcceptedAt)');
    const toLegal = body.indexOf("setPhase('legal')");
    const returnAt = body.indexOf('return;', toLegal);
    const complete = body.indexOf('setHasCompletedOnboarding(true)');
    const enter = body.indexOf('enterApp()');
    expect(check).toBeGreaterThan(-1);
    expect(toLegal).toBeGreaterThan(check);
    expect(returnAt).toBeGreaterThan(toLegal);
    expect(complete).toBeGreaterThan(returnAt);
    expect(enter).toBeGreaterThan(complete);
  });

  it('never completes onboarding from Skip or Get started directly', () => {
    const skipLine = source.split('\n').find((line) => line.includes('const handleSkip = ')) ?? '';
    expect(skipLine.trim()).toBe('const handleSkip = () => void leaveWelcome();');
    expect(source).not.toMatch(/handleComplete\(/);
  });

  it('enters the app from the legal step only after the acceptance write succeeds', () => {
    const body = functionBody('handleLegalContinue');
    const write = body.indexOf('completeFirstRunWithLegalAcceptance(');
    const failGuard = body.indexOf('if (!result.ok) return false;');
    const enter = body.indexOf('enterApp()');
    expect(write).toBeGreaterThan(-1);
    expect(failGuard).toBeGreaterThan(write);
    expect(enter).toBeGreaterThan(failGuard);
  });

  it('still lands on Scan when entering the app', () => {
    expect(source).toMatch(/screen: 'Scan', params: \{ screen: 'ScanHome' \}/);
  });
});
