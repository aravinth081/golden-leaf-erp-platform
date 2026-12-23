declare const process: any;

import * as fs from 'node:fs';
import * as path from 'node:path';
import { isCreditManagerOnlyRole } from '../src/types/auth.types';

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}`);
    failed++;
  }
}

console.log('\n======================================================');
console.log(' CREDIT MANAGER COLLECTION GROUP RESTRICTION TESTS');
console.log('======================================================\n');

// 1. Strict role check only matches Credit Manager variants
assert(isCreditManagerOnlyRole('credit_manager') === true, 'Matches canonical credit_manager role');
assert(isCreditManagerOnlyRole('Credit Manager') === true, 'Matches display name "Credit Manager"');
assert(isCreditManagerOnlyRole('CREDIT_MANAGER') === true, 'Matches uppercase CREDIT_MANAGER');
assert(isCreditManagerOnlyRole('cm') === true, 'Matches CM shorthand');

assert(isCreditManagerOnlyRole('admin') === false, 'Does NOT restrict admin');
assert(isCreditManagerOnlyRole('branch_manager') === false, 'Does NOT restrict branch_manager');
assert(isCreditManagerOnlyRole('area_manager') === false, 'Does NOT restrict area_manager');
assert(isCreditManagerOnlyRole('collection_agent') === false, 'Does NOT restrict collection_agent');
assert(isCreditManagerOnlyRole('') === false, 'Does NOT restrict empty role');
assert(isCreditManagerOnlyRole(null) === false, 'Does NOT restrict null role');
assert(isCreditManagerOnlyRole(undefined) === false, 'Does NOT restrict undefined role');

// 2. CreditVerificationPage hides Collection Groups button & panel only for credit_manager
const creditVerificationSrc = fs.readFileSync(
  path.resolve(__dirname, '../src/modules/approval/CreditVerificationPage.tsx'),
  'utf-8',
);
assert(
  creditVerificationSrc.includes('const isCreditManagerOnly = isCreditManagerOnlyRole(userRole);') &&
    creditVerificationSrc.includes("const effectiveWorkspaceSection: 'verification' | 'groups' = isCreditManagerOnly") &&
    creditVerificationSrc.includes('{!isCreditManagerOnly && (') &&
    creditVerificationSrc.includes("effectiveWorkspaceSection === 'groups' && !isCreditManagerOnly"),
  'CreditVerificationPage hides Collection Groups button and BranchCollectionGroupsPanel strictly for Credit Manager',
);

// 3. ApprovalQueuePage hides Collection Groups tab & Create Group button only for credit_manager
const approvalQueueSrc = fs.readFileSync(
  path.resolve(__dirname, '../src/modules/approval/ApprovalQueuePage.tsx'),
  'utf-8',
);
assert(
  approvalQueueSrc.includes('const isCreditManagerRole = isCreditManagerOnlyRole(rawUserRole);') &&
    approvalQueueSrc.includes("...(isCreditManagerRole ? [] : [{ key: 'Groups' as ApprovalTabKey, icon: Users, label: 'Collection Groups' }])") &&
    approvalQueueSrc.includes('{!isCreditManagerRole && (') &&
    approvalQueueSrc.includes("activeTab === 'Groups' && !isCreditManagerRole"),
  'ApprovalQueuePage hides Collection Groups tab, Create Group button, and groups panel strictly for Credit Manager',
);

// 4. BranchCollectionGroupsPanel guards Create Collection Group CTAs and modal open strictly for credit_manager
const groupsPanelSrc = fs.readFileSync(
  path.resolve(__dirname, '../src/modules/collection/components/BranchCollectionGroupsPanel.tsx'),
  'utf-8',
);
const ctaGuardCount = (groupsPanelSrc.match(/!isCreditManagerRole/g) || []).length;
assert(
  groupsPanelSrc.includes('if (isCreditManagerRole) return;') && ctaGuardCount === 3,
  'BranchCollectionGroupsPanel guards handleOpenCreate and all 3 Create Collection Group buttons strictly for Credit Manager',
);

console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.exit(1);
}
