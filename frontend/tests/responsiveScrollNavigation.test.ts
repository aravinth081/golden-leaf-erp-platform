// ──────────────────────────────────────────────────
// Golden Leaf Finance — Smooth Scrolling, Navigation & Responsiveness Regression Suite
// ──────────────────────────────────────────────────

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scrollBehaviorFor } from '../src/utils/scrollBehavior';

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(__dirname, '../src', relPath), 'utf-8');
}

function runTests(): void {
  let passed = 0;

  // 1. Reduced-motion & held-key safety helper
  assert.equal(scrollBehaviorFor(false, false), 'smooth', 'Single scroll prefers smooth when motion allowed');
  assert.equal(scrollBehaviorFor(true, false), 'auto', 'Repeated held-key scroll switches to instant/auto');
  assert.equal(scrollBehaviorFor(false, true), 'auto', 'prefers-reduced-motion disables smooth animations');
  assert.equal(scrollBehaviorFor(true, true), 'auto', 'Held key + reduced motion returns auto');
  passed++;

  // 2. Global CSS smooth scrolling, sticky offset & horizontal overflow guards
  const indexCss = readSrc('index.css');
  assert.ok(indexCss.includes('prefers-reduced-motion: no-preference'), 'CSS gates smooth scroll behind prefers-reduced-motion: no-preference');
  assert.ok(indexCss.includes('scroll-behavior: smooth'), 'CSS enables native smooth scrolling');
  assert.ok(indexCss.includes('prefers-reduced-motion: reduce'), 'CSS disables animations/smooth-scroll for reduced motion');
  assert.ok(indexCss.includes('scroll-padding-top:'), 'CSS sets scroll-padding-top for sticky headers');
  assert.ok(indexCss.includes('scroll-margin-top:'), 'CSS sets scroll-margin-top on sections/headings');
  assert.ok(indexCss.includes('scroll-margin-bottom:'), 'CSS keeps mobile inputs visible above soft keyboards');
  assert.ok(indexCss.includes('overscroll-behavior-x: none'), 'CSS blocks horizontal swipe overflow on root');
  assert.ok(indexCss.includes('touch-action: manipulation'), 'CSS sets crisp touch manipulation on interactive controls');
  passed++;

  // 3. App.tsx respects Framer Motion user reducedMotion preference
  const appSrc = readSrc('App.tsx');
  assert.ok(appSrc.includes('MotionConfig') && appSrc.includes('reducedMotion="user"'), 'App wraps root in MotionConfig reducedMotion="user"');
  passed++;

  // 4. AppLayout & Smooth Scroll hook support hash section navigation & mobile input focus clearance
  const appLayoutSrc = readSrc('layouts/AppLayout.tsx');
  assert.ok(appLayoutSrc.includes('location.hash'), 'AppLayout handles smooth section navigation for location.hash');
  assert.ok(appLayoutSrc.includes('scroll-pt-20'), 'AppLayout main scroll container includes sticky header scroll padding');
  assert.ok(appLayoutSrc.includes('transition-[margin-left]'), 'AppLayout transitions only margin-left smoothly');

  const hookSrc = readSrc('hooks/usePlatformSmoothScroll.ts');
  assert.ok(hookSrc.includes('handleHashLinkClick'), 'usePlatformSmoothScroll supports smooth anchor section clicks');
  assert.ok(hookSrc.includes('handleMobileInputFocus'), 'usePlatformSmoothScroll keeps focused form inputs visible on mobile keyboards');
  passed++;

  // 5. AuthLayout mobile scrollability (allows scrolling when soft keyboard opens on 320px/375px)
  const authLayoutSrc = readSrc('layouts/AuthLayout.tsx');
  assert.ok(authLayoutSrc.includes('overflow-y-auto overflow-x-hidden'), 'AuthLayout allows mobile vertical scroll while preventing horizontal overflow');
  assert.ok(authLayoutSrc.includes('max-sm:min-h-[100dvh] max-sm:h-auto'), 'AuthLayout mobile form panel avoids clipping with soft keyboard');
  passed++;

  // 6. TopBar & Modals & Tables mobile safety across roles
  const topBarSrc = readSrc('components/layout/TopBar.tsx');
  assert.ok(topBarSrc.includes('min-[380px]:flex'), 'TopBar hides wide wordmark below 380px so 320px mobile header never overflows');
  assert.ok(topBarSrc.includes('w-[min(288px,calc(100vw-24px))]'), 'TopBar branch switcher clamps cleanly within mobile viewports');

  const modalFiles = [
    'modules/collection/components/AdminCollectionEditModal.tsx',
    'modules/collection/AdvanceCollectionPage.tsx',
    'modules/collection/CollectionListPage.tsx',
    'modules/collection/PendingCollectionPage.tsx',
    'modules/collection/WeeklyCollectionPage.tsx',
    'modules/printing/PrintingPage.tsx',
    'modules/reports/ReportsPage.tsx',
    'modules/reports/ReportViewPage.tsx',
  ];
  for (const mf of modalFiles) {
    const src = readSrc(mf);
    assert.ok(src.includes('max-h-[92dvh]'), `${mf} constrains dialog height to max-h-[92dvh]`);
  }

  const tableContainers = [
    'modules/audit/AuditLogPage.tsx',
    'modules/employee/EmployeeListPage.tsx',
    'modules/attendance/AttendancePage.tsx',
  ];
  for (const tf of tableContainers) {
    const src = readSrc(tf);
    assert.ok(src.includes('overflow-x-auto custom-scrollbar overscroll-x-contain'), `${tf} wraps inner table in horizontal touch-scroll container`);
  }
  passed++;

  console.log(`\nALL SMOOTH SCROLL, NAVIGATION & RESPONSIVENESS CHECKS PASSED (${passed} groups)!`);
}

runTests();
process.exit(0);
