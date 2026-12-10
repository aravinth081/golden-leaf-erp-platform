// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — COLLECTION GROUPS PAGE
// Standalone route (/collection-groups) delegating to BranchCollectionGroupsPanel
// ──────────────────────────────────────────────────

import React from 'react';
import { BranchCollectionGroupsPanel } from './components/BranchCollectionGroupsPanel';

export const CollectionGroupsPage: React.FC = () => {
  return <BranchCollectionGroupsPanel embedded={false} />;
};

export default CollectionGroupsPage;
