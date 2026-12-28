import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function run() {
  console.log('Running Sidebar Staff Profile merge & collapse toggle test...');

  const sidebarPath = path.resolve(
    __dirname,
    '../src/components/layout/Sidebar.tsx'
  );
  const source = fs.readFileSync(sidebarPath, 'utf8');

  // 1. Standalone "Staff Profiles" top-level entry is merged into Employee Management
  assert(
    !source.includes("label: 'Staff Profiles'"),
    'Standalone Staff Profiles sidebar item should be removed (already under Employee Management)'
  );
  assert(
    source.includes("{ path: '/admin/staff-profiles', label: 'Staff Profile Management', roles: ['admin'] }"),
    'Staff Profile Management sub-item must remain inside Admin Employee Management'
  );

  // 2. Active parent sections can be collapsed directly without re-opening immediately
  assert(
    source.includes('const filteredItems = React.useMemo('),
    'filteredItems should be memoized so toggling expandedMenus does not re-trigger auto-expand effect'
  );
  assert(
    !source.includes('const isExpanded = hasActiveSubItem ||'),
    'hasActiveSubItem must not force isExpanded open when the user collapses the active section'
  );
  assert(
    source.includes('toggleMenu(item.path, fallbackExpanded)'),
    'Sidebar header and chevron should toggle expansion using fallbackExpanded state'
  );

  // 3. All expandable main headings start minimized/closed by default until clicked
  assert(
    source.includes('React.useState<Record<string, boolean>>({})'),
    'All expandable sidebar main headings must start collapsed/minimized by default'
  );

  console.log('PASSED: Sidebar Staff Profile merge & collapse toggle test');
}

run();
